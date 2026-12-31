import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
type Handle = { db: Db; exec: (sql: string) => Promise<unknown>; close: () => Promise<void> };

const root = process.cwd();
const store = globalThis as unknown as { __tdb?: Promise<Handle> };

async function connect(opts?: { direct?: boolean }): Promise<Handle> {
  const url = (opts?.direct ? process.env.DIRECT_URL : undefined) || process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    let host = "";
    let port = "";
    try {
      const parsed = new URL(url);
      host = parsed.hostname.toLowerCase();
      port = parsed.port;
    } catch {}
    const isSupabasePooler = host.endsWith(".pooler.supabase.com") && port === "6543";
    const noTlsByDefault = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || host.endsWith(".railway.internal");
    const ssl = noTlsByDefault || /[?&]sslmode=/i.test(url)
      ? undefined
      : process.env.DATABASE_CA
        ? { ca: process.env.DATABASE_CA.replace(/\\n/g, "\n"), rejectUnauthorized: true }
        : { rejectUnauthorized: false };
    const defaultMax = process.env.VERCEL ? (isSupabasePooler ? 1 : 2) : 8;
    const rawMax = Number(process.env.PG_POOL_MAX);
    const max = Number.isInteger(rawMax) && rawMax >= 1 && rawMax <= 50 ? rawMax : defaultMax;
    // node-postgres (pg) uses unnamed parameterized queries by default, so it is safe with Supabase Transaction Pooler (port 6543).
    const pool = new Pool({
      connectionString: url,
      max,
      ssl,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      query_timeout: 15_000,
    });
    pool.on("error", (err) => {
      console.error("[db] Idle PostgreSQL client error:", err.message);
    });
    return { db: drizzle(pool, { schema }) as unknown as Db, exec: (q) => pool.query(q), close: () => pool.end() };
  }
  if (process.env.VERCEL || (process.env.RAILWAY_ENVIRONMENT && !process.env.PGLITE_DIR)) {
    throw new Error("Set DATABASE_URL: the embedded database only works locally or with an explicit persistent volume.");
  }
  // Embedded Postgres for local development: no install needed.
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(root, ".data", "postgres");
  mkdirSync(path.dirname(dir), { recursive: true });
  const client = await PGlite.create(dir);
  const db = drizzle(client, { schema }) as unknown as Db;
  const handle: Handle = { db, exec: (q) => client.exec(q), close: () => client.close() };
  await handle.exec(readSchema());
  const { seedIfEmpty } = await import("./seed");
  await seedIfEmpty(db);
  return handle;
}

export function readSchema() {
  return readFileSync(path.join(/* turbopackIgnore: true */ root, "db", "schema.sql"), "utf8");
}

export function getHandle(opts?: { direct?: boolean }) {
  if (opts?.direct) return connect({ direct: true });
  store.__tdb ??= connect().catch((e) => {
    store.__tdb = undefined;
    throw e;
  });
  return store.__tdb;
}

export async function getDb(): Promise<Db> {
  return (await getHandle()).db;
}
export { schema };
