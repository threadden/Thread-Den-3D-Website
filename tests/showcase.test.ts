/** Which products the homepage shows, read from the page of the built shop (npm run build first), against real rows in a throwaway database. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const PORT = 3979, dir = path.join(mkdtempSync(path.join(tmpdir(), "td-show-")), "pg");
let app: ChildProcess | undefined;
/** The embedded database belongs to one process at a time, so the shop stops while rows change. A fresh start also skips the one-minute cache. */
async function stop() { if (!app) return; const gone = new Promise((r) => app!.once("exit", r)); app.kill(); await gone; app = undefined; }
async function home() {
  await stop();
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: "", PGLITE_DIR: dir }, stdio: "ignore" });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/search`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  const h = await (await fetch(`http://localhost:${PORT}/`)).text(), out: Record<string, string[]> = {};
  for (const name of ["New arrivals", "Best sellers", "Our picks", "Graphic tees", "Oversized", "Trending now", "Worth a look"]) {
    const m = h.match(new RegExp(`<section role="group"[^>]*aria-label="${name}"[\\s\\S]*?</section>`));
    if (m) out[name] = [...m[0].matchAll(/<h3[^>]*><a href="\/product\/([^"?]+)/g)].map((x) => x[1]);
  }
  return out;
}
async function change(f: (q: (s: string, v?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<void>) { await stop(); const db = new PGlite(dir); try { await f((s, v) => db.query(s, v) as never); } finally { await db.close(); } }
let k = 0;
const sell = (q: Parameters<Parameters<typeof change>[0]>[0], slug: string, qty: number, pay = "paid", status = "delivered") => q(
  `with o as (insert into orders (number, access_hash, name, email, phone, address, subtotal, total, payment_method, payment_status, status) values ($1,'x','T','t@example.com','9','{}',1,1,'cod',$2,$3) returning id)
   insert into order_items (order_id, product_id, slug, name, color, size, price, qty) select o.id, p.id, p.slug, p.name, 'x', 'M', 1, $4 from o, products p where p.slug = $5`, [`T${++k}`, pay, status, qty, slug]);
after(stop);

test("nothing sold yet: nothing is called a best seller", async () => {
  const h = await home(); assert.equal(h["Best sellers"], undefined); assert.equal(h["Our picks"].length, 5); assert.equal(h["New arrivals"].length, 6);
});
test("only paid, kept orders count, by pieces and not by orders", async () => {
  await change(async (q) => {
    await sell(q, "kolam-tote", 5); await sell(q, "den-crewneck", 1); await sell(q, "den-crewneck", 1, "paid", "shipped"); await sell(q, "den-crewneck", 1, "paid", "confirmed");
    for (const [pay, st] of [["pending", "pending_payment"], ["failed", "pending_payment"], ["cod_due", "shipped"], ["cod_due", "cancelled"], ["paid", "returned"], ["refund_due", "cancelled"], ["refunded", "cancelled"], ["refunded", "delivered"]]) await sell(q, "care-label-tee", 50, pay, st);
  });
  assert.deepEqual((await home())["Best sellers"], ["kolam-tote", "den-crewneck"], "two products sold, so two are shown");
});
test("five at most, in order, without hidden products", async () => {
  await change(async (q) => {
    const { rows } = await q("select slug from products where slug not in ('kolam-tote','den-crewneck') order by slug limit 5");
    for (const [i, r] of rows.entries()) await sell(q, r.slug as string, 20 - i);
    await q("update products set status = 'draft' where slug = $1", [rows[0].slug]);
  });
  const got = (await home())["Best sellers"]; assert.equal(got.length, 5); assert.equal(got[4], "kolam-tote");
});
test("new arrivals follow the products: added, hidden, deleted", async () => {
  await change(async (q) => {
    await q("update products set created_at = now() + interval '1 second' where slug = 'kolam-tote'"); await q("update products set created_at = now() where slug = 'den-crewneck'"); await q("update products set created_at = now() - interval '1 second' where slug = 'heavyweight-blank-tee'");
  });
  assert.deepEqual((await home())["New arrivals"].slice(0, 3), ["kolam-tote", "den-crewneck", "heavyweight-blank-tee"]);
  await change(async (q) => { await q("update products set status = 'draft' where slug = 'kolam-tote'"); await q("delete from products where slug = 'den-crewneck'"); });
  const h = await home(); assert.equal(h["New arrivals"][0], "heavyweight-blank-tee"); assert.equal(h["New arrivals"].length, 6);
  assert.ok(!h["Best sellers"].includes("kolam-tote") && !h["Best sellers"].includes("den-crewneck"));
});
test("graphic tees and oversized follow the tick boxes and the category, never the name", async () => {
  await change(async (q) => {
    await q("update products set name = 'Graphic Oversized Tee', slug = 'only-by-name', collections = '[]' where slug = (select slug from products where status = 'active' and category = 'tees' limit 1)").catch(() => q("update products set name = 'Graphic Oversized Tee', slug = 'only-by-name', collections = '{}' where slug = (select slug from products where status = 'active' and category = 'tees' limit 1)"));
  });
  let h = await home(), rows: Record<string, unknown>[] = [];
  assert.ok(!h["Graphic tees"].includes("only-by-name") && !h["Oversized"].includes("only-by-name"));
  await change(async (q) => { rows = (await q("select slug, category, collections from products where status = 'active'")).rows; });
  const row = (s: string) => rows.find((r) => r.slug === s)!, has = (s: string, c: string) => JSON.stringify(row(s).collections).includes(`"${c}"`);
  assert.ok(h["Graphic tees"].length > 1 && h["Graphic tees"].every((s) => has(s, "graphic") && row(s).category === "tees"));
  assert.ok(h["Oversized"].length > 1 && h["Oversized"].every((s) => has(s, "oversized") && row(s).category !== "accessories"));
  const [first, second] = h["Graphic tees"];
  await change(async (q) => { await q("update variants set stock = 0 where product_id = (select id from products where slug = $1)", [first]); await q("update products set created_at = now() + interval '1 minute' where slug = $1", [h["Graphic tees"].at(-1)]); });
  const later = await home(); assert.ok(!later["Graphic tees"].includes(first), "sold out"); assert.equal(later["Graphic tees"][0], h["Graphic tees"].at(-1) === second ? second : h["Graphic tees"].at(-1), "newest first");
});
test("trending needs real, recent orders or wishlists", async () => {
  let slugs: string[] = [];
  await change(async (q) => { await q("delete from orders"); slugs = (await q("select p.slug from products p where status = 'active' and exists (select 1 from variants v where v.product_id = p.id and v.stock > 0) order by slug")).rows.map((r) => r.slug as string); await sell(q, slugs[0], 90); await q("update orders set created_at = now() - interval '45 days'"); await sell(q, slugs[1], 50, "cod_due", "shipped"); await sell(q, slugs[2], 1); });
  let h = await home(); assert.equal(h["Trending now"], undefined, "one recent sale is not a trend"); assert.equal(h["Worth a look"][0], slugs[2]); assert.equal(h["Worth a look"].length, 6);
  await change(async (q) => { await sell(q, slugs[3], 4); await q("insert into users (email, name, password_hash) values ('w@example.com', 'W', 'x')"); await q("insert into wishlist_items (user_id, product_id) select u.id, p.id from users u, products p where u.email = 'w@example.com' and p.slug = $1", [slugs[4]]); });
  h = await home(); assert.equal(h["Worth a look"], undefined); assert.deepEqual(h["Trending now"], [slugs[3], slugs[2], slugs[4]], "4 sold, 1 sold, 1 saved; the old and unpaid orders don't count");
});
test("a small shop with no sales still fills both places", async () => {
  await change(async (q) => { await q("delete from orders"); await q("delete from products where id not in (select id from products where status = 'active' order by created_at desc limit 3)"); });
  const h = await home(); assert.equal(h["Best sellers"], undefined); assert.equal(h["New arrivals"].length, 3); assert.equal(h["Our picks"].length, 3); h["Our picks"].forEach((x, i) => assert.notEqual(x, h["New arrivals"][i]));
});
