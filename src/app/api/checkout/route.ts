import { clientIp, getUser, limited } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { placeOrder, razorpayOrderFor, setStatus } from "@/lib/orders";
import { razorpayReady } from "@/lib/razorpay";
import { checkout, parse } from "@/lib/validate";

export const POST = api(async (req) => {
  const b = parse(checkout, await req.json());
  if (await limited(`checkout:${await clientIp()}`, 20, 3600)) throw new UserError("Too many orders from this connection. Try again in an hour.", 429);
  if (await limited(`checkout-to:${b.phone}`, 10, 3600)) throw new UserError("Too many orders for this mobile number. Try again in an hour.", 429);
  if (b.method === "razorpay" && !razorpayReady()) throw new UserError("Online payment isn't open yet. Contact us and we'll help you order.", 409);
  const user = await getUser();
  const { order, access } = await placeOrder({ lines: b.lines, code: b.code || undefined, customer: b, method: b.method, userId: user?.id ?? null, ref: b.ref, expect: b.expect, whatsapp: b.whatsapp });
  if (order.status !== "pending_payment") return { number: order.number, access };
  try {
    const orderId = await razorpayOrderFor(order);
    return { number: order.number, access, razorpay: { key: process.env.RAZORPAY_KEY_ID, orderId, amount: order.total } };
  } catch (e) {
    console.error(e);
    await setStatus(order.id, "cancelled", "Couldn't reach the payment service.", ["pending_payment"]);
    throw new UserError("We couldn't reach the payment service, so nothing was charged. Try again in a minute.", 502);
  }
});
