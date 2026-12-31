import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/account";
import { Addresses, DeleteAccount, Password, Profile } from "@/components/account/panels";
import { Page } from "@/components/shell/page";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ORDER_STATUS, rupees } from "@/lib/config";
export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export default async function Account() {
  const u = await requireUser(), db = await getDb();
  const [orders, addresses] = await Promise.all([db.select().from(schema.orders).where(eq(schema.orders.userId, u.id)).orderBy(desc(schema.orders.createdAt)), db.select().from(schema.addresses).where(eq(schema.addresses.userId, u.id)).orderBy(desc(schema.addresses.isDefault), schema.addresses.createdAt)]);
  return (
    <Page wide title={`Hello, ${u.name.split(" ")[0]}`} lead={u.email}>
      <div className="flex flex-wrap gap-3">{u.role === "admin" && <Link href="/admin" className="btn">Open admin</Link>}<Link href="/wishlist" className="btn btn-line">Wishlist</Link><form action={signOut}><button className="btn btn-line">Sign out</button></form></div>
      <div className="mt-14 grid gap-16 lg:grid-cols-[1.2fr_1fr] lg:gap-24">
        <section aria-labelledby="oh"><h2 id="oh" className="title text-3xl">Orders</h2>
          {orders.length ? <ul className="mt-4">{orders.map((o) => <li key={o.id} className="rule last:border-b"><Link href={`/order/${o.number}`} className="grid grid-cols-[1fr_auto] gap-x-4 py-4 hover:bg-paper"><span className="font-semibold">{o.number}</span><span>{rupees(o.total)}</span><span className="text-smoke">{o.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}</span><span>{ORDER_STATUS[o.status]}</span></Link></li>)}</ul> : <p className="mt-4">No orders yet. <Link href="/shop" className="link">Find your first piece</Link>.</p>}
        </section>
        <div className="space-y-14"><Addresses list={addresses} /><Profile name={u.name} phone={u.phone ?? ""} /><Password />{u.role !== "admin" && <DeleteAccount />}</div>
      </div>
    </Page>
  );
}
