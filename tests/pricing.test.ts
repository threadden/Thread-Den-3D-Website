import assert from "node:assert/strict";
import test from "node:test";
import { couponProblem, totals, type CouponRow } from "../src/lib/pricing";
const c = (x: Partial<CouponRow> = {}): CouponRow => ({ code: "X", percent: 10, minOrder: 0, maxDiscount: null, expiresAt: null, usageLimit: null, used: 0, active: true, ...x });
test("shipping is charged below the free limit and dropped at it", () => {
  assert.deepEqual(totals([{ price: 69900, qty: 2 }]), { subtotal: 139800, discount: 0, shipping: 7900, total: 147700 });
  assert.equal(totals([{ price: 149900, qty: 1 }]).shipping, 0);
  assert.equal(totals([]).total, 0);
});
test("the free shipping limit looks at the price after discount", () => assert.deepEqual(totals([{ price: 149900, qty: 1 }], c()), { subtotal: 149900, discount: 15000, shipping: 7900, total: 142800 }));
test("a discount never passes its cap", () => assert.equal(totals([{ price: 1000000, qty: 1 }], c({ percent: 50, maxDiscount: 50000 })).discount, 50000));
test("coupon rules", () => {
  assert.equal(couponProblem(c(), 100), null);
  assert.match(couponProblem(undefined, 100)!, /isn't valid/);
  assert.match(couponProblem(c({ active: false }), 100)!, /isn't valid/);
  assert.match(couponProblem(c({ expiresAt: new Date(0) }), 100)!, /expired/);
  assert.match(couponProblem(c({ usageLimit: 1, used: 1 }), 100)!, /fully used/);
  assert.match(couponProblem(c({ minOrder: 50000 }), 40000)!, /₹100 more/);
});
