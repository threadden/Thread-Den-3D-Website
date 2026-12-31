import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema } from "@/db";
import { sha256, token } from "./crypto";
import { UserError } from "./http";

const COOKIE = "td_session";
const DAYS = 30;
export type User = { id: string; email: string; name: string; phone: string | null; role: "customer" | "admin" };

export async function startSession(userId: string) {
  const t = token();
  const expiresAt = new Date(Date.now() + DAYS * 864e5);
  await (await getDb()).insert(schema.sessions).values({ id: sha256(t), userId, expiresAt });
  const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const secure = proto === "https" || (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https");
  (await cookies()).set(COOKIE, t, { httpOnly: true, sameSite: "lax", secure, path: "/", expires: expiresAt });
}
export async function endSession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await (await getDb()).delete(schema.sessions).where(eq(schema.sessions.id, sha256(t)));
  jar.delete(COOKIE);
}
export const getUser = cache(async (): Promise<User | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const { users: u, sessions: s } = schema;
  const [row] = await (await getDb()).select({ id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role }).from(s).innerJoin(u, eq(u.id, s.userId)).where(and(eq(s.id, sha256(t)), gt(s.expiresAt, new Date())));
  return row ?? null;
});
export async function requireUser(next = "/account") {
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}
/** Every admin page, action and endpoint calls this. Hiding a link is not protection. */
export async function requireAdmin() {
  const u = await getUser();
  if (!u) redirect("/login?next=/admin");
  if (u.role !== "admin") redirect("/account");
  return u;
}
export async function clientIp() {
  const h = await headers();
  // Each proxy adds the address it saw at the end. Anything before that was written by the visitor and proves nothing.
  const seen = h.get("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean) ?? [], hops = Math.max(1, Number(process.env.TRUSTED_PROXIES) || 1);
  return seen[Math.max(0, seen.length - hops)] || "local";
}
/** Fixed-window limiter stored in Postgres, so it also holds across several server instances. */
export async function limited(key: string, max: number, seconds: number) {
  const r = schema.rateLimits;
  const resets = new Date(Date.now() + seconds * 1000);
  const [row] = await (await getDb()).insert(r).values({ key, count: 1, resetsAt: resets })
    .onConflictDoUpdate({ target: r.key, set: { count: sql`case when ${r.resetsAt} < now() then 1 else ${r.count} + 1 end`, resetsAt: sql`case when ${r.resetsAt} < now() then excluded.resets_at else ${r.resetsAt} end` } })
    .returning({ count: r.count });
  return row.count > max;
}
/** The same rule for endpoints that answer with JSON. */
export async function adminOnly() {
  const u = await getUser();
  if (u?.role !== "admin") throw new UserError(u ? "Only the store's admins can do this." : "Sign in again to continue. What you typed is still here.", u ? 403 : 401);
  return u;
}
