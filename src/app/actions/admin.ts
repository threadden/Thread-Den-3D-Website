"use server";
import { and, asc, eq, inArray, max, notInArray, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import type { OrderStatus, Print } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ANGLES, COLLECTIONS, isBuiltIn, KINDS, NEXT_STATUS } from "@/lib/config";
import { later, mailReady, statusEmail, sendMail } from "@/lib/email";
import { UserError } from "@/lib/http";
import { createInvoice, sendAgain } from "@/lib/invoices";
import { findUnreferencedFiles, slugifyCategory } from "@/lib/media-refs";
import { setStatus } from "@/lib/orders";
import { deleteOriginal, deleteStoredUrl, isStored, readStored, saveImage, saveModel } from "@/lib/storage";
import type { State } from "./account";

const { categories, products, productColors, productImages, variants, modelJobs, coupons, orders, orderItems, serviceRequests, reviews, reviewAuditLogs, orderEvents, looks } = schema;
const refresh = () => { updateTag("catalog"); revalidatePath("/admin", "layout"); revalidatePath("/shop"); revalidatePath("/sitemap.xml"); };
const file = (f: FormData, k: string) => { const x = f.get(k); return x instanceof File && x.size > 0 ? x : null; };
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
const oops = (e: unknown): State => { if (e instanceof UserError) return { error: e.message }; throw e; };
const paise = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a price in rupees, like 1499.").transform((s) => Math.round(Number(s) * 100));
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour code for every colour, like #1F3A5F.");
const photoIn = z.object({ id: z.uuid().optional(), url: z.string().max(400).refine((u) => isStored(u, "webp"), "One of the photos isn't uploaded properly. Remove it and add it again."), original: z.string().regex(/^[0-9a-f-]{36}\.(jpg|png|webp)$/).nullish(), angle: z.enum(ANGLES.map((x) => x.id)) });
const sizeIn = z.object({ size: z.string().trim().min(1, "Name every size.").max(20, "Keep size names under 20 characters."), stock: z.number().int("Stock has to be a whole number.").min(0, "Stock can't be below zero.").max(100000).optional(), was: z.number().int().optional(), sku: z.string().trim().max(60).default(""), active: z.boolean().default(true) });
const colorIn = z.object({ id: z.uuid().optional(), key: z.string().max(60), plain: z.boolean(), name: z.string().trim().max(40), hex: z.string(), ink: hex, sizes: z.array(sizeIn).max(40), photos: z.array(photoIn).max(20, "Use up to 20 photos for each colour.") });
/** Black or chalk, whichever reads better on this colour's tag. */
const readable = (h: string) => ([1, 3, 5].reduce((n, k, i) => n + parseInt(h.slice(k, k + 2), 16) * [0.3, 0.59, 0.11][i], 0) > 140 ? "#151515" : "#ECE8DF");
/** Which unique rule did the database refuse? */
const clash = (e: unknown) => { const x = (e instanceof Error && e.cause ? e.cause : e) as { code?: string; constraint?: string; detail?: string; message?: string }; return x?.code === "23505" ? `${x.constraint} ${x.detail} ${x.message}` : null; };
/** Applies the change the admin made, not the number on their screen: pieces may have sold since the page opened. */
const moved = (now: number, was?: number) => (was === undefined ? sql`${now}` : sql`greatest(${variants.stock} + ${now - was}, 0)`);
const num = z.coerce.number().finite();

