import "server-only";
import { and, count, desc, eq, inArray, isNotNull, max, sql, sum } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getDb, schema } from "@/db";
import type { GarmentSpec } from "@/components/three/garment";
import type { Product } from "./catalog";
import { productHref } from "./config";

/** What one slide on the homepage needs, and nothing more. */
export type ShowItem = {
  id: string; href: string; name: string; story: string; price: number; compareAt: number | null; note: string; facts: string; out: boolean; hex: string;
  image: string | null; alt: string; /** A photograph with its own background, not a cut-out. */ photo: boolean; /** Only when there is no picture but there is something to turn. */ spec: GarmentSpec | null; ai: boolean;
};

/**
 * Pieces sold per product, most first. Only money that has arrived counts: an online order once Razorpay confirms it, cash on delivery once it is
 * delivered. Unpaid, cancelled, returned and refunded orders are left out. On a tie, the piece that sold most recently leads.
 */
async function loadSales() {
  const { orders: o, orderItems: i } = schema, pieces = sum(i.qty).mapWith(Number), since = (d: number) => sql<number>`coalesce(sum(${i.qty}) filter (where ${o.createdAt} > now() - make_interval(days => ${d}::int)), 0)::int`;
  const rows = await (await getDb()).select({ id: i.productId, pieces, month: since(30), week: since(7) }).from(i).innerJoin(o, eq(o.id, i.orderId))
    .where(and(isNotNull(i.productId), eq(o.paymentStatus, "paid"), inArray(o.status, ["confirmed", "packed", "shipped", "out_for_delivery", "delivered"])))
    .groupBy(i.productId).orderBy(desc(pieces), desc(max(o.createdAt)), i.productId);
  return rows.map((r) => ({ ...r, id: r.id! }));
}
/** How many different customers saved a piece to their wishlist in the last 30 days. Admins don't count. */
async function loadSaves() {
  const { wishlistItems: w, users: u } = schema;
  return (await getDb()).select({ id: w.productId, n: count() }).from(w).innerJoin(u, eq(u.id, w.userId)).where(and(eq(u.role, "customer"), sql`${w.createdAt} > now() - interval '30 days'`)).groupBy(w.productId);
}
const boot = ((globalThis as unknown as { __tdBoot?: string }).__tdBoot ??= String(Date.now()));
/** Worked out at most once a minute, however many people open the homepage. */
const getInterest = unstable_cache(async () => { const [sales, saves] = await Promise.all([loadSales(), loadSaves()]); return { sales, saves }; }, ["interest", boot], { revalidate: 60, tags: ["catalog"] });

const inStock = (p: Product) => p.variants.some((v) => v.stock > 0);
export async function bestSellers(all: Product[], n = 5) {
  return (await getInterest()).sales.flatMap((s) => all.find((p) => p.id === s.id) ?? []).slice(0, n); // `all` holds only what is live in the shop
}
/** Newest pieces in stock that the admin put in a collection, by its tick box and category and never by name. */
export const inCollection = (all: Product[], id: string, only: (p: Product) => boolean, n = 8) => newest(all.filter((p) => p.collections.includes(id) && only(p) && inStock(p)), n);
/**
 * What people want right now, from things that really happened in the last 30 days: every piece paid for counts 3, once more if it was this week, and
 * every customer who saved it counts 1. A new piece wins a tie. Fewer than three such pieces is not a trend, so `real` is false and new pieces fill up.
 */
export async function trending(all: Product[], n = 6) {
  const { sales, saves } = await getInterest();
  const hot = newest(all, all.length).filter(inStock).map((p) => { const s = sales.find((x) => x.id === p.id), kept = saves.find((x) => x.id === p.id)?.n ?? 0; return { p, bought: s?.month ?? 0, kept, score: (s?.month ?? 0) * 3 + (s?.week ?? 0) * 3 + kept }; }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const real = hot.length >= 3, known = new Set(hot.map((x) => x.p.id)), rest = newest(all, all.length).filter((p) => inStock(p) && !known.has(p.id));
  const fill = real ? [] : [...rest.slice(6), ...rest.slice(0, 6)]; // the first six are already in new arrivals
  return { real, items: [...hot.map((x) => toShow(x.p, x.bought ? "Bought this month" : "Saved by shoppers")), ...fill.map((p) => toShow(p, added(p.createdAt)))].slice(0, n) };
}
export const newest = (all: Product[], n = 6) => [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, n);

export function added(iso: string, now = Date.now()) {
  const day = (t: number) => Math.floor((t + 5.5 * 36e5) / 864e5), d = day(now) - day(Date.parse(iso)); // days in India
  return d <= 0 ? "Added today" : d === 1 ? "Added yesterday" : d < 7 ? `Added ${d} days ago` : `Added ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}`;
}
export function toShow(p: Product, note: string): ShowItem {
  const sides = (c: Product["colors"][number]) => (p.printBack && (!p.printFront || p.printBack.w > p.printFront.w) ? [c.imageBack, c.imageFront] : [c.imageFront, c.imageBack]).find(Boolean) ?? c.photos[0]?.url; // the printed side, as in the shop
  const c = p.colors.find(sides) ?? p.colors[0], image = sides(c) ?? p.images[0]?.url ?? null, sizes = new Set(p.variants.map((v) => v.size)).size, named = p.colors.filter((x) => x.name).length;
  return {
    id: p.id, href: productHref(p.slug, c.name), name: p.name, story: p.story || p.description.split(/(?<=\.)\s/)[0].slice(0, 140), price: p.price, compareAt: p.compareAt, note,
    facts: [named > 1 && `${named} colours`, sizes > 1 && `${sizes} sizes`].filter(Boolean).join(", "), out: p.variants.every((v) => !v.stock), hex: c.hex,
    image, alt: `${p.name}${c.name ? ` in ${c.name}` : ""}`, photo: p.kind === "photo", ai: c.ai,
    spec: image || c.view === "photos" ? null : { kind: p.kind, hex: c.hex, ink: c.ink, printFront: p.printFront, printBack: p.printBack, modelUrl: c.modelUrl, yaw: c.yaw },
  };
}
