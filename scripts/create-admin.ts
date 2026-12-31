/** npm run admin:create -- you@example.com a-long-password   (stop the dev server first when using the embedded database) */
import { existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 10) { console.error("Usage: npm run admin:create -- you@example.com <password of 10+ characters>"); process.exit(1); }
async function main() {
  const { getHandle } = await import("../src/db/index");
  const { ensureAdmin } = await import("../src/db/seed");
  const h = await getHandle({ direct: true });
  await ensureAdmin(h.db, email, password);
  await h.close();
  console.log(`${email} can now sign in at /login and open /admin.`);
}
main();
