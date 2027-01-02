import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import type { Address, OrderStatus, PaymentStatus } from "@/db/schema";
import { codReach } from "./cod";
import { STORE, rupees, optionText } from "./config";
import { orderNumber, sha256, token } from "./crypto";
import { later, orderEmail, sendMail, tellShop } from "./email";
import { UserError } from "./http";
import { issueSafely, sendLater } from "./invoices";
import { couponProblem, totals } from "./pricing";
import { waReady } from "./whatsapp";
import { capturePayment, createRazorpayOrder, orderPayments, razorpayReady } from "./razorpay";

const { variants, products, productColors, coupons, orders, orderItems, orderEvents, orderRefunds } = schema;
export type LineIn = { variantId: string; qty: number };

/** Prices always come from the database, never from the browser. */
export async function loadLines(db: Db, lines: LineIn[]) {
  if (!lines.length) return [];
  const rows = await db.select({ variantId: variants.id, stock: variants.stock, size: variants.size, productId: products.id, slug: products.slug, name: products.name, price: products.price, compareAt: products.compareAt, status: products.status, color: productColors.name, hex: productColors.hex, image: productColors.imageFront })
    .from(variants).innerJoin(products, eq(products.id, variants.productId)).innerJoin(productColors, eq(productColors.id, variants.colorId)).where(and(eq(variants.active, true), inArray(variants.id, lines.map((l) => l.variantId))));
  return lines.flatMap((l) => { const r = rows.find((x) => x.variantId === l.variantId && x.status === "active"); return r ? [{ ...r, qty: l.qty }] : []; });
}
export async function quote(lines: LineIn[], code?: string) {
  const db = await getDb();
  const items = await loadLines(db, lines);
  const sub = totals(items).subtotal;
  let coupon = null, couponError: string | null = null;
  if (code) {
    const [c] = await db.select().from(coupons).where(eq(coupons.code, code.trim().toUpperCase()));
    couponError = couponProblem(c, sub);
    if (!couponError) coupon = c;
  }
  return { items, ...totals(items, coupon), coupon: coupon?.code ?? null, couponPercent: coupon?.percent ?? null, couponError };
}

