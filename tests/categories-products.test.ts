/** Focused tests for dynamic categories, safe product deletion, media reference cleanup, and clothing category expansion. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { findUnreferencedFiles, matchStoredUploadName, slugifyCategory } from "../src/lib/media-refs";
import { score, searchText } from "../src/lib/search";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U3 = "33333333-3333-4333-8333-333333333333";

test("slugifyCategory normalizes names cleanly", () => {
  assert.equal(slugifyCategory("Cargo Pants"), "cargo-pants");
  assert.equal(slugifyCategory("  Oversized T-shirts!  "), "oversized-t-shirts");
  assert.equal(slugifyCategory("Match / Retro Jerseys"), "match-retro-jerseys");
  assert.equal(slugifyCategory("---Shorts___2027---"), "shorts-2027");
});

test("findUnreferencedFiles returns only truly orphaned uploaded files", () => {
  const candidates = [
    `/uploads/${U1}.webp`,
    `/uploads/${U2}.glb`,
    `/uploads/${U3}.webp`,
    null,
    "",
  ];
  const stillUsed = [
    `/uploads/${U1}.webp`,
    `/media/products/static-tee.webp`,
    `/prints/kolam.png`,
    `/uploads/${U2}.glb`,
  ];
  assert.deepEqual(findUnreferencedFiles(candidates, stillUsed), [`/uploads/${U3}.webp`]);
});

test("matchStoredUploadName accepts only UUID webp/glb URLs in configured upload storage", () => {
  const cfg = { supabaseUrl: "https://proj.supabase.co", supabaseBucket: "Thread Den", s3PublicUrl: "https://cdn.threadden.in" };
  assert.equal(matchStoredUploadName(`/uploads/${U1}.webp`, cfg), `${U1}.webp`);
  assert.equal(
    matchStoredUploadName(`https://proj.supabase.co/storage/v1/object/public/Thread%20Den/${U2}.glb`, cfg),
    `${U2}.glb`,
  );
  assert.equal(
    matchStoredUploadName(`https://cdn.threadden.in/uploads/${U3}.webp`, cfg),
    `${U3}.webp`,
  );
  assert.equal(
    matchStoredUploadName(`https://other.supabase.co/storage/v1/object/public/Thread%20Den/${U2}.glb`, cfg),
    null,
  );
  assert.equal(matchStoredUploadName("/media/products/kolam-front.webp", cfg), null);
  assert.equal(matchStoredUploadName("/prints/art.png", cfg), null);
  assert.equal(matchStoredUploadName("https://cdn.example.com/random-file.webp", cfg), null);
  assert.equal(matchStoredUploadName("", cfg), null);
});

test("search supports pants, jerseys, shirts, shorts, and hyphenated categories", () => {
  const pants = {
    name: "Den Wide Cargo",
    category: "cargo-pants",
    story: "Relaxed twill leg",
    collections: ["essentials"],
    colors: [{ name: "Olive" }],
  };
  const jersey = {
    name: "Madras 04 Kit",
    category: "jerseys",
    story: "Breathable knit",
    collections: ["graphic"],
    colors: [{ name: "Charcoal" }],
  };
  const shirt = {
    name: "Loom Camp Collar",
    category: "shirts",
    story: "Boxy woven",
    collections: ["essentials"],
    colors: [{ name: "Bone" }],
  };
  const shorts = {
    name: "Court Fleece Short",
    category: "shorts",
    story: "Above the knee",
    collections: ["essentials"],
    colors: [{ name: "Slate" }],
  };
  const tee = {
    name: "Kolam Oversized",
    category: "tees",
    story: "Heavy cotton",
    collections: ["graphic"],
    colors: [{ name: "Ink" }],
  };

  assert.ok(score("pants", searchText(pants), pants.name) > 0);
  assert.ok(score("joggers", searchText(pants), pants.name) > 0);
  assert.ok(score("cargo", searchText(pants), pants.name) > 0);
  assert.ok(score("jersey", searchText(jersey), jersey.name) > 0);
  assert.ok(score("shirt", searchText(shirt), shirt.name) > 0);
  assert.equal(score("shirt", searchText(tee), tee.name), 0);
  assert.ok(score("t-shirt", searchText(tee), tee.name) > 0);
  assert.ok(score("shorts", searchText(shorts), shorts.name) > 0);
});

test("migration, category CRUD safety, clothing products, and product deletion preserve records", async () => {
  const pg = await PGlite.create();
  try {
    const schemaSql = readFileSync("db/schema.sql", "utf8");
    const migrationSql = readFileSync("db/migrations/001_categories_and_review_preservation.sql", "utf8");

    await pg.exec(schemaSql);
    // Re-running migration must be completely idempotent
    await pg.exec(migrationSql);

    // 1. Default 6 categories exist
    const baseCats = await pg.query<{ slug: string; name: string }>(
      "select slug, name from categories order by position, name",
    );
    assert.deepEqual(
      baseCats.rows.map((r) => r.slug),
      ["tees", "long-sleeves", "tanks", "sweatshirts", "hoodies", "accessories"],
    );

    // 2. Create new clothing categories
    for (const [name, slug, desc, pos] of [
      ["Pants", "pants", "Wide-leg and relaxed trousers", 6],
      ["Jerseys", "jerseys", "Mesh and knit jerseys", 7],
      ["Shirts", "shirts", "Camp-collar and woven shirts", 8],
      ["Shorts", "shorts", "Everyday cotton shorts", 9],
    ] as const) {
      await pg.query(
        "insert into categories (name, slug, description, position) values ($1, $2, $3, $4)",
        [name, slug, desc, pos],
      );
    }

    // 3. Case-insensitive duplicate name and slug rejected
    await assert.rejects(
      () => pg.query("insert into categories (name, slug) values ($1, $2)", ["pants", "pants-2"]),
      /unique|duplicate/i,
    );
    await assert.rejects(
      () => pg.query("insert into categories (name, slug) values ($1, $2)", ["Trousers", "PANTS"]),
      /unique|duplicate/i,
    );

    // 4. Create customer user + products across new clothing categories (with numeric waist sizes)
    const userRes = await pg.query<{ id: string }>(
      "insert into users (email, name, password_hash, role) values ($1, $2, $3, $4) returning id",
      ["buyer@example.com", "Asha", "hashed", "customer"],
    );
    const userId = userRes.rows[0].id;

    const pantsRes = await pg.query<{ id: string }>(
      `insert into products (slug, name, description, story, category, kind, price)
       values ('wide-cargo-pant', 'Wide Cargo Pant', 'Heavy twill cargo', 'Built for movement', 'pants', 'photo', 249900)
       returning id`,
    );
    const pantsId = pantsRes.rows[0].id;

    const colorRes = await pg.query<{ id: string }>(
      `insert into product_colors (product_id, name, hex, ink, image_front, position, is_default)
       values ($1, 'Olive', '#4a5538', '#f6f3ee', $2, 0, true)
       returning id`,
      [pantsId, `/api/media/${U1}.webp`],
    );
    const colorId = colorRes.rows[0].id;

    for (const sz of ["30", "32", "34"]) {
      await pg.query(
        `insert into variants (product_id, color_id, size, sku, stock)
         values ($1, $2, $3, $4, 5)`,
        [pantsId, colorId, sz, `WCP-OLV-${sz}`],
      );
    }

    const jerseyRes = await pg.query<{ id: string }>(
      `insert into products (slug, name, description, story, category, kind, price)
       values ('retro-jersey', 'Retro Jersey', 'Relaxed knit', 'Numbered release', 'jerseys', 'photo', 189900)
       returning id`,
    );
    const jerseyId = jerseyRes.rows[0].id;

    // 5. Rename category slug and propagate to products
    await pg.exec("begin");
    await pg.query("update categories set name = 'Trousers & Pants', slug = 'trousers' where slug = 'pants'");
    await pg.query("update products set category = 'trousers' where category = 'pants'");
    await pg.exec("commit");

    const movedProduct = await pg.query<{ category: string }>(
      "select category from products where id = $1",
      [pantsId],
    );
    assert.equal(movedProduct.rows[0].category, "trousers");

    // 6. Reassign products out of 'trousers' before deleting category (never silently deleting products)
    const assignedCount = await pg.query<{ n: number }>(
      "select count(*)::int as n from products where category = 'trousers'",
    );
    assert.equal(assignedCount.rows[0].n, 1);

    await pg.exec("begin");
    await pg.query("update products set category = 'shorts' where category = 'trousers'");
    await pg.query("delete from categories where slug = 'trousers'");
    await pg.exec("commit");

    const afterReassign = await pg.query<{ category: string }>(
      "select category from products where id = $1",
      [pantsId],
    );
    assert.equal(afterReassign.rows[0].category, "shorts");

    // 7. Create historical order, order_item, order_refund, review, audit log, and lookbook spot referencing pantsId
    const orderRes = await pg.query<{ id: string }>(
      `insert into orders (number, user_id, access_hash, email, name, phone, address, subtotal, shipping, discount, total, payment_method, payment_status, status)
       values ('TD-TEST-01', $1, 'hash123', 'buyer@example.com', 'Asha', '9840012345', $2::jsonb, 249900, 0, 0, 249900, 'razorpay', 'paid', 'delivered')
       returning id`,
      [userId, JSON.stringify({ line1: "12 Main St", city: "Chennai", state: "TN", pin: "600001" })],
    );
    const orderId = orderRes.rows[0].id;

    await pg.query(
      `insert into order_items (order_id, product_id, slug, name, color, size, image, price, qty)
       values ($1, $2, 'wide-cargo-pant', 'Wide Cargo Pant', 'Olive', '32', $3, 249900, 1)`,
      [orderId, pantsId, `/uploads/${U1}.webp`],
    );

    await pg.query(
      `insert into order_refunds (id, order_id, payment_id, amount, status)
       values ('rfnd_test_01', $1, 'pay_test_01', 50000, 'processed')`,
      [orderId],
    );

    const reviewRes = await pg.query<{ id: string }>(
      `insert into reviews (product_id, product_name, user_id, rating, title, body, verified, status)
       values ($1, 'Wide Cargo Pant', $2, 5, 'Great fit', 'Heavyweight fabric holds shape.', true, 'approved')
       returning id`,
      [pantsId, userId],
    );
    const reviewId = reviewRes.rows[0].id;

    await pg.query(
      `insert into review_audit_logs (review_id, product_id, admin_id, admin_email, action, previous_status, new_status)
       values ($1, $2, $3, 'admin@example.com', 'approved', 'pending', 'approved')`,
      [reviewId, pantsId, userId],
    );

    const lookRes = await pg.query<{ id: string }>(
      `insert into looks (src, w, h, title, spots)
       values ('/media/looks/1.webp', 1200, 1600, 'City Walk', $1::jsonb)
       returning id`,
      [JSON.stringify([
        { productId: pantsId, x: 50, y: 60 },
        { productId: jerseyId, x: 30, y: 40 },
      ])],
    );
    const lookId = lookRes.rows[0].id;

    // 8. Delete the product inside transaction (matching deleteProduct server action)
    await pg.exec("begin");
    await pg.query("update reviews set product_name = 'Wide Cargo Pant' where product_id = $1 and (product_name is null or product_name = '')", [pantsId]);
    const lookRows = await pg.query<{ id: string; spots: { productId: string; x: number; y: number }[] }>(
      "select id, spots from looks",
    );
    for (const l of lookRows.rows) {
      const nextSpots = l.spots.filter((sp) => sp.productId !== pantsId);
      if (nextSpots.length !== l.spots.length) {
        await pg.query("update looks set spots = $1::jsonb where id = $2", [JSON.stringify(nextSpots), l.id]);
      }
    }
    await pg.query("delete from products where id = $1", [pantsId]);
    await pg.exec("commit");

    // Verify historical order, item snapshot, refund, review, audit log, and customer user are preserved
    const preservedOrder = await pg.query<{ status: string; payment_status: string }>("select status, payment_status from orders where id = $1", [orderId]);
    assert.equal(preservedOrder.rows[0].status, "delivered");
    assert.equal(preservedOrder.rows[0].payment_status, "paid");

    const preservedItem = await pg.query<{ product_id: string | null; name: string; size: string; image: string }>(
      "select product_id, name, size, image from order_items where order_id = $1",
      [orderId],
    );
    assert.equal(preservedItem.rows[0].product_id, null);
    assert.equal(preservedItem.rows[0].name, "Wide Cargo Pant");
    assert.equal(preservedItem.rows[0].size, "32");

    const preservedRefund = await pg.query<{ amount: number }>("select amount from order_refunds where order_id = $1", [orderId]);
    assert.equal(preservedRefund.rows[0].amount, 50000);

    const preservedReview = await pg.query<{ product_id: string | null; product_name: string; body: string }>(
      "select product_id, product_name, body from reviews where id = $1",
      [reviewId],
    );
    assert.equal(preservedReview.rows[0].product_id, null);
    assert.equal(preservedReview.rows[0].product_name, "Wide Cargo Pant");
    assert.equal(preservedReview.rows[0].body, "Heavyweight fabric holds shape.");

    const preservedAudit = await pg.query<{ action: string }>("select action from review_audit_logs where review_id = $1", [reviewId]);
    assert.equal(preservedAudit.rows[0].action, "approved");

    const preservedUser = await pg.query<{ email: string }>("select email from users where id = $1", [userId]);
    assert.equal(preservedUser.rows[0].email, "buyer@example.com");

    // Verify dangling lookbook spot was removed while keeping jersey spot
    const updatedLook = await pg.query<{ spots: { productId: string }[] }>("select spots from looks where id = $1", [lookId]);
    assert.equal(updatedLook.rows[0].spots.length, 1);
    assert.equal(updatedLook.rows[0].spots[0].productId, jerseyId);

    // Verify Storage image still referenced by order_items is NOT marked orphaned
    const usedUrls = [preservedItem.rows[0].image];
    assert.deepEqual(findUnreferencedFiles([`/uploads/${U1}.webp`, `/uploads/${U3}.webp`], usedUrls), [`/uploads/${U3}.webp`]);
  } finally {
    await pg.close();
  }
});