export async function saveProduct(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const r = z.object({
    id: z.uuid().or(z.literal("")), name: z.string().trim().min(2, "Enter a product name.").max(120), sku: z.string().trim().max(40), brand: z.string().trim().max(80), description: z.string().trim().max(4000), story: z.string().trim().max(200),
    category: z.string().trim().max(60), kind: z.enum(KINDS.map((c) => c.id)), fabric: z.string().trim().max(200), care: z.string().trim().max(500), fit: z.string().trim().max(500),
    price: paise.or(z.literal("")), compareAt: paise.or(z.literal("")), cost: paise.or(z.literal("")), badge: z.string().max(30), status: z.enum(["active", "draft"]),
  }).safeParse(Object.fromEntries(f));
  if (!r.success) return { error: r.error.issues[0].path[0] === "price" || r.error.issues[0].path[0] === "compareAt" || r.error.issues[0].path[0] === "cost" ? "Enter prices in rupees, like 1499 or 1499.50." : r.error.issues[0].message };
  const d = r.data, publish = d.status === "active", price = d.price === "" ? 0 : d.price;
  if (d.compareAt !== "" && d.compareAt <= price) return { error: "The price before discount has to be higher than the selling price. Leave it empty if there's no discount." };
  let colors: z.infer<typeof colorIn>[], shared: z.infer<typeof photoIn>[];
  try { colors = z.array(colorIn).min(1).max(40).parse(JSON.parse(String(f.get("colors")))); shared = z.array(photoIn).max(30, "Use up to 30 shared photos.").parse(JSON.parse(String(f.get("shared") || "[]"))); } catch (e) { return { error: e instanceof z.ZodError ? e.issues[0].message : "The form didn't arrive in one piece. Try again." }; }
  const plain = colors.length === 1 && colors[0].plain; // a product without colour choices
  if (!plain) for (const c of colors) { if (!c.name) return { error: "Name every colour, or remove the ones you don't need." }; const h = hex.safeParse(c.hex); if (!h.success) return { error: `Choose a colour code for ${c.name}.` }; }
  if (new Set(colors.map((c) => c.name.toLowerCase())).size !== colors.length) return { error: "Two colours have the same name." };
  for (const c of colors) if (new Set(c.sizes.map((x) => x.size.toLowerCase())).size !== c.sizes.length) return { error: `The same size is listed twice${c.name ? ` in ${c.name}` : ""}.` };
  if (publish) {
    const inC = (c: { name: string }) => (plain ? "" : ` in ${c.name}`);
    if (!price) return { error: "Enter a selling price before publishing." };
    if (!d.category) return { error: "Choose a category before publishing." };
    for (const c of colors) {
      if (!c.sizes.length) return { error: `Add at least one size${inC(c)} before publishing.` };
      const open = c.sizes.find((x) => x.stock === undefined);
      if (open) return { error: `Enter how many pieces of ${open.size}${inC(c)} you have. Use 0 if there are none.` };
      if (d.kind === "photo" && !c.photos.length) return { error: `Add at least one photo${inC(c)} before publishing.` };
    }
  }
  const own = isBuiltIn(d.kind), db = await getDb();
  if (d.category) {
    const [cat] = await db.select({ slug: categories.slug }).from(categories).where(sql`lower(${categories.slug}) = lower(${d.category})`).limit(1);
    if (!cat) return { error: "Selected category does not exist. Choose another category or create it in Categories first." };
    d.category = cat.slug;
  }
  let id = d.id;
  const [old] = id ? await db.select().from(products).where(eq(products.id, id)) : [];
  if (id && !old) return { error: "This product no longer exists." };
  try {
    const print = async (side: "Front" | "Back"): Promise<Print | null> => {
      if (!own || f.get(`print${side}Remove`)) return null;
      const up = file(f, `print${side}`);
      const prev = old?.[`print${side}`] ?? null;
      const url = up ? await saveImage(up, 1600) : prev?.url;
      return url ? { url, w: Math.min(0.6, Math.max(0.02, num.parse(f.get(`print${side}W`)) / 100)), x: num.parse(f.get(`print${side}X`)) / 100, y: num.parse(f.get(`print${side}Y`)) / 100 } : null;
    };
    const up = d.kind === "photo" ? null : file(f, "model"), model = up ? await saveModel(up) : f.get("modelRemove") || d.kind === "photo" ? null : { url: old?.modelUrl ?? null, tints: old?.modelTints ?? true };
    const row = {
      name: d.name, sku: d.sku || null, brand: d.brand, description: d.description, story: d.story, category: d.category, kind: d.kind, fabric: d.fabric, care: d.care, fit: d.fit, price, compareAt: d.compareAt === "" ? null : d.compareAt, costPrice: d.cost === "" ? null : d.cost,
      badge: d.badge || null, status: d.status, featured: f.get("featured") === "on", collections: f.getAll("collections").map(String).filter((c) => COLLECTIONS.some((x) => x.id === c)),
      printFront: await print("Front"), printBack: await print("Back"), modelUrl: model?.url ?? null, modelTints: model?.tints ?? true, updatedAt: new Date(),
    };
    if (row.kind === "custom" && !row.modelUrl) return { error: "Upload a GLB model, or choose another way to show this product." };
    id = await db.transaction(async (tx) => {
      let pid = id;
      if (pid) await tx.update(products).set(row).where(eq(products.id, pid));
      else {
        let slug = slugify(d.name) || "product";
        if ((await tx.select({ id: products.id }).from(products).where(eq(products.slug, slug))).length) slug += "-" + Math.random().toString(36).slice(2, 6);
        pid = (await tx.insert(products).values({ ...row, slug }).returning({ id: products.id }))[0].id;
      }
      const have = await tx.select().from(productColors).where(eq(productColors.productId, pid));
      const keep = colors.flatMap((c) => (c.id && have.some((h) => h.id === c.id) ? [c.id] : []));
      await tx.delete(productColors).where(keep.length ? and(eq(productColors.productId, pid), notInArray(productColors.id, keep)) : eq(productColors.productId, pid));
      const kept = [...colors.flatMap((c) => c.photos), ...shared].flatMap((x) => (x.id ? [x.id] : []));
      await tx.delete(productImages).where(kept.length ? and(eq(productImages.productId, pid), notInArray(productImages.id, kept)) : eq(productImages.productId, pid));
      const photo = async (x: z.infer<typeof photoIn>, position: number, colorId: string | null, alt: string) => {
        const set = { url: x.url, position, colorId, angle: x.angle, alt };
        const done = x.id ? await tx.update(productImages).set(set).where(and(eq(productImages.id, x.id), eq(productImages.productId, pid))).returning({ id: productImages.id }) : [];
        if (!done.length) await tx.insert(productImages).values({ ...set, productId: pid, original: x.original ?? null });
      };
      const used = new Set<string>();
      for (const [position, c] of colors.entries()) {
        // the first photo is the main one; the second picture on a tile is the back, or the front when the back leads
        const [main, ...rest] = c.photos, other = rest.find((x) => x.angle === (main.angle === "back" ? "front" : "back")) ?? rest.find((x) => x.angle !== "detail") ?? rest[0];
        const set = { name: plain ? "" : c.name, isDefault: plain, hex: plain ? "#D9D4C9" : c.hex, ink: own ? c.ink : readable(plain ? "#D9D4C9" : c.hex), position, imageFront: main?.url ?? null, imageBack: other?.url ?? null };
        let cid = keep.find((k) => k === c.id);
        if (cid) await tx.update(productColors).set(set).where(eq(productColors.id, cid));
        else cid = (await tx.insert(productColors).values({ ...set, productId: pid }).returning({ id: productColors.id }))[0].id;
        for (const [i, x] of c.photos.entries()) await photo(x, i, cid, `${d.name}${plain ? "" : ` in ${c.name}`}${x.angle === "other" ? "" : x.angle === "detail" ? ", close view" : `, ${x.angle}`}`);
        await tx.delete(variants).where(c.sizes.length ? and(eq(variants.colorId, cid), notInArray(variants.size, c.sizes.map((s) => s.size))) : eq(variants.colorId, cid));
        for (const s of c.sizes) {
          let sku = (s.sku || (d.sku ? [d.sku, slugify(c.name), slugify(s.size)].filter(Boolean).join("-") : `TD-${cid.slice(0, 8)}-${slugify(s.size)}`)).toUpperCase();
          if (used.has(sku)) { if (s.sku) throw new UserError(`The SKU ${sku} is used twice.`); sku += `-${cid.slice(0, 4).toUpperCase()}`; }
          used.add(sku);
          await tx.insert(variants).values({ productId: pid, colorId: cid, size: s.size, stock: s.stock ?? 0, sku, active: s.active }).onConflictDoUpdate({ target: [variants.colorId, variants.size], set: { stock: moved(s.stock ?? 0, s.was), sku, active: s.active } });
        }
      }
      for (const [i, x] of shared.entries()) await photo(x, 100 + i, null, `${d.name}, view ${i + 1}`);
      return pid;
    });
  } catch (e) {
    const c = clash(e);
    if (c?.includes("sku")) return { error: c.includes("products_sku") ? "Another product already uses this SKU." : "Another product already uses one of these size SKUs. Change it, or leave it empty to get one automatically." };
    return oops(e);
  }
  refresh();
  redirect(`/admin/products/${id}?saved=${publish ? "live" : "draft"}${f.get("next") === "3d" ? "#model" : ""}`);
}
export async function deleteProduct(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const parsed = z.object({ id: z.uuid(), redirectToList: z.string().optional() }).safeParse(Object.fromEntries(f));
  if (!parsed.success) return { error: "Invalid product ID." };
  const { id, redirectToList } = parsed.data;
  const db = await getDb();

  let deletedName = "";
  let candidateUrls: string[] = [];
  let candidateOriginals: string[] = [];
  try {
    const out = await db.transaction(async (tx) => {
      const [prod] = await tx.select().from(products).where(eq(products.id, id)).for("update");
      if (!prod) return null;

      const [cols, imgs, jobs, allLooks] = await Promise.all([
        tx.select().from(productColors).where(eq(productColors.productId, id)),
        tx.select().from(productImages).where(eq(productImages.productId, id)),
        tx.select().from(modelJobs).where(eq(modelJobs.productId, id)),
        tx.select({ id: looks.id, spots: looks.spots }).from(looks),
      ]);

      const urls: (string | null | undefined)[] = [
        prod.modelUrl,
        prod.printFront?.url,
        prod.printBack?.url,
        ...cols.flatMap((c) => [c.imageFront, c.imageBack, c.modelUrl]),
        ...imgs.map((i) => i.url),
        ...jobs.flatMap((j) => [j.modelUrl, ...(j.photos ?? []).map((p) => p.url)]),
      ];
      const originals: (string | null | undefined)[] = imgs.map((i) => i.original);

      // Preserve customer reviews even after product removal by snapshotting the product name before FK sets product_id to NULL.
      await tx.update(reviews).set({ productName: prod.name }).where(eq(reviews.productId, id));

      // Remove dangling lookbook spots pointing to this product.
      for (const l of allLooks) {
        if (l.spots.some((sp) => sp.productId === id)) {
          await tx.update(looks).set({ spots: l.spots.filter((sp) => sp.productId !== id) }).where(eq(looks.id, l.id));
        }
      }

      // Past orders keep their own copy of name/slug/price/image (order_items.product_id -> SET NULL).
      await tx.delete(products).where(eq(products.id, id));
      return {
        name: prod.name,
        urls: urls.filter((u): u is string => Boolean(u)),
        originals: originals.filter((o): o is string => Boolean(o)),
      };
    });
    if (!out) return { error: "This product no longer exists." };
    deletedName = out.name;
    candidateUrls = out.urls;
    candidateOriginals = out.originals;
  } catch (e) {
    return oops(e);
  }

  // Safely delete ONLY uploaded storage files that have zero remaining references anywhere in the database.
  if (candidateUrls.length || candidateOriginals.length) {
    try {
      const [remProducts, remColors, remImages, remJobs, remLooks, remOrderItems] = await Promise.all([
        db.select({ modelUrl: products.modelUrl, printFront: products.printFront, printBack: products.printBack }).from(products),
        db.select({ imageFront: productColors.imageFront, imageBack: productColors.imageBack, modelUrl: productColors.modelUrl }).from(productColors),
        db.select({ url: productImages.url, original: productImages.original }).from(productImages),
        db.select({ modelUrl: modelJobs.modelUrl, photos: modelJobs.photos }).from(modelJobs),
        db.select({ src: looks.src }).from(looks),
        db.select({ image: orderItems.image }).from(orderItems),
      ]);
      const stillUsedUrls = [
        ...remProducts.flatMap((p) => [p.modelUrl, p.printFront?.url, p.printBack?.url]),
        ...remColors.flatMap((c) => [c.imageFront, c.imageBack, c.modelUrl]),
        ...remImages.map((i) => i.url),
        ...remJobs.flatMap((j) => [j.modelUrl, ...(j.photos ?? []).map((p) => p.url)]),
        ...remLooks.map((l) => l.src),
        ...remOrderItems.map((oi) => oi.image),
      ];
      const stillUsedOriginals = remImages.map((i) => i.original);
      const orphanUrls = findUnreferencedFiles(candidateUrls, stillUsedUrls);
      const orphanOriginals = findUnreferencedFiles(candidateOriginals, stillUsedOriginals);
      await Promise.allSettled([
        ...orphanUrls.map((u) => deleteStoredUrl(u).catch((err) => console.error("[storage] Failed to delete orphan upload:", err))),
        ...orphanOriginals.map((o) => deleteOriginal(o).catch((err) => console.error("[storage] Failed to delete orphan original:", err))),
      ]);
    } catch (err) {
      console.error("[storage] Orphan file reference check failed after deleting product:", err);
    }
  }

  refresh();
  revalidatePath("/admin/products");
  revalidatePath("/admin/reviews");
  revalidatePath("/admin/lookbook");
  if (redirectToList === "1") redirect(`/admin/products?deleted=${encodeURIComponent(deletedName)}`);
  return { ok: `"${deletedName}" was deleted. Historical orders, payments, and reviews were preserved.` };
}

