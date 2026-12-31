import { desc } from "drizzle-orm";
import { toggleCoupon } from "@/app/actions/admin";
import { CouponForm } from "@/components/admin/coupon-form";
import { H, Pill, Table, day } from "@/components/admin/ui";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { rupees } from "@/lib/config";
export const metadata = { title: "Coupons" };
export default async function P() { await requireAdmin(); const rows = await (await getDb()).select().from(s.coupons).orderBy(desc(s.coupons.createdAt)); return <><H title="Coupons" /><div className="grid gap-12 xl:grid-cols-[1fr_22rem]"><Table head={["Code", "Discount", "Minimum order", "Expires", "Used", "Status", ""]} empty="No coupons yet. Make your first one.">{rows.map((c) => { const dead = c.expiresAt && c.expiresAt < new Date(); return <tr key={c.code}><td className="font-semibold">{c.code}</td><td>{c.percent}%{c.maxDiscount && <span className="text-smoke">, up to {rupees(c.maxDiscount)}</span>}</td><td>{c.minOrder ? rupees(c.minOrder) : "None"}</td><td>{c.expiresAt ? day(c.expiresAt) : "Never"}</td><td>{c.used}{c.usageLimit && ` of ${c.usageLimit}`}</td><td><Pill strong={c.active && !dead}>{dead ? "Expired" : c.active ? "Live" : "Off"}</Pill></td><td><form action={toggleCoupon}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="on" value={c.active ? "0" : "1"} /><button className="link">{c.active ? "Turn off" : "Turn on"}</button></form></td></tr>; })}</Table><CouponForm /></div></>; }
