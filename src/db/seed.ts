import { eq, sql } from "drizzle-orm";
import type { Db } from "./index";
import catalog from "./catalog.json";
import * as s from "./schema";

const CARE = "Machine wash cold, inside out, with similar colours. Dry in shade. Iron on the reverse. Do not bleach.";
const FIT: Record<string, string> = {
  tee: "Oversized and boxy with a dropped shoulder. Take your usual size for the intended fit, or one down for a regular fit.",
  tank: "Wide through the body with a deep armhole. Take your usual size.",
  longsleeve: "Oversized, with room to push the sleeves up. Take your usual size.",
  crewneck: "Roomy body gathered at a ribbed hem. Take your usual size.",
  hoodie: "Roomy body, dropped shoulder, ribbed hem. Take your usual size.",
  tote: "38 cm wide and 42 cm tall, with 60 cm handles that fit over the shoulder.",
};

async function seedCoupons(db: Db, now: number) {
  const inserted = await db.insert(s.coupons).values([
    { code: "FIRSTTHREAD", percent: 10, minOrder: 99900, maxDiscount: 50000 },
    { code: "DEN15", percent: 15, minOrder: 299900, maxDiscount: 100000, expiresAt: new Date(now + 60 * 864e5), usageLimit: 200 },
  ]).onConflictDoNothing().returning({ code: s.coupons.code });
  return inserted.length;
}

async function seedOneProduct(db: Db, p: (typeof catalog)[number], k: number, now: number) {
  const print = (a: { art: string; w: number; x: number; y: number } | null) => (a ? { url: `/prints/${a.art}.png`, w: a.w, x: a.x, y: a.y } : null);
  const [row] = await db.insert(s.products).values({
    slug: p.slug, name: p.name, description: p.description, story: p.story, category: p.category, kind: p.kind, fabric: p.fabric, care: p.kind === "tote" ? "Spot clean, or cold wash by hand. Dry flat in shade." : CARE, fit: FIT[p.kind],
    price: p.price * 100, compareAt: p.compareAt ? p.compareAt * 100 : null, badge: p.badge, collections: p.collections, featured: p.featured, popularity: p.popularity,
    printFront: print(p.front), printBack: print(p.back), createdAt: new Date(now - (p.badge === "New" ? k : 40 + k * 3) * 864e5),
  }).onConflictDoNothing().returning({ id: s.products.id });
  if (!row) return false;
  const dir = `/media/products/${p.slug}`;
  await db.insert(s.productImages).values({ productId: row.id, url: `${dir}/detail.webp`, alt: `Close view of the ${p.name}`, position: 0 });
  for (const [ci, c] of p.colors.entries()) {
    const f = c.name.toLowerCase();
    const [col] = await db.insert(s.productColors).values({ productId: row.id, name: c.name, hex: c.hex, ink: c.ink, position: ci, imageFront: `${dir}/${f}-front.webp`, imageBack: `${dir}/${f}-back.webp` }).onConflictDoNothing().returning({ id: s.productColors.id });
    if (!col) continue;
    const sizes = p.kind === "tote" ? ["One size"] : ["S", "M", "L", "XL", "XXL"];
    const limited = p.collections.includes("limited");
    await db.insert(s.variants).values(sizes.map((size, i) => ({
      productId: row.id, colorId: col.id, size, sku: `TD-${p.slug.split("-").map((w) => w.slice(0, 3)).join("").toUpperCase()}-${f.slice(0, 3).toUpperCase()}-${size === "One size" ? "OS" : size}`,
      stock: limited ? [3, 0, 5, 2, 1][(i + ci) % 5] || (sizes.length === 1 ? 9 : 0) : 8 + ((i * 7 + ci * 5 + k * 3) % 17),
    }))).onConflictDoNothing();
  }
  return true;
}

export async function seedIfEmpty(db: Db) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.products);
  if (n > 0) return false;
  const now = Date.now();
  for (const [k, p] of catalog.entries()) await seedOneProduct(db, p, k, now);
  await seedCoupons(db, now);
  return true;
}

/** Safely inserts only catalog products (by slug) and coupons (by code) that do not already exist. Never overwrites existing rows. */
export async function seedCatalogIfMissing(db: Db) {
  const now = Date.now();
  let addedProducts = 0;
  let skippedProducts = 0;
  for (const [k, p] of catalog.entries()) {
    const added = await seedOneProduct(db, p, k, now);
    if (added) addedProducts++;
    else skippedProducts++;
  }
  const addedCoupons = await seedCoupons(db, now);
  return { addedProducts, skippedProducts, addedCoupons };
}

export async function ensureAdmin(db: Db, email: string, password: string) {
  const { hashPassword } = await import("../lib/crypto");
  const e = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const [u] = await db.select().from(s.users).where(eq(s.users.email, e));
  if (u) await db.update(s.users).set({ role: "admin", passwordHash }).where(eq(s.users.id, u.id));
  else await db.insert(s.users).values({ email: e, name: "Store admin", passwordHash, role: "admin" });
}
