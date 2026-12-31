import { and, desc, eq, ilike, or } from "drizzle-orm";
import Link from "next/link";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import type { OrderStatus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ORDER_STATUS, PAYMENT_STATUS, rupees } from "@/lib/config";
import { releaseExpired } from "@/lib/orders";
export const metadata = { title: "Orders" };
export default async function P({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  await requireAdmin(); await releaseExpired();
  const { status, q, page } = await searchParams, n = Math.max(1, Number(page) || 1), o = s.orders, like = `%${(q ?? "").replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await (await getDb()).select().from(o).where(and(status && ORDER_STATUS[status] ? eq(o.status, status as OrderStatus) : undefined, q ? or(ilike(o.number, like), ilike(o.name, like), ilike(o.email, like), ilike(o.phone, like)) : undefined)).orderBy(desc(o.createdAt)).limit(51).offset((n - 1) * 50);
  const url = (x: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ status: status ?? "", q: q ?? "", ...x }).filter(([, v]) => v));
  return <><H title="Orders"><a href="/api/admin/orders" className="btn btn-line min-h-11">Export as CSV</a></H><div className="mb-6 flex flex-wrap items-center gap-2"><form className="mr-3"><label htmlFor="oq" className="sr-only">Search orders</label><input id="oq" name="q" defaultValue={q} placeholder="Order, name, email or mobile" className="field !min-h-11 !w-72" /></form>{[["", "All"], ...Object.entries(ORDER_STATUS)].map(([k, t]) => <Link key={k} href={url({ status: k })} aria-current={(status ?? "") === k ? "true" : undefined} className="border border-line px-3 py-2 text-sm aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-chalk">{t}</Link>)}</div><Table head={["Order", "Date", "Customer", "Status", "Payment", "Total"]} empty="No orders here yet.">{rows.slice(0, 50).map((r) => <tr key={r.id}><td><Link className="link font-semibold" href={`/admin/orders/${r.number}`}>{r.number}</Link></td><td>{day(r.createdAt)}</td><td>{r.name}<span className="block text-sm text-smoke">{r.address.city}</span></td><td><Pill strong={r.status === "confirmed"}>{ORDER_STATUS[r.status]}</Pill></td><td><Pill bad={r.paymentStatus === "refund_due"}>{PAYMENT_STATUS[r.paymentStatus]}</Pill></td><td className="tabular-nums">{rupees(r.total)}</td></tr>)}</Table><div className="mt-6 flex gap-4">{n > 1 && <Link className="link" href={url({ page: String(n - 1) })}>Newer</Link>}{rows.length > 50 && <Link className="link" href={url({ page: String(n + 1) })}>Older</Link>}</div></>;
}
