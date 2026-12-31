import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

const kdf = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 64, { N: 1 << 15, r: 8, p: 1, maxmem: 1 << 26 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await kdf(pw, salt)).toString("base64")}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt" || !parts[1] || !parts[2]) return false;
  const want = Buffer.from(parts[2], "base64");
  const got = await kdf(pw, Buffer.from(parts[1], "base64"));
  return got.length === want.length && timingSafeEqual(got, want);
}
export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const hmac = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("hex");
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const orderNumber = () => "TD-" + Array.from({ length: 8 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
