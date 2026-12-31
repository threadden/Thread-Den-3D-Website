/** Runs the built shop (npm run build first) on a throwaway database with a stand-in for Razorpay's API. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { mapEnv, mapServer } from "./map-stand-in";
import { score, searchText } from "../src/lib/search";

const PORT = 3977, URL_ = `http://localhost:${PORT}`, SECRET = "test_secret", HOOK = "hook_secret";
let app: ChildProcess, mock: Server, map: Server, n = 0;
const payments = new Map<string, { id: string; order_id: string; status: string; amount: number; currency: string }>();
const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => { const r = await fetch(URL_ + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const sign = (s: string, k = SECRET) => createHmac("sha256", k).update(s).digest("hex");
const who = { name: "Test Shopper", email: "shopper@example.com", phone: "+91 98765 43210", address: { line1: "1 Test Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" } };
type V = { id: string; size: string; stock: number };
async function variants(slug: string): Promise<V[]> { const h = await (await fetch(`${URL_}/product/${slug}`)).text(); const m = h.replace(/\\"/g, '"').match(/"variants":(\[\{.*?\}\])/); assert.ok(m, "variants on page"); return JSON.parse(m[1]); }
let shopper = 0; // every order comes from a different visitor and number, so the rate limits stay out of the way
const order = (lines: { variantId: string; qty: number }[], method = "cod", extra = {}) => post("/api/checkout", { ...who, phone: String(9000000000 + ++shopper), method, lines, ...extra }, { "X-Forwarded-For": `10.0.0.${shopper % 250}` });
const page = async (o: { number: string; access: string }) => (await fetch(`${URL_}/order/${o.number}?key=${o.access}`)).text();

before(async () => {
  map = mapServer(3976);
  mock = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { r.setHeader("Content-Type", "application/json"); if (q.headers.authorization !== "Basic " + Buffer.from(`rzp_test_x:${SECRET}`).toString("base64")) { r.statusCode = 401; return r.end("{}"); } if (q.method === "POST" && q.url === "/orders") return r.end(JSON.stringify({ id: `order_${++n}`, ...JSON.parse(b) })); if (q.url!.startsWith("/orders/")) return r.end(JSON.stringify({ items: [...payments.values()].filter((x) => x.order_id === q.url!.split("/")[2]) })); const p = payments.get(q.url!.split("/")[2]); if (!p) { r.statusCode = 404; return r.end("{}"); } if (q.url!.endsWith("/capture")) p.status = "captured"; r.end(JSON.stringify(p)); }); }).listen(3978);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL ?? "", PGLITE_DIR: path.join(mkdtempSync(path.join(tmpdir(), "td-")), "pg"), RAZORPAY_API_BASE: "http://localhost:3978", RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK, SMTP_HOST: "", ...mapEnv(3976), NEXT_PUBLIC_SITE_URL: URL_ }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(URL_ + "/api/search")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
});
after(() => { app?.kill(); mock?.close(); map?.close(); });

test("cash on delivery: server sets the price and takes stock", async () => {
  const v = (await variants("kolam-tote"))[0];
  const r = await order([{ variantId: v.id, qty: 2, price: 1 } as never]);
  assert.equal(r.status, 200);
  const h = await page(r.body); assert.match(h, /1,577/); // 2 x 749 + 79 shipping
  assert.equal((await variants("kolam-tote"))[0].stock, v.stock - 2);
  const x = await post("/api/orders", { action: "cancel", number: r.body.number, key: r.body.access, reason: "Changed my mind" });
  assert.equal(x.status, 200); assert.equal((await variants("kolam-tote"))[0].stock, v.stock);
  assert.equal((await post("/api/orders", { action: "cancel", number: r.body.number, key: r.body.access, reason: "Again please" })).status, 409);
  assert.equal((await variants("kolam-tote"))[0].stock, v.stock, "stock is only returned once");
});
test("the last pieces can't be sold twice", async () => {
  const v = (await variants("running-stitch-tee")).find((x) => x.stock > 0 && x.stock <= 5)!;
  const r = await Promise.all(Array.from({ length: v.stock + 3 }, () => order([{ variantId: v.id, qty: 1 }])));
  assert.equal(r.filter((x) => x.status === 200).length, v.stock); assert.equal(r.filter((x) => x.status === 409).length, 3);
});
test("orders are private", async () => {
  const v = (await variants("den-crewneck")).find((x) => x.stock > 3)!, r = await order([{ variantId: v.id, qty: 1 }]);
  assert.equal((await fetch(`${URL_}/order/${r.body.number}`)).status, 404); assert.equal((await fetch(`${URL_}/order/${r.body.number}?key=guess`)).status, 404);
  assert.equal((await post("/api/orders", { action: "track", number: r.body.number, email: "other@example.com" })).status, 404);
  assert.equal((await post("/api/orders", { action: "track", number: r.body.number, email: who.email })).body.status, "confirmed");
});
test("online payment is only accepted after Razorpay confirms it", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 6)!;
  const o = (await order([{ variantId: v.id, qty: 2 }], "razorpay")).body, id = o.razorpay.orderId, amt = o.razorpay.amount;
  assert.equal(amt, 199800); assert.match(await page(o), /Payment not finished/);
  const send = (pid: string, sig = sign(`${id}|${pid}`)) => post("/api/payments/verify", { razorpay_order_id: id, razorpay_payment_id: pid, razorpay_signature: sig });
  payments.set("pay_ok", { id: "pay_ok", order_id: id, status: "authorized", amount: amt, currency: "INR" });
  payments.set("pay_fail", { id: "pay_fail", order_id: id, status: "failed", amount: amt, currency: "INR" });
  payments.set("pay_small", { id: "pay_small", order_id: id, status: "captured", amount: 100, currency: "INR" });
  payments.set("pay_other", { id: "pay_other", order_id: "order_else", status: "captured", amount: amt, currency: "INR" });
  assert.equal((await send("pay_ok", "f".repeat(64))).status, 400, "forged signature");
  assert.equal((await send("pay_fail")).status, 402, "failed payment"); assert.equal((await send("pay_small")).status, 409, "wrong amount"); assert.equal((await send("pay_other")).status, 400, "someone else's payment");
  assert.match(await page(o), /Payment not finished/);
  const ok = await send("pay_ok"); assert.equal(ok.body.status, "paid"); assert.match(await page(o), /Payment received/); assert.equal((await send("pay_ok")).body.status, "paid", "safe to repeat");
});
test("webhook: checks its signature, confirms payment, ignores repeats", async () => {
  const v = (await variants("heavyweight-blank-tee")).find((x) => x.stock > 6)!, o = (await order([{ variantId: v.id, qty: 1 }], "razorpay")).body;
  const ev = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_hook", order_id: o.razorpay.orderId, status: "captured", amount: o.razorpay.amount, currency: "INR" } } } });
  assert.equal((await post("/api/webhooks/razorpay", ev, { "x-razorpay-signature": sign(ev, "wrong") })).status, 401); assert.match(await page(o), /Payment not finished/);
  const h = { "x-razorpay-signature": sign(ev, HOOK), "x-razorpay-event-id": "evt_1" };
  assert.equal((await post("/api/webhooks/razorpay", ev, h)).status, 200); assert.match(await page(o), /Payment received/); assert.equal((await post("/api/webhooks/razorpay", ev, h)).body.repeat, true);
});
test("coupons", async () => {
  const v = (await variants("den-hoodie")).find((x) => x.stock > 3)!, t = (await variants("care-label-tote"))[0];
  const a = await post("/api/cart", { lines: [{ variantId: v.id, qty: 1 }], code: "firstthread" }); assert.deepEqual([a.body.subtotal, a.body.discount, a.body.total], [299900, 30000, 269900]);
  assert.match((await post("/api/cart", { lines: [{ variantId: t.id, qty: 1 }], code: "FIRSTTHREAD" })).body.couponError, /₹300 more/);
  assert.equal((await order([{ variantId: t.id, qty: 1 }], "cod", { code: "NOPE" })).status, 400);
});
test("bad input is refused with a clear message", async () => {
  const v = (await variants("den-hoodie")).find((x) => x.stock > 3)!;
  assert.match((await order([{ variantId: v.id, qty: 1 }], "cod", { phone: "12345" })).body.error, /10-digit/); assert.equal((await order([{ variantId: v.id, qty: -4 }])).status, 400); assert.equal((await order([])).status, 400);
  assert.match((await post("/api/newsletter", { email: "nope" })).body.error, /valid email/);
});
test("admin is closed to everyone else, and other sites can't post", async () => {
  for (const p of ["/admin", "/admin/orders", "/admin/products/new"]) { const r = await fetch(URL_ + p, { redirect: "manual" }); assert.ok([303, 307].includes(r.status) || /NEXT_REDIRECT|login/.test(await r.text()), p); }
  assert.equal((await fetch(URL_ + "/api/admin/orders")).status, 403); assert.equal((await post("/api/newsletter", { email: "a@b.co" }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await fetch(URL_ + "/api/cron/sweep")).status, 401); assert.equal((await fetch(URL_ + "/uploads/..%2f..%2f.env.local")).status, 404);
});
test("every page answers", async () => {
  for (const p of ["/", "/shop", "/shop?collection=limited", "/lookbook", "/about", "/contact", "/track", "/wishlist", "/checkout", "/login", "/signup", "/forgot", "/privacy", "/terms", "/shipping", "/refund-policy", "/faqs", "/collections", "/sitemap.xml", "/robots.txt", "/icon.svg"]) assert.equal((await fetch(URL_ + p)).status, 200, p);
  assert.equal((await fetch(URL_ + "/product/nothing-here")).status, 404);
});
test("sending the same checkout again returns the same order", async () => {
  const v = (await variants("den-crewneck")).filter((x) => x.stock > 6)[1], ref = randomUUID(), one = { ref };
  const r = await Promise.all([1, 2, 3, 4].map(() => order([{ variantId: v.id, qty: 1 }], "cod", one)));
  assert.deepEqual(r.map((x) => x.status), [200, 200, 200, 200]); assert.equal(new Set(r.map((x) => x.body.number)).size, 1);
  assert.equal((await variants("den-crewneck")).find((x) => x.id === v.id)!.stock, v.stock - 1); assert.match(await page(r[3].body), /Thanks, Test/);
  assert.equal((await order([{ variantId: v.id, qty: 1 }], "cod", { ref, email: "thief@example.com" })).status, 409, "a reference alone opens nothing");
  const a = await order([{ variantId: v.id, qty: 1 }], "razorpay", { ref: randomUUID() }), b = await order([{ variantId: v.id, qty: 1 }], "razorpay", { ref: randomUUID() }); assert.notEqual(a.body.number, b.body.number);
});
test("a changed total has to be confirmed, and the limit per size holds", async () => {
  const v = (await variants("heavyweight-blank-tee")).filter((x) => x.stock > 6)[2];
  const r = await order([{ variantId: v.id, qty: 1 }], "cod", { expect: 100 }); assert.equal(r.status, 409); assert.match(r.body.error, /total is now ₹1,078/);
  assert.equal((await order([{ variantId: v.id, qty: 6 }, { variantId: v.id, qty: 6 }])).status, 400); assert.equal((await variants("heavyweight-blank-tee")).find((x) => x.id === v.id)!.stock, v.stock);
});
test("extra payments are flagged and part refunds don't close an order", async () => {
  const v = (await variants("heavyweight-blank-tee")).filter((x) => x.stock > 6)[1], o = (await order([{ variantId: v.id, qty: 1 }], "razorpay")).body, id = o.razorpay.orderId, amount = o.razorpay.amount;
  const verify = (pid: string) => { payments.set(pid, { id: pid, order_id: id, status: "captured", amount, currency: "INR" }); return post("/api/payments/verify", { razorpay_order_id: id, razorpay_payment_id: pid, razorpay_signature: sign(`${id}|${pid}`) }); };
  assert.equal((await verify("pay_a")).body.status, "paid"); assert.equal((await verify("pay_b")).status, 200); assert.match(await page(o), /checking an extra payment/);
  const refund = (n: number, e: string) => { const ev = JSON.stringify({ event: "refund.processed", payload: { payment: { entity: { id: "pay_a", order_id: id, status: "captured", amount, currency: "INR", amount_refunded: n } } } }); return post("/api/webhooks/razorpay", ev, { "x-razorpay-signature": sign(ev, HOOK), "x-razorpay-event-id": e }); };
  await refund(100, "r1"); let h = await page(o); assert.match(h, /₹1 of ₹1,078 refunded/); assert.doesNotMatch(h, />Refunded</);
  await refund(amount, "r2"); h = await page(o); assert.match(h, />Refunded</);
});
test("broken requests get a 400, and safety headers are present", async () => {
  assert.equal((await post("/api/checkout", "{bad")).status, 400); assert.equal((await post("/api/webhooks/razorpay", "{bad", { "x-razorpay-signature": sign("{bad", HOOK) })).status, 400);
  const h = (await fetch(URL_ + "/")).headers; assert.match(h.get("content-security-policy")!, /object-src 'none'/); assert.ok(h.get("strict-transport-security"));
});
test("search understands how people type", () => {
  const p = (name: string, category: string, story = "") => ({ name, category, story, collections: [], colors: [{ name: "Black" }] });
  const all = [p("Monsoon Tee", "tees"), p("Den Hoodie", "hoodies"), p("Kolam Long Sleeve", "long-sleeves", "Drawn on the neighbourhood doorstep"), p("Kolam Tote", "accessories")], find = (q: string) => all.filter((x) => score(q, searchText(x), x.name)).map((x) => x.name);
  for (const q of ["t-shirt", "T Shirts", "tshirt", "tee", "tees"]) assert.deepEqual(find(q), ["Monsoon Tee"], q);
  assert.deepEqual(find("hood"), ["Den Hoodie"]); assert.deepEqual(find("hoddie"), ["Den Hoodie"]); assert.deepEqual(find("full sleeve"), ["Kolam Long Sleeve"]); assert.deepEqual(find("kolam bag"), ["Kolam Tote"]); assert.deepEqual(find("zzzz"), []);
});
test("limits can't be dodged", async () => {
  const join = (h: Record<string, string>) => post("/api/newsletter", { email: "a@example.com" }, h);
  const r = []; for (let i = 0; i < 12; i++) r.push((await join({ "X-Forwarded-For": `1.2.3.${i}, 10.9.9.9` })).status); // a proxy adds the real address last
  assert.equal(r.at(-1), 429);
  const v = (await variants("heavyweight-blank-tee")).filter((x) => x.stock > 6)[0], n = []; for (let i = 0; i < 12; i++) n.push((await order([{ variantId: v.id, qty: 1 }], "cod", { phone: "9111111111", code: "NOPE" })).status);
  assert.equal(n.at(-1), 429, "same mobile number");
});
