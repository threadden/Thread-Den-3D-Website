import { desc, eq, sql } from "drizzle-orm";
import { H, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { rupees } from "@/lib/config";
export const metadata = { title: "Customers" };
export default async function P() { await requireAdmin(); const o = s.orders; const rows = await (await getDb()).select({ email: o.email, name: sql<string>`(array_agg(${o.name} order by ${o.createdAt} desc))[1]`, phone: sql<string>`(array_agg(${o.phone} order by ${o.createdAt} desc))[1]`, n: sql<number>`count(*)::int`, v: sql<number>`coalesce(sum(${o.total}) filter (where ${o.status} not in ('cancelled','pending_payment','returned')),0)::float8`, last: sql<string>`max(${o.createdAt})`, acc: sql<boolean>`bool_or(${s.users.id} is not null)` }).from(o).leftJoin(s.users, eq(s.users.email, o.email)).groupBy(o.email).orderBy(desc(sql`max(${o.createdAt})`)).limit(500); return <><H title="Customers" /><Table head={["Name", "Email", "Mobile", "Account", "Orders", "Spent", "Last order"]} empty="Customers appear here after their first order.">{rows.map((r) => <tr key={r.email}><td className="font-semibold">{r.name}</td><td>{r.email}</td><td>{r.phone}</td><td>{r.acc ? "Yes" : "Guest"}</td><td>{r.n}</td><td>{rupees(r.v)}</td><td>{day(new Date(r.last))}</td></tr>)}</Table></>; }