export type Customer = { name: string; email: string; phone: string; address: Address };
class Again extends Error {}
/** `ref` is made once per checkout in the browser. Sending the same one again returns the same order instead of a second one. */
export async function placeOrder(input: { lines: LineIn[]; code?: string; customer: Customer; method: "razorpay" | "cod"; userId: string | null; ref?: string; expect?: number; whatsapp?: boolean }) {
  await releaseExpired();
  const db = await getDb();
  const access = input.ref ? sha256("order-access:" + input.ref) : token();
  const same = async () => {
    if (!input.ref) return null;
    const [o] = await db.select().from(orders).where(eq(orders.clientRef, input.ref));
    if (!o) return null;
    if (o.status === "cancelled") { await db.update(orders).set({ clientRef: null }).where(eq(orders.id, o.id)); return null; }
    if (o.email !== input.customer.email || (o.userId && o.userId !== input.userId)) throw new UserError("Refresh the page and try again.", 409);
    return { order: { ...o, items: await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)) }, access, again: true };
  };
  const had = await same();
  if (had) return had;
  // The last word on cash on delivery: whatever the browser showed or sent, the address is measured here.
  const reach = input.method === "cod" ? await codReach(input.customer.address) : null;
  if (reach && reach.reach !== "near") throw new UserError(reach.says!, 409);
  let order;
  try { order = await db.transaction(async (tx) => {
    const merged = [...input.lines.reduce((m, l) => m.set(l.variantId, (m.get(l.variantId) ?? 0) + l.qty), new Map<string, number>())].map(([variantId, qty]) => ({ variantId, qty })).sort((a, b) => a.variantId.localeCompare(b.variantId));
    const items = await loadLines(tx as unknown as Db, merged);
    if (merged.some((l) => l.qty > STORE.maxQty)) throw new UserError(`You can order up to ${STORE.maxQty} of one size.`);
    if (items.length !== merged.length) throw new UserError("Something in your bag is no longer available. Review your bag and try again.", 409);
    if (items.some((i) => !Number.isInteger(i.price) || i.price <= 0)) throw new UserError("Something in your bag can't be priced right now. Contact us and we'll help you order.", 409);
    for (const i of items) {
      // Conditional update: two people can't both buy the last one.
      const ok = await tx.update(variants).set({ stock: sql`${variants.stock} - ${i.qty}` }).where(and(eq(variants.id, i.variantId), sql`${variants.stock} >= ${i.qty}`)).returning({ id: variants.id });
      if (!ok.length) throw new UserError(i.stock ? `Only ${i.stock} left of ${i.name}, ${optionText(i.color, i.size)}. Lower the quantity to continue.` : `${i.name}, ${optionText(i.color, i.size)} just sold out. Remove it to continue.`, 409);
    }
    let coupon = null;
    if (input.code) {
      const [c] = await tx.select().from(coupons).where(eq(coupons.code, input.code.trim().toUpperCase()));
      const problem = couponProblem(c, totals(items).subtotal);
      if (problem) throw new UserError(problem);
      const used = await tx.update(coupons).set({ used: sql`${coupons.used} + 1` }).where(and(eq(coupons.code, c.code), sql`(${coupons.usageLimit} is null or ${coupons.used} < ${coupons.usageLimit})`)).returning({ code: coupons.code });
      if (!used.length) throw new UserError("That code has been fully used.");
      coupon = c;
    }
    const t = totals(items, coupon);
    if (input.expect !== undefined && input.expect !== t.total) throw new UserError(`The total is now ${rupees(t.total)}, not ${rupees(input.expect)}. Check your order, then place it again.`, 409);
    const cod = input.method === "cod";
    const { customer: c } = input;
    const [o] = await tx.insert(orders).values({ number: orderNumber(), clientRef: input.ref, userId: input.userId, accessHash: sha256(access), whatsappOptIn: input.whatsapp && waReady() ? new Date() : null, name: c.name, email: c.email, phone: c.phone, address: c.address, ...t, couponCode: coupon?.code, paymentMethod: input.method, paymentStatus: cod ? "cod_due" : "pending", status: cod ? "confirmed" : "pending_payment" }).onConflictDoNothing({ target: orders.clientRef }).returning();
    if (!o) throw new Again(); // the same checkout arrived twice at once: undo this copy
    await tx.insert(orderItems).values(items.map((i) => ({ orderId: o.id, productId: i.productId, variantId: i.variantId, slug: i.slug, name: i.name, color: i.color, size: i.size, image: i.image, price: i.price, qty: i.qty })));
    await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note: cod ? `Order placed. Pay in cash on delivery.${reach?.m === undefined ? "" : ` The address is ${(reach.m / 1000).toFixed(1)} km from us.`}` : "Waiting for online payment." });
    const invoice = cod ? await issueSafely(tx as unknown as Db, o) : null; // marked as not paid until the cash is collected
    return { ...o, items, invoice };
  }); } catch (e) {
    const first = e instanceof Again ? await same() : null;
    if (!first) throw e;
    return first;
  }
  const o = order;
  if (input.method === "cod") { if (o.invoice) sendLater(o.invoice); else later(() => orderEmail(o, o.items, access)); newOrder(o, "cash on delivery"); }
  return { order: o, access, again: false };
}

const newOrder = (o: { number: string; name: string; total: number; address: Address }, how: string) => tellShop(`New order ${o.number}, ${rupees(o.total)}`, `${o.name} from ${o.address.city} just ordered. Total ${rupees(o.total)}, ${how}.`, `/admin/orders/${o.number}`);
const containsToken = (text: string | null | undefined, tokenId: string) => {
  if (!text || !tokenId) return false;
  const escaped = tokenId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped}($|[^A-Za-z0-9_])`).test(text);
};
const appendAlertLine = (current: string | null | undefined, line: string) => {
  const existing = (current ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (existing.includes(line)) return existing.join("\n");
  return [...existing, line].join("\n");
};
const removeAlertLinesFor = (current: string | null | undefined, paymentId: string) => {
  const remaining = (current ?? "").split("\n").map((s) => s.trim()).filter((s) => s && !containsToken(s, paymentId));
  return remaining.length ? remaining.join("\n") : null;
};

async function flag(id: string, alert: string, paymentId?: string, eventNote = "Our team is checking an extra payment on this order.") {
  const db = await getDb();
  const out = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
    if (!o) return null;
    if (paymentId && containsToken(o.alert, paymentId)) return null;
    if (!paymentId && (o.alert ?? "").split("\n").some((s) => s.trim() === alert)) return null;
    const nextAlert = appendAlertLine(o.alert, alert);
    const [updated] = await tx.update(orders).set({ alert: nextAlert, updatedAt: new Date() }).where(eq(orders.id, id)).returning();
    await tx.insert(orderEvents).values({ orderId: id, status: updated.status, note: eventNote });
    return updated;
  });
  if (out) tellShop(`Check order ${out.number}`, alert, `/admin/orders/${out.number}`);
}
export async function getOrderByRazorpayId(razorpayOrderId: string) {
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.razorpayOrderId, razorpayOrderId));
  return o ?? null;
}
export async function recordPaymentMismatch(orderId: string, paymentId: string, amount: number, uncaptured = false) {
  const db = await getDb();
  const [o] = await db.select({ total: orders.total }).from(orders).where(eq(orders.id, orderId));
  if (!o) return;
  const note = uncaptured
    ? `An authorized payment of ${rupees(amount)} (${paymentId}) doesn't match the total of ${rupees(o.total)}. It was NOT captured. Cancel or let it expire in Razorpay.`
    : `A payment of ${rupees(amount)} (${paymentId}) doesn't match the total of ${rupees(o.total)}. Refund it in Razorpay, or settle it with the customer.`;
  await flag(orderId, note, paymentId, "Our team is checking a payment amount mismatch on this order.");
}

