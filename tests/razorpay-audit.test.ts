/** Comprehensive isolated end-to-end Razorpay payment & checkout security audit (PGlite + local mock Razorpay). */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { mapEnv, mapServer } from "./map-stand-in";
import { checkoutSignatureOk, webhookSignatureOk } from "../src/lib/razorpay";

const PORT = 3991, U = `http://localhost:${PORT}`, SECRET = "audit_rzp_secret", HOOK = "audit_hook_secret";
const dir = path.join(mkdtempSync(path.join(tmpdir(), "td-rzp-audit-")), "pg");

type Pay = { id: string; order_id: string; status: string; amount: number; currency: string; amount_refunded?: number };
const pays = new Map<string, Pay>();
let rzpDown = false, rzpOrdersMade = 0, captureCalls: { id: string; amount: number }[] = [];
let app: ChildProcess | undefined, rzp: Server, map: Server, seq = 0;

async function stop() {
  if (!app) return;
  const gone = new Promise((r) => app!.once("exit", r));
  app.kill();
  await gone;
  app = undefined;
}
async function start(env: Record<string, string> = {}) {
  await stop();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    env: {
      ...process.env,
      DATABASE_URL: "",
      DIRECT_URL: "",
      SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      SUPABASE_BUCKET: "",
      SUPABASE_PRIVATE_BUCKET: "",
      PGLITE_DIR: dir,
      NEXT_PUBLIC_SITE_URL: U,
      SMTP_HOST: "",
      RAZORPAY_API_BASE: "http://localhost:3992",
      RAZORPAY_KEY_ID: "rzp_test_audit",
      RAZORPAY_KEY_SECRET: SECRET,
      RAZORPAY_WEBHOOK_SECRET: HOOK,
      ...mapEnv(3993),
      ...env,
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(U + "/api/search")).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("audit server did not start");
}
async function withDb<T>(fn: (d: PGlite) => Promise<T>): Promise<T> {
  await stop();
  const d = new PGlite(dir);
  try { return await fn(d); } finally { await d.close(); }
}

const sign = (s: string, k = SECRET) => createHmac("sha256", k).update(s).digest("hex");
const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  const ip = `10.77.${Math.floor(seq / 200) % 200}.${(++seq % 250) + 1}`;
  const r = await fetch(U + p, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await r.text();
  let json: Record<string, unknown> | null = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, body: (json ?? {}) as Record<string, any>, text };
};
const hook = (payload: unknown, eventId?: string, sig?: string) => {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  return post("/api/webhooks/razorpay", raw, {
    "x-razorpay-signature": sig ?? sign(raw, HOOK),
    ...(eventId ? { "x-razorpay-event-id": eventId } : {}),
  });
};
const verify = (oid: string, pid: string, sig?: string) =>
  post("/api/payments/verify", {
    razorpay_order_id: oid,
    razorpay_payment_id: pid,
    razorpay_signature: sig ?? sign(`${oid}|${pid}`, SECRET),
  });

const addr = { line1: "300 km Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" };
let variantId = "", productId = "", zeroVariantId = "";

const checkout = (extra: Record<string, unknown> = {}) =>
  post("/api/checkout", {
    name: "Audit Buyer",
    email: "buyer@example.com",
    phone: String(9400000000 + (++seq % 10000)),
    address: addr,
    method: "razorpay",
    lines: [{ variantId, qty: 1 }],
    ...extra,
  });

