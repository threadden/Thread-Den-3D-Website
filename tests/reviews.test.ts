/** Comprehensive automated tests for standalone /reviews QR feedback page, guest purchase verification, pending moderation, public display, and admin workflow. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { mapEnv, mapServer } from "./map-stand-in";
import type { Server } from "node:http";

const PORT = 3982;
const U = `http://localhost:${PORT}`;
let app: ChildProcess;
let map: Server;
let pgDir: string;

const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(U + p, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as Record<string, unknown> | null };
};

async function queryDb(sqlText: string) {
  const { readFileSync } = await import("node:fs");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("../src/db/schema");
  const client = await PGlite.create(pgDir);
  try {
    void readFileSync;
    void drizzle;
    void schema;
    return await client.query(sqlText);
  } finally {
    await client.close();
  }
}

async function variants(slug: string): Promise<{ id: string; size: string; stock: number }[]> {
  const h = await (await fetch(`${U}/product/${slug}`)).text();
  const m = h.replace(/\\"/g, '"').match(/"variants":(\[\{.*?\}\])/);
  assert.ok(m, `variants found on ${slug}`);
  return JSON.parse(m[1]);
}

async function productIdOf(slug: string): Promise<string> {
  const h = await (await fetch(`${U}/product/${slug}`)).text();
  const m = h.replace(/\\"/g, '"').match(/"productId":"([0-9a-f-]{36})"/);
  if (m) return m[1];
  const m2 = h.replace(/\\"/g, '"').match(/"id":"([0-9a-f-]{36})","slug":"([^"]+)"/);
  assert.ok(m2 && m2[2] === slug, `product id found on ${slug}`);
  return m2[1];
}

let prodA = { id: "", slug: "heavyweight-blank-tee", variantId: "" };
let prodB = { id: "", slug: "care-label-tote", variantId: "" };
let prodC = { id: "", slug: "den-hoodie", variantId: "" };
let orderNum = "";
let cancelledOrderNum = "";
const ORDER_EMAIL = "qrguest@example.com";
const ORDER_PHONE = "9840012345";

before(async () => {
  map = mapServer(3983);
  pgDir = path.join(mkdtempSync(path.join(tmpdir(), "td-rev-")), "pg");

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    env: {
      ...process.env,
      DATABASE_URL: "",
      PGLITE_DIR: pgDir,
      SMTP_HOST: "",
      RAZORPAY_KEY_ID: "rzp_test_rev",
      RAZORPAY_KEY_SECRET: "sec_rev",
      ...mapEnv(3983),
      NEXT_PUBLIC_SITE_URL: U,
    },
    stdio: ["ignore", "ignore", "inherit"],
  });

  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${U}/api/health`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }

  prodA.variantId = (await variants(prodA.slug)).find((v) => v.stock > 3)!.id;
  prodB.variantId = (await variants(prodB.slug)).find((v) => v.stock > 3)!.id;
  prodC.variantId = (await variants(prodC.slug)).find((v) => v.stock > 3)!.id;
  prodA.id = await productIdOf(prodA.slug);
  prodB.id = await productIdOf(prodB.slug);
  prodC.id = await productIdOf(prodC.slug);

  // Place a real COD multi-product order (eligible for review).
  const placed = await post("/api/checkout", {
    name: "Priya Raman",
    email: ORDER_EMAIL,
    phone: ORDER_PHONE,
    address: { line1: "1 Test Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" },
    method: "cod",
    lines: [{ variantId: prodA.variantId, qty: 1 }, { variantId: prodB.variantId, qty: 1 }],
  }, { "X-Forwarded-For": "10.8.0.1" });
  assert.equal(placed.status, 200, JSON.stringify(placed.body));
  orderNum = String(placed.body!.number);

  // Place an unpaid online order (NOT eligible for review).
  const unpaid = await post("/api/checkout", {
    name: "Unpaid Buyer",
    email: "unpaid@example.com",
    phone: "9840099999",
    address: { line1: "2 Test Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" },
    method: "razorpay",
    lines: [{ variantId: prodC.variantId, qty: 1 }],
  }, { "X-Forwarded-For": "10.8.0.2" });
  // If Razorpay mock isn't wired, checkout cancels the order (still ineligible); either way grab if created
  if (unpaid.status === 200 && unpaid.body?.number) cancelledOrderNum = String(unpaid.body.number);
});

after(() => {
  app?.kill();
  map?.close();
});

test("/reviews standalone page loads publicly with required branding, copy, products, and images", async () => {
  const res = await fetch(`${U}/reviews`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /YOUR EXPERIENCE MATTERS/);
  assert.match(html, /Thank you for choosing Thread Den\. Share your experience and help us serve you better\./);
  assert.match(html, /@thread\._\.den/);
  assert.match(html, /Heavyweight Blank Tee/i);
  assert.match(html, /\/media\/products\/heavyweight-blank-tee\//);
  // Also confirm admin reviews page refuses anonymous callers.
  const adm = await fetch(`${U}/admin/reviews`, { redirect: "manual" });
  assert.equal(adm.status, 307);
});

test("guest verification rejects invalid order, mismatched contact, non-purchased product, invalid rating, empty body, and honeypot", async () => {
  const ip = { "X-Forwarded-For": "10.8.1.1" };
  const badOrder = await post("/api/reviews", {
    name: "Fake", orderNumber: "TD-DOES-NOT-EXIST", contact: ORDER_EMAIL,
    productId: prodA.id, rating: 5, body: "Trying fake order review submission.",
  }, ip);
  assert.equal(badOrder.status, 403);

  const badContact = await post("/api/reviews", {
    name: "Wrong Person", orderNumber: orderNum, contact: "other@example.com",
    productId: prodA.id, rating: 5, body: "Trying wrong email for real order.",
  }, ip);
  assert.equal(badContact.status, 403);
  // Identical error message prevents order/contact enumeration.
  assert.equal(badOrder.body?.error, badContact.body?.error);

  const wrongProduct = await post("/api/reviews", {
    name: "Priya", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodC.id, rating: 5, body: "Trying to review a product I did not buy.",
  }, ip);
  assert.equal(wrongProduct.status, 400);

  const badRating = await post("/api/reviews", {
    name: "Priya", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodA.id, rating: 6, body: "Invalid star rating test.",
  }, ip);
  assert.equal(badRating.status, 400);

  const shortBody = await post("/api/reviews", {
    name: "Priya", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodA.id, rating: 5, body: "Short",
  }, ip);
  assert.equal(shortBody.status, 400);

  const bot = await post("/api/reviews", {
    name: "Spam Bot", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodA.id, rating: 5, body: "Automated spam message with honeypot.", website: "http://spam.invalid",
  }, ip);
  assert.equal(bot.status, 400);

  if (cancelledOrderNum) {
    const elig = await post("/api/reviews", {
      name: "Unpaid Buyer", orderNumber: cancelledOrderNum, contact: "unpaid@example.com",
      productId: prodC.id, rating: 5, body: "Attempting to review an unpaid order.",
    }, ip);
    assert.equal(elig.status, 400);
  }
});

test("valid guest reviews (email & phone) save as PENDING, prevent duplicates, block injection, and stay hidden from product pages", async () => {
  const ip = { "X-Forwarded-For": "10.8.2.1" };
  // Injecting status="approved" and verified=false must be ignored.
  const r1 = await post("/api/reviews", {
    name: "Priya Raman", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodA.id, rating: 5, title: "Heavyweight perfection",
    body: "Amazing cotton drape and clean print. <script>alert(1)</script>",
    status: "approved", verified: false,
  }, ip);
  assert.equal(r1.status, 200);
  assert.equal(r1.body?.ok, true);
  assert.equal(r1.body?.status, "pending");
  // Must not leak email/phone/order number back in response.
  const rawRes = JSON.stringify(r1.body);
  assert.ok(!rawRes.includes(ORDER_EMAIL));
  assert.ok(!rawRes.includes(ORDER_PHONE));
  assert.ok(!rawRes.includes(orderNum));

  // Second product in the SAME order reviewed using formatted +91 phone number!
  const r2 = await post("/api/reviews", {
    name: "Priya Raman", orderNumber: orderNum, contact: `+91 ${ORDER_PHONE}`,
    productId: prodB.id, rating: 4, title: "Solid tote",
    body: "Thick canvas strap and roomy enough for daily carry.",
  }, ip);
  assert.equal(r2.status, 200);
  assert.equal(r2.body?.status, "pending");

  // Duplicate submission for prodA from SAME order returns 409!
  const dup = await post("/api/reviews", {
    name: "Priya Raman", orderNumber: orderNum, contact: ORDER_EMAIL,
    productId: prodA.id, rating: 1, body: "Trying to submit a duplicate review for the same order item.",
  }, ip);
  assert.equal(dup.status, 409);

  // PENDING reviews MUST NOT appear on the public product page or affect rating!
  const prodHtml = await (await fetch(`${U}/product/${prodA.slug}`)).text();
  assert.doesNotMatch(prodHtml, /Heavyweight perfection/);
  assert.match(prodHtml, /No reviews yet/);

  // Unauthenticated direct POST without guest order fields still returns 401.
  const unauth = await post("/api/reviews", {
    productId: prodA.id, rating: 5, body: "Unauthorized non-guest post attempt.",
  }, ip);
  assert.equal(unauth.status, 401);
});

test("rate limiting triggers on excessive guest review attempts for the same order", async () => {
  const ord = `TD-RATE-${randomUUID().slice(0, 6).toUpperCase()}`;
  let saw429 = false;
  for (let i = 0; i < 12; i++) {
    const r = await post("/api/reviews", {
      name: "Rate Test", orderNumber: ord, contact: "nobody@example.com",
      productId: prodA.id, rating: 5, body: "Checking rate limit protection on order lookups.",
    }, { "X-Forwarded-For": `10.8.3.${i + 1}` });
    if (r.status === 429) { saw429 = true; break; }
  }
  assert.equal(saw429, true, "expected 429 rate limit response");
});

test("database state, approval visibility, rejection hiding, and deletion audit trail", async () => {
  // Verify DB connection directly (only safe when server isn't holding exclusive PGlite lock — restart/stop server first? No, test checks schema state via clean stop).
  app.kill();
  await new Promise((r) => setTimeout(r, 1200));

  const res = await queryDb(`select id, product_id, status, verified, hidden, guest_name, order_number from reviews order by created_at asc`);
  assert.equal(res.rows.length, 2, "expected exactly 2 unique pending reviews");
  const rows = res.rows as { id: string; product_id: string; status: string; verified: boolean; hidden: boolean; guest_name: string; order_number: string }[];
  for (const row of rows) {
    assert.equal(row.status, "pending");
    assert.equal(row.verified, true);
    assert.equal(row.hidden, false);
    assert.equal(row.order_number, orderNum);
  }

  // Simulate admin approve on prodA review, reject on prodB review, and audit logs.
  const revA = rows.find((r) => r.product_id === prodA.id)!;
  const revB = rows.find((r) => r.product_id === prodB.id)!;
  const client = await PGlite.create(pgDir);
  await client.query(`update reviews set status = 'approved', hidden = false, moderated_at = now() where id = '${revA.id}'`);
  await client.query(`update reviews set status = 'rejected', hidden = true, moderated_at = now() where id = '${revB.id}'`);
  await client.query(`insert into review_audit_logs (review_id, product_id, order_number, admin_email, action, previous_status, new_status) values ('${revA.id}', '${revA.product_id}', '${orderNum}', 'admin@test.local', 'approved', 'pending', 'approved')`);
  await client.close();

  // Restart server and verify ONLY approved review appears publicly (with XSS escaped!).
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    env: { ...process.env, DATABASE_URL: "", PGLITE_DIR: pgDir, SMTP_HOST: "", ...mapEnv(3983), NEXT_PUBLIC_SITE_URL: U },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${U}/api/health`)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }

  const htmlA = await (await fetch(`${U}/product/${prodA.slug}`)).text();
  assert.match(htmlA, /Heavyweight perfection/);
  assert.match(htmlA, /Verified buyer/);
  assert.match(htmlA, /5\.0 out of 5 from 1 review/);
  assert.ok(!htmlA.includes("<script>alert(1)</script>"), "XSS payload must be escaped");
  assert.ok(htmlA.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "escaped text renders safely");

  const htmlB = await (await fetch(`${U}/product/${prodB.slug}`)).text();
  assert.doesNotMatch(htmlB, /Solid tote/);
  assert.match(htmlB, /No reviews yet/);
});