/** Puts stock (and the coupon use) back exactly once. */
export async function releaseStock(tx: Db, orderId: string) {
  const [o] = await tx.update(orders).set({ stockReleased: true }).where(and(eq(orders.id, orderId), eq(orders.stockReleased, false))).returning({ code: orders.couponCode });
  if (!o) return;
  for (const i of await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)))
    if (i.variantId) await tx.update(variants).set({ stock: sql`${variants.stock} + ${i.qty}` }).where(eq(variants.id, i.variantId));
  if (o.code) await tx.update(coupons).set({ used: sql`greatest(${coupons.used} - 1, 0)` }).where(eq(coupons.code, o.code));
}
export async function releaseExpired() {
  const db = await getDb();
  const old = await db.select({ id: orders.id, rzp: orders.razorpayOrderId, at: orders.createdAt }).from(orders).where(and(eq(orders.status, "pending_payment"), lt(orders.createdAt, new Date(Date.now() - STORE.holdMinutes * 60000))));
  for (const { id, rzp, at } of old) {
    // Never drop an order somebody has paid for because a message got lost: ask Razorpay first. If it can't be reached, wait up to two hours.
    const got = rzp && razorpayReady() ? await arrived(rzp) : "nothing";
    if (got === "paid" || (got === "unknown" && Date.now() - at.getTime() < 72e5)) continue;
    await setStatus(id, "cancelled", "Payment wasn't completed in time.", ["pending_payment"]);
  }
  return old.length;
}
async function arrived(rzp: string): Promise<"paid" | "nothing" | "unknown"> {
  try {
    const o = await getOrderByRazorpayId(rzp);
    if (!o) return "nothing";
    const { items } = await orderPayments(rzp);
    const inr = items.filter((x) => x.currency === "INR" && x.order_id === rzp);
    let p = inr.find((x) => x.status === "captured") ?? inr.find((x) => x.status === "authorized");
    if (!p) return "nothing";
    if (p.status === "authorized") {
      if (p.amount !== o.total) {
        await recordPaymentMismatch(o.id, p.id, p.amount, true);
        return "nothing";
      }
      p = await capturePayment(p.id, o.total);
    }
    if (p.status !== "captured" || p.currency !== "INR") return "nothing";
    return (await markPaid(rzp, p.id, p.amount)).status === "confirmed" ? "paid" : "nothing";
  } catch (e) { if (e instanceof UserError) return "nothing"; console.error(e); return "unknown"; }
}
/** One Razorpay order per shop order, even when two requests arrive together: the first one saved wins. */
export async function razorpayOrderFor(o: { id: string; number: string; total: number; razorpayOrderId: string | null }) {
  if (o.razorpayOrderId) return o.razorpayOrderId;
  const db = await getDb(), made = (await createRazorpayOrder(o.total, o.number)).id;
  const [mine] = await db.update(orders).set({ razorpayOrderId: made }).where(and(eq(orders.id, o.id), isNull(orders.razorpayOrderId))).returning({ id: orders.id });
  if (mine) return made;
  return (await db.select({ r: orders.razorpayOrderId }).from(orders).where(eq(orders.id, o.id)))[0].r!;
}

