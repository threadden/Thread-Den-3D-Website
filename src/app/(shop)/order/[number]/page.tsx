import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderActions } from "@/components/order/actions";
import { Progress } from "@/components/order/progress";
import { Page } from "@/components/shell/page";
import { getUser } from "@/lib/auth";
import { ORDER_STATUS, PAYMENT_STATUS, STORE, rupees, optionText } from "@/lib/config";
import { safeEqual, sha256 } from "@/lib/crypto";
import { invoiceOf } from "@/lib/invoices";
import { getOrder, releaseExpired } from "@/lib/orders";
import { razorpayReady } from "@/lib/razorpay";
export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };
export default async function OrderPage({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ key?: string }> }) {
  const [{ number }, { key }] = await Promise.all([params, searchParams]);
  await releaseExpired();
  const [o, u] = await Promise.all([getOrder(number), getUser()]);
  if (!o || !((u && o.userId === u.id) || (typeof key === "string" && safeEqual(sha256(key), o.accessHash)))) notFound();
  const first = o.name.split(" ")[0], wait = o.status === "pending_payment";
  const title = wait ? "Payment not finished" : o.status === "cancelled" ? "Order cancelled" : o.status === "confirmed" ? `Thanks, ${first}` : ORDER_STATUS[o.status];
  const day = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const inv = await invoiceOf(o.id), file = `/api/invoices/${o.number}?${typeof key === "string" ? `key=${encodeURIComponent(key)}&` : ""}doc=`;
  const canReport = o.status === "delivered" && !o.requests.some((r) => r.type === "return" && r.status === "open");
  return (
    <Page wide title={title} lead={wait ? `We're holding your pieces for ${STORE.holdMinutes} minutes from when you ordered.` : o.status === "confirmed" ? `Order ${o.number} is in. Updates go to ${o.email}.` : `Order ${o.number}`}>
      <div className="max-w-4xl"><Progress status={o.status} /></div>
      {o.trackingNumber && <p className="mt-6 text-lg">{o.carrier || "Courier"} tracking number: <span className="font-semibold">{o.trackingNumber}</span></p>}
      <OrderActions number={o.number} access={typeof key === "string" ? key : undefined} pay={wait && razorpayReady()} cancel={["pending_payment", "confirmed", "packed"].includes(o.status) && !o.requests.some((r) => r.status === "open")} report={canReport} who={{ name: o.name, email: o.email, phone: o.phone }} />
      {o.requests.filter((r) => r.type === "return" || r.status !== "approved").map((r) => <p key={r.id} className="mt-4 border-l-2 border-ink pl-3">{r.type === "return" ? "Your problem report" : "Cancellation request"}: {r.status === "open" ? "waiting for our reply" : r.status}.</p>)}
      <div className="mt-12 grid gap-12 md:grid-cols-[1fr_20rem]">
        <section aria-label="Items"><ul>{o.items.map((i) => <li key={i.id} className="rule flex gap-4 py-4">{i.image && <Image src={i.image} alt="" width={90} height={120} />}<div className="flex-1">{i.productId ? <Link href={`/product/${i.slug}`} className="text-lg font-semibold">{i.name}</Link> : <span className="text-lg font-semibold">{i.name}</span>}<p className="text-smoke">{optionText(i.color, i.size)}, quantity {i.qty}</p></div><span>{rupees(i.price * i.qty)}</span></li>)}</ul>
          <dl className="rule space-y-1 pt-4">{[["Subtotal", rupees(o.subtotal)], ...(o.discount ? [[`Discount (${o.couponCode})`, `−${rupees(o.discount)}`]] : []), ["Shipping", o.shipping ? rupees(o.shipping) : "Free"]].map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{v}</dd></div>)}<div className="flex justify-between pt-1 text-xl font-semibold"><dt>Total</dt><dd>{rupees(o.total)}</dd></div><div className="flex justify-between"><dt>Payment</dt><dd>{PAYMENT_STATUS[o.paymentStatus]}</dd></div></dl>
          {inv && <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2"><a className="link" href={file + "invoice"}>Download invoice (PDF)</a>{inv.paidAt && inv.data.payment.status === "due" && <a className="link" href={file + "receipt"}>Download payment receipt (PDF)</a>}</p>}
        </section>
        <div className="space-y-8"><section><h2 className="font-semibold">Delivering to</h2><address className="mt-1 not-italic">{o.name}<br />{o.address.line1}{o.address.line2 && <><br />{o.address.line2}</>}<br />{o.address.city}, {o.address.state} {o.address.pin}<br />{o.phone}</address></section><section><h2 className="font-semibold">History</h2><ol className="mt-1 space-y-3">{o.events.map((e) => <li key={e.id}><span className="block font-medium">{ORDER_STATUS[e.status]}</span>{e.note && <span className="block text-sm">{e.note}</span>}<time className="text-sm text-smoke">{day(e.createdAt)}</time></li>)}</ol></section></div>
      </div>
    </Page>
  );
}