// ---- categories
const categorySchema = z.object({
  id: z.uuid().or(z.literal("")).optional(),
  name: z.string().trim().min(2, "Enter a category name (at least 2 characters).").max(60, "Keep category name under 60 characters."),
  slug: z.string().trim().max(60, "Keep slug under 60 characters.").optional(),
  description: z.string().trim().max(300, "Keep description under 300 characters.").default(""),
});

export async function saveCategory(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const parsed = categorySchema.safeParse({
    id: String(f.get("id") ?? ""),
    name: String(f.get("name") ?? ""),
    slug: String(f.get("slug") ?? ""),
    description: String(f.get("description") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const id = parsed.data.id || "";
  const name = parsed.data.name;
  const slug = slugifyCategory(parsed.data.slug || name);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { error: "Enter a valid slug using lowercase letters, numbers, and hyphens." };
  }
  const description = parsed.data.description;
  const db = await getDb();

  try {
    const result = await db.transaction(async (tx) => {
      const existing = await tx.select().from(categories);
      const duplicateName = existing.find((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase());
      if (duplicateName) return { error: `A category named "${duplicateName.name}" already exists.` } as State;
      const duplicateSlug = existing.find((c) => c.id !== id && c.slug.toLowerCase() === slug.toLowerCase());
      if (duplicateSlug) return { error: `The slug "${slug}" is already used by "${duplicateSlug.name}".` } as State;

      if (id) {
        const old = existing.find((c) => c.id === id);
        if (!old) return { error: "This category no longer exists." } as State;
        await tx.update(categories).set({ name, slug, description, updatedAt: new Date() }).where(eq(categories.id, id));
        if (old.slug !== slug) {
          await tx.update(products).set({ category: slug, updatedAt: new Date() }).where(eq(products.category, old.slug));
        }
        return { ok: `Updated "${name}".` } as State;
      }

      const [{ n }] = await tx.select({ n: max(categories.position) }).from(categories);
      await tx.insert(categories).values({ name, slug, description, position: (n ?? -1) + 1 });
      return { ok: `Created category "${name}".` } as State;
    });
    if (result.error) return result;
    refresh();
    revalidatePath("/admin/categories");
    revalidatePath("/admin/products");
    return result;
  } catch (e) {
    const c = clash(e);
    if (c?.includes("categories_name_lower")) return { error: `A category named "${name}" already exists.` };
    if (c?.includes("categories_slug_lower")) return { error: `The slug "${slug}" is already in use.` };
    return oops(e);
  }
}

export async function deleteCategory(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const parsed = z.object({
    id: z.uuid(),
    reassignTo: z.uuid().or(z.literal("")).optional(),
  }).safeParse({
    id: String(f.get("id") ?? ""),
    reassignTo: String(f.get("reassignTo") ?? ""),
  });
  if (!parsed.success) return { error: "Invalid category request." };

  const { id, reassignTo } = parsed.data;
  const db = await getDb();

  try {
    const result = await db.transaction(async (tx) => {
      const [cat] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
      if (!cat) return { error: "This category no longer exists." } as State;

      const assigned = await tx.select({ id: products.id, name: products.name }).from(products).where(eq(products.category, cat.slug));
      let reassignedCount = 0;
      let targetName = "";

      if (assigned.length > 0) {
        if (!reassignTo) {
          const sample = assigned.slice(0, 5).map((p) => p.name).join(", ");
          const more = assigned.length > 5 ? ` and ${assigned.length - 5} more` : "";
          return {
            error: `Cannot delete "${cat.name}" because ${assigned.length} ${assigned.length === 1 ? "product is" : "products are"} assigned (${sample}${more}). Reassign them to another category first.`,
          } as State;
        }
        if (reassignTo === cat.id) {
          return { error: "Choose a different category to reassign products to." } as State;
        }
        const [target] = await tx.select().from(categories).where(eq(categories.id, reassignTo)).for("update");
        if (!target) return { error: "The target category for reassignment no longer exists." } as State;
        await tx.update(products).set({ category: target.slug, updatedAt: new Date() }).where(eq(products.category, cat.slug));
        reassignedCount = assigned.length;
        targetName = target.name;
      }

      await tx.delete(categories).where(eq(categories.id, id));
      return {
        ok: reassignedCount > 0
          ? `Deleted "${cat.name}" and reassigned ${reassignedCount} ${reassignedCount === 1 ? "product" : "products"} to "${targetName}".`
          : `Deleted "${cat.name}".`,
      } as State;
    });

    if (result.error) return result;
    refresh();
    revalidatePath("/admin/categories");
    revalidatePath("/admin/products");
    return result;
  } catch (e) {
    return oops(e);
  }
}
export async function toggleFeatured(f: FormData) {
  await requireAdmin();
  await (await getDb()).update(products).set({ featured: f.get("on") === "1" }).where(eq(products.id, z.uuid().parse(f.get("id"))));
  refresh();
}
export async function setStock(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const r = z.object({ id: z.uuid(), stock: z.coerce.number().int().min(0).max(100000), low: z.coerce.number().int().min(0).max(1000), was: z.coerce.number().int().optional() }).safeParse(Object.fromEntries(f));
  if (!r.success) return { error: "Enter whole numbers of 0 or more." };
  await (await getDb()).update(variants).set({ stock: moved(r.data.stock, r.data.was), lowStockAt: r.data.low }).where(eq(variants.id, r.data.id));
  refresh();
  return { ok: "Saved" };
}
export async function moveOrder(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const r = z.object({ id: z.uuid(), status: z.string(), note: z.string().trim().max(500), carrier: z.string().trim().max(60).optional(), trackingNumber: z.string().trim().max(80).optional() }).safeParse(Object.fromEntries(f));
  if (!r.success) return { error: "Check the form and try again." };
  const from = Object.entries(NEXT_STATUS).filter(([, to]) => to.includes(r.data.status)).map(([k]) => k as OrderStatus);
  if (r.data.status === "shipped" && !r.data.trackingNumber) return { error: "Add a tracking number so the customer can follow the parcel." };
  const extra = r.data.status === "shipped" ? { carrier: r.data.carrier, trackingNumber: r.data.trackingNumber } : {};
  const o = await setStatus(r.data.id, r.data.status as OrderStatus, r.data.note, from, extra);
  if (!o) return { error: "This order has already moved on. Refresh the page." };
  later(() => statusEmail(o, r.data.note));
  refresh();
  return { ok: mailReady() ? "Order updated. The customer gets an email." : "Order updated. Email isn't set up yet, so the customer wasn't told." };
}
/** Create an invoice for an older order, or send one again. */
export async function invoiceAction(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const r = z.object({ id: z.uuid(), act: z.enum(["create", "send"]), doc: z.enum(["invoice", "receipt"]).default("invoice"), channel: z.enum(["email", "whatsapp"]).default("email") }).safeParse(Object.fromEntries(f));
  if (!r.success) return { error: "Refresh the page and try again." };
  const { id, act, doc, channel } = r.data;
  try {
    if (act === "create") { const inv = await createInvoice(id); refresh(); return { ok: `Invoice ${inv.number} is ready. Nothing was sent to the customer.` }; }
    const n = await sendAgain(id, doc, channel); refresh();
    if (n.status === "failed" || n.error) return { error: n.status === "queued" ? "It didn't go through. We'll try again by ourselves." : "It didn't go through. The reason is in the list above." };
    return { ok: n.channel === "email" ? "Email sent." : "WhatsApp has the message. The list shows when it is delivered." };
  } catch (e) { return oops(e); }
}
export async function markRefunded(f: FormData) {
  await requireAdmin();
  const id = z.uuid().parse(f.get("id"));
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [o] = await tx.update(orders).set({ paymentStatus: "refunded", refunded: sql`${orders.total}`, updatedAt: new Date() }).where(and(eq(orders.id, id), eq(orders.paymentStatus, "refund_due"))).returning();
    if (o) await tx.insert(orderEvents).values({ orderId: o.id, status: o.status, note: "Marked as refunded by admin." });
  });
  refresh();
}
export async function clearAlert(f: FormData) {
  await requireAdmin();
  await (await getDb()).update(orders).set({ alert: null }).where(eq(orders.id, z.uuid().parse(f.get("id"))));
  refresh();
}
export async function moderateReview(f: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.uuid(),
    action: z.enum(["approved", "rejected", "deleted"]),
  }).parse({ id: f.get("id"), action: f.get("action") });
  const db = await getDb();
  const slug = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(reviews).where(eq(reviews.id, parsed.id)).for("update");
    if (!r) return null;
    const [prod] = r.productId ? await tx.select({ slug: products.slug }).from(products).where(eq(products.id, r.productId)).limit(1) : [];
    const now = new Date();
    await tx.insert(reviewAuditLogs).values({
      reviewId: r.id,
      productId: r.productId,
      orderNumber: r.orderNumber,
      adminId: admin.id,
      adminEmail: admin.email,
      action: parsed.action,
      previousStatus: r.status,
      newStatus: parsed.action === "deleted" ? null : parsed.action,
      createdAt: now,
    });
    if (parsed.action === "deleted") {
      await tx.delete(reviews).where(eq(reviews.id, r.id));
    } else {
      await tx.update(reviews).set({
        status: parsed.action,
        hidden: parsed.action === "rejected",
        moderatedBy: admin.id,
        moderatedAt: now,
        updatedAt: now,
      }).where(eq(reviews.id, r.id));
    }
    return prod?.slug ?? null;
  });
  if (slug) revalidatePath(`/product/${slug}`);
  revalidatePath("/admin/reviews");
  revalidatePath("/admin");
  refresh();
}
export async function hideReview(f: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().parse(f.get("id"));
  const hide = f.get("on") === "1";
  const action = hide ? "rejected" : "approved";
  const form = new FormData();
  form.set("id", id);
  form.set("action", action);
  void admin;
  await moderateReview(form);
}
export async function resolveRequest(f: FormData) {
  await requireAdmin();
  const { id, decision } = z.object({ id: z.uuid(), decision: z.enum(["approved", "declined", "replace"]) }).parse(Object.fromEntries(f));
  const db: Db = await getDb();
  const [q] = await db.update(serviceRequests).set({ status: decision === "replace" ? "approved" : decision, resolvedAt: new Date() }).where(and(eq(serviceRequests.id, id), eq(serviceRequests.status, "open"))).returning();
  if (q) {
    if (decision === "replace") {
      const [o] = await db.select().from(orders).where(eq(orders.id, q.orderId));
      const note = "We are sending you a replacement. We will email you the details.";
      await db.insert(orderEvents).values({ orderId: o.id, status: o.status, note });
      later(() => sendMail({ to: o.email, subject: `A replacement for order ${o.number}`, text: `Hi ${o.name.split(" ")[0]},\n\nSorry again about the problem with your order. ${note}` }));
    } else if (decision === "approved") {
      const o = q.type === "cancel" ? await setStatus(q.orderId, "cancelled", "Cancellation approved.", ["confirmed", "packed"]) : await setStatus(q.orderId, "returned", "Problem confirmed. We are taking it back and refunding you.", ["delivered"], {}, false);
      if (o) later(() => statusEmail(o));
    } else {
      const [o] = await db.select().from(orders).where(eq(orders.id, q.orderId));
      later(() => statusEmail(o, `${q.type === "cancel" ? "We couldn't approve your cancellation request." : "We looked into the problem you reported and couldn't confirm a fault or a mistake on our side."} Reply to this email if you'd like us to look again.`));
    }
  }
  refresh();
}
export async function saveCoupon(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  const r = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "Use 3 to 20 letters and numbers for the code."), percent: z.coerce.number().int().min(1, "Enter a discount from 1 to 90%.").max(90, "Enter a discount from 1 to 90%."),
    minOrder: paise.or(z.literal("")), maxDiscount: paise.or(z.literal("")), expiresAt: z.iso.date().or(z.literal("")), usageLimit: z.coerce.number().int().min(1).or(z.literal("")),
  }).safeParse({ ...Object.fromEntries(f), usageLimit: f.get("usageLimit") || "" });
  if (!r.success) return { error: r.error.issues[0].message };
  const d = r.data;
  const [made] = await (await getDb()).insert(coupons).values({ code: d.code, percent: d.percent, minOrder: d.minOrder || 0, maxDiscount: d.maxDiscount || null, expiresAt: d.expiresAt ? new Date(d.expiresAt + "T23:59:59+05:30") : null, usageLimit: d.usageLimit || null }).onConflictDoNothing().returning();
  if (!made) return { error: "That code already exists." };
  refresh();
  return { ok: `${d.code} is live.` };
}
export async function toggleCoupon(f: FormData) {
  await requireAdmin();
  await (await getDb()).update(coupons).set({ active: f.get("on") === "1" }).where(eq(coupons.code, String(f.get("code"))));
  refresh();
}

