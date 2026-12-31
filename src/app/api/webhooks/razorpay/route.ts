import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { UserError } from "@/lib/http";
import { markPaid, recordRefund } from "@/lib/orders";
import { webhookSignatureOk, type RzpPayment } from "@/lib/razorpay";

/** Confirms payments even when the shopper closes the tab. Events: payment.captured, order.paid, refund.processed. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!webhookSignatureOk(raw, req.headers.get("x-razorpay-signature") ?? "")) return new Response("Bad signature", { status: 401 });
  let ev: { event: string; payload: { payment?: { entity: RzpPayment & { amount_refunded?: number } } } };
  try { ev = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  const id = req.headers.get("x-razorpay-event-id") ?? "";
  const db = await getDb();
  if (id && (await db.select().from(schema.paymentEvents).where(eq(schema.paymentEvents.id, id))).length) return Response.json({ ok: true, repeat: true });
  const p = ev.payload?.payment?.entity;
  try {
    if ((ev.event === "payment.captured" || ev.event === "order.paid") && p?.status === "captured" && p.currency === "INR") await markPaid(p.order_id, p.id, p.amount);
    if (ev.event === "refund.processed" && p) await recordRefund(p.id, p.amount_refunded ?? 0, p.amount);
  } catch (e) {
    if (!(e instanceof UserError)) throw e; // database trouble: let Razorpay retry
    console.error("Webhook:", ev.event, e.message);
  }
  if (id) await db.insert(schema.paymentEvents).values({ id, type: ev.event }).onConflictDoNothing();
  return Response.json({ ok: true });
}
