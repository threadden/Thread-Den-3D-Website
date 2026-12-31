import { z } from "zod";
import { getDb, schema } from "@/db";
import { clientIp, getUser, limited } from "@/lib/auth";
import { PROBLEMS, STORE } from "@/lib/config";
import { safeEqual, sha256 } from "@/lib/crypto";
import { later, sendMail, statusEmail, tellShop } from "@/lib/email";
import { api, UserError } from "@/lib/http";
import { getOrder, razorpayOrderFor, releaseExpired, setStatus } from "@/lib/orders";
import { razorpayReady } from "@/lib/razorpay";
import { parse } from "@/lib/validate";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("track"), number: z.string().trim().max(20), email: z.string().trim().max(200) }),
  z.object({ action: z.literal("pay"), number: z.string().max(20), key: z.string().max(100).optional() }),
  z.object({ action: z.literal("cancel"), number: z.string().max(20), key: z.string().max(100).optional(), reason: z.string().trim().min(3, "Tell us why, in a few words.").max(500) }),
  z.object({ action: z.literal("problem"), number: z.string().max(20), key: z.string().max(100).optional(), problem: z.enum(PROBLEMS.map((p) => p.id) as [string, ...string[]], { error: "Choose what is wrong." }), reason: z.string().trim().min(3, "Describe the problem, in a few words.").max(500) }),
]);

export const POST = api(async (req) => {
  const b = parse(body, await req.json());
  if (await limited(`orders:${await clientIp()}`, 40, 900)) throw new UserError("Too many tries. Wait a few minutes.", 429);
  await releaseExpired();
  const o = await getOrder(b.number);
  if (b.action === "track") {
    if (await limited(`track:${b.number.toUpperCase()}`, 20, 900)) throw new UserError("Too many tries for this order. Wait a few minutes.", 429);
    if (!o || !safeEqual(o.email.toLowerCase(), b.email.toLowerCase())) throw new UserError("No order matches that number and email.", 404);
    return { number: o.number, status: o.status, carrier: o.carrier, trackingNumber: o.trackingNumber, events: o.events.map((e) => ({ status: e.status, note: e.note, at: e.createdAt })) };
  }
  const u = await getUser();
  const allowed = o && ((u && o.userId === u.id) || (b.key && safeEqual(sha256(b.key), o.accessHash)));
  if (!allowed) throw new UserError("Order not found.", 404);
  const db = await getDb();
  if (b.action === "pay") {
    if (o.status !== "pending_payment") throw new UserError("This order can no longer be paid. Place it again from your bag.", 409);
    if (!razorpayReady()) throw new UserError("Online payment isn't switched on.");
    return { razorpay: { key: process.env.RAZORPAY_KEY_ID, orderId: await razorpayOrderFor(o), amount: o.total } };
  }
  if (b.action === "cancel") {
    const done = await setStatus(o.id, "cancelled", `Cancelled by customer: ${b.reason}`, ["pending_payment", "confirmed"]);
    if (done) { await db.insert(schema.serviceRequests).values({ orderId: o.id, type: "cancel", reason: b.reason, status: "approved", resolvedAt: new Date() }); later(() => statusEmail(done)); return { message: "Your order is cancelled." }; }
    if (o.status !== "packed") throw new UserError("This order is already on its way, so it can't be cancelled.", 409);
    if (o.requests.some((r) => r.type === "cancel" && r.status === "open")) throw new UserError("You've already asked to cancel. We'll reply by email.", 409);
    await db.insert(schema.serviceRequests).values({ orderId: o.id, type: "cancel", reason: b.reason });
    tellShop(`Cancellation request for ${o.number}`, b.reason, `/admin/orders/${o.number}`);
    return { message: "Your order is already packed, so we've sent the request to our team. We'll email you." };
  }
  // Faulty, wrong or not as described: always open for a delivered order. The database calls these "return", the shop does not offer returns.
  if (o.status !== "delivered") throw new UserError("You can report a problem here once the order is delivered. Until then, contact us.", 409);
  if (o.requests.some((r) => r.type === "return" && r.status === "open")) throw new UserError("We already have your report and will reply by email.", 409);
  const reason = `${PROBLEMS.find((p) => p.id === b.problem)!.name}. ${b.reason}`;
  await db.insert(schema.serviceRequests).values({ orderId: o.id, type: "return", reason });
  tellShop(`Problem with ${o.number}`, reason, `/admin/orders/${o.number}`);
  later(() => sendMail({ to: o.email, subject: `We have your report about order ${o.number}`, text: `Hi ${o.name.split(" ")[0]},\n\nThank you for telling us, and sorry about this. You wrote:\n\n${reason}\n\nPlease reply to this email with a photo or two of the piece and its label, if you can. It helps us sort this out faster. Keep the piece as it is until you hear from us.` }));
  return { message: `We have your report and will reply to ${o.email}. If you can, send photos to ${STORE.email}.` };
});