// ---- lookbook
const spotIn = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), productId: z.uuid(), colorId: z.uuid().nullable() });
export async function saveLook(_: State, f: FormData): Promise<State> {
  await requireAdmin();
  let spots: z.infer<typeof spotIn>[];
  try { spots = z.array(spotIn).max(12).parse(JSON.parse(String(f.get("spots") || "[]"))); } catch { return { error: "Choose a product for every plus, or remove the ones you don't need. Up to 12 fit on a photo." }; }
  const r = z.object({ id: z.uuid().or(z.literal("")), src: z.string().max(400).refine((u) => isStored(u, "webp"), "Add a photo first."), title: z.string().trim().max(80, "Keep the title under 80 characters."), line: z.string().trim().max(200, "Keep the line under 200 characters."), chapter: z.string().trim().max(40, "Keep the chapter under 40 characters."), alt: z.string().trim().max(200), live: z.enum(["0", "1"]) }).safeParse(Object.fromEntries(f));
  if (!r.success) return { error: r.error.issues[0].message };
  const { id: was, live, ...d } = r.data, db = await getDb();
  if (live === "1" && !d.title) return { error: "Give the look a title before publishing." };
  const m = await readStored(d.src).then((b) => sharp(b).metadata()).catch(() => null); // the real size, because the plus symbols depend on it
  if (!m?.width || !m.height) return { error: "The photo can't be opened any more. Upload it again." };
  const names = spots.length ? await db.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, spots.map((s) => s.productId))) : [];
  if (spots.some((s) => !names.some((n) => n.id === s.productId))) return { error: "One of the products was deleted. Choose another, or remove its plus." };
  const row = { ...d, w: m.width, h: m.height, live: live === "1", spots: spots.map((s) => ({ ...s, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10 })) };
  let id = was;
  if (was) { const [x] = await db.update(looks).set(row).where(eq(looks.id, was)).returning({ id: looks.id }); if (!x) return { error: "This look no longer exists." }; }
  else { const [{ n }] = await db.select({ n: max(looks.position) }).from(looks); [{ id }] = await db.insert(looks).values({ ...row, position: (n ?? -1) + 1 }).returning({ id: looks.id }); }
  refresh();
  redirect(`/admin/lookbook/${id}?saved=${live === "1" ? "live" : "draft"}`);
}
export async function lookAction(f: FormData) {
  await requireAdmin();
  const { id, act } = z.object({ id: z.uuid(), act: z.enum(["up", "down", "show", "hide", "delete"]) }).parse(Object.fromEntries(f)), db = await getDb();
  if (act === "delete") await db.delete(looks).where(eq(looks.id, id));
  else if (act === "hide") await db.update(looks).set({ live: false }).where(eq(looks.id, id));
  else if (act === "show") await db.update(looks).set({ live: true }).where(and(eq(looks.id, id), sql`${looks.title} <> ''`));
  else await db.transaction(async (tx) => { // the whole order is written again, so gaps and equal numbers can't pile up
    const l = (await tx.select({ id: looks.id }).from(looks).orderBy(asc(looks.position), asc(looks.createdAt)).for("update")).map((x) => x.id), i = l.indexOf(id), j = i + (act === "up" ? -1 : 1);
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    for (const [n, x] of l.entries()) await tx.update(looks).set({ position: n }).where(eq(looks.id, x));
  });
  refresh();
  if (act === "delete") redirect("/admin/lookbook");
}
