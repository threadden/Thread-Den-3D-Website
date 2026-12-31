import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { clientIp, getUser, limited } from "@/lib/auth";
import { safeEqual, sha256 } from "@/lib/crypto";
import { UserError } from "@/lib/http";
import { getPdf } from "@/lib/invoices";

/** An invoice opens for its own customer (signed in, or with the private key from their order link) and for admins. For everyone else it doesn't exist. */
export async function GET(req: Request, { params }: { params: Promise<{ number: string }> }) {
  if (await limited(`invoice:${await clientIp()}`, 60, 900)) return new Response("Too many requests", { status: 429, headers: { "Cache-Control": "private, no-store" } });
  const no = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const q = new URL(req.url).searchParams, key = q.get("key"), [u, db] = await Promise.all([getUser(), getDb()]);
  const [r] = await db.select({ inv: schema.invoices, userId: schema.orders.userId, accessHash: schema.orders.accessHash }).from(schema.invoices).innerJoin(schema.orders, eq(schema.orders.id, schema.invoices.orderId)).where(eq(schema.orders.number, (await params).number.toUpperCase()));
  if (!r || !(u?.role === "admin" || (u && r.userId === u.id) || (key && safeEqual(sha256(key), r.accessHash)))) return no();
  try {
    const { name, body } = await getPdf(r.inv, q.get("doc") === "receipt" ? "receipt" : "invoice");
    return new Response(new Uint8Array(body), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${q.has("view") ? "inline" : "attachment"}; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
  } catch (e) { if (e instanceof UserError) return no(); throw e; }
}
