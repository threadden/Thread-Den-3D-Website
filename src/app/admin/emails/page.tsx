import { desc } from "drizzle-orm";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
export const metadata = { title: "Emails" };
export default async function P() { await requireAdmin(); const rows = await (await getDb()).select().from(s.emailLog).orderBy(desc(s.emailLog.createdAt)).limit(100); return <><H title="Emails" />{!process.env.SMTP_HOST && <p className="mb-6 max-w-[65ch] border-l-2 border-alert pl-3">Email isn&apos;t connected, so nothing below has been delivered. Add your SMTP details to the environment file to start sending.</p>}<Table head={["Date", "To", "Subject", "Status"]} empty="Order and account emails will be listed here.">{rows.map((r) => <tr key={r.id}><td>{day(r.createdAt)}</td><td>{r.recipient}</td><td><details><summary>{r.subject}</summary><p className="mt-2 max-w-[60ch] whitespace-pre-line text-sm">{r.body}</p></details></td><td><Pill strong={r.status === "sent"} bad={r.status !== "sent"}>{r.status === "sent" ? "Sent" : "Not sent"}</Pill></td></tr>)}</Table></>; }
