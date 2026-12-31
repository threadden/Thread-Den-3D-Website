import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
export const metadata = { title: "Requests" };
export default async function P() { await requireAdmin(); const rows = await (await getDb()).select({ r: s.serviceRequests, number: s.orders.number, name: s.orders.name }).from(s.serviceRequests).innerJoin(s.orders, eq(s.orders.id, s.serviceRequests.orderId)).orderBy(desc(s.serviceRequests.createdAt)).limit(200); return <><H title="Cancellations and problems" /><Table head={["Order", "Customer", "Type", "Reason", "Date", "Status"]} empty="No one has asked to cancel, and no one has reported a problem.">{rows.map(({ r, number, name }) => <tr key={r.id}><td><Link href={`/admin/orders/${number}`} className="link font-semibold">{number}</Link></td><td>{name}</td><td>{r.type === "cancel" ? "Cancel" : "Problem"}</td><td className="max-w-xs">{r.reason}</td><td>{day(r.createdAt)}</td><td><Pill bad={r.status === "open"}>{{ open: "Needs reply", approved: "Approved", declined: "Declined" }[r.status]}</Pill></td></tr>)}</Table></>; }