before(async () => {
  map = mapServer(3993);
  rzp = createServer((q, r) => {
    let b = ""; q.on("data", (d) => (b += d));
    q.on("end", () => {
      r.setHeader("Content-Type", "application/json");
      if (rzpDown) { r.statusCode = 503; return r.end(JSON.stringify({ error: { description: "Simulated outage" } })); }
      if (q.method === "POST" && q.url === "/orders") {
        const parsed = JSON.parse(b);
        return r.end(JSON.stringify({ id: `order_audit_${++rzpOrdersMade}`, amount: parsed.amount, currency: parsed.currency }));
      }
      const om = q.url!.match(/^\/orders\/([^/]+)\/payments$/);
      if (om) return r.end(JSON.stringify({ items: [...pays.values()].filter((p) => p.order_id === om[1]) }));
      const cm = q.url!.match(/^\/payments\/([^/]+)\/capture$/);
      if (cm) {
        const p = pays.get(cm[1]);
        if (!p) { r.statusCode = 404; return r.end("{}"); }
        const body = JSON.parse(b);
        captureCalls.push({ id: p.id, amount: body.amount });
        p.status = "captured";
        return r.end(JSON.stringify(p));
      }
      const p = pays.get(q.url!.split("/")[2]);
      if (!p) { r.statusCode = 404; return r.end("{}"); }
      return r.end(JSON.stringify(p));
    });
  }).listen(3992);

  await start();
  const h = (await (await fetch(`${U}/product/heavyweight-blank-tee`)).text()).replace(/\\"/g, '"');
  const vars = JSON.parse(h.match(/"variants":(\[\{.*?\}\])/)![1]) as { id: string; stock: number }[];
  variantId = vars.sort((a, b) => b.stock - a.stock)[0].id;

  await withDb(async (d) => {
    const vRes = await d.query<{ product_id: string }>("select product_id from variants where id = $1", [variantId]);
    productId = vRes.rows[0].product_id;
    await d.query("update variants set stock = 50 where id = $1", [variantId]);
    await d.query("insert into coupons (code, percent, min_order, max_discount, usage_limit, used, active) values ('AUDIT10', 10, 50000, 15000, 1, 0, true) on conflict (code) do update set usage_limit = 1, used = 0, active = true");
    // Create a corrupted zero-price active product to verify server checkout rejects price <= 0.
    const cp = await d.query<{ id: string }>(
      "insert into products (slug, name, category, kind, price, status) values ('zero-price-test', 'Zero Price Test', 'tees', 'tee', 0, 'active') returning id",
    );
    const cc = await d.query<{ id: string }>(
      "insert into product_colors (product_id, name, hex, is_default) values ($1, 'Black', '#000000', true) returning id",
      [cp.rows[0].id],
    );
    const cv = await d.query<{ id: string }>(
      "insert into variants (product_id, color_id, size, sku, stock, active) values ($1, $2, 'M', 'ZERO-M', 10, true) returning id",
      [cp.rows[0].id, cc.rows[0].id],
    );
    zeroVariantId = cv.rows[0].id;
  });
  await start();
});

after(async () => {
  await stop();
  rzp?.close();
  map?.close();
});

test("1. Signature helpers fail closed when secrets are unset", () => {
  const prevK = process.env.RAZORPAY_KEY_SECRET;
  const prevW = process.env.RAZORPAY_WEBHOOK_SECRET;
  try {
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    assert.equal(checkoutSignatureOk("ord_1", "pay_1", "abc"), false);
    assert.equal(webhookSignatureOk("{}", "abc"), false);
  } finally {
    if (prevK !== undefined) process.env.RAZORPAY_KEY_SECRET = prevK;
    if (prevW !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = prevW;
  }
});

test("2. Price manipulation, zero-price, duplicate variant bypass, and invalid payment amounts are blocked", async () => {
  // Cart quote ignores client-injected price/total
  const q = await post("/api/cart", { lines: [{ variantId, qty: 2, price: 100 }], code: "AUDIT10" });
  assert.equal(q.status, 200);
  assert.ok(q.body.subtotal > 100000, "subtotal must come from DB price");
  assert.ok(q.body.discount > 0 && q.body.discount <= 15000);
  assert.equal(q.body.total, q.body.subtotal - q.body.discount + q.body.shipping);

  // Checkout ignores client-supplied fake price/total/discount
  const manipulated = await checkout({ lines: [{ variantId, qty: 2 }], price: 100, total: 100, discount: 999999 });
  assert.equal(manipulated.status, 200);
  assert.equal(manipulated.body.razorpay.amount, q.body.subtotal + (q.body.subtotal >= 149900 ? 0 : 7900));

  // Wrong expected total returns 409
  const badExpect = await checkout({ expect: 100 });
  assert.equal(badExpect.status, 409);

  // Negative/zero/oversized quantities rejected
  assert.equal((await checkout({ lines: [{ variantId, qty: 0 }] })).status, 400);
  assert.equal((await checkout({ lines: [{ variantId, qty: -1 }] })).status, 400);
  assert.equal((await checkout({ lines: [{ variantId, qty: 11 }] })).status, 400);

  // Duplicate variantId lines merged server-side cannot bypass maxQty (10)
  const dupBypass = await checkout({ lines: [{ variantId, qty: 6 }, { variantId, qty: 6 }] });
  assert.equal(dupBypass.status, 400);

  // Zero-price DB product rejected at checkout
  const zeroRes = await checkout({ lines: [{ variantId: zeroVariantId, qty: 1 }] });
  assert.equal(zeroRes.status, 409);
});

test("3. Razorpay order creation outage rolls back DB order, releases stock & coupon, and allows retry with same ref", async () => {
  const beforeData = await withDb(async (d) => {
    const s = (await d.query<{ stock: number }>("select stock from variants where id = $1", [variantId])).rows[0].stock;
    const c = (await d.query<{ used: number }>("select used from coupons where code = 'AUDIT10'")).rows[0].used;
    return { s, c };
  });
  await start();

  const ref = randomUUID();
  rzpDown = true;
  const fail = await checkout({ ref, code: "AUDIT10" });
  rzpDown = false;
  assert.equal(fail.status, 502);

  const afterFail = await withDb(async (d) => {
    const s = (await d.query<{ stock: number }>("select stock from variants where id = $1", [variantId])).rows[0].stock;
    const c = (await d.query<{ used: number }>("select used from coupons where code = 'AUDIT10'")).rows[0].used;
    const o = (await d.query<{ status: string; stock_released: boolean }>("select status, stock_released from orders where number = $1", [fail.body.number || ""])).rows;
    return { s, c, o };
  });
  assert.equal(afterFail.s, beforeData.s, "stock must be restored after Razorpay outage");
  assert.equal(afterFail.c, beforeData.c, "coupon usage must be restored after Razorpay outage");

  // Retry with the same clientRef must succeed now that Razorpay is back up
  await start();
  const retry = await checkout({ ref, code: "AUDIT10" });
  assert.equal(retry.status, 200);
  assert.ok(retry.body.razorpay?.orderId);
});

test("4. Authorized wrong-amount payment is NOT captured, flags order, and non-existent order returns 404", async () => {
  captureCalls = [];
  // Valid signature for an order that does not exist in our DB
  const missing = await verify("order_nonexistent", "pay_ghost");
  assert.equal(missing.status, 404);

  // Empty signature/fields rejected with 400
  assert.equal((await verify("", "pay_1", "")).status, 400);

  // Real order with mismatched authorized payment
  const o = (await checkout()).body;
  const oid = o.razorpay.orderId, total = o.razorpay.amount;
  pays.set("pay_wrong_auth", { id: "pay_wrong_auth", order_id: oid, status: "authorized", amount: total - 5000, currency: "INR" });
  const badVerify = await verify(oid, "pay_wrong_auth");
  assert.equal(badVerify.status, 409);
  assert.equal(captureCalls.length, 0, "mismatched authorized payment must NEVER be captured");
  assert.equal(pays.get("pay_wrong_auth")!.status, "authorized");

  // Non-INR payment rejected before capture
  pays.set("pay_usd_auth", { id: "pay_usd_auth", order_id: oid, status: "authorized", amount: total, currency: "USD" });
  assert.equal((await verify(oid, "pay_usd_auth")).status, 400);
  assert.equal(captureCalls.length, 0, "non-INR payment must NEVER be captured");

  // Matching authorized payment IS captured with exact order.total
  pays.set("pay_ok_auth", { id: "pay_ok_auth", order_id: oid, status: "authorized", amount: total, currency: "INR" });
  const okVerify = await verify(oid, "pay_ok_auth");
  assert.equal(okVerify.status, 200);
  assert.equal(okVerify.body.status, "paid");
  assert.deepEqual(captureCalls, [{ id: "pay_ok_auth", amount: total }]);

  // Verify mismatch alert was recorded cleanly
  const alert = await withDb(async (d) =>
    (await d.query<{ alert: string | null }>("select alert from orders where number = $1", [o.number])).rows[0].alert,
  );
  assert.match(alert ?? "", /pay_wrong_auth/);
  assert.match(alert ?? "", /NOT captured/);
  await start();
});

test("5. Malformed webhook does NOT permanently burn event ID; valid retry with same event ID succeeds", async () => {
  const o = (await checkout()).body;
  const oid = o.razorpay.orderId, total = o.razorpay.amount;
  const reusedEventId = `evt_retry_after_400_${randomUUID()}`;

  // First send malformed payload with event ID -> 400
  const bad = await hook({ event: "payment.captured", payload: { payment: { entity: { bad: true } } } }, reusedEventId);
  assert.equal(bad.status, 400);

  // Now send valid payload with the SAME event ID -> must be processed, NOT skipped as repeat!
  const payId = "pay_after_bad_400";
  pays.set(payId, { id: payId, order_id: oid, status: "captured", amount: total, currency: "INR" });
  const good = await hook({ event: "payment.captured", payload: { payment: { entity: pays.get(payId) } } }, reusedEventId);
  assert.equal(good.status, 200);
  assert.notEqual(good.body.repeat, true);

  // Exact replay now returns repeat: true
  const replay = await hook({ event: "payment.captured", payload: { payment: { entity: pays.get(payId) } } }, reusedEventId);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.repeat, true);

  // Confirm DB order is paid
  const row = await withDb(async (d) =>
    (await d.query<{ status: string; payment_status: string }>("select status, payment_status from orders where number = $1", [o.number])).rows[0],
  );
  assert.equal(row.status, "confirmed");
  assert.equal(row.payment_status, "paid");
  await start();
});

test("6. Concurrent verify + payment.captured + order.paid webhooks confirm order and issue invoice exactly once", async () => {
  const o = (await checkout()).body;
  const oid = o.razorpay.orderId, total = o.razorpay.amount;
  const payId = "pay_race_once";
  pays.set(payId, { id: payId, order_id: oid, status: "captured", amount: total, currency: "INR" });

  const results = await Promise.all([
    verify(oid, payId),
    hook({ event: "payment.captured", payload: { payment: { entity: pays.get(payId) } } }, `evt_r_cap_${randomUUID()}`),
    hook({ event: "order.paid", payload: { payment: { entity: pays.get(payId) } } }, `evt_r_ord_${randomUUID()}`),
  ]);
  assert.ok(results.every((r) => r.status === 200));

  const check = await withDb(async (d) => {
    const ord = (await d.query<{ id: string; status: string; payment_status: string; razorpay_payment_id: string }>("select id, status, payment_status, razorpay_payment_id from orders where number = $1", [o.number])).rows[0];
    const events = (await d.query<{ c: string }>("select count(*)::text as c from order_events where order_id = $1 and note = 'Payment received.'", [ord.id])).rows[0].c;
    const invs = (await d.query<{ c: string }>("select count(*)::text as c from invoices where order_id = $1", [ord.id])).rows[0].c;
    return { ord, events: Number(events), invs: Number(invs) };
  });
  assert.equal(check.ord.status, "confirmed");
  assert.equal(check.ord.payment_status, "paid");
  assert.equal(check.ord.razorpay_payment_id, payId);
  assert.equal(check.events, 1, "must record exactly one Payment received event");
  assert.equal(check.invs, 1, "must issue exactly one invoice");
  await start();
});

test("7. Multiple extra payments preserve all alerts; refunding one clears only its own alert line", async () => {
  const o = (await checkout()).body;
  const oid = o.razorpay.orderId, total = o.razorpay.amount;
  const pPrimary = { id: "pay_multi_0", order_id: oid, status: "captured", amount: total, currency: "INR" };
  pays.set(pPrimary.id, pPrimary);
  assert.equal((await verify(oid, pPrimary.id)).status, 200);

  // Two extra payments arrive
  for (const eid of ["pay_extra_a", "pay_extra_b"]) {
    const res = await hook({ event: "payment.captured", payload: { payment: { entity: { id: eid, order_id: oid, status: "captured", amount: total, currency: "INR" } } } }, `evt_${eid}`);
    assert.equal(res.status, 200);
  }
  // Replay pay_extra_a with a new event ID -> must NOT duplicate alert/event
  await hook({ event: "payment.captured", payload: { payment: { entity: { id: "pay_extra_a", order_id: oid, status: "captured", amount: total, currency: "INR" } } } }, `evt_pay_extra_a_dup`);

  let snap = await withDb(async (d) => {
    const row = (await d.query<{ id: string; alert: string | null }>("select id, alert from orders where number = $1", [o.number])).rows[0];
    const evs = (await d.query<{ c: string }>("select count(*)::text as c from order_events where order_id = $1 and note like '%extra payment%'", [row.id])).rows[0].c;
    return { alert: row.alert ?? "", evs: Number(evs) };
  });
  assert.match(snap.alert, /pay_extra_a/);
  assert.match(snap.alert, /pay_extra_b/);
  assert.equal(snap.evs, 2, "must log 2 extra-payment events, not 3 on replay");
  await start();

  // Refund ONLY pay_extra_a -> pay_extra_b MUST remain in orders.alert
  await hook({
    event: "refund.processed",
    payload: { refund: { entity: { id: "rfnd_extra_a", payment_id: "pay_extra_a", amount: total, currency: "INR", status: "processed" } } },
  }, "evt_rfnd_extra_a");

  snap = await withDb(async (d) => {
    const row = (await d.query<{ alert: string | null }>("select alert from orders where number = $1", [o.number])).rows[0];
    return { alert: row.alert ?? "", evs: 0 };
  });
  assert.doesNotMatch(snap.alert, /pay_extra_a/);
  assert.match(snap.alert, /pay_extra_b/, "second unrefunded extra payment alert must NOT be wiped");
  await start();

  // Refund pay_extra_b -> alert clears to null
  await hook({
    event: "refund.processed",
    payload: { refund: { entity: { id: "rfnd_extra_b", payment_id: "pay_extra_b", amount: total, currency: "INR", status: "processed" } } },
  }, "evt_rfnd_extra_b");

  const finalAlert = await withDb(async (d) =>
    (await d.query<{ alert: string | null }>("select alert from orders where number = $1", [o.number])).rows[0].alert,
  );
  assert.equal(finalAlert, null);
  await start();
});

test("8. Customer cancel vs payment race & order status transitions + auth isolation", async () => {
  const o = (await checkout()).body;
  const oid = o.razorpay.orderId, total = o.razorpay.amount;
  const payId = "pay_cancel_race";
  pays.set(payId, { id: payId, order_id: oid, status: "captured", amount: total, currency: "INR" });

  // Wrong guest key and missing key must return 404
  assert.equal((await post("/api/orders", { action: "cancel", number: o.number, key: "wrong", reason: "Changed mind" })).status, 404);
  assert.equal((await post("/api/orders", { action: "track", number: o.number, email: "other@example.com" })).status, 404);
  // Correct track email returns status without exposing phone/address/accessHash
  const tracked = await post("/api/orders", { action: "track", number: o.number, email: "buyer@example.com" });
  assert.equal(tracked.status, 200);
  assert.equal(tracked.body.phone, undefined);
  assert.equal(tracked.body.address, undefined);

  // Race customer cancel with payment.captured webhook
  await Promise.all([
    post("/api/orders", { action: "cancel", number: o.number, key: o.access, reason: "Ordered by mistake" }),
    hook({ event: "payment.captured", payload: { payment: { entity: pays.get(payId) } } }, `evt_cr_${randomUUID()}`),
  ]);

  const row = await withDb(async (d) =>
    (await d.query<{ status: string; payment_status: string; stock_released: boolean }>("select status, payment_status, stock_released from orders where number = $1", [o.number])).rows[0],
  );
  assert.equal(row.status, "cancelled");
  assert.equal(row.payment_status, "refund_due");
  assert.equal(row.stock_released, true);

  // Verify shipped orders cannot be self-cancelled (409)
  await withDb(async (d) => {
    await d.query("update orders set status = 'shipped', payment_status = 'paid' where number = $1", [o.number]);
  });
  await start();
  assert.equal((await post("/api/orders", { action: "cancel", number: o.number, key: o.access, reason: "Too late" })).status, 409);

  // Last-item atomic stock race: two simultaneous buyers for stock=1 -> exactly 1 succeeds (200), 1 gets 409
  await withDb(async (d) => { await d.query("update variants set stock = 1 where id = $1", [variantId]); });
  await start();
  const [b1, b2] = await Promise.all([checkout(), checkout()]);
  assert.deepEqual([b1.status, b2.status].sort(), [200, 409]);

  // Verify stock is strictly 0 (never negative) and productId reference intact
  const finalStock = await withDb(async (d) =>
    (await d.query<{ stock: number }>("select stock from variants where id = $1", [variantId])).rows[0].stock,
  );
  assert.equal(finalStock, 0);
  assert.ok(productId);
  await start();
});

test("9. Webhook signature rejects missing, forged, and tampered bodies", async () => {
  const payload = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_x", order_id: "ord_x", status: "captured", amount: 1000, currency: "INR" } } } });
  const sig = sign(payload, HOOK);
  const tampered = payload.replace("1000", "100");
  assert.equal((await post("/api/webhooks/razorpay", payload)).status, 401);
  assert.equal((await post("/api/webhooks/razorpay", payload, { "x-razorpay-signature": "bad" })).status, 401);
  assert.equal((await post("/api/webhooks/razorpay", tampered, { "x-razorpay-signature": sig })).status, 401);
});

test("10. Payment, order, invoice, refund, and event tables stay strictly consistent", async () => {
  const stats = await withDb(async (d) => {
    const retryEvents = (await d.query<{ id: string }>("select id from payment_events where id like 'evt_retry_after_400_%'")).rows;
    const paidWithoutPaymentId = (await d.query<{ c: string }>("select count(*)::text as c from orders where payment_status = 'paid' and payment_method = 'razorpay' and razorpay_payment_id is null")).rows[0].c;
    const badTotals = (await d.query<{ c: string }>("select count(*)::text as c from orders where total <> subtotal - discount + shipping or total < 0")).rows[0].c;
    const overRefunded = (await d.query<{ c: string }>("select count(*)::text as c from orders where refunded > total or refunded < 0")).rows[0].c;
    const badStock = (await d.query<{ c: string }>("select count(*)::text as c from variants where stock < 0")).rows[0].c;
    const extraRefunds = (await d.query<{ c: string }>("select count(*)::text as c from order_refunds where id in ('rfnd_extra_a', 'rfnd_extra_b') and status = 'processed'")).rows[0].c;
    const paidNoInvoice = (await d.query<{ c: string }>("select count(*)::text as c from orders o where o.status = 'confirmed' and o.payment_status = 'paid' and not exists (select 1 from invoices i where i.order_id = o.id)")).rows[0].c;
    return {
      retryEvents: retryEvents.length,
      paidWithoutPaymentId: Number(paidWithoutPaymentId),
      badTotals: Number(badTotals),
      overRefunded: Number(overRefunded),
      badStock: Number(badStock),
      extraRefunds: Number(extraRefunds),
      paidNoInvoice: Number(paidNoInvoice),
    };
  });
  assert.equal(stats.retryEvents, 1);
  assert.equal(stats.paidWithoutPaymentId, 0);
  assert.equal(stats.badTotals, 0);
  assert.equal(stats.overRefunded, 0);
  assert.equal(stats.badStock, 0);
  assert.equal(stats.extraRefunds, 2);
  assert.equal(stats.paidNoInvoice, 0);
});
