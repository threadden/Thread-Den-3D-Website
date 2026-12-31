import { desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { after } from "next/server";
import { NotePill } from "@/components/admin/invoice-card";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { rupees } from "@/lib/config";
import { mailReady } from "@/lib/email";
import { sendDue } from "@/lib/invoices";
import { taxSetup } from "@/lib/tax";
import { waReady } from "@/lib/whatsapp";
export const metadata = { title: "Invoices" };
export default async function P({ searchParams }: { searchParams: Promise<{ failed?: string; page?: string }> }) {
  await requireAdmin(); after(() => sendDue().catch(console.error)); // anything that waits for another try goes out now
  const { failed, page } = await searchParams, n = Math.max(1, Number(page) || 1), db = await getDb(), tax = taxSetup();
  const bad = db.select({ id: s.notifications.invoiceId }).from(s.notifications).where(eq(s.notifications.status, "failed"));
  const rows = await db.select({ inv: s.invoices, order: s.orders.number, method: s.orders.paymentMethod }).from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).where(failed ? inArray(s.invoices.id, bad) : undefined).orderBy(desc(s.invoices.createdAt)).limit(51).offset((n - 1) * 50);
  const notes = rows.length ? await db.select().from(s.notifications).where(inArray(s.notifications.invoiceId, rows.map((r) => r.inv.id))).orderBy(desc(s.notifications.createdAt)) : [];
  const last = (id: string, c: string) => notes.find((x) => x.invoiceId === id && x.channel === c), more = (k: number) => `?${failed ? "failed=1&" : ""}page=${k}`;
  return <><H title="Invoices" />
    {typeof tax === "string" && <p className="mb-6 max-w-[65ch] border-l-2 border-alert pl-3">No invoices are being made: {tax}</p>}
    {!mailReady() && <p className="mb-6 max-w-[65ch] border-l-2 border-alert pl-3">Email isn&apos;t connected, so invoices are made but not emailed. Add your SMTP details to the environment file.</p>}
    {!waReady() && <p className="mb-6 max-w-[65ch] border-l-2 border-ink pl-3">WhatsApp isn&apos;t connected yet, so customers aren&apos;t asked about it. The README has the steps.</p>}
    <div className="mb-6 flex gap-2">{[["", "All"], ["1", "Failed messages"]].map(([k, t]) => <Link key={k} href={k ? "?failed=1" : "?"} aria-current={(failed ? "1" : "") === k ? "true" : undefined} className="border border-line px-3 py-2 text-sm aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-chalk">{t}</Link>)}</div>
    <Table head={["Invoice", "Order", "Date", "Amount", "Payment", "Email", "WhatsApp", ""]} empty={failed ? "No failed messages." : "Invoices appear here as soon as an order is paid."}>{rows.slice(0, 50).map(({ inv, order, method }) => { const e = last(inv.id, "email"), w = last(inv.id, "whatsapp"); return <tr key={inv.id}><td className="whitespace-nowrap font-semibold">{inv.number}</td><td><Link className="link" href={`/admin/orders/${order}`}>{order}</Link></td><td className="whitespace-nowrap">{day(inv.createdAt)}</td><td className="tabular-nums">{rupees(inv.data.total)}</td><td><Pill>{inv.paidAt ? "Paid" : "Cash due"}</Pill>{method === "cod" && inv.paidAt && <span className="block text-sm text-smoke">in cash</span>}</td><td>{e ? <NotePill n={e} /> : <span className="text-smoke">None</span>}</td><td>{w ? <NotePill n={w} /> : <span className="text-smoke">None</span>}</td><td><a className="link" href={`/api/invoices/${order}`}>Download</a></td></tr>; })}</Table>
    <div className="mt-6 flex gap-4">{n > 1 && <Link className="link" href={more(n - 1)}>Newer</Link>}{rows.length > 50 && <Link className="link" href={more(n + 1)}>Older</Link>}</div></>;
}