/** Moves an order and keeps stock, payment state and history in step. Returns null if the order had already moved on. */
export async function setStatus(id: string, status: OrderStatus, note: string, from: OrderStatus[], extra: { carrier?: string; trackingNumber?: string } = {}, restock = true) {
  const db = await getDb();
  const moved = await db.transaction(async (tx) => {
    const [o] = await tx.update(orders).set({ status, updatedAt: new Date(), ...extra }).where(and(eq(orders.id, id), inArray(orders.status, from))).returning();
    if (!o) return null;
    let pay: PaymentStatus = o.paymentStatus;
    if (status === "cancelled" || status === "returned") {
      if (restock) await releaseStock(tx as unknown as Db, id); // a damaged piece never goes back on sale by itself
      pay = pay === "paid" ? "refund_due" : pay === "pending" || pay === "cod_due" ? "failed" : pay;
    }
    if (status === "delivered" && pay === "cod_due") pay = "paid";
    if (pay !== o.paymentStatus) await tx.update(orders).set({ paymentStatus: pay }).where(eq(orders.id, id));
    await tx.insert(orderEvents).values({ orderId: id, status, note });
    const now = { ...o, paymentStatus: pay };
    return { now, invoice: pay === "paid" && o.paymentStatus === "cod_due" ? await issueSafely(tx as unknown as Db, now) : null }; // cash collected: the receipt
  });
  if (moved) sendLater(moved.invoice);
  return moved?.now ?? null;
}

/** Called only after the payment has been checked with Razorpay. Safe to call twice (browser and webhook race). */
export async function markPaid(razorpayOrderId: string, paymentId: string, amount: number) {
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.razorpayOrderId, razorpayOrderId));
  if (!o) throw new UserError("Order not found.", 404);
  if (o.razorpayPaymentId === paymentId || containsToken(o.alert, paymentId)) return o;
  const extra = () => flag(o.id, `A second payment of ${rupees(amount)} (${paymentId}) arrived. Refund it in Razorpay.`, paymentId);
  if (o.razorpayPaymentId) { await extra(); return o; }
  if (amount !== o.total) {
    await recordPaymentMismatch(o.id, paymentId, amount, false);
    throw new UserError("The amount paid doesn't match this order. Contact us and we'll sort it out.", 409);
  }
  // Payment, history and invoice are saved together or not at all. Only the first of several messages about a payment gets through here.
  const [done, invoice] = await db.transaction(async (tx) => {
    const [d] = await tx.update(orders).set({ paymentStatus: "paid", status: "confirmed", razorpayPaymentId: paymentId, updatedAt: new Date() }).where(and(eq(orders.id, o.id), eq(orders.status, "pending_payment"))).returning();
    if (!d) return [null, null] as const;
    await tx.insert(orderEvents).values({ orderId: o.id, status: "confirmed", note: "Payment received." });
    return [d, await issueSafely(tx as unknown as Db, d)] as const;
  });
  if (!done) {
    // Paid after the stock hold ran out: keep the record straight and flag the refund.
    const [late] = await db.update(orders).set({ paymentStatus: "refund_due", razorpayPaymentId: paymentId }).where(and(eq(orders.id, o.id), eq(orders.status, "cancelled"), isNull(orders.razorpayPaymentId))).returning();
    if (late) {
      await db.insert(orderEvents).values({ orderId: o.id, status: "cancelled", note: "Payment arrived after the order had expired. A refund is due." });
      tellShop(`Late payment on ${late.number}`, `A payment of ${rupees(amount)} (${paymentId}) arrived after order ${late.number} expired and was cancelled. Refund it in Razorpay.`, `/admin/orders/${late.number}`);
    }
    if (!late) { const [now] = await db.select().from(orders).where(eq(orders.id, o.id)); if (now.razorpayPaymentId !== paymentId) await extra(); return now; }
    return late;
  }
  if (invoice) sendLater(invoice); // the invoice email is also the order confirmation
  else { const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)); later(() => orderEmail(done, items)); }
  newOrder(done, "paid online");
  return done;
}

export type RefundInput = {
  /** Razorpay refund entity id (rfnd_...) when received via payload.refund.entity. */
  refundId?: string;
  /** Razorpay payment id (pay_...). */
  paymentId: string;
  /** Amount of this single refund in paise (payload.refund.entity.amount). */
  refundAmount?: number;
  /** Cumulative refunded amount in paise (payload.payment.entity.amount_refunded). */
  totalRefunded?: number;
  /** Original payment amount in paise (payload.payment.entity.amount). */
  paidAmount?: number;
  /** Acquirer reference number (ARN/RRN/UTR) if provided. */
  arn?: string | null;
};

