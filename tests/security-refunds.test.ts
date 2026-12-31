/** Automated security, refund webhook (payload.refund.entity), concurrency, upload validation, and S3 storage tests. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { mapEnv, mapServer } from "./map-stand-in";
import { totals, type CouponRow } from "../src/lib/pricing";
import { verifyPassword } from "../src/lib/crypto";
import { checkGlb } from "../src/lib/glb";

const PORT = 3985, U = `http://localhost:${PORT}`, SECRET = "test_rzp_secret", HOOK = "test_hook_secret";
let app: ChildProcess, rzp: Server, map: Server, s3: Server, n = 0, s3Down = false;
const payments = new Map<string, { id: string; order_id: string; status: string; amount: number; currency: string }>();
const s3Store = new Map<string, Buffer>();
const s3Auths: string[] = [];

const sign = (s: string, k = SECRET) => createHmac("sha256", k).update(s).digest("hex");
const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(U + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null), text: r.status >= 400 ? undefined : undefined };
};
const who = { name: "Audit Shopper", email: "audit@example.com", address: { line1: "1 Test Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" } };
let shopper = 0;
async function variants(slug: string): Promise<{ id: string; size: string; stock: number }[]> {
  const h = await (await fetch(`${U}/product/${slug}`)).text();
  const m = h.replace(/\\"/g, '"').match(/"variants":(\[\{.*?\}\])/);
  assert.ok(m, "variants on page");
  return JSON.parse(m[1]);
}
const order = (variantId: string, qty = 1, method = "razorpay", extra = {}) =>
  post("/api/checkout", { ...who, phone: String(9300000000 + ++shopper), method, lines: [{ variantId, qty }], ...extra }, { "X-Forwarded-For": `10.9.0.${shopper % 250}` });
const page = async (o: { number: string; access: string }) => (await fetch(`${U}/order/${o.number}?key=${o.access}`)).text();
const hook = (payload: unknown, eventId?: string, sig?: string) => {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  return post("/api/webhooks/razorpay", raw, {
    "x-razorpay-signature": sig ?? sign(raw, HOOK),
    ...(eventId ? { "x-razorpay-event-id": eventId } : {}),
  });
};

async function makePaidOrder(variantId: string, payId: string) {
  const o = (await order(variantId, 1, "razorpay")).body;
  assert.ok(o.razorpay?.orderId, JSON.stringify(o));
  payments.set(payId, { id: payId, order_id: o.razorpay.orderId, status: "captured", amount: o.razorpay.amount, currency: "INR" });
  const r = await hook({ event: "payment.captured", payload: { payment: { entity: payments.get(payId) } } }, `pay_${randomUUID()}`);
  assert.equal(r.status, 200);
  return { ...o, payId, amount: o.razorpay.amount as number };
}

before(async () => {
  map = mapServer(3986);
  rzp = createServer((q, r) => {
    let b = ""; q.on("data", (d) => (b += d));
    q.on("end", () => {
      r.setHeader("Content-Type", "application/json");
      if (q.method === "POST" && q.url === "/orders") return r.end(JSON.stringify({ id: `order_${++n}`, ...JSON.parse(b) }));
      const p = payments.get(q.url!.split("/")[2]);
      if (!p) { r.statusCode = 404; return r.end("{}"); }
      r.end(JSON.stringify(p));
    });
  }).listen(3987);
  s3 = createServer((q, r) => {
    const chunks: Buffer[] = []; q.on("data", (d) => chunks.push(d));
    q.on("end", () => {
      if (s3Down) { r.statusCode = 500; return r.end("error"); }
      if (q.headers.authorization) s3Auths.push(q.headers.authorization);
      const key = q.url ?? "/";
      if (q.method === "PUT") { s3Store.set(key, Buffer.concat(chunks)); r.statusCode = 200; return r.end(); }
      if (q.method === "GET") { const b = s3Store.get(key); if (!b) { r.statusCode = 404; return r.end(); } r.statusCode = 200; return r.end(b); }
      r.statusCode = 405; r.end();
    });
  }).listen(3988);

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    env: {
      ...process.env,
      DATABASE_URL: "",
      PGLITE_DIR: path.join(mkdtempSync(path.join(tmpdir(), "td-sec-")), "pg"),
      RAZORPAY_API_BASE: "http://localhost:3987",
      RAZORPAY_KEY_ID: "rzp_test_sec",
      RAZORPAY_KEY_SECRET: SECRET,
      RAZORPAY_WEBHOOK_SECRET: HOOK,
      SMTP_HOST: "",
      S3_ENDPOINT: "http://localhost:3988",
      S3_REGION: "auto",
      S3_ACCESS_KEY_ID: "testkey",
      S3_SECRET_ACCESS_KEY: "testsecret",
      S3_BUCKET: "td-pub",
      S3_PRIVATE_BUCKET: "td-priv",
      ...mapEnv(3986),
      NEXT_PUBLIC_SITE_URL: U,
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(U + "/api/search")).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
});
after(() => { app?.kill(); rzp?.close(); map?.close(); s3?.close(); });

test("refund.processed with official payload.refund.entity (no payment entity) supports partial & full refunds", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 6)!;
  const o = await makePaidOrder(v.id, "pay_rf_1");
  const r1 = await hook({
    event: "refund.processed",
    payload: {
      refund: {
        entity: { id: "rfnd_part_1", entity: "refund", amount: 30000, currency: "INR", payment_id: o.payId, status: "processed", acquirer_data: { arn: "ARN12345" } },
      },
    },
  }, "evt_rf_1");
  assert.equal(r1.status, 200);
  let h = await page(o);
  assert.match(h, /₹300 refunded \(₹300 of ₹1,078 total\)/);
  assert.match(h, /ARN12345/);
  assert.doesNotMatch(h, />Refunded</);

  // Duplicate refund ID with a DIFFERENT event ID must NOT double count!
  const dup = await hook({
    event: "refund.processed",
    payload: {
      refund: {
        entity: { id: "rfnd_part_1", entity: "refund", amount: 30000, currency: "INR", payment_id: o.payId, status: "processed" },
      },
    },
  }, "evt_rf_1_new_id");
  assert.equal(dup.status, 200);
  h = await page(o);
  assert.match(h, /₹300 refunded \(₹300 of ₹1,078 total\)/);
  assert.doesNotMatch(h, /₹600/);

  // Complete remaining refund via second partial refund entity
  const r2 = await hook({
    event: "refund.processed",
    payload: {
      refund: {
        entity: { id: "rfnd_part_2", entity: "refund", amount: o.amount - 30000, currency: "INR", payment_id: o.payId, status: "processed" },
      },
    },
  }, "evt_rf_2");
  assert.equal(r2.status, 200);
  h = await page(o);
  assert.match(h, />Refunded</);
});

test("simultaneous partial refunds serialize safely and never lose updates", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 5)!;
  const o = await makePaidOrder(v.id, "pay_rf_race");
  const sendPart = (id: string, amt: number) => hook({
    event: "refund.processed",
    payload: { refund: { entity: { id, payment_id: o.payId, amount: amt, currency: "INR", status: "processed" } } },
  }, `evt_${id}`);
  const results = await Promise.all([sendPart("rfnd_r1", 20000), sendPart("rfnd_r2", 30000), sendPart("rfnd_r1", 20000)]);
  assert.ok(results.every((r) => r.status === 200));
  const h = await page(o);
  assert.match(h, /₹500 of ₹1,078 total/);
  assert.doesNotMatch(h, /₹700/);
});

test("over-refund is clamped to amount paid and flags discrepancy without exceeding total", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 5)!;
  const o = await makePaidOrder(v.id, "pay_rf_over");
  const r = await hook({
    event: "refund.processed",
    payload: { refund: { entity: { id: "rfnd_over_1", payment_id: o.payId, amount: o.amount + 50000, currency: "INR", status: "processed" } } },
  }, "evt_over_1");
  assert.equal(r.status, 200);
  const h = await page(o);
  assert.match(h, /reviewing a refund discrepancy/);
  assert.match(h, />Refunded</);
});

test("refund.failed logs failure without altering refunded amount", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 5)!;
  const o = await makePaidOrder(v.id, "pay_rf_fail");
  const r = await hook({
    event: "refund.failed",
    payload: { refund: { entity: { id: "rfnd_bad_1", payment_id: o.payId, amount: 25000, currency: "INR", status: "failed" } } },
  }, "evt_rf_fail");
  assert.equal(r.status, 200);
  const h = await page(o);
  assert.match(h, /could not be processed/);
  assert.doesNotMatch(h, />Refunded</);
});

test("refund webhook rejects malformed payloads, invalid signatures, ID mismatch, and ignores non-INR/unprocessed", async () => {
  assert.equal((await hook({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_x" } } } }, "evt_bad1")).status, 400);
  assert.equal((await hook({ event: "refund.processed", payload: {} }, "evt_bad2")).status, 400);
  assert.equal((await hook({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_m", payment_id: "pay_1", amount: 100, currency: "INR", status: "processed" } }, payment: { entity: { id: "pay_2", status: "captured", amount: 100, currency: "INR" } } } }, "evt_bad3")).status, 400);
  assert.equal((await hook({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_neg", payment_id: "pay_1", amount: -100, currency: "INR", status: "processed" } } } }, "evt_bad4")).status, 400);
  assert.equal((await hook({ event: "payment.captured", payload: {} }, "evt_sig", "deadbeef")).status, 401);
  assert.equal((await hook({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_usd", payment_id: "pay_1", amount: 100, currency: "USD", status: "processed" } } } }, "evt_usd")).body.ignored, "currency");
  assert.equal((await hook({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_pnd", payment_id: "pay_1", amount: 100, currency: "INR", status: "pending" } } } }, "evt_pnd")).body.ignored, "status");
});

test("extra/duplicate payment refund clears extra-payment alert via payload.refund.entity", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 5)!;
  const o = await makePaidOrder(v.id, "pay_primary_ex");
  // Second payment on same order
  const r2 = await hook({ event: "payment.captured", payload: { payment: { entity: { id: "pay_dup_ex", order_id: o.razorpay.orderId, status: "captured", amount: o.amount, currency: "INR" } } } }, "evt_dup_pay");
  assert.equal(r2.status, 200);
  assert.match(await page(o), /checking an extra payment/);
  // Refund the duplicate payment
  const rr = await hook({
    event: "refund.processed",
    payload: {
      refund: { entity: { id: "rfnd_dup_ex", payment_id: "pay_dup_ex", amount: o.amount, currency: "INR", status: "processed" } },
      payment: { entity: { id: "pay_dup_ex", order_id: o.razorpay.orderId, status: "captured", amount: o.amount, currency: "INR", amount_refunded: o.amount } },
    },
  }, "evt_dup_rf");
  assert.equal(rr.status, 200);
  assert.match(await page(o), /Extra payment pay_dup_ex refunded/);
});

test("security: malformed Origin returns 403, admin APIs refuse unauthenticated callers, invoice PDFs are private and saved in S3 private bucket", async () => {
  assert.equal((await post("/api/newsletter", { email: "a@b.co" }, { Origin: "null" })).status, 403);
  assert.equal((await post("/api/newsletter", { email: "a@b.co" }, { Origin: "not-a-valid-url" })).status, 403);
  assert.equal((await fetch(U + "/api/admin/orders")).status, 403);
  assert.equal((await post("/api/admin/photos", {})).status, 401);
  assert.equal((await fetch(U + "/api/admin/models")).status, 401);

  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 5)!;
  const o = await makePaidOrder(v.id, "pay_s3_inv");
  const invRes = await fetch(`${U}/api/invoices/${o.number}?key=${o.access}`);
  assert.equal(invRes.status, 200);
  assert.equal(invRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(Buffer.from(await invRes.arrayBuffer()).toString("latin1", 0, 5), "%PDF-");
  // Verify invoice was uploaded to private S3 bucket using SigV4 Authorization header
  assert.ok([...s3Store.keys()].some((k) => k.startsWith("/td-priv/invoices/")), "invoice stored in private bucket");
  assert.ok(s3Auths.some((a) => a.startsWith("AWS4-HMAC-SHA256 Credential=testkey/")), "SigV4 signed request");
  // Unauthorized download still blocked
  assert.equal((await fetch(`${U}/api/invoices/${o.number}`)).status, 404);
  // Even if S3 goes down temporarily, invoice PDF regenerates cleanly from DB snapshot
  s3Down = true;
  try {
    const retryInv = await fetch(`${U}/api/invoices/${o.number}?key=${o.access}`);
    assert.equal(retryInv.status, 200);
    assert.equal(Buffer.from(await retryInv.arrayBuffer()).toString("latin1", 0, 5), "%PDF-");
  } finally { s3Down = false; }
});

test("security helpers: coupon discount clamped, malformed password hash rejected, GLB bounds validated", async () => {
  const c: CouponRow = { code: "OVER", percent: 200, minOrder: 0, maxDiscount: null, expiresAt: null, usageLimit: null, used: 0, active: true };
  assert.equal(totals([{ price: 100000, qty: 1 }], c).total, 7900); // discount clamped to subtotal, total never negative
  assert.equal(totals([{ price: 100000, qty: 1 }], { ...c, percent: 10, maxDiscount: -500 }).discount, 0);
  assert.equal(await verifyPassword("secret12345", "not-a-valid-hash"), false);
  assert.throws(() => checkGlb(Buffer.from("not-glb")));
  const bad = Buffer.alloc(20);
  bad.write("glTF", 0, "latin1"); bad.writeUInt32LE(2, 4); bad.writeUInt32LE(20, 8); bad.writeUInt32LE(999, 12); bad.writeUInt32LE(0x4e4f534a, 16);
  assert.throws(() => checkGlb(bad));
  assert.equal((await fetch(`${U}/uploads/..%2f..%2fpackage.json`)).status, 404);
});
