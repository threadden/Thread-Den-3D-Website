"use server";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { clientIp, endSession, getUser, limited, requireUser, startSession } from "@/lib/auth";
import { siteUrl } from "@/lib/config";
import { hashPassword, sha256, token, verifyPassword } from "@/lib/crypto";
import { later, sendMail } from "@/lib/email";
import * as v from "@/lib/validate";

export type State = { error?: string; fields?: Record<string, string>; ok?: string; values?: Record<string, string> };
const { users, passwordResets, sessions, addresses, orders } = schema;
const vals = (f: FormData) => Object.fromEntries([...f].filter(([k, x]) => typeof x === "string" && !/password|token|^\$/i.test(k))) as Record<string, string>;
const safeNext = (n: unknown) => (typeof n === "string" && /^\/(?![/\\])/.test(n) ? n : "/account");
let decoy: Promise<string> | undefined;

export async function signUp(_: State, f: FormData): Promise<State> {
  const r = z.object({ name: v.name, email: v.email, password: v.password }).safeParse(Object.fromEntries(f));
  if (!r.success) return { fields: v.fieldErrors(r.error), values: vals(f) };
  if (await limited(`signup:${await clientIp()}`, 10, 3600)) return { error: "Too many accounts from this connection. Try again in an hour.", values: vals(f) };
  const db = await getDb();
  const [u] = await db.insert(users).values({ name: r.data.name, email: r.data.email, passwordHash: await hashPassword(r.data.password) }).onConflictDoNothing().returning();
  if (!u) return { error: "There's already an account with that email. Sign in, or reset your password.", values: vals(f) };
  await startSession(u.id);
  redirect(safeNext(f.get("next")));
}
export async function signIn(_: State, f: FormData): Promise<State> {
  const r = z.object({ email: v.email, password: z.string().min(1, "Enter your password.").max(200) }).safeParse(Object.fromEntries(f));
  if (!r.success) return { fields: v.fieldErrors(r.error), values: vals(f) };
  if ((await limited(`login:${r.data.email}`, 8, 900)) || (await limited(`login-ip:${await clientIp()}`, 40, 900))) return { error: "Too many tries. Wait 15 minutes, or reset your password.", values: vals(f) };
  const [u] = await (await getDb()).select().from(users).where(eq(users.email, r.data.email));
  // Same work either way, so timing doesn't reveal which emails have accounts.
  const ok = await verifyPassword(r.data.password, u?.passwordHash ?? (await (decoy ??= hashPassword("decoy"))));
  if (!u || !ok) return { error: "That email and password don't match.", values: vals(f) };
  await startSession(u.id);
  redirect(u.role === "admin" && !f.get("next") ? "/admin" : safeNext(f.get("next")));
}
export async function signOut() { await endSession(); redirect("/"); }