/**
 * Records a processed Razorpay refund inside a transaction with row-level locking.
 * Safe against concurrent deliveries, duplicate refund IDs, and duplicate webhook events.
 * Clamps recorded refund amounts strictly to the amount paid and alerts admins on discrepancies.
 */
export async function recordRefund(input: RefundInput) {
  const db = await getDb();
  const single = Number.isInteger(input.refundAmount) && (input.refundAmount ?? 0) > 0 ? input.refundAmount! : 0;
  const cumulative = Number.isInteger(input.totalRefunded) && (input.totalRefunded ?? 0) >= 0 ? input.totalRefunded! : 0;
  if (!single && !cumulative) return { changed: false as const };

  const result = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.razorpayPaymentId, input.paymentId)).for("update");
    if (!o) {
      // Refund may belong to a duplicate/extra payment recorded in orders.alert.
      const candidates = await tx.select().from(orders).where(sql`position(${input.paymentId} in ${orders.alert}) > 0`).for("update");
      const flagged = candidates.find((row) => containsToken(row.alert, input.paymentId));
      if (!flagged) return { changed: false as const, extraAlert: null as string | null, extraOrder: null as string | null };
      if (input.refundId && single > 0) {
        await tx.insert(orderRefunds).values({ id: input.refundId, orderId: flagged.id, paymentId: input.paymentId, amount: single, status: "processed", arn: input.arn ?? null }).onConflictDoNothing({ target: orderRefunds.id });
      }
      const [{ sum }] = await tx.select({ sum: sql<number>`coalesce(sum(${orderRefunds.amount}), 0)::int` }).from(orderRefunds).where(and(eq(orderRefunds.orderId, flagged.id), eq(orderRefunds.paymentId, input.paymentId), eq(orderRefunds.status, "processed")));
      const refundedExtra = Math.max(sum, cumulative);
      const target = input.paidAmount && input.paidAmount > 0 ? input.paidAmount : 0;
      const doneExtra = target > 0 ? refundedExtra >= target : Boolean(input.refundId && single > 0);
      if (doneExtra) {
        await tx.update(orders).set({ alert: removeAlertLinesFor(flagged.alert, input.paymentId), updatedAt: new Date() }).where(eq(orders.id, flagged.id));
        await tx.insert(orderEvents).values({ orderId: flagged.id, status: flagged.status, note: `Extra payment ${input.paymentId} refunded (${rupees(refundedExtra)})${input.refundId ? ` [${input.refundId}]` : ""}.` });
      }
      return { changed: doneExtra, extraAlert: null as string | null, extraOrder: null as string | null };
    }

    let inserted = false;
    if (input.refundId && single > 0) {
      const [row] = await tx.insert(orderRefunds).values({ id: input.refundId, orderId: o.id, paymentId: input.paymentId, amount: single, status: "processed", arn: input.arn ?? null }).onConflictDoNothing({ target: orderRefunds.id }).returning({ id: orderRefunds.id });
      inserted = Boolean(row);
    }
    const [{ sum }] = await tx.select({ sum: sql<number>`coalesce(sum(${orderRefunds.amount}), 0)::int` }).from(orderRefunds).where(and(eq(orderRefunds.orderId, o.id), eq(orderRefunds.paymentId, input.paymentId), eq(orderRefunds.status, "processed")));
    const candidate = Math.max(sum, cumulative);
    const cap = input.paidAmount && input.paidAmount > 0 ? Math.min(o.total, input.paidAmount) : o.total;
    const excess = candidate > cap;
    const next = Math.min(candidate, cap);

    if (excess) {
      const alertText = `Refund webhook reported ${rupees(candidate)} on ${input.paymentId}${input.refundId ? ` (${input.refundId})` : ""}, exceeding the order total of ${rupees(cap)}. Please verify in Razorpay.`;
      const hadAlert = (o.alert ?? "").split("\n").some((s) => s.trim() === alertText);
      await tx.update(orders).set({ alert: appendAlertLine(o.alert, alertText), updatedAt: new Date() }).where(eq(orders.id, o.id));
      if (next <= o.refunded) {
        if (!hadAlert) await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note: `Our team is reviewing a refund discrepancy (${rupees(candidate)} reported vs ${rupees(cap)} paid).` });
        return { changed: false as const, extraAlert: hadAlert ? null : alertText, extraOrder: hadAlert ? null : o.number, mail: null };
      }
      const full = next >= o.total;
      await tx.update(orders).set({ refunded: next, ...(full && { paymentStatus: "refunded" as const }), updatedAt: new Date() }).where(eq(orders.id, o.id));
      await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note: `${rupees(next)} of ${rupees(o.total)} refunded. Our team is reviewing a refund discrepancy.` });
      return { changed: true as const, extraAlert: alertText, extraOrder: o.number, mail: { to: o.email, name: o.name, number: o.number, amount: next - o.refunded, totalRefunded: next, orderTotal: o.total, full, refundId: input.refundId, arn: input.arn } };
    }

    if (next <= o.refunded) return { changed: false as const, extraAlert: null, extraOrder: null, mail: null };
    const full = next >= o.total;
    await tx.update(orders).set({ refunded: next, ...(full && { paymentStatus: "refunded" as const }), updatedAt: new Date() }).where(eq(orders.id, o.id));
    const refTag = inserted && input.refundId ? ` (${input.refundId}${input.arn ? `, ref ${input.arn}` : ""})` : "";
    const note = full
      ? `${rupees(next)} refunded${refTag}.`
      : inserted && single > 0
        ? `${rupees(single)} refunded (${rupees(next)} of ${rupees(o.total)} total)${refTag}.`
        : `${rupees(next)} of ${rupees(o.total)} refunded.`;
    await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note });
    return { changed: true as const, extraAlert: null, extraOrder: null, mail: { to: o.email, name: o.name, number: o.number, amount: next - o.refunded, totalRefunded: next, orderTotal: o.total, full, refundId: inserted ? input.refundId : undefined, arn: inserted ? input.arn : undefined } };
  });

  if (result.extraAlert && result.extraOrder) tellShop(`Check refund on ${result.extraOrder}`, result.extraAlert, `/admin/orders/${result.extraOrder}`);
  if (result.mail && result.mail.amount > 0) {
    const m = result.mail;
    later(() => sendMail({
      to: m.to,
      subject: m.full ? `Refund processed for order ${m.number}` : `Partial refund processed for order ${m.number}`,
      text: `Hi ${m.name.split(" ")[0]},\n\nA refund of ${rupees(m.amount)} has been processed for your order ${m.number}${m.full ? " (full refund)" : ` (${rupees(m.totalRefunded)} of ${rupees(m.orderTotal)} refunded so far)`}.${m.arn ? `\n\nBank reference: ${m.arn}` : m.refundId ? `\n\nRefund reference: ${m.refundId}` : ""}\n\nMoney goes back to the account or card you paid from. Your bank decides how quickly it appears.`,
    }));
  }
  return result;
}

