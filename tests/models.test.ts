/** Photo to 3D, end to end on the built shop, with a stand-in for Meshy. No real request is made and no credit is spent. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { mapEnv, mapServer } from "./map-stand-in";
import test, { after, before } from "node:test";
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";
import { standIn, type Mode } from "./meshy-stand-in";

const PORT = 3987, URL_ = `http://localhost:${PORT}`, KEY = "msy_test_secret_key", dir = mkdtempSync(path.join(tmpdir(), "td-m-"));
process.env.PGLITE_DIR = path.join(dir, "pg"); process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
let app: ChildProcess, glb: Buffer, admin = "", shopper = "", log = "";
const meshy = standIn(3988, KEY, () => glb, 1), S = meshy.state;
const ids = { product: "", black: "", white: "", bare: "" };

async function makeGlb() {
  const d = new Document(), b = d.createBuffer(), n = 12, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { pos.push(x * 5, y * 6, Math.sin(x) * 2); uv.push(x / n, 1 - y / n); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * (n + 1) + x; idx.push(i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1); }
  const png = await sharp({ create: { width: 3000, height: 3000, channels: 3, background: "#884422" } }).composite([{ input: Buffer.from('<svg width="900" height="900"><circle cx="450" cy="450" r="400" fill="#fff"/></svg>') }]).png().toBuffer();
  const m = d.createMaterial("fabric").setBaseColorTexture(d.createTexture().setImage(png).setMimeType("image/png")); // metal by default, and a name the shop would tint
  const p = d.createPrimitive().setMaterial(m).setIndices(d.createAccessor().setType("SCALAR").setArray(new Uint16Array(idx)).setBuffer(b)).setAttribute("POSITION", d.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(b)).setAttribute("TEXCOORD_0", d.createAccessor().setType("VEC2").setArray(new Float32Array(uv)).setBuffer(b));
  d.createScene().addChild(d.createNode().setMesh(d.createMesh().addPrimitive(p)));
  return Buffer.from(await new NodeIO().writeBinary(d));
}
const ask = async (body: unknown, cookie = admin) => { const r = await fetch(`${URL_}/api/admin/models`, { method: "POST", headers: body instanceof FormData ? { Cookie: cookie } : { "Content-Type": "application/json", Cookie: cookie }, body: body instanceof FormData ? body : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
type Job = { id: string; colorId: string; status: string; approval: string; progress: number | null; error: string | null; errorKind: string | null; canResume: boolean; credits: number | null; modelUrl: string | null };
const look = async () => (await (await fetch(`${URL_}/api/admin/models?product=${ids.product}`, { headers: { Cookie: admin } })).json()) as { jobs: Job[]; provider: object; colors: { id: string; modelUrl: string | null; photosOnly: boolean }[] };
const wait = async (id: string, until: (j: Job) => boolean = (j) => ["ready", "failed", "cancelled"].includes(j.status), s = 40) => { for (let i = 0; i < s * 4; i++) { const j = (await look()).jobs.find((x) => x.id === id)!; if (until(j)) return j; await new Promise((r) => setTimeout(r, 250)); } throw new Error("the job never ended"); };
const make = async (mode: Mode, extra: Partial<typeof S> = {}, color = ids.black) => { Object.assign(S, { mode, busyLeft: 0, badLeft: 0, ...extra }); const r = await ask({ do: "generate", color }); assert.equal(r.status, 200, r.body.error); return r.body.job as string; };
const shop = async () => { const h = await (await fetch(`${URL_}/product/test-oversized-tee`)).text(); return h.replace(/\\"/g, '"'); };
const colorOf = (h: string, name: string) => JSON.parse(h.match(/"colors":(\[\{.*?\}\]),"variants"/)![1]).find((c: { name: string }) => c.name === name) as { view: string; modelUrl: string | null; photos: { url: string }[]; ai: boolean };
const photo = async (w = 900, h = 1200, color = "#333333") => new Blob([new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: color } }).composite([{ input: await sharp({ create: { width: Math.round(w / 2), height: Math.round(h / 2), channels: 3, background: "#ffffff" } }).png().toBuffer() }]).jpeg().withExif({ IFD0: { Copyright: "WHERE-I-LIVE" } }).toBuffer())], { type: "image/jpeg" });
const upload = async (b: Blob, name = "a.jpg", cookie = admin) => { const f = new FormData(); f.append("file", b, name); const r = await fetch(`${URL_}/api/admin/photos`, { method: "POST", headers: { Cookie: cookie }, body: f }); return { status: r.status, body: await r.json() }; };
const start = async (more: Record<string, string> = {}) => {
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, SMTP_HOST: "", DATA_DIR: dir, NEXT_PUBLIC_SITE_URL: URL_, MESHY_API_KEY: KEY, MESHY_API_BASE: "http://localhost:3988", MODEL_JOB_MINUTES: "0.12", CRON_SECRET: "sweep_secret", ...mapEnv(3986), ...more }, stdio: ["ignore", "ignore", "pipe"] });
  app.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(URL_ + "/api/search")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
};
const stop = () => new Promise<void>((ok) => { app.once("exit", () => ok()); app.kill("SIGKILL"); });

let map: Server;
before(async () => {
  map = mapServer(3986);
  glb = await makeGlb();
  const { getHandle, readSchema, schema: s } = await import("../src/db/index"), { seedIfEmpty } = await import("../src/db/seed"), h = await getHandle(), db = h.db;
  await h.exec(readSchema()); await h.exec(readSchema()); // twice: updating must be repeatable
  await seedIfEmpty(db);
  const person = async (role: "admin" | "customer") => { const t = randomBytes(24).toString("hex"), [u] = await db.insert(s.users).values({ email: `${role}-${Date.now()}@models.test`, name: role, passwordHash: "x", role }).returning(); await db.insert(s.sessions).values({ id: createHash("sha256").update(t).digest("hex"), userId: u.id, expiresAt: new Date(Date.now() + 864e5) }); return `td_session=${t}`; };
  admin = await person("admin"); shopper = await person("customer");
  const [p] = await db.insert(s.products).values({ slug: "test-oversized-tee", name: "Test Oversized Tee", category: "tees", kind: "photo", price: 99900, costPrice: 41357, sku: "SECRETSKU" }).returning(); ids.product = p.id;
  const col = async (name: string, hex: string, position: number, pics: string[]) => { const [c] = await db.insert(s.productColors).values({ productId: p.id, name, hex, position, imageFront: pics[0], imageBack: pics[1] }).returning(); for (const [i, url] of pics.entries()) await db.insert(s.productImages).values({ productId: p.id, colorId: c.id, url, angle: i ? "back" : "front", position: i }); await db.insert(s.variants).values([{ productId: p.id, colorId: c.id, size: "M", stock: 5, sku: `T-${name}-M` }, { productId: p.id, colorId: c.id, size: "L", stock: 5, sku: `T-${name}-L`, active: name !== "White" }]); return c.id; };
  const m = "/media/products/unbroken-kolam-tee/";
  ids.black = await col("Black", "#151515", 0, [`${m}black-front.webp`, `${m}black-back.webp`]); ids.white = await col("White", "#F1ECE0", 1, [`${m}bone-front.webp`]); ids.bare = await col("Bare", "#777777", 2, []);
  await h.close(); (globalThis as { __tdb?: unknown }).__tdb = undefined;
  await start();
});
after(async () => { app?.kill(); map?.close(); meshy.server.close(); meshy.server.closeAllConnections(); if (process.env.TEST_DATABASE_URL) { const { getHandle, schema: s } = await import("../src/db/index"), { eq } = await import("drizzle-orm"), h = await getHandle(); await h.db.delete(s.products).where(eq(s.products.id, ids.product)); await h.close(); } rmSync(dir, { recursive: true, force: true }); });

test("only admins can upload photos or touch models", async () => {
  for (const c of ["", shopper]) { const want = c ? 403 : 401; assert.equal((await ask({ do: "generate", color: ids.black }, c)).status, want); assert.equal((await upload(await photo(), "a.jpg", c)).status, want); assert.equal((await fetch(`${URL_}/api/admin/models?product=${ids.product}`, { headers: { Cookie: c } })).status, want); }
  assert.equal((await fetch(`${URL_}/api/admin/models`, { method: "POST", headers: { Cookie: admin, Origin: "https://evil.example", "Content-Type": "application/json" }, body: "{}" })).status, 403);
  assert.equal(S.creates, 0);
});
test("photos: checked, stripped of location data, originals never public, nothing generated by uploading", async () => {
  const r = await upload(await photo()); assert.equal(r.status, 200, r.body.error); assert.match(r.body.url, /^\/uploads\/[0-9a-f-]{36}\.webp$/);
  const pub = Buffer.from(await (await fetch(URL_ + r.body.url)).arrayBuffer()); assert.ok(!pub.includes("WHERE-I-LIVE")); assert.ok(r.body.original);
  assert.equal((await fetch(`${URL_}/uploads/${r.body.original}`)).status, 404); assert.equal((await fetch(`${URL_}/originals/${r.body.original}`)).status, 404);
  assert.match((await upload(new Blob(["GIF89a nonsense"]), "a.gif")).body.error, /JPG, PNG or WebP/);
  assert.match((await upload(new Blob([new Uint8Array((await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>')).gif().toBuffer()))]), "a.jpg")).body.error, /JPG, PNG or WebP/);
  assert.match((await upload(new Blob([Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic0000heic")])]), "a.heic")).body.error, /HEIC/);
  assert.match((await upload(await photo(120, 160))).body.error, /only 120 × 160/);
  assert.equal(S.creates, 0);
});
test("generate, look, approve: customers see nothing before approval, and only that colour changes", async () => {
  assert.equal(colorOf(await shop(), "Black").view, "photos");
  const r = await Promise.all(Array.from({ length: 5 }, () => ask({ do: "generate", color: ids.black }))); // five quick clicks
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409, 409, 409]);
  const id = r.find((x) => x.status === 200)!.body.job, seen = new Set<number>();
  const j = await wait(id, (x) => { if (x.progress !== null) seen.add(x.progress); return x.status === "ready" || x.status === "failed"; });
  assert.equal(j.status, "ready", j.error ?? ""); assert.equal(S.creates, 1); assert.equal(j.credits, 30); assert.ok([...seen].every((n) => [30, 60, 90, 100].includes(n)), "progress is what the service reported");
  assert.equal(S.last!.image_urls.length, 2); assert.equal(S.last!.image_enhancement, false);
  assert.equal(colorOf(await shop(), "Black").view, "photos", "not live before approval");
  assert.equal((await ask({ do: "approve", job: id, yaw: 1.5 })).status, 200);
  const h = await shop(), b = colorOf(h, "Black"), w = colorOf(h, "White"); assert.equal(b.view, "model"); assert.equal(b.modelUrl, j.modelUrl); assert.equal(b.ai, true); assert.equal(w.view, "photos"); assert.equal(w.modelUrl, null);
  const f = Buffer.from(await (await fetch(URL_ + j.modelUrl)).arrayBuffer()), g = JSON.parse(f.toString("utf8", 20, 20 + f.readUInt32LE(12)));
  assert.equal(g.materials[0].pbrMetallicRoughness.metallicFactor, 0); assert.ok(!/fabric|tint/.test(g.materials[0].name), "never recoloured"); assert.equal(g.images[0].mimeType, "image/webp"); assert.ok(f.length < glb.length);
});
test("purchase price, SKU and the API key never reach customers", async () => {
  const h = await shop(), all = h + (await (await fetch(URL_ + "/shop")).text()) + (await (await fetch(URL_ + "/api/search")).text());
  for (const x of ["41357", "costPrice", "SECRETSKU", KEY]) assert.ok(!all.includes(x), x);
  assert.ok(!JSON.stringify(await look()).includes(KEY)); assert.ok(!log.includes(KEY));
});
test("photos instead of 3D and back, reject takes a live model down, an old model can return", async () => {
  await ask({ do: "photos", color: ids.black, on: true }); assert.equal(colorOf(await shop(), "Black").view, "photos");
  await ask({ do: "photos", color: ids.black, on: false }); assert.equal(colorOf(await shop(), "Black").view, "model");
  const id = (await look()).jobs[0].id; await ask({ do: "reject", job: id }); assert.equal(colorOf(await shop(), "Black").view, "photos");
  await ask({ do: "approve", job: id, yaw: 0 }); assert.equal(colorOf(await shop(), "Black").view, "model");
});
test("a failed generation says why, keeps the live model and can be tried again", async () => {
  const n = S.creates, j = await wait(await make("taskfail")); assert.equal(j.status, "failed"); assert.match(j.error!, /plain background/); assert.equal(j.credits, 0); assert.equal(j.canResume, false);
  assert.equal(colorOf(await shop(), "Black").view, "model"); assert.equal((await wait(await make("ok"))).status, "ready"); assert.equal(S.creates, n + 2);
});
test("no credits, wrong key and a service that is down: clear words, no charge, no endless wait", async () => {
  const n = S.creates, a = await wait(await make("poor")); assert.match(a.error!, /credits/); const b = await wait(await make("badkey")); assert.match(b.error!, /MESHY_API_KEY/);
  const c = await wait(await make("down"), undefined, 70); assert.equal(c.status, "failed"); assert.match(c.error!, /trouble/); assert.equal(S.creates, n);
});
test("a busy service means waiting for a place, not failing", async () => { const n = S.creates, j = await wait(await make("busy", { busyLeft: 2 })); assert.equal(j.status, "ready"); assert.equal(S.creates, n + 1); });
test("a connection lost after the request arrived never pays twice", async () => { const n = S.creates, j = await wait(await make("lost")); assert.equal(j.status, "ready", j.error ?? ""); assert.equal(S.creates, n + 1); });
test("interrupted downloads are repeated; when they keep failing, fetching again is free", async () => {
  assert.equal((await wait(await make("cutoff", { badLeft: 2 }))).status, "ready");
  const n = S.creates + 1, j = await wait(await make("nofile", { badLeft: 4 }), undefined, 60); assert.equal(j.status, "failed"); assert.equal(j.canResume, true); assert.equal(j.credits, 30);
  assert.equal((await ask({ do: "retry", job: j.id })).status, 200); assert.equal((await wait(j.id)).status, "ready"); assert.equal(S.creates, n, "no second charge");
});
test("a file that isn't a model never gets through", async () => {
  const j = await wait(await make("badfile", { badLeft: 1 })); assert.equal(j.status, "failed"); assert.match(j.error!, /usable 3D model/); assert.equal(j.modelUrl, null); assert.equal((await ask({ do: "approve", job: j.id, yaw: 0 })).status, 409);
});
test("nothing waits forever", async () => { const j = await wait(await make("stuck")); assert.equal(j.status, "failed"); assert.equal(j.errorKind, "timeout"); assert.equal(j.canResume, true); });
test("cancel works while queued and is honest once the work has begun", async () => {
  const id = await make("queue"); await wait(id, (x) => x.status === "processing"); assert.equal((await ask({ do: "cancel", job: id })).status, 200); { const c = await wait(id, (x) => x.status === "cancelled", 5); assert.equal(c.error, null); assert.equal(c.credits, 0); }
  const b = await make("stuck"); await wait(b, (x) => x.progress !== null); const r = await ask({ do: "cancel", job: b }); assert.equal(r.status, 409); assert.match(r.body.error, /already started/); await wait(b);
});
test("a colour without photos is refused before any request", async () => { const n = S.creates, r = await ask({ do: "generate", color: ids.bare }); assert.equal(r.status, 400); assert.match(r.body.error, /front photo/); assert.equal(S.creates, n); });
test("the shop restarting in the middle of a job doesn't lose it", async () => {
  const n = S.creates, id = await make("ok"); await wait(id, (x) => x.status === "processing"); await stop(); await start();
  if (!process.env.TEST_DATABASE_URL) assert.equal((await fetch(`${URL_}/api/cron/sweep`, { headers: { Authorization: "Bearer sweep_secret" } })).status, 200);
  assert.equal((await wait(id, undefined, 60)).status, "ready"); assert.equal(S.creates, n + 1);
});
test("an admin's own GLB is checked and also needs approval", async () => {
  const send = (b: Buffer) => { const f = new FormData(); f.append("color", ids.white); f.append("file", new Blob([new Uint8Array(b)]), "m.glb"); return ask(f); };
  assert.equal((await send(Buffer.from("hello, not a model at all"))).status, 400); assert.equal((await send(glb.subarray(0, glb.length - 500))).status, 400); assert.equal((await send(glb)).status, 200);
  assert.equal(colorOf(await shop(), "White").view, "photos"); const j = (await look()).jobs[0]; assert.equal(j.colorId, ids.white); await ask({ do: "approve", job: j.id, yaw: 0 }); const w = colorOf(await shop(), "White"); assert.equal(w.view, "model"); assert.equal(w.ai, false);
});
test("sizes that aren't on sale can't be bought, and photo products check out", async () => {
  const h = await shop(), v = JSON.parse(h.match(/"variants":(\[\{.*?\}\])/)![1]) as { id: string; colorId: string; size: string }[]; assert.deepEqual(v.filter((x) => x.colorId === ids.white).map((x) => x.size), ["M"]);
  const r = await fetch(`${URL_}/api/checkout`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": "10.9.9.9" }, body: JSON.stringify({ name: "Test", email: "t@example.com", phone: "9000099999", address: { line1: "1 St", city: "Chennai", state: "Tamil Nadu", pin: "600127" }, method: "cod", lines: [{ variantId: v[0].id, qty: 1 }] }) }); assert.equal(r.status, 200);
});
test("without a key the shop says so, and photos still sell", async () => {
  await stop(); await start({ MESHY_API_KEY: "" }); const n = S.creates, r = await ask({ do: "generate", color: ids.black }); assert.equal(r.status, 503); assert.match(r.body.error, /isn't connected yet.*publish with photos/); assert.equal(S.creates, n); assert.match(await shop(), /Add to bag/);
});
