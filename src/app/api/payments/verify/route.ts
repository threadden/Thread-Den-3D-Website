import { z } from "zod";
import { clientIp, limited } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { markPaid, recordPaymentMismatch, getOrderByRazorpayId } from "@/lib/orders";
import { capturePayment, checkoutSignatureOk, fetchPayment, razorpayReady } from "@/lib/razorpay";
import { parse } from "@/lib/validate";

/** The browser says "paid". We don't take its word: check the signature, then ask Razorpay directly. */
export const POST = api(async (req) => {
  if (!razorpayReady()) throw new UserError("Online payment isn't switched on.");
  if (await limited(`verify:${await clientIp()}`, 30, 900)) throw new UserError("Too many payment checks. Wait a few minutes and try again.", 429);
  const b = parse(z.object({
    razorpay_order_id: z.string().trim().min(1).max(60),
    razorpay_payment_id: z.string().trim().min(1).max(60),
    razorpay_signature: z.string().trim().min(1).max(200),
  }), await req.json());
  if (!checkoutSignatureOk(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) throw new UserError("We couldn't verify this payment.", 400);
  const order = await getOrderByRazorpayId(b.razorpay_order_id);
  if (!order) throw new UserError("Order not found.", 404);
  let p = await fetchPayment(b.razorpay_payment_id);
  if (p.order_id !== b.razorpay_order_id || p.currency !== "INR") throw new UserError("This payment belongs to a different order.", 400);
  if (p.amount !== order.total && p.id !== order.razorpayPaymentId) {
    await recordPaymentMismatch(order.id, p.id, p.amount, p.status === "authorized");
    throw new UserError("The amount paid doesn't match this order. Contact us and we'll sort it out.", 409);
  }
  if (p.status === "authorized") p = await capturePayment(p.id, order.total);
  if (p.status !== "captured") throw new UserError("The payment hasn't gone through yet. If money left your account, this page will update on its own.", 402);
  const o = await markPaid(p.order_id, p.id, p.amount);
  return { number: o.number, status: o.paymentStatus };
});
