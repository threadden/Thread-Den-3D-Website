import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getUser, limited } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { parse } from "@/lib/validate";
export const POST = api(async (req) => {
  const u = await getUser();
  if (!u) throw new UserError("Sign in to write a review.", 401);
  if (await limited(`review:${u.id}`, 10, 3600)) throw new UserError("Too many reviews sent. Try again in an hour.", 429);
  const b = parse(z.object({ productId: z.uuid(), rating: z.number().int().min(1, "Choose a rating.").max(5), title: z.string().trim().max(100).default(""), body: z.string().trim().min(10, "Write at least a sentence.").max(2000) }), await req.json());
  const db = await getDb();
  const { orders: o, orderItems: i } = schema;
  const bought = await db.select({ id: o.id }).from(o).innerJoin(i, eq(i.orderId, o.id)).where(and(eq(o.userId, u.id), eq(i.productId, b.productId), eq(o.status, "delivered"))).limit(1);
  await db.insert(schema.reviews).values({ ...b, userId: u.id, verified: bought.length > 0 }).onConflictDoUpdate({ target: [schema.reviews.productId, schema.reviews.userId], set: { rating: b.rating, title: b.title, body: b.body, verified: bought.length > 0, createdAt: new Date() } });
  return { ok: true };
});
