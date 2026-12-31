/** Cash on delivery by distance, Razorpay outcomes and problem reports, against the built shop (npm run build first) with stand-ins for Razorpay and Google Maps. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { judge, metres } from "../src/lib/distance";
import { mapEnv, mapServer, north, SHOP, state } from "./map-stand-in";

const PORT = 3981, U = `http://localhost:${PORT}`, SECRET = "s", dir = path.join(mkdtempSync(path.join(tmpdir(), "td-co-")), "pg");
type Pay = { id: string; order_id: string; status: string; amount: number; currency: string };
const pays = new Map<string, Pay>(); let made = 0, slow = 0, down = false;
let app: ChildProcess | undefined, rzp: Server, map: Server, who = 0;
async function stop() { if (!app) return; const gone = new Promise((r) => app!.once("exit", r)); app.kill(); await gone; app = undefined; }
async function start(env: Record<string, string> = {}) {
  await stop();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: "", PGLITE_DIR: dir, NEXT_PUBLIC_SITE_URL: U, SMTP_HOST: "", RAZORPAY_API_BASE: "http://localhost:3982", RAZORPAY_KEY_ID: "rzp_test_y", RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: "h", ...mapEnv(3983), ...env }, stdio: "ignore" });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(U + "/api/search")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
}
async function db<T>(f: (q: PGlite) => Promise<T>) { await stop(); const d = new PGlite(dir); try { return await f(d); } finally { await d.close(); } }
const post = async (p: string, b: unknown) => { const r = await fetch(U + p, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.1.${who % 200}.${++who % 250}` }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
const at = (line1: string) => ({ line1, line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" });
const cod = async (line1: string) => (await post("/api/checkout/cod", { address: at(line1) })).body as { cod: string; says?: string };
let item = "";
const order = (line1: string, method: string, extra = {}) => post("/api/checkout", { name: "Test Shopper", email: "t@example.com", phone: String(9100000000 + ++who), address: at(line1), method, lines: [{ variantId: item, qty: 1 }], ...extra });
const page = async (o: { number: string; access: string }) => (await fetch(`${U}/order/${o.number}?key=${o.access}`)).text();
const verify = (oid: string, pid: string, sig?: string) => post("/api/payments/verify", { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig ?? createHmac("sha256", SECRET).update(`${oid}|${pid}`).digest("hex") });
const FAR = "Cash on Delivery is available only within 5 km of our delivery location. Please select online payment to continue.";

before(async () => {
  map = mapServer(3983);
  rzp = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", async () => { r.setHeader("Content-Type", "application/json"); if (down) { r.statusCode = 503; return r.end("{}"); }
    if (q.url === "/orders") { const id = `order_${++made}`; await new Promise((x) => setTimeout(x, slow)); return r.end(JSON.stringify({ id })); }
    const o = q.url!.match(/^\/orders\/([^/]+)\/payments$/); if (o) return r.end(JSON.stringify({ items: [...pays.values()].filter((p) => p.order_id === o[1]) }));
    const p = pays.get(q.url!.split("/")[2]); if (!p) { r.statusCode = 404; return r.end("{}"); } if (q.url!.endsWith("/capture")) p.status = "captured"; r.end(JSON.stringify(p)); }); }).listen(3982);
  await start();
  const h = (await (await fetch(`${U}/product/heavyweight-blank-tee`)).text()).replace(/\\"/g, '"'); item = (JSON.parse(h.match(/"variants":(\[\{.*?\}\])/)![1]) as { id: string; stock: number }[]).sort((a, b) => b.stock - a.stock)[0].id;
  await db((d) => d.query("update variants set stock = 500 where id = $1", [item])); await start();
});
after(async () => { await stop(); rzp?.close(); map?.close(); });

test("distance is measured right", () => {
  assert.equal(metres(SHOP, SHOP), 0); assert.equal(metres(SHOP, north(5)), 5000);
  assert.ok(Math.abs(metres({ lat: 13.0827, lng: 80.2707 }, { lat: 12.9716, lng: 77.5946 }) - 290_200) < 1500, "Chennai to Bengaluru");
  assert.equal(judge(undefined, "600127", SHOP, 5).reach, "unverified");
});
test("cash on delivery follows the distance: 3, 5, 5.01, 6 and 300 km", async () => {
  for (const [km, want] of [[3, "near"], [5, "near"], [5.01, "far"], [6, "far"], [300, "far"]] as const) { const r = await cod(`${km} km Street`); assert.equal(r.cod, want, `${km} km`); assert.equal(r.says, want === "far" ? FAR : undefined); }
});
test("an address that can't be confirmed never gets cash on delivery", async () => {
  for (const a of ["Nowhere Lane", "Misspelt Road", "Other pin Road", "Only the PIN", "Across the line"]) { const r = await cod(a); assert.equal(r.cod, "unverified", a); assert.match(r.says!, /couldn't confirm this address/); assert.equal((await order(a, "cod")).status, 409, a); }
  assert.equal((await cod("Small neighbourhood")).cod, "near", "all of it is inside");
  assert.equal((await post("/api/checkout/cod", { address: { ...at("1 km Street"), pin: "12" } })).status, 400);
});
test("the server refuses cash outside the radius whatever the browser sends, and takes nothing from stock", async () => {
  const r = await order("6 km Street", "cod", { cod: "near", distance: 1, lat: SHOP.lat, lng: SHOP.lng }); assert.equal(r.status, 409); assert.equal(r.body.error, FAR);
  const ok = await order("3 km Street", "cod"); assert.equal(ok.status, 200); const h = await page(ok.body); assert.match(h, /3\.0 km from us/); assert.match(h, /Cash due on delivery/);
  assert.equal((await order("6 km Street", "razorpay")).status, 200, "online payment works anywhere"); assert.equal((await order("Nowhere Lane", "razorpay")).status, 200);
});
test("changing the address changes the answer, and the same address is looked up once", async () => {
  const n = state.calls; assert.equal((await cod("2.5 km Street")).cod, "near"); assert.equal((await cod("7.5 km Street")).cod, "far"); assert.equal((await cod("2.5 km  street")).cod, "near"); assert.equal(state.calls, n + 2);
  assert.equal((await order("2.5 km Street", "cod")).status, 200); assert.equal(state.calls, n + 2);
});
test("when the map service fails, only cash on delivery is affected", async () => {
  state.down = true; try { assert.equal((await cod("1.5 km Street")).cod, "unverified"); assert.equal((await order("1.6 km Street", "cod")).status, 409); assert.equal((await order("1.6 km Street", "razorpay")).status, 200); } finally { state.down = false; }
  assert.equal((await cod("1.5 km Street")).cod, "near", "a failure isn't remembered");
});
test("Razorpay: paid is confirmed, failed and forged are not", async () => {
  const o = (await order("300 km Street", "razorpay")).body, oid = o.razorpay.orderId, amount = o.razorpay.amount;
  assert.match(await page(o), /Payment not finished/);
  pays.set("p_bad", { id: "p_bad", order_id: oid, status: "failed", amount, currency: "INR" }); assert.equal((await verify(oid, "p_bad")).status, 402); assert.match(await page(o), /Payment not finished/);
  pays.set("p_ok", { id: "p_ok", order_id: oid, status: "captured", amount, currency: "INR" }); assert.equal((await verify(oid, "p_ok", "0".repeat(64))).status, 400); assert.match(await page(o), /Payment not finished/);
  assert.equal((await verify(oid, "p_ok")).body.status, "paid"); assert.match(await page(o), /Payment received/);
});
test("one checkout sent several times at once makes one order with one Razorpay order", async () => {
  slow = 150; const ref = randomUUID(), r = await Promise.all([1, 2, 3].map(() => order("300 km Street", "razorpay", { ref }))); slow = 0;
  assert.equal(new Set(r.map((x) => x.body.number)).size, 1); assert.equal(new Set(r.map((x) => x.body.razorpay.orderId)).size, 1);
});
test("an order that ran out of time is only dropped if Razorpay has no payment for it", async () => {
  const [paid, unpaid, dark] = await Promise.all([1, 2, 3].map(async () => (await order("300 km Street", "razorpay")).body));
  pays.set("p_lost", { id: "p_lost", order_id: paid.razorpay.orderId, status: "captured", amount: paid.razorpay.amount, currency: "INR" });
  const age = (o: { number: string }, m: number) => db((d) => d.query("update orders set created_at = now() - make_interval(mins => $2::int) where number = $1", [o.number, m]));
  await age(paid, 40); await age(unpaid, 40); await start();
  assert.match(await page(paid), /Payment received/); assert.match(await page(unpaid), /Order cancelled/);
  await age(dark, 40); await start(); down = true; try { assert.match(await page(dark), /Payment not finished/, "Razorpay is unreachable: wait"); } finally { down = false; } assert.match(await page(dark), /Order cancelled/);
});
test("no general returns, but a faulty or wrong order can always be reported", async () => {
  const o = (await order("1 km Street", "cod")).body, say = (b: object) => post("/api/orders", { number: o.number, key: o.access, ...b });
  assert.equal((await say({ action: "return", reason: "Changed my mind" })).status, 400);
  assert.equal((await say({ action: "problem", problem: "faulty", reason: "Torn seam" })).status, 409, "not delivered yet");
  await db(async (d) => { await d.query("update orders set status = 'delivered', payment_status = 'paid', created_at = now() - interval '60 days' where number = $1", [o.number]); }); await start();
  const h = await page(o); assert.match(h, /Report a problem/); assert.doesNotMatch(h, /Return items/);
  assert.equal((await say({ action: "problem", problem: "too-small", reason: "Too small" })).status, 400);
  assert.equal((await say({ action: "problem", problem: "faulty", reason: "Torn seam" })).status, 200); assert.equal((await say({ action: "problem", problem: "wrong", reason: "Again" })).status, 409);
  assert.match(await page(o), /Your problem report/);
});
test("no page still promises returns, and the old address leads to the new policy", async () => {
  const r = await fetch(U + "/returns", { redirect: "manual" }); assert.equal(r.status, 308); assert.equal(new URL(r.headers.get("location")!, U).pathname, "/refund-policy");
  for (const p of ["/", "/product/heavyweight-blank-tee", "/checkout", "/faqs", "/shipping", "/terms", "/contact", "/refund-policy", "/about", "/collections"]) { const h = await (await fetch(U + p)).text(); assert.doesNotMatch(h, /within 7 days|return anything|return (and|&amp;) exchange|href="\/returns"|free returns/i, p); }
  const h = await (await fetch(U + "/refund-policy")).text(); for (const x of [/damaged or faulty/, /Consumer Protection Act, 2019/, /48 hours/, /within one month/, /change/]) assert.match(h, x);
});
test("without the shop's location or a map key, cash on delivery is off", async () => {
  for (const env of [{ SHOP_LATITUDE: "" }, { GOOGLE_MAPS_API_KEY: "" }, { SHOP_LATITUDE: "80.1", SHOP_LONGITUDE: "12.9" }] as Record<string, string>[]) { await start(env); const n = state.calls; assert.equal((await cod("1 km Street")).cod, "off"); assert.equal((await order("1 km Street", "cod")).status, 409); assert.equal((await order("1 km Street", "razorpay")).status, 200); assert.equal(state.calls, n); }
});
