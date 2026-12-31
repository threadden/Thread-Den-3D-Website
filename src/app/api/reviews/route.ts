import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { clientIp, getUser, limited } from "@/lib/auth";
import { tellShop } from "@/lib/email";
import { api, UserError } from "@/lib/http";
import { contactMatchesOrder, isOrderEligibleForReview } from "@/lib/reviews";
import { parse } from "@/lib/validate";

const baseReview = {
  productId: z.uuid({ error: "Select the product you purchased." }),
  rating: z.number().int().min(1, "Choose a rating between 1 and 5.").max(5, "Choose a rating between 1 and 5."),
  title: z.string().trim().max(100, "Keep the headline under 100 characters.").default(""),
  body: z.string().trim().min(10, "Write at least a sentence (10+ characters).").max(2000, "Keep your review under 2,000 characters."),
};

const guestSchema = z.object({
  ...baseReview,
  name: z.string().trim().min(2, "Enter your name.").max(80, "Keep your name under 80 characters."),
  orderNumber: z.string().trim().min(4, "Enter your order number.").max(32).transform((v) => v.toUpperCase()),
  contact: z.string().trim().min(5, "Enter the email or phone number used for your order.").max(200),
  website: z.string().max(200).optional(), // honeypot spam trap
});

const authSchema = z.object(baseReview);

const VERIFY_FAIL = "We couldn't verify this order with the details provided. Check your order number and email or phone number.";

export const POST = api(async (req) => {
  const raw = await req.json();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new UserError("That request couldn't be read.", 400);
  }
  const db = await getDb();
  const isGuestFlow = "orderNumber" in raw || "contact" in raw || "name" in raw;

  if (isGuestFlow) {
    const ip = await clientIp();
    if (await limited(`review-ip:${ip}`, 15, 3600)) {
      throw new UserError("Too many reviews sent from this connection. Try again in an hour.", 429);
    }
    const b = parse(guestSchema, raw);
    // Honeypot triggered: reject silently without revealing trap or creating DB rows.
    if (b.website && b.website.trim().length > 0) {
      throw new UserError("We couldn't submit your review. Please try again.", 400);
    }
    if (await limited(`review-ord:${b.orderNumber}`, 10, 3600)) {
      throw new UserError("Too many attempts for this order. Try again in an hour.", 429);
    }

    const saved = await db.transaction(async (tx) => {
      // Lock order row to serialize concurrent duplicate review submissions for the same order.
      const [o] = await tx.select().from(schema.orders).where(eq(schema.orders.number, b.orderNumber)).for("update");
      if (!o) throw new UserError(VERIFY_FAIL, 403);

      const contactHash = contactMatchesOrder(b.contact, o);
      if (!contactHash) throw new UserError(VERIFY_FAIL, 403);

      if (!isOrderEligibleForReview(o)) {
        throw new UserError("Cancelled, unpaid, returned, or refunded orders aren't eligible for a review.", 400);
      }

      const [purchased] = await tx
        .select({ id: schema.orderItems.id, name: schema.orderItems.name })
        .from(schema.orderItems)
        .where(and(eq(schema.orderItems.orderId, o.id), eq(schema.orderItems.productId, b.productId)))
        .limit(1);
      if (!purchased) {
        throw new UserError("This product wasn't part of that order. Select a product from your order.", 400);
      }

      const [existing] = await tx
        .select({ id: schema.reviews.id, status: schema.reviews.status })
        .from(schema.reviews)
        .where(and(eq(schema.reviews.orderId, o.id), eq(schema.reviews.productId, b.productId)))
        .limit(1);
      if (existing) {
        throw new UserError(
          existing.status === "pending"
            ? "You already have a review awaiting approval for this product from this order."
            : "A review for this product from this order has already been submitted.",
          409,
        );
      }

      await tx.insert(schema.reviews).values({
        productId: b.productId,
        userId: null,
        guestName: b.name,
        orderId: o.id,
        orderNumber: o.number,
        guestContactHash: contactHash,
        rating: b.rating,
        title: b.title,
        body: b.body,
        verified: true, // set strictly server-side after passing order + contact + product verification
        hidden: false,
        status: "pending", // always starts pending; only admin approval publishes publicly
      });
      return { productName: purchased.name, orderNumber: o.number };
    }).catch((e) => {
      if ((e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505") {
        throw new UserError("A review for this product from this order has already been submitted.", 409);
      }
      throw e;
    });

    tellShop(
      `New review awaiting approval (${saved.orderNumber})`,
      `${b.name} submitted a ${b.rating}/5 verified review for ${saved.productName} (Order ${saved.orderNumber}). Open Customer Reviews to approve or reject it.`,
      "/admin/reviews?status=pending",
    );

    return {
      ok: true,
      status: "pending",
      message: "Your review has been submitted successfully and is awaiting approval.",
    };
  }

  // Existing authenticated customer review path (now also enters admin approval queue as PENDING).
  const u = await getUser();
  if (!u) throw new UserError("Sign in to write a review, or use your order number on the reviews page.", 401);
  if (await limited(`review:${u.id}`, 10, 3600)) {
    throw new UserError("Too many reviews sent. Try again in an hour.", 429);
  }
  const b = parse(authSchema, raw);
  const { orders: o, orderItems: i, products: p } = schema;
  const [prod] = await db.select({ id: p.id, name: p.name }).from(p).where(and(eq(p.id, b.productId), eq(p.status, "active"))).limit(1);
  if (!prod) throw new UserError("Product not found.", 404);

  const [bought] = await db
    .select({ id: o.id, number: o.number })
    .from(o)
    .innerJoin(i, eq(i.orderId, o.id))
    .where(and(eq(o.userId, u.id), eq(i.productId, b.productId), eq(o.status, "delivered")))
    .limit(1);

  await db
    .insert(schema.reviews)
    .values({
      productId: b.productId,
      userId: u.id,
      orderId: bought?.id ?? null,
      orderNumber: bought?.number ?? null,
      rating: b.rating,
      title: b.title,
      body: b.body,
      verified: Boolean(bought),
      hidden: false,
      status: "pending",
    })
    .onConflictDoUpdate({
      target: [schema.reviews.productId, schema.reviews.userId],
      set: {
        rating: b.rating,
        title: b.title,
        body: b.body,
        verified: Boolean(bought),
        orderId: bought?.id ?? null,
        orderNumber: bought?.number ?? null,
        status: "pending", // edits go back through moderation
        hidden: false,
        moderatedBy: null,
        moderatedAt: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    })
    .catch((e) => {
      if ((e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505") {
        throw new UserError("A review for this product from this order has already been submitted.", 409);
      }
      throw e;
    });

  tellShop(
    "New review awaiting approval",
    `${u.name} submitted a ${b.rating}/5 review for ${prod.name}. Open Customer Reviews to approve or reject it.`,
    "/admin/reviews?status=pending",
  );

  return {
    ok: true,
    status: "pending",
    message: "Your review has been submitted successfully and is awaiting approval.",
  };
});
