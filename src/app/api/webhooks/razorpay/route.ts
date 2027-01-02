import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { UserError } from "@/lib/http";
import { markPaid, recordRefund, recordRefundFailure } from "@/lib/orders";
import { webhookSignatureOk } from "@/lib/razorpay";

const paymentEntity = z.object({
  id: z.string().min(1).max(100),
  order_id: z.string().min(1).max(100).optional(),
  status: z.string().min(1).max(40),
  amount: z.number().int().min(0),
  currency: z.string().min(1).max(10),
  amount_refunded: z.number().int().min(0).optional(),
});

const refundEntity = z.object({
  id: z.string().min(1).max(100),
  payment_id: z.string().min(1).max(100),
  amount: z.number().int().positive(),
  currency: z.string().min(1).max(10),
  status: z.string().min(1).max(40),
  acquirer_data: z.object({ arn: z.string().nullish(), rrn: z.string().nullish(), utr: z.string().nullish() }).nullish(),
});

const eventSchema = z.object({
  event: z.string().min(1).max(80),
  payload: z.record(z.string(), z.unknown()),
});

/**
 * Razorpay webhook handler.
 * Verifies HMAC-SHA256 signature on the raw request body, claims event IDs atomically
 * for idempotency, and handles payment and refund events separately.
 * Official refund events supply `payload.refund.entity` (plus optional `payload.payment.entity`).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!webhookSignatureOk(raw, req.headers.get("x-razorpay-signature") ?? "")) {
    return new Response("Bad signature", { status: 401 });
  }

  let parsedJson: unknown;
  try { parsedJson = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  const envelope = eventSchema.safeParse(parsedJson);
  if (!envelope.success) return new Response("Malformed payload", { status: 400 });

  const { event, payload } = envelope.data;
  const eventId = req.headers.get("x-razorpay-event-id")?.trim() || "";
  if (eventId.length > 160) return new Response("Bad event id", { status: 400 });

  // Validate payload entities BEFORE claiming the event ID so malformed 400 requests never permanently burn it.
  type Action =
    | { kind: "ignore"; reason?: string }
    | { kind: "paid"; orderId: string; paymentId: string; amount: number }
    | { kind: "refund"; input: Parameters<typeof recordRefund>[0] }
    | { kind: "refund_failed"; refundId: string; paymentId: string; amount: number };

  let action: Action = { kind: "ignore" };
  if (event === "payment.captured" || event === "order.paid") {
    const pRaw = (payload.payment as { entity?: unknown } | undefined)?.entity;
    const p = paymentEntity.safeParse(pRaw);
    if (!p.success) return new Response("Malformed payment payload", { status: 400 });
    if (p.data.status === "captured" && p.data.currency === "INR" && p.data.order_id) {
      action = { kind: "paid", orderId: p.data.order_id, paymentId: p.data.id, amount: p.data.amount };
    }
  } else if (event === "refund.processed") {
    const rRaw = (payload.refund as { entity?: unknown } | undefined)?.entity;
    const pRaw = (payload.payment as { entity?: unknown } | undefined)?.entity;
    const rParsed = rRaw !== undefined ? refundEntity.safeParse(rRaw) : null;
    const pParsed = pRaw !== undefined ? paymentEntity.safeParse(pRaw) : null;

    if (rRaw !== undefined && !rParsed?.success) return new Response("Malformed refund payload", { status: 400 });
    if (pRaw !== undefined && !pParsed?.success) return new Response("Malformed payment payload", { status: 400 });

    const r = rParsed?.success ? rParsed.data : undefined;
    const p = pParsed?.success ? pParsed.data : undefined;

    if (r) {
      if (r.currency !== "INR") return Response.json({ ok: true, ignored: "currency" });
      if (r.status !== "processed") return Response.json({ ok: true, ignored: "status" });
      if (p && p.id !== r.payment_id) return new Response("Payment ID mismatch", { status: 400 });
      action = {
        kind: "refund",
        input: {
          refundId: r.id,
          paymentId: r.payment_id,
          refundAmount: r.amount,
          totalRefunded: p?.amount_refunded,
          paidAmount: p?.amount,
          arn: r.acquirer_data?.arn ?? r.acquirer_data?.rrn ?? r.acquirer_data?.utr ?? null,
        },
      };
    } else if (p) {
      // Fallback for legacy payloads that only include payment.entity.amount_refunded
      if (p.currency !== "INR") return Response.json({ ok: true, ignored: "currency" });
      action = {
        kind: "refund",
        input: {
          paymentId: p.id,
          totalRefunded: p.amount_refunded ?? 0,
          paidAmount: p.amount,
        },
      };
    } else {
      return new Response("Missing refund entity", { status: 400 });
    }
  } else if (event === "refund.failed") {
    const rRaw = (payload.refund as { entity?: unknown } | undefined)?.entity;
    const r = refundEntity.safeParse(rRaw);
    if (!r.success) return new Response("Malformed refund payload", { status: 400 });
    if (r.data.currency === "INR") {
      action = { kind: "refund_failed", refundId: r.data.id, paymentId: r.data.payment_id, amount: r.data.amount };
    }
  }

  const db = await getDb();
  // Atomically claim the event ID BEFORE processing so simultaneous deliveries cannot race.
  if (eventId) {
    const [claimed] = await db.insert(schema.paymentEvents).values({ id: eventId, type: event }).onConflictDoNothing({ target: schema.paymentEvents.id }).returning({ id: schema.paymentEvents.id });
    if (!claimed) return Response.json({ ok: true, repeat: true });
  }

  try {
    if (action.kind === "paid") await markPaid(action.orderId, action.paymentId, action.amount);
    else if (action.kind === "refund") await recordRefund(action.input);
    else if (action.kind === "refund_failed") await recordRefundFailure({ refundId: action.refundId, paymentId: action.paymentId, amount: action.amount });
  } catch (e) {
    if (e instanceof UserError) {
      console.error("Webhook:", event, e.message);
      return Response.json({ ok: true, note: e.message });
    }
    // Database or transient error: release claimed event ID so Razorpay can retry safely.
    if (eventId) await db.delete(schema.paymentEvents).where(eq(schema.paymentEvents.id, eventId)).catch(() => {});
    throw e;
  }

  return Response.json({ ok: true });
}