export async function forgot(_: State, f: FormData): Promise<State> {
  const r = v.email.safeParse(f.get("email"));
  if (!r.success) return { fields: { email: r.error.issues[0].message }, values: vals(f) };
  if (await limited(`forgot:${r.data}`, 4, 3600)) return { error: "We've sent a few links already. Check your inbox and spam folder.", values: vals(f) };
  const db = await getDb();
  const [u] = await db.select().from(users).where(eq(users.email, r.data));
  if (u) {
    const t = token();
    await db.insert(passwordResets).values({ tokenHash: sha256(t), userId: u.id, expiresAt: new Date(Date.now() + 36e5) });
    later(() => sendMail({ to: u.email, subject: "Reset your Thread Den password", private: true, text: `Hi ${u.name.split(" ")[0]},\n\nUse the link below to choose a new password. It works once and expires in an hour.\n\nIf you didn't ask for this, you can ignore this email.`, link: { label: "Choose a new password", url: `${siteUrl()}/reset?token=${t}` } }));
  }
  return { ok: "If that email has an account, a reset link is on its way. It expires in an hour." };
}
export async function reset(_: State, f: FormData): Promise<State> {
  if (await limited(`reset:${await clientIp()}`, 15, 900)) return { error: "Too many tries. Wait 15 minutes and try again." };
  const r = v.password.safeParse(f.get("password"));
  if (!r.success) return { fields: { password: r.error.issues[0].message } };
  const db = await getDb();
  const [row] = await db.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.tokenHash, sha256(String(f.get("token") ?? ""))), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()))).returning();
  if (!row) return { error: "This link has expired or was already used. Ask for a new one." };
  await db.update(users).set({ passwordHash: await hashPassword(r.data) }).where(eq(users.id, row.userId));
  await db.delete(passwordResets).where(and(eq(passwordResets.userId, row.userId), isNull(passwordResets.usedAt)));
  await db.delete(sessions).where(eq(sessions.userId, row.userId)); // signs out every device
  await startSession(row.userId);
  redirect("/account");
}
export async function updateProfile(_: State, f: FormData): Promise<State> {
  const u = await requireUser();
  const raw = Object.fromEntries(f);
  const r = z.object({ name: v.name, phone: v.phone.or(z.literal("")) }).safeParse(raw);
  if (!r.success) return { fields: v.fieldErrors(r.error), values: vals(f) };
  await (await getDb()).update(users).set({ name: r.data.name, phone: r.data.phone || null }).where(eq(users.id, u.id));
  revalidatePath("/account", "layout");
  return { ok: "Profile saved." };
}
export async function changePassword(_: State, f: FormData): Promise<State> {
  const u = await requireUser();
  const r = v.password.safeParse(f.get("password"));
  if (!r.success) return { fields: { password: r.error.issues[0].message } };
  if (await limited(`pw:${u.id}`, 8, 900)) return { error: "Too many tries. Wait 15 minutes." };
  const db = await getDb();
  const [row] = await db.select().from(users).where(eq(users.id, u.id));
  if (!(await verifyPassword(String(f.get("current") ?? ""), row.passwordHash))) return { fields: { current: "That isn't your current password." } };
  await db.update(users).set({ passwordHash: await hashPassword(r.data) }).where(eq(users.id, u.id));
  await db.delete(sessions).where(eq(sessions.userId, u.id));
  await startSession(u.id);
  return { ok: "Password changed. Other devices have been signed out." };
}
export async function saveAddress(_: State, f: FormData): Promise<State> {
  const u = await requireUser();
  const r = v.address.extend({ name: v.name, phone: v.phone }).safeParse(Object.fromEntries(f));
  if (!r.success) return { fields: v.fieldErrors(r.error), values: vals(f) };
  const db = await getDb();
  const id = f.get("id");
  if (id) {
    const [done] = await db.update(addresses).set({ ...r.data, line2: r.data.line2 || null }).where(and(eq(addresses.id, z.uuid().parse(id)), eq(addresses.userId, u.id))).returning();
    if (!done) return { error: "That address was removed. Add it again." };
    revalidatePath("/account");
    return { ok: "Address saved." };
  }
  const mine = await db.select().from(addresses).where(eq(addresses.userId, u.id));
  if (mine.length >= 10) return { error: "You can save up to 10 addresses. Remove one first." };
  await db.insert(addresses).values({ ...r.data, userId: u.id, isDefault: mine.length === 0 });
  revalidatePath("/account");
  return { ok: "Address saved." };
}
export async function removeAddress(f: FormData) {
  const u = await requireUser();
  const id = z.uuid().parse(f.get("id"));
  const db = await getDb();
  const [gone] = await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, u.id))).returning();
  if (gone?.isDefault) { const [n] = await db.select().from(addresses).where(eq(addresses.userId, u.id)).limit(1); if (n) await db.update(addresses).set({ isDefault: true }).where(eq(addresses.id, n.id)); }
  revalidatePath("/account");
}
export async function defaultAddress(f: FormData) {
  const u = await requireUser();
  const id = z.uuid().parse(f.get("id"));
  const db = await getDb();
  const [a] = await db.update(addresses).set({ isDefault: true }).where(and(eq(addresses.id, id), eq(addresses.userId, u.id))).returning();
  if (a) await db.update(addresses).set({ isDefault: false }).where(and(eq(addresses.userId, u.id), ne(addresses.id, id)));
  revalidatePath("/account");
}
export async function deleteAccount(_: State, f: FormData): Promise<State> {
  const u = await getUser();
  if (!u) redirect("/login");
  if (u.role === "admin") return { error: "Admin accounts can't be deleted here." };
  const db = await getDb();
  const [row] = await db.select().from(users).where(eq(users.id, u.id));
  if (await limited(`pw:${u.id}`, 8, 900)) return { error: "Too many tries. Wait 15 minutes." };
  if (!(await verifyPassword(String(f.get("current") ?? ""), row.passwordHash))) return { fields: { current: "That isn't your password." } };
  await db.update(orders).set({ userId: null }).where(eq(orders.userId, u.id));
  await db.delete(users).where(eq(users.id, u.id));
  await endSession();
  redirect("/");
}
