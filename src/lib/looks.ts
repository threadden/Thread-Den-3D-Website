import { asc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { getDb, schema } from "@/db";
import type { Product } from "./catalog";
import type { Spot } from "@/components/product/look";
type S = [x: number, y: number, slug: string, color: string];
export type LookDef = { id: string; collection: string; src: string; w: number; h: number; alt: string; title: string; line: string; spots: S[]; real?: boolean };

/** The sample lookbook. It is only shown until the first look is published in the admin. */
export const LOOKS: LookDef[] = [
  { id: "kolam", collection: "The kolam line", src: "/media/editorial/kolam.webp", w: 1800, h: 1000, alt: "Three kolam pieces standing on a floor where the same kolam is drawn in chalk", title: "One line, no ends", line: "Drawn on the floor first, then on the back.", spots: [[49, 46, "unbroken-kolam-tee", "Bone"], [17, 38, "kolam-long-sleeve", "Black"], [83, 42, "unbroken-kolam-tee", "Madder"]] },
  { id: "trio", collection: "The kolam line", src: "/media/editorial/trio.webp", w: 1200, h: 1500, alt: "Black kolam tee, madder hoodie and bone tee in hard sunlight", title: "Noon, no shade", line: "Three shapes that work in any order.", spots: [[13, 50, "unbroken-kolam-tee", "Black"], [52, 60, "den-hoodie", "Madder"], [85, 42, "heavyweight-blank-tee", "Bone"]] },
  { id: "monsoon", collection: "Monsoon", src: "/media/editorial/monsoon.webp", w: 1200, h: 1500, alt: "Slate hoodie with a rain print among hanging white threads", title: "Rain, by the thread", line: "Two hundred lengths of cotton, falling.", spots: [[52, 50, "monsoon-hoodie", "Slate"]] },
  { id: "night", collection: "After dark", src: "/media/editorial/night.webp", w: 1200, h: 1500, alt: "Black hoodie edged in light against black", title: "After dark", line: "Black on black, with the lights off.", spots: [[52, 48, "den-hoodie", "Black"]] },
  { id: "hoodie", collection: "After dark", src: "/media/campaign/hoodie-portrait.webp", w: 1024, h: 1024, alt: "Man in a black hoodie by a window", title: "Den Hoodie, black", line: "Hood down, cords uneven.", spots: [[48, 72, "den-hoodie", "Black"]], real: true },
  { id: "crew", collection: "After dark", src: "/media/campaign/crew-portrait.webp", w: 1024, h: 1024, alt: "Woman with long braids in a washed charcoal sweatshirt", title: "Den Crewneck, charcoal", line: "Sleeves pushed up, where they belong.", spots: [[46, 80, "den-crewneck", "Charcoal"]], real: true },
  { id: "fall", collection: "Off the rail", src: "/media/editorial/fall.webp", w: 1200, h: 1500, alt: "Five garments falling through the air", title: "Off the rail", line: "What happens when you open the wardrobe too fast.", spots: [[14, 28, "wear-your-story-tee", "Madder"], [70, 43, "care-label-tee", "Black"], [31, 66, "loose-thread-tee", "Bone"], [74, 76, "den-tank", "Black"]] },
  { id: "tote", collection: "Off the rail", src: "/media/editorial/tote.webp", w: 1200, h: 1500, alt: "Two canvas totes on hooks in window light", title: "Carry the evidence", line: "Heavy canvas, long handles, good advice.", spots: [[24, 64, "kolam-tote", "Natural"], [72, 68, "care-label-tote", "Black"]] },
  { id: "rail", collection: "Off the rail", src: "/media/editorial/rail.webp", w: 1800, h: 1000, alt: "Garments on a steel rail with window light across the wall", title: "The whole den", line: "Everything we make, on one rail.", spots: [[43, 52, "running-stitch-tee", "Moss"], [25, 50, "unbroken-kolam-tee", "Madder"], [9, 54, "den-crewneck", "Charcoal"]] },
];
export function toSpots(spots: S[], all: Product[]): Spot[] {
  return spots.flatMap(([x, y, slug, color]) => { const p = all.find((q) => q.slug === slug); const c = p?.colors.find((k) => k.name === color) ?? p?.colors[0]; return p && c ? [{ x, y, slug, color: c.name, name: p.name, price: p.price, image: c.imageFront }] : []; });
}
export const look = (id: string) => LOOKS.find((l) => l.id === id)!;

export type ShownLook = { id: string; collection: string; src: string; w: number; h: number; alt: string; title: string; line: string; spots: Spot[] };
const boot = ((globalThis as unknown as { __tdBoot?: string }).__tdBoot ??= String(Date.now()));
const published = unstable_cache(async () => (await getDb()).select().from(schema.looks).where(eq(schema.looks.live, true)).orderBy(asc(schema.looks.position), asc(schema.looks.createdAt)), ["looks", boot], { revalidate: 60, tags: ["catalog"] });

/**
 * What visitors see. `all` holds only products that are live in the shop, so a plus whose product was hidden or deleted is left out.
 * Without a look of the shop's own, the samples stand in, but never a sample that shows clothes the shop no longer has.
 */
export async function getLookbook(all: Product[]): Promise<{ own: boolean; complete: boolean; looks: ShownLook[] }> {
  const mine = await published();
  if (mine.length) return { own: true, complete: true, looks: mine.map((l) => ({ id: l.id, collection: l.chapter, src: l.src, w: l.w, h: l.h, alt: l.alt, title: l.title, line: l.line, spots: l.spots.flatMap((s) => { const p = all.find((x) => x.id === s.productId), c = p?.colors.find((k) => k.id === s.colorId) ?? p?.colors[0]; return p && c ? [{ x: s.x, y: s.y, slug: p.slug, color: c.name, name: p.name, price: p.price, image: c.imageFront ?? c.photos[0]?.url ?? null }] : []; }) })).map((l) => ({ ...l, alt: l.alt || [...new Set(l.spots.map((s) => s.name))].join(", ") || l.title })) };
  const left = LOOKS.map((l) => ({ ...l, spots: toSpots(l.spots, all), n: l.spots.length })).filter((l) => l.spots.length === l.n);
  return { own: false, complete: left.length === LOOKS.length, looks: left.map(({ id, collection, src, w, h, alt, title, line, spots }) => ({ id, collection, src, w, h, alt, title, line, spots })) };
}
