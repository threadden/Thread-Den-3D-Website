/** npm run setup: creates tables, sample products and the first admin account. */
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

async function main() {
  const { getHandle, readSchema, schema } = await import("../src/db/index");
  const { seedCatalogIfMissing, seedIfEmpty, ensureAdmin } = await import("../src/db/seed");
  const h = await getHandle({ direct: true });
  await h.exec(readSchema());
  const mode = process.env.DIRECT_URL ? "DIRECT_URL" : process.env.DATABASE_URL ? "DATABASE_URL" : "";
  console.log(mode ? `Connected to your PostgreSQL database via ${mode}.` : "Using the embedded database in .data/postgres.");
  if (process.argv.includes("--seed-missing")) {
    const res = await seedCatalogIfMissing(h.db);
    console.log(`Catalog sync complete: ${res.addedProducts} product(s) added, ${res.skippedProducts} existing skipped, ${res.addedCoupons} coupon(s) added.`);
  } else if (!process.argv.includes("--migrate-only")) {
    await seedIfEmpty(h.db);
    console.log("Catalogue is in place.");
    const admins = await h.db.select().from(schema.users).where(eq(schema.users.role, "admin"));
    if (admins.length) console.log(`Admin account: ${admins[0].email} (already set up). Use "npm run admin:create -- email password" to reset it.`);
    else {
      const email = process.env.ADMIN_EMAIL || "admin@threadden.local";
      const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
      await ensureAdmin(h.db, email, password);
      console.log(`\nAdmin account created\n  Email:    ${email}\n  Password: ${process.env.ADMIN_PASSWORD ? "(the one in your env file)" : password + "   <- shown once, save it now"}\n`);
    }
  }
  await h.close();
  console.log("Done. Start the shop with: npm run dev");
}
main().catch((e) => { console.error(e); process.exit(1); });
