import Image from "next/image";
import { notFound } from "next/navigation";
import { clearAlert, markRefunded } from "@/app/actions/admin";
import { MoveOrder } from "@/components/admin/move-order";
import { RequestCard } from "@/components/admin/request-card";
import { InvoiceCard } from "@/components/admin/invoice-card";
import { H, Pill } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { NEXT_STATUS, ORDER_STATUS, PAYMENT_STATUS, rupees, optionText } from "@/lib/config";
import { invoiceOf } from "@/lib/invoices";
import { waReady } from "@/lib/whatsapp";
import { getOrder } from "@/lib/orders";
export const metadata = { title: "Order" };
export default async function P({ params }: { params: Promise<{ number: string }> }) {
  await requireAdmin(); const o = await getOrder((await params).number); if (!o) notFound();
  const inv = await invoiceOf(o.id), canHave = o.paymentStatus === "paid" || o.paymentStatus === "cod_due";
  const at = (d: Date) => d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  return <><H title={o.number}><Pill strong>{ORDER_STATUS[o.status]}</Pill><Pill bad={o.paymentStatus === "refund_due"}>{PAYMENT_STATUS[o.paymentStatus]}</Pill></H>
    {o.alert && <form action={clearAlert} className="mb-8 flex flex-wrap items-center justify-between gap-4 border border-alert p-4"><p className="font-medium text-alert">{o.alert}</p><input type="hidden" name="id" value={o.id} /><button className="btn btn-line min-h-11">Done</button></form>}
    {o.requests.filter((r) => r.status === "open").map((r) => <RequestCard key={r.id} r={r} />)}
    <div className="grid gap-12 xl:grid-cols-[1fr_22rem]"><div><ul>{o.items.map((i) => <li key={i.id} className="flex gap-4 border-t border-line py-3">{i.image && <Image src={i.image} alt="" width={60} height={80} className="bg-wall" />}<div className="flex-1"><p className="font-semibold">{i.name}</p><p className="text-smoke">{optionText(i.color, i.size)}</p></div><span>{i.qty} × {rupees(i.price)}</span></li>)}</ul><dl className="ml-auto max-w-xs space-y-1 border-t border-ink pt-3">{[["Subtotal", rupees(o.subtotal)], [`Discount${o.couponCode ? ` (${o.couponCode})` : ""}`, `−${rupees(o.discount)}`], ["Shipping", rupees(o.shipping)], ["Total", rupees(o.total)], ...(o.refunded ? [["Refunded", rupees(o.refunded)]] : [])].map(([k, v]) => <div key={k} className="flex justify-between last:text-lg last:font-semibold"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h2 className="mb-3 mt-10 text-lg font-semibold">History</h2><ol className="space-y-3">{o.events.map((e) => <li key={e.id}><span className="font-medium">{ORDER_STATUS[e.status]}</span>{e.note && `. ${e.note}`}<span className="block text-sm text-smoke">{at(e.createdAt)}</span></li>)}</ol></div>
      <div className="space-y-8">{NEXT_STATUS[o.status].length > 0 && <MoveOrder id={o.id} next={NEXT_STATUS[o.status]} />}{o.paymentStatus === "refund_due" && <form action={markRefunded} className="border-l-2 border-alert pl-4"><p>Refund {rupees(o.total - o.refunded)} {o.paymentMethod === "cod" ? "to the customer. They paid in cash, so agree by email how to send it" : "in your Razorpay dashboard"}{o.razorpayPaymentId && <> (payment {o.razorpayPaymentId})</>}, then mark it here.</p><input type="hidden" name="id" value={o.id} /><button className="btn btn-line mt-3 min-h-11">Mark as refunded</button></form>}{(inv || canHave) && <InvoiceCard orderId={o.id} order={o.number} number={inv?.number ?? null} made={inv ? at(inv.createdAt) : null} docs={inv?.paidAt && inv.data.payment.status === "due" ? ["receipt", "invoice"] : ["invoice"]} whatsapp={!waReady() ? "off" : o.whatsappOptIn ? "ready" : "no-consent"} notes={(inv?.notes ?? []).map((n) => ({ id: n.id, channel: n.channel, doc: n.doc, auto: n.auto, status: n.status, error: n.error, tries: n.tries, when: at(n.readAt ?? n.deliveredAt ?? n.failedAt ?? n.sentAt ?? n.createdAt), next: n.status === "queued" ? at(n.nextTry) : null }))} />}<section><h2 className="font-semibold">Customer</h2><p className="mt-1">{o.name}<br /><a className="link" href={`mailto:${o.email}`}>{o.email}</a><br /><a className="link" href={`tel:+91${o.phone}`}>{o.phone}</a></p></section><section><h2 className="font-semibold">Deliver to</h2><address className="mt-1 not-italic">{o.address.line1}{o.address.line2 && <><br />{o.address.line2}</>}<br />{o.address.city}, {o.address.state}<br />{o.address.pin}</address></section>{o.trackingNumber && <section><h2 className="font-semibold">Tracking</h2><p className="mt-1">{o.carrier} {o.trackingNumber}</p></section>}</div></div></>;
}
