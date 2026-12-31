import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getUser, limited } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { parse } from "@/lib/validate";

const w = schema.wishlistItems;
async function list(userId: string) { return (await (await getDb()).select({ id: w.productId }).from(w).where(eq(w.userId, userId))).map((r) => r.id); }
export const GET = api(async () => { const u = await getUser(); return { user: u && { name: u.name, email: u.email, phone: u.phone, role: u.role }, ids: u ? await list(u.id) : [] }; });
/** add: merges ids (used when a guest signs in); remove: takes ids off. */
export const POST = api(async (req) => {
  const u = await getUser();
  if (!u) throw new UserError("Sign in to sync your wishlist.", 401);
  if (await limited(`wishlist:${u.id}`, 120, 900)) throw new UserError("Too many wishlist changes. Wait a few minutes.", 429);
  const ids = z.array(z.uuid()).max(200);
  const b = parse(z.object({ add: ids.default([]), remove: ids.default([]) }), await req.json());
  const db = await getDb();
  if (b.remove.length) await db.delete(w).where(and(eq(w.userId, u.id), inArray(w.productId, b.remove)));
  if (b.add.length) {
    const real = await db.select({ id: schema.products.id }).from(schema.products).where(inArray(schema.products.id, b.add));
    if (real.length) await db.insert(w).values(real.map((r) => ({ userId: u.id, productId: r.id }))).onConflictDoNothing();
  }
  return { ids: await list(u.id) };
});
