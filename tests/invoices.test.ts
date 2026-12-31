/** Invoices from payment to delivery, against the built shop (npm run build first) with stand-ins for Razorpay, WhatsApp and a mail server. Nothing real is paid or sent. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createServer as tcp, type Server as Tcp } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drawPdf, type InvoiceData } from "../src/lib/invoice-pdf";
import { gstinOk, share, taxSetup, workOutTax, type TaxSetup } from "../src/lib/tax";
import { waNumber } from "../src/lib/whatsapp";
import { mapEnv, mapServer } from "./map-stand-in";

const PORT = 3991, U = `http://localhost:${PORT}`, root = mkdtempSync(path.join(tmpdir(), "td-inv-")), dir = path.join(root, "pg"), TOKEN = "wa_test_token";
const hmac = (s: string, k: string) => createHmac("sha256", k).update(s).digest("hex");
type Json = Record<string, unknown>;
const pays = new Map<string, { id: string; order_id: string; status: string; amount: number; currency: string }>(), mails: { to: string; raw: string }[] = [], wa: Json[] = [], media: { pdf: boolean; name: string }[] = [];
let made = 0, mailDown = false, waError: { status: number; body: Json } | null = null, who = 0, item = "";
let app: ChildProcess | undefined, servers: (Server | Tcp)[] = [];

/** Just enough of a mail server to take a message and keep it. */
const smtp = () => tcp((s) => {
  let data = false, buf = "", to = "", raw = ""; s.on("error", () => {}); s.write("220 test\r\n");
  s.on("data", (d) => { buf += d.toString("latin1"); for (let i; (i = buf.indexOf("\r\n")) >= 0; ) { const l = buf.slice(0, i); buf = buf.slice(i + 2);
    if (data) { if (l === ".") { data = false; if (mailDown) s.write("451 try later\r\n"); else { mails.push({ to, raw }); s.write("250 ok\r\n"); } raw = ""; } else raw += l + "\n"; continue; }
    if (/^RCPT TO/i.test(l)) to = l.match(/<(.+?)>/)![1]; if (/^DATA/i.test(l)) { data = true; s.write("354 go\r\n"); } else if (/^QUIT/i.test(l)) s.end("221 bye\r\n"); else s.write("250 ok\r\n"); } });
});
async function stop() { if (!app) return; const gone = new Promise((r) => app!.once("exit", r)); app.kill(); await gone; app = undefined; }
async function start(env: Record<string, string> = {}) {
  await stop();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: "", PGLITE_DIR: dir, DATA_DIR: root, NEXT_PUBLIC_SITE_URL: U, GSTIN: "", CRON_SECRET: "sweep", SMTP_HOST: "localhost", SMTP_PORT: "3994", SMTP_USER: "", RAZORPAY_API_BASE: "http://localhost:3992", RAZORPAY_KEY_ID: "rzp_test_z", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "h", WHATSAPP_API_BASE: "http://localhost:3993", WHATSAPP_TOKEN: TOKEN, WHATSAPP_PHONE_NUMBER_ID: "555", WHATSAPP_APP_SECRET: "as", WHATSAPP_VERIFY_TOKEN: "vt", ...mapEnv(3995), ...env }, stdio: "ignore" });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(U + "/api/search")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
}
/** The embedded database belongs to one process at a time, so the shop pauses while we look or change something. */
async function db<T extends object = Json>(sql: string, v: unknown[] = [], env = {}) { await stop(); const d = new PGlite(dir); let rows: T[]; try { rows = (await d.query<T>(sql, v)).rows; } finally { await d.close(); } await start(env); return rows; }
const post = async (p: string, b: unknown) => { const r = await fetch(U + p, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.2.${who % 200}.${++who % 250}` }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
type Placed = { number: string; access: string; phone: string; email: string; razorpay: { orderId: string; amount: number } };
const order = async (method: string, extra: Json = {}): Promise<Placed> => { const phone = String(9200000000 + ++who), email = `c${who}@example.com`, r = await post("/api/checkout", { name: "Meena Raj", email, phone, address: { line1: "1 km Street", line2: "", city: "Chennai", state: "Tamil Nadu", pin: "600127" }, method, lines: [{ variantId: item, qty: 2 }], ref: crypto.randomUUID(), whatsapp: true, ...extra }); assert.equal(r.status, 200, JSON.stringify(r.body)); return { ...r.body, phone, email }; };
const payFor = (o: Placed, status = "captured") => { const p = { id: `pay_${o.number}`, order_id: o.razorpay.orderId, status, amount: o.razorpay.amount, currency: "INR" }; pays.set(p.id, p); return p; };
const hook = async (o: Placed, event = "payment.captured", status = "captured", id = String(Math.random())) => { const raw = JSON.stringify({ event, payload: { payment: { entity: payFor(o, status) } } }); return (await fetch(U + "/api/webhooks/razorpay", { method: "POST", headers: { "x-razorpay-signature": hmac(raw, "h"), "x-razorpay-event-id": id }, body: raw })).status; };
const verify = (o: Placed) => { const p = payFor(o); return post("/api/payments/verify", { razorpay_order_id: p.order_id, razorpay_payment_id: p.id, razorpay_signature: hmac(`${p.order_id}|${p.id}`, "s") }); };
const until = async (f: () => boolean, s = 15) => { for (let i = 0; i < s * 10 && !f(); i++) await new Promise((r) => setTimeout(r, 100)); };
const quiet = () => new Promise((r) => setTimeout(r, 1200));
const mailTo = (o: Placed) => mails.filter((m) => m.to === o.email), waTo = (o: Placed) => wa.filter((m) => m.to === `91${o.phone}`);
const open = (o: { number: string }, q = "", cookie = "") => fetch(`${U}/api/invoices/${o.number}?${q}`, { headers: cookie ? { cookie } : {} });
const words = (m: { raw: string }) => { const b = m.raw.slice(0, m.raw.indexOf("JVBERi0") + 1 || undefined).replace(/=\?UTF-8\?Q\?(.*?)\?=\s*/g, (_, x) => x.replace(/_/g, " ")).replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); return Buffer.from(b, "latin1").toString("utf8"); };
const report = async (b: Json, secret = "as") => { const raw = JSON.stringify({ entry: [{ changes: [{ value: b }] }] }); return (await fetch(U + "/api/webhooks/whatsapp", { method: "POST", headers: { "x-hub-signature-256": "sha256=" + hmac(raw, secret) }, body: raw })).status; };
const notes = (o: Placed) => db<{ channel: string; status: string; error: string; doc: string; tries: number; delivered_at: Date | null; read_at: Date | null; provider_id: string }>("select n.* from notifications n join invoices i on i.id = n.invoice_id join orders o on o.id = i.order_id where o.number = $1 order by n.channel, n.created_at", [o.number]);

before(async () => {
  const rzp = createServer((q, r) => { q.on("data", () => {}); q.on("end", () => { r.setHeader("Content-Type", "application/json"); if (q.url === "/orders") return r.end(JSON.stringify({ id: `order_${++made}` })); const p = pays.get(q.url!.split("/")[2]); if (!p) { r.statusCode = 404; return r.end("{}"); } r.end(JSON.stringify(p)); }); }).listen(3992);
  const meta = createServer((q, r) => { const c: Buffer[] = []; q.on("data", (d) => c.push(d)); q.on("end", () => { const b = Buffer.concat(c); r.setHeader("Content-Type", "application/json"); if (q.headers.authorization !== `Bearer ${TOKEN}`) { r.statusCode = 401; return r.end(JSON.stringify({ error: { message: "bad token", code: 190 } })); }
    if (q.url === "/555/media") { media.push({ pdf: b.includes("%PDF-") && b.includes("application/pdf"), name: b.toString("latin1").match(/filename="([^"]+)"/)?.[1] ?? "" }); return r.end(JSON.stringify({ id: `media_${media.length}` })); }
    if (waError) { r.statusCode = waError.status; return r.end(JSON.stringify({ error: waError.body })); }
    wa.push(JSON.parse(b.toString())); r.end(JSON.stringify({ messages: [{ id: `wamid.${wa.length}` }] })); }); }).listen(3993);
  servers = [rzp, meta, smtp().listen(3994), mapServer(3995)];
  await start();
  const h = (await (await fetch(`${U}/product/heavyweight-blank-tee`)).text()).replace(/\\"/g, '"'); item = (JSON.parse(h.match(/"variants":(\[\{.*?\}\])/)![1]) as { id: string; stock: number }[]).sort((a, b) => b.stock - a.stock)[0].id;
  await db("update variants set stock = 900 where id = $1", [item]);
});
after(async () => { await stop(); for (const s of servers) s.close(); });

let first: Placed;
test("a verified payment makes one numbered invoice and sends it by email and WhatsApp", async () => {
  const o = (first = await order("razorpay")); await quiet(); assert.equal(mailTo(o).length, 0, "nothing before payment"); assert.equal((await open(o, `key=${o.access}`)).status, 404);
  assert.equal((await verify(o)).body.status, "paid"); await until(() => mailTo(o).length > 0 && waTo(o).length > 0);
  const m = mailTo(o)[0], text = words(m); assert.equal(mailTo(o).length, 1);
  assert.match(m.raw, /application\/pdf/); assert.match(m.raw, /Invoice-TD-\d\d-\d\d-00001\.pdf/); assert.match(m.raw, /JVBERi0/, "the PDF itself, in base64");
  assert.match(text, new RegExp(`Order #${o.number}`)); assert.match(text, /We have received your payment/); assert.match(text, new RegExp(`pay_${o.number}`)); assert.ok(text.includes(`/order/${o.number}?key=${o.access}`), "the link works for guests");
  const w = waTo(o)[0] as { type: string; template: { name: string; components: { parameters: { text?: string; document?: { id: string; filename: string } }[] }[] } };
  assert.equal(w.type, "template"); assert.equal(w.template.name, "thread_den_invoice"); assert.match(w.template.components[0].parameters[0].document!.filename, /^Invoice-TD-.*\.pdf$/); assert.deepEqual(w.template.components[1].parameters.map((p) => p.text), ["Meena", o.number, (o.razorpay.amount / 100).toLocaleString("en-IN")]); assert.ok(media.at(-1)!.pdf);
  const [i] = await db<{ number: string; data: InvoiceData; payment_ref: string; file: string; paid_at: Date }>("select i.* from invoices i join orders o on o.id = i.order_id where o.number = $1", [o.number]);
  assert.match(i.number, /^TD\/\d\d-\d\d\/00001$/); assert.ok(i.number.length <= 16); assert.equal(i.payment_ref, `pay_${o.number}`); assert.ok(i.paid_at); assert.equal(i.data.total, o.razorpay.amount); assert.equal(i.data.customer.phone, o.phone); assert.equal(i.data.lines[0].name, "Heavyweight Blank Tee"); assert.equal(i.data.lines[0].qty, 2); assert.equal(i.data.tax, null, "no GST is made up");
  assert.ok(readdirSync(path.join(root, "invoices")).some((f) => i.file.endsWith(f)));
});
test("repeated and simultaneous payment messages change nothing", async () => {
  const o = await order("razorpay"); await Promise.all([hook(o, "payment.captured", "captured", "ev1"), hook(o, "order.paid"), verify(o), hook(o, "payment.captured", "captured", "ev1")]); await hook(o); await hook(first); await until(() => waTo(o).length > 0 && mailTo(o).length > 0); await quiet();
  assert.equal(mailTo(o).length, 1); assert.equal(waTo(o).length, 1); assert.equal(mailTo(first).length, 1);
  const [{ n }] = await db<{ n: number }>("select count(*)::int as n from invoices i join orders o on o.id = i.order_id where o.number = $1", [o.number]); assert.equal(n, 1);
});
test("many orders paid at the same moment get different numbers without gaps", async () => {
  const os = await Promise.all(Array.from({ length: 8 }, () => order("razorpay"))); assert.ok((await Promise.all(os.map((o) => hook(o)))).every((s) => s === 200)); await until(() => os.every((o) => mailTo(o).length > 0));
  const rows = await db<{ number: string }>("select number from invoices order by number"); assert.deepEqual(rows.map((r) => Number(r.number.split("/")[2])), Array.from({ length: 10 }, (_, i) => i + 1));
});
test("a failed, pending or forged payment never makes an invoice", async () => {
  const o = await order("razorpay"); await hook(o, "payment.failed", "failed"); await hook(o, "payment.captured", "authorized");
  const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: payFor(o) } } }); assert.equal((await fetch(U + "/api/webhooks/razorpay", { method: "POST", headers: { "x-razorpay-signature": hmac(raw, "wrong") }, body: raw })).status, 401);
  await quiet(); assert.equal(mailTo(o).length + waTo(o).length, 0); assert.equal((await open(o, `key=${o.access}`)).status, 404); assert.equal((await db("select 1 from invoices i join orders o on o.id = i.order_id where o.number = $1", [o.number])).length, 0);
});
test("only the customer who ordered can open an invoice", async () => {
  const other = await order("razorpay"); await hook(other);
  const ok = await open(first, `key=${first.access}`); assert.equal(ok.status, 200); assert.equal(ok.headers.get("content-type"), "application/pdf"); assert.match(ok.headers.get("cache-control")!, /no-store/); assert.equal(Buffer.from(await ok.arrayBuffer()).toString("latin1", 0, 5), "%PDF-");
  for (const q of ["", "key=", "key=x", `key=${other.access}`]) assert.equal((await open(first, q)).status, 404, q);
  assert.equal((await open(first, `key=${first.access}&doc=receipt`)).status, 404); assert.equal((await fetch(`${U}/invoices/x.pdf`)).status, 404);
  assert.match(await (await fetch(`${U}/order/${first.number}?key=${first.access}`)).text(), /Download invoice/);
});
test("cash on delivery: marked as not paid first, a receipt once the cash is collected", async () => {
  const o = await order("cod"); await until(() => mailTo(o).length > 0 && waTo(o).length > 0);
  assert.match(words(mailTo(o)[0]), /To pay on delivery/); assert.doesNotMatch(words(mailTo(o)[0]), /received your payment/); assert.equal((waTo(o)[0].template as Json).name, "thread_den_invoice_cod");
  const [i] = await db<{ data: InvoiceData; paid_at: Date | null; payment_status: string }>("select i.data, i.paid_at, o.payment_status from invoices i join orders o on o.id = i.order_id where o.number = $1", [o.number]);
  assert.equal(i.paid_at, null); assert.equal(i.payment_status, "cod_due"); assert.equal(i.data.payment.status, "due"); assert.equal((await open(o, `key=${o.access}&doc=receipt`)).status, 404);
});
test("without the customer's yes there is no WhatsApp message, only email", async () => {
  const o = await order("razorpay", { whatsapp: false }); await hook(o); await until(() => mailTo(o).length > 0); await quiet(); assert.equal(waTo(o).length, 0); assert.deepEqual((await notes(o)).map((n) => n.channel), ["email"]);
});
test("a failed email is recorded and tried again without a second invoice", async () => {
  mailDown = true; const o = await order("razorpay"); await hook(o); await until(() => waTo(o).length > 0); await quiet();
  let e = (await notes(o)).find((n) => n.channel === "email")!; assert.equal(e.status, "queued"); assert.equal(e.tries, 1); assert.match(e.error, /try later/); assert.equal(mailTo(o).length, 0);
  mailDown = false; const sweep = () => fetch(U + "/api/cron/sweep", { headers: { Authorization: "Bearer sweep" } }); await sweep(); await quiet(); assert.equal(mailTo(o).length, 0, "not before its time");
  await db("update notifications set next_try = now() where status = 'queued'"); await Promise.all([sweep(), sweep()]); await until(() => mailTo(o).length > 0); await quiet(); assert.equal(mailTo(o).length, 1);
  e = (await notes(o)).find((n) => n.channel === "email")!; assert.equal(e.status, "sent"); assert.equal(e.error, null); assert.equal(waTo(o).length, 1, "WhatsApp wasn't repeated");
});
test("WhatsApp: a refusal is a failure, and sent or delivered is only what WhatsApp reports", async () => {
  waError = { status: 400, body: { message: "Template name does not exist", code: 132001 } }; const bad = await order("razorpay"); await hook(bad); await until(() => mailTo(bad).length > 0); await quiet(); waError = null;
  const f = (await notes(bad)).find((n) => n.channel === "whatsapp")!; assert.equal(f.status, "failed"); assert.match(f.error, /Template name does not exist/); assert.ok(!f.error.includes(TOKEN)); assert.equal(mailTo(bad).length, 1, "email doesn't depend on it");
  waError = { status: 429, body: { message: "Too many", code: 130429 } }; const busy = await order("razorpay"); await hook(busy); await until(() => mailTo(busy).length > 0); await quiet(); waError = null; assert.equal((await notes(busy)).find((n) => n.channel === "whatsapp")!.status, "queued");
  const o = await order("razorpay"); await hook(o); await until(() => waTo(o).length > 0); await quiet(); const get = async () => (await notes(o)).find((n) => n.channel === "whatsapp")!;
  const a = await get(); assert.equal(a.status, "accepted"); const say = (status: string, x: Json = {}) => ({ statuses: [{ id: a.provider_id, status, timestamp: "1798700000", ...x }] });
  assert.equal(await report(say("delivered"), "wrong"), 401); assert.equal((await get()).status, "accepted");
  await report(say("delivered")); await report(say("sent")); let n = await get(); assert.equal(n.status, "delivered", "an older report doesn't move it back"); assert.ok(n.delivered_at); await report(say("read")); await report(say("failed")); n = await get(); assert.equal(n.status, "read");
  await report({ messages: [{ from: `91${o.phone}`, type: "text", text: { body: "Stop" } }] }); assert.equal((await db<{ whatsapp_opt_in: null }>("select whatsapp_opt_in from orders where number = $1", [o.number]))[0].whatsapp_opt_in, null);
  assert.equal(await (await fetch(`${U}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42`)).text(), "42"); assert.equal((await fetch(`${U}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42`)).status, 403);
});
test("wrong GST settings stop the invoice, never the payment; right ones print the tax", async () => {
  await start({ GSTIN: "27AAPFU0939F1ZV", GST_LEGAL_NAME: "Test", GST_RATES: "" }); const o = await order("razorpay"); assert.equal((await verify(o)).body.status, "paid"); await until(() => mailTo(o).length > 0); assert.match(words(mailTo(o)[0]), /is confirmed/); assert.equal((await open(o, `key=${o.access}`)).status, 404);
  await start({ GSTIN: "27AAPFU0939F1ZV", GST_LEGAL_NAME: "Test", GST_RATES: "1000:10,*:20", GST_HSN: "tees:1234" }); const p = await order("razorpay"); await verify(p); await until(() => mailTo(p).length > 0);
  const [{ data: d }] = await db<{ data: InvoiceData }>("select i.data from invoices i join orders o on o.id = i.order_id where o.number = $1", [p.number]); assert.equal(d.tax!.inter, true, "Maharashtra to Tamil Nadu"); assert.equal(d.tax!.lines[0].hsn, "1234"); assert.equal(d.tax!.totals.reduce((n, t) => n + t.taxable + t.tax, 0), d.total);
});
test("GST arithmetic: equal halves, discounts shared out, nothing gained or lost", () => {
  assert.ok(gstinOk("27AAPFU0939F1ZV")); assert.ok(!gstinOk("27AAPFU0939F1ZW")); assert.equal(taxSetup({}), null); assert.equal(typeof taxSetup({ GSTIN: "abc" }), "string"); assert.equal(typeof taxSetup({ GSTIN: "27AAPFU0939F1ZV", GST_LEGAL_NAME: "T", GST_RATES: "1000:5" }), "string");
  const s = taxSetup({ GSTIN: "27AAPFU0939F1ZV", GST_LEGAL_NAME: "T", GST_RATES: "1000:10,*:20" }) as TaxSetup;
  for (let k = 1; k < 200; k++) { const lines = [{ price: 99900 + k * 137, qty: (k % 3) + 1, category: null }, { price: 7 * k + 101, qty: 2, category: null }], sub = lines.reduce((n, l) => n + l.price * l.qty, 0), off = Math.floor((sub * (k % 90)) / 100), t = workOutTax(s, lines, off, 7900, "Maharashtra"); assert.equal(share(lines.map((l) => l.price * l.qty), off).reduce((a, b) => a + b, 0), off); assert.equal(t.totals.reduce((n, x) => n + x.taxable + x.tax, 0), sub - off + 7900); assert.ok(t.totals.every((x) => x.tax % 2 === 0)); assert.equal(t.inter, false); }
  assert.equal(workOutTax(s, [{ price: 110000, qty: 1, category: null }], 0, 0, "Kerala").lines[0].rate, 10, "1,000 without tax is still in the lower rate"); assert.equal(workOutTax(s, [{ price: 110200, qty: 1, category: null }], 0, 0, "Kerala").lines[0].rate, 20);
});
test("phone numbers get the country code, and a PDF survives long orders and Tamil names", async () => {
  assert.equal(waNumber("9876543210"), "919876543210"); assert.equal(waNumber("+91 98765 43210"), "919876543210"); assert.equal(waNumber("09876543210"), "919876543210"); assert.equal(waNumber("12345"), null);
  const d: InvoiceData = { number: "T", date: new Date().toISOString(), seller: { name: "Thread Den", legalName: null, gstin: null, address: ["A"], email: "a@example.com", phone: "1" }, order: { number: "T", placedAt: new Date().toISOString() }, payment: { method: "cod", status: "due", ref: null, paidAt: null }, customer: { name: "மீனா राज Zoë 名", phone: "9876543210", email: "m@example.com", address: { line1: "x".repeat(200), city: "சென்னை", state: "Tamil Nadu", pin: "600001" } }, lines: Array.from({ length: 50 }, (_, i) => ({ name: `Piece ${i} ${"long name ".repeat(i % 8)}`, color: "Black", size: "M", qty: 1, price: 100, image: null })), subtotal: 5000, discount: 0, coupon: null, shipping: 0, total: 5000, tax: null };
  const b = await drawPdf(d); assert.equal(b.toString("latin1", 0, 5), "%PDF-"); assert.ok((b.toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? []).length >= 3);
});
