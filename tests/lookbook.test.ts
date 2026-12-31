/** The lookbook made in the admin, read from the built shop (npm run build first) against a throwaway database. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const PORT = 3977, dir = path.join(mkdtempSync(path.join(tmpdir(), "td-look-")), "pg"), U = `http://localhost:${PORT}`;
let app: ChildProcess | undefined;
async function stop() { if (!app) return; const gone = new Promise((r) => app!.once("exit", r)); app.kill(); await gone; app = undefined; }
async function start() {
  await stop();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: "", PGLITE_DIR: dir }, stdio: "ignore" });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${U}/api/search`)).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
}
/** Page text without the scripts, so only what a visitor sees counts. The data for the plus symbols travels in the scripts. */
const page = async (p: string) => { const r = await fetch(U + p), h = await r.text(); assert.equal(r.status, 200, p); return { seen: h.replace(/<script[\s\S]*?<\/script>/g, ""), all: h.replace(/\\"/g, '"') }; };
async function change(f: (q: (s: string, v?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<void>) { await stop(); const db = new PGlite(dir); try { await f((s, v) => db.query(s, v) as never); } finally { await db.close(); } }
const add = "insert into looks (src, w, h, title, line, chapter, alt, spots, position, live) values ($1,1000,1500,$2,'','Summer','Own photo',$3::jsonb,$4,$5)";
let kolam = "", tote = "";
after(stop);

test("before the first own look, the samples stand in, on every page", async () => {
  await start();
  const b = await page("/lookbook"); assert.match(b.seen, /After<br\/?>dark/); assert.match(b.seen, /One line, no ends/); assert.match((await page("/")).seen, /One line, no ends/);
});
test("a draft changes nothing for visitors", async () => {
  await change(async (q) => { kolam = (await q("select id from products where slug = 'unbroken-kolam-tee'")).rows[0].id as string; tote = (await q("select id from products where slug = 'kolam-tote'")).rows[0].id as string; await q(add, ["/media/editorial/rail.webp", "Secret draft", "[]", 0, false]); });
  await start(); const b = await page("/lookbook"); assert.ok(!b.all.includes("Secret draft")); assert.match(b.seen, /One line, no ends/);
});
test("the first published look replaces every sample: lookbook, homepage and product page", async () => {
  await change(async (q) => { await q(add, ["/media/editorial/tote.webp", "Sunday market", JSON.stringify([{ x: 40, y: 50, productId: tote, colorId: null }, { x: 60, y: 30, productId: kolam, colorId: null }]), 1, true]); await q(add, ["/media/editorial/night.webp", "Second one", "[]", 2, true]); });
  await start();
  const b = await page("/lookbook"); assert.match(b.seen, /Sunday market/); assert.ok(!/One line, no ends|After<br/.test(b.seen)); assert.ok(b.seen.indexOf("Sunday market") < b.seen.indexOf("Second one"), "in the admin's order"); assert.ok(!b.all.includes("Secret draft"));
  assert.match(b.all, /"slug":"kolam-tote"/); assert.match(b.all, /"slug":"unbroken-kolam-tee"/);
  const h = await page("/"); assert.match(h.seen, /Sunday market/); assert.match(h.seen, /Second one/); assert.ok(!h.seen.includes("One line, no ends"));
  assert.match((await page("/product/kolam-tote")).all, /Own photo/);
});
test("names and prices are the current ones; hidden and deleted products lose their plus", async () => {
  await change(async (q) => { await q("update products set name = 'Renamed tote', price = 123400, compare_at = null where id = $1", [tote]); await q("update products set status = 'draft' where id = $1", [kolam]); });
  await start(); let b = await page("/lookbook"); assert.match(b.all, /"name":"Renamed tote","price":123400/); assert.ok(!b.all.includes("unbroken-kolam-tee"));
  await change(async (q) => { await q("delete from products where id = $1", [tote]); });
  await start(); b = await page("/lookbook"); assert.match(b.seen, /Sunday market/); assert.ok(!b.all.includes("kolam-tote")); assert.ok(!b.seen.includes("Shop the look")); await page("/");
});
test("samples showing products the shop no longer has are dropped, down to a friendly empty page", async () => {
  await change(async (q) => { await q("delete from looks"); });
  await start(); let b = await page("/lookbook"); assert.ok(!b.seen.includes("One line, no ends"), "the kolam tee is hidden"); assert.ok(b.seen.includes("Lookbook"));
  await change(async (q) => { await q("update products set status = 'draft' where id not in (select id from products order by created_at limit 1)"); await q("update products set slug = 'my-own-tee', status = 'active' where id = (select id from products order by created_at limit 1)"); });
  await start(); b = await page("/lookbook"); assert.match(b.seen, /Go to the shop/); await page("/");
});
test("the admin pages are closed to visitors", async () => { for (const p of ["/admin/lookbook", "/admin/lookbook/new"]) { const r = await fetch(U + p, { redirect: "manual" }), h = await r.text(); assert.ok(!h.includes("Add a look") && !h.includes("Tap a garment") && !h.includes("Add a photo"), p); } });
