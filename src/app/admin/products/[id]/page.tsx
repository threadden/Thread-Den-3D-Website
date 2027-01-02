import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import type { P } from "@/components/admin/photo-picker";
import { type C, ProductForm } from "@/components/admin/product-form";
import { getDb, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { SIZES } from "@/lib/config";
export const metadata = { title: "Edit product" };
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const db = await getDb();
  const catRows = await db.select({ slug: s.categories.slug, name: s.categories.name }).from(s.categories).orderBy(asc(s.categories.position), asc(s.categories.name));
  if (id === "new") return <ProductForm categories={catRows} />;
  if (!z.uuid().safeParse(id).success) notFound();
  const [p] = await db.select().from(s.products).where(eq(s.products.id, id));
  if (!p) notFound();
  const [cs, vs, is] = await Promise.all([db.select().from(s.productColors).where(eq(s.productColors.productId, id)).orderBy(asc(s.productColors.position)), db.select().from(s.variants).where(eq(s.variants.productId, id)), db.select().from(s.productImages).where(eq(s.productImages.productId, id)).orderBy(asc(s.productImages.position))]);
  const rank = (z: string) => { const i = ["XS", ...SIZES, "3XL", "Free size", "One size"].indexOf(z); return i < 0 ? 50 + (parseFloat(z) || 0) : i; };
  const photo = (i: (typeof is)[number]): P => ({ key: i.id, id: i.id, url: i.url, preview: i.url, original: i.original, angle: i.angle, state: "ok" });
  const colors: C[] = cs.map((c) => {
    const mine = is.filter((i) => i.colorId === c.id).map(photo);
    const photos = mine.length ? mine : ([[c.imageFront, "front"], [c.imageBack, "back"]] as const).flatMap(([url, angle]): P[] => (url ? [{ key: `${c.id}-${angle}`, url, preview: url, angle, state: "ok" }] : [])); // products made before photos had angles
    return { key: c.id, id: c.id, plain: c.isDefault, name: c.name, hex: c.hex, ink: c.ink, model: c.photosOnly ? null : c.modelUrl, yaw: c.modelYaw, photos, sizes: vs.filter((v) => v.colorId === c.id).sort((a, b) => rank(a.size) - rank(b.size)).map((v) => ({ size: v.size, stock: v.stock, was: v.stock, sku: v.sku, active: v.active })) };
  });
  return <ProductForm key={+p.updatedAt} saved={saved} p={p} categories={catRows} images={is.filter((i) => !i.colorId).map(photo)} colors={colors} />;
}
