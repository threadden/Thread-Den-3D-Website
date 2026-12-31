import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { ORDER_STATUS, PAYMENT_STATUS, optionText } from "@/lib/config";

// Quotes every cell and defuses values a spreadsheet would run as a formula.
const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
export async function GET() {
  if ((await getUser())?.role !== "admin") return new Response("Not allowed", { status: 403 });
  const db = await getDb();
  const [os, items] = await Promise.all([db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)), db.select().from(schema.orderItems)]);
  const head = ["Order", "Date", "Status", "Payment", "Method", "Name", "Email", "Mobile", "Address", "City", "State", "PIN", "Items", "Subtotal", "Discount", "Coupon", "Shipping", "Total", "Courier", "Tracking"];
  const rows = os.map((o) => [o.number, o.createdAt.toISOString(), ORDER_STATUS[o.status], PAYMENT_STATUS[o.paymentStatus], o.paymentMethod, o.name, o.email, o.phone, [o.address.line1, o.address.line2].filter(Boolean).join(", "), o.address.city, o.address.state, o.address.pin, items.filter((i) => i.orderId === o.id).map((i) => `${i.qty} x ${i.name} (${optionText(i.color, i.size)})`).join("; "), o.subtotal / 100, o.discount / 100, o.couponCode, o.shipping / 100, o.total / 100, o.carrier, o.trackingNumber]);
  return new Response("\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="thread-den-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
