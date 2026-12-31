import { STORE } from "./config";

export type CouponRow = { code: string; percent: number; minOrder: number; maxDiscount: number | null; expiresAt: Date | null; usageLimit: number | null; used: number; active: boolean };
export type Totals = { subtotal: number; discount: number; shipping: number; total: number };

/** Returns a message the shopper can act on, or null when the coupon can be used. */
export function couponProblem(c: CouponRow | undefined, subtotal: number, now = new Date()): string | null {
  if (!c || !c.active) return "That code isn't valid. Check the spelling and try again.";
  if (c.expiresAt && c.expiresAt < now) return "That code has expired.";
  if (c.usageLimit != null && c.used >= c.usageLimit) return "That code has been fully used.";
  if (subtotal < c.minOrder) return `Add ₹${((c.minOrder - subtotal) / 100).toLocaleString("en-IN")} more to use this code.`;
  return null;
}

export function totals(lines: { price: number; qty: number }[], coupon?: CouponRow | null): Totals {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  let discount = coupon ? Math.round((subtotal * coupon.percent) / 10000) * 100 : 0; // whole rupees
  if (coupon?.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.max(0, Math.min(discount, subtotal));
  const after = subtotal - discount;
  const shipping = subtotal === 0 || after >= STORE.freeShippingFrom ? 0 : STORE.shippingFee;
  return { subtotal, discount, shipping, total: after + shipping };
}