/** Records a failed Razorpay refund so admins are alerted without altering the refunded total. */
export async function recordRefundFailure(input: { refundId: string; paymentId: string; amount: number }) {
  const db = await getDb();
  const alertOrder = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.razorpayPaymentId, input.paymentId)).for("update");
    if (!o) return null;
    const [row] = await tx.insert(orderRefunds).values({ id: input.refundId, orderId: o.id, paymentId: input.paymentId, amount: input.amount, status: "failed" }).onConflictDoNothing({ target: orderRefunds.id }).returning({ id: orderRefunds.id });
    if (!row) return null;
    const msg = `Refund ${input.refundId} of ${rupees(input.amount)} failed in Razorpay. Retry it from your Razorpay dashboard.`;
    await tx.update(orders).set({ alert: appendAlertLine(o.alert, msg), updatedAt: new Date() }).where(eq(orders.id, o.id));
    await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note: `A refund of ${rupees(input.amount)} (${input.refundId}) could not be processed. Our team will retry.` });
    return { number: o.number, msg };
  });
  if (alertOrder) tellShop(`Refund failed on ${alertOrder.number}`, alertOrder.msg, `/admin/orders/${alertOrder.number}`);
}

export async function getOrder(number: string) {
  const db = await getDb();
  const [o] = await db.select().from(orders).where(eq(orders.number, number.toUpperCase()));
  if (!o) return null;
  const [items, events, requests] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, o.id)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, o.id)).orderBy(orderEvents.createdAt),
    db.select().from(schema.serviceRequests).where(eq(schema.serviceRequests.orderId, o.id)).orderBy(schema.serviceRequests.createdAt),
  ]);
  return { ...o, items, events, requests };
}
export type FullOrder = NonNullable<Awaited<ReturnType<typeof getOrder>>>;
