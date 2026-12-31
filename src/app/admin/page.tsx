import { and, count, desc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import Link from "next/link";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { ORDER_STATUS, rupees, optionText } from "@/lib/config";
import { releaseExpired } from "@/lib/orders";
export default async function Overview() {
  await requireAdmin(); await releaseExpired();
  const db = await getDb(), o = s.orders, real = notInArray(o.status, ["pending_payment", "cancelled", "returned"]);
  const month = sql<string>`to_char(${o.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM')`;
  const [flagged, [sum], [paid], [cust], [open], [pendingRev], months, best, low, recent] = await Promise.all([
    db.select({ number: o.number, alert: o.alert }).from(o).where(isNotNull(o.alert)),
    db.select({ n: count(), v: sql<number>`coalesce(sum(${o.total}),0)::float8` }).from(o).where(real), db.select({ v: sql<number>`coalesce(sum(${o.total} - ${o.refunded}),0)::float8` }).from(o).where(eq(o.paymentStatus, "paid")),
    db.select({ n: count() }).from(s.users).where(eq(s.users.role, "customer")), db.select({ n: count() }).from(s.serviceRequests).where(eq(s.serviceRequests.status, "open")),
    db.select({ n: count() }).from(s.reviews).where(eq(s.reviews.status, "pending")),
    db.select({ m: month, v: sql<number>`sum(${o.total})::float8`, n: count() }).from(o).where(real).groupBy(month),
    db.select({ name: s.orderItems.name, q: sql<number>`sum(${s.orderItems.qty})::int`, v: sql<number>`sum(${s.orderItems.qty}*${s.orderItems.price})::float8` }).from(s.orderItems).innerJoin(o, eq(o.id, s.orderItems.orderId)).where(real).groupBy(s.orderItems.name).orderBy(desc(sql`sum(${s.orderItems.qty})`)).limit(6),
    db.select({ id: s.products.id, name: s.products.name, color: s.productColors.name, size: s.variants.size, stock: s.variants.stock }).from(s.variants).innerJoin(s.products, eq(s.products.id, s.variants.productId)).innerJoin(s.productColors, eq(s.productColors.id, s.variants.colorId)).where(and(inArray(s.products.status, ["active"]), sql`${s.variants.stock} <= ${s.variants.lowStockAt}`)).orderBy(s.variants.stock),
    db.select().from(o).orderBy(desc(o.createdAt)).limit(6),
  ]);
  const now = new Date(Date.now() + 198e5), axis = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1)); const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; const r = months.find((x) => x.m === k); return { k, label: d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }), v: r?.v ?? 0, n: r?.n ?? 0 }; });
  const top = Math.max(...axis.map((a) => a.v), 1), topQ = Math.max(...best.map((b) => b.q), 1);
  return (
    <>
      <H title="Overview"><a href="/api/admin/orders" className="btn btn-line min-h-11">Export orders</a><Link href="/admin/products/new" className="btn min-h-11">Add product</Link></H>
      <dl className="grid grid-cols-2 border-y border-ink lg:grid-cols-4">{[["Total sales", rupees(sum.v), "All live orders"], ["Revenue received", rupees(paid.v), "Paid online or on delivery"], ["Orders", String(sum.n), "Excluding cancelled"], ["Customers", String(cust.n), "With an account"]].map(([k, v, h]) => <div key={k} className="border-line py-5 pr-4 [&:nth-child(even)]:border-l [&:nth-child(even)]:pl-4 lg:border-l lg:pl-5 lg:first:border-0 lg:first:pl-0"><dt className="font-medium">{k}</dt><dd className="title mt-1 text-3xl tabular-nums">{v}</dd><dd className="text-sm text-smoke">{h}</dd></div>)}</dl>
      {flagged.map((x) => <p key={x.number} className="mt-6 border-l-2 border-alert pl-3 font-medium text-alert"><Link href={`/admin/orders/${x.number}`} className="link">{x.number}</Link>: {x.alert}</p>)}
      {open.n > 0 && <p className="mt-6 border-l-2 border-alert pl-3 font-medium"><Link href="/admin/requests" className="link">{open.n} {open.n === 1 ? "request needs" : "requests need"} a reply</Link></p>}
      {pendingRev.n > 0 && <p className="mt-4 border-l-2 border-[#b8944f] pl-3 font-medium"><Link href="/admin/reviews?status=pending" className="link">{pendingRev.n} customer {pendingRev.n === 1 ? "review is" : "reviews are"} awaiting approval</Link></p>}
      <div className="mt-12 grid grid-cols-1 gap-12 xl:grid-cols-[1.6fr_1fr]">
        <section className="min-w-0" aria-labelledby="ms"><h2 id="ms" className="text-lg font-semibold">Monthly sales</h2>
          <ol className="mt-6 flex h-56 items-end gap-1.5 border-b border-ink md:gap-3">{axis.map((a) => <li key={a.k} tabIndex={0} className="group relative flex h-full flex-1 flex-col justify-end outline-offset-0" aria-label={`${a.label}: ${rupees(a.v)} from ${a.n} orders`}><span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap bg-ink px-2 py-1 text-sm text-chalk group-hover:block group-focus:block">{rupees(a.v)}, {a.n} {a.n === 1 ? "order" : "orders"}</span><span className="block bg-ink transition-opacity group-hover:opacity-70" style={{ height: a.v ? `${Math.max(2, (a.v / top) * 92)}%` : 0 }} /></li>)}</ol>
          <ol aria-hidden="true" className="mt-2 flex gap-1.5 text-center text-sm text-smoke md:gap-3">{axis.map((a) => <li key={a.k} className="min-w-0 flex-1">{a.label}</li>)}</ol>
        </section>
        <section className="min-w-0" aria-labelledby="bs"><h2 id="bs" className="text-lg font-semibold">Best sellers</h2>{best.length ? <ol className="mt-4 space-y-3">{best.map((b) => <li key={b.name}><div className="flex justify-between gap-3"><span>{b.name}</span><span className="tabular-nums">{b.q} sold</span></div><div className="mt-1 h-1.5 bg-wall"><div className="h-full bg-ink" style={{ width: `${(b.q / topQ) * 100}%` }} /></div></li>)}</ol> : <p className="mt-4 text-smoke">Appears after your first order.</p>}</section>
      </div>
      <div className="mt-14 grid grid-cols-1 gap-12 xl:grid-cols-[1.6fr_1fr]">
        <section className="min-w-0" aria-labelledby="ro"><h2 id="ro" className="mb-3 text-lg font-semibold">Latest orders</h2><Table head={["Order", "Customer", "Date", "Status", "Total"]} empty="No orders yet. Place a test order in the shop to see it here.">{recent.map((r) => <tr key={r.id}><td><Link href={`/admin/orders/${r.number}`} className="link font-medium">{r.number}</Link></td><td>{r.name}</td><td>{day(r.createdAt)}</td><td><Pill>{ORDER_STATUS[r.status]}</Pill></td><td className="tabular-nums">{rupees(r.total)}</td></tr>)}</Table></section>
        <section className="min-w-0" aria-labelledby="ls"><div className="mb-3 flex justify-between"><h2 id="ls" className="text-lg font-semibold">Low stock ({low.length})</h2><Link href="/admin/inventory?low=1" className="link">Restock</Link></div><ul>{low.slice(0, 8).map((l, i) => <li key={i} className="flex justify-between gap-3 border-t border-line py-2"><span>{l.name}<span className="text-smoke">, {optionText(l.color, l.size)}</span></span><Pill bad={l.stock === 0}>{l.stock ? `${l.stock} left` : "Sold out"}</Pill></li>)}</ul>{!low.length && <p className="text-smoke">Everything is well stocked.</p>}</section>
      </div>
    </>
  );
}
