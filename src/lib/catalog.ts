import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getDb, schema } from "@/db";
import type { Angle, Print } from "@/db/schema";
import { isBuiltIn } from "./config";

export type Photo = { url: string; alt: string; angle: Angle };
/**
 * `view` says what a shopper can turn around in this colour: the built-in garment, a model made for exactly this colour, or nothing but photos.
 * `modelUrl` is only ever a model of this colour. `name` is empty for a product without colour choices.
 */
export type Color = { id: string; name: string; hex: string; ink: string; imageFront: string | null; imageBack: string | null; photos: Photo[]; view: "garment" | "model" | "photos"; modelUrl: string | null; yaw: number; ai: boolean };
export type Variant = { id: string; colorId: string; size: string; stock: number };
export type Category = { id: string; slug: string; name: string; description: string; position: number };
export type Product = {
  id: string; slug: string; name: string; description: string; story: string; category: string; kind: string; brand: string; fabric: string; care: string; fit: string;
  price: number; compareAt: number | null; badge: string | null; collections: string[]; featured: boolean; popularity: number; createdAt: string;
  printFront: Print | null; printBack: Print | null; colors: Color[]; variants: Variant[]; images: { url: string; alt: string }[];
};

export async function loadCategories(): Promise<Category[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.categories.id,
      slug: schema.categories.slug,
      name: schema.categories.name,
      description: schema.categories.description,
      position: schema.categories.position,
    })
    .from(schema.categories)
    .orderBy(asc(schema.categories.position), asc(schema.categories.name));
  return rows;
}

export async function loadProducts(): Promise<Product[]> {
  const db = await getDb();
  const [ps, cs, vs, is] = await Promise.all([
    db.select().from(schema.products).where(eq(schema.products.status, "active")).orderBy(desc(schema.products.createdAt)),
    db.select().from(schema.productColors).orderBy(asc(schema.productColors.position)),
    db.select().from(schema.variants),
    db.select().from(schema.productImages).orderBy(asc(schema.productImages.position)),
  ]);
  return ps.map(({ costPrice: _cost, sku: _sku, modelUrl: shared, modelTints, status: _status, updatedAt: _updated, ...p }) => { // what we paid stays in the admin
    const mine = cs.filter((c) => c.productId === p.id);
    return {
      ...p, createdAt: p.createdAt.toISOString(),
      colors: mine.map((c): Color => {
        const all = is.filter((i) => i.colorId === c.id).map(({ url, alt, angle }) => ({ url, alt: alt || p.name, angle }));
        const photos = all.length ? all : ([[c.imageFront, "front"], [c.imageBack, "back"]] as const).flatMap(([url, angle]) => (url ? [{ url, angle, alt: `${p.name}${c.name ? ` in ${c.name}` : ""}, ${angle}` }] : []));
        // one model for every colour only counts when its cloth takes the colour, so nobody sees a black model for white
        const modelUrl = c.photosOnly ? null : (c.modelUrl ?? (shared && (modelTints || mine.length === 1) ? shared : null));
        const view = c.photosOnly ? "photos" : modelUrl ? "model" : isBuiltIn(p.kind) && !shared ? "garment" : "photos";
        return { id: c.id, name: c.name, hex: c.hex, ink: c.ink, imageFront: c.imageFront, imageBack: c.imageBack, photos, view, modelUrl, yaw: c.modelUrl && modelUrl ? c.modelYaw : 0, ai: view === "model" && !!c.modelUrl && c.modelSource === "ai" };
      }),
      variants: vs.filter((v) => v.productId === p.id && v.active).map(({ id, colorId, size, stock }) => ({ id, colorId, size, stock })),
      images: is.filter((i) => i.productId === p.id && !i.colorId).map(({ url, alt }) => ({ url, alt })),
    };
  }).filter((p) => p.colors.length > 0);
}
/** Cached for a minute and refreshed at once when an admin saves. Checkout never relies on this copy. */
const boot = ((globalThis as unknown as { __tdBoot?: string }).__tdBoot ??= String(Date.now())); // a restart never serves an old database's products
export const getProducts = unstable_cache(loadProducts, ["catalog", boot], { revalidate: 60, tags: ["catalog"] });
export const getCategories = unstable_cache(loadCategories, ["categories", boot], { revalidate: 60, tags: ["catalog"] });
export const getProduct = async (slug: string) => (await getProducts()).find((p) => p.slug === slug) ?? null;

export async function getStock(productId: string) {
  return (await getDb()).select({ id: schema.variants.id, stock: schema.variants.stock }).from(schema.variants).where(eq(schema.variants.productId, productId));
}
export async function getReviews(productId: string) {
  const { reviews: r, users: u } = schema;
  return (await getDb())
    .select({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      verified: r.verified,
      createdAt: r.createdAt,
      author: sql<string>`coalesce(${r.guestName}, ${u.name}, 'Customer')`,
    })
    .from(r)
    .leftJoin(u, eq(u.id, r.userId))
    .where(and(eq(r.productId, productId), eq(r.status, "approved"), eq(r.hidden, false)))
    .orderBy(desc(r.createdAt))
    .limit(50);
}
/** "Frequently bought together": real pairs from past orders, topped up with matching pieces. */
export async function getPairs(p: Product, all: Product[]) {
  const db = await getDb();
  const mine = db.selectDistinct({ id: schema.orderItems.orderId }).from(schema.orderItems).where(eq(schema.orderItems.productId, p.id)).as("mine");
  const rows = await db.select({ productId: schema.orderItems.productId }).from(schema.orderItems).innerJoin(mine, eq(mine.id, schema.orderItems.orderId)).where(and(ne(schema.orderItems.productId, p.id))).limit(400);
  const n = new Map<string, number>();
  rows.forEach((r) => r.productId && n.set(r.productId, (n.get(r.productId) ?? 0) + 1));
  const bought = [...n].sort((a, b) => b[1] - a[1]).map(([id]) => all.find((x) => x.id === id)).filter((x): x is Product => !!x);
  const match = all.filter((x) => x.id !== p.id && x.category !== p.category).sort((a, b) => b.popularity - a.popularity);
  const out: Product[] = [];
  for (const x of [...bought, ...match]) if (!out.includes(x) && out.length < 2 && !out.some((o) => o.category === x.category)) out.push(x);
  return { items: out, fromOrders: bought.length > 0 };
}
