import "server-only";
import { and, asc, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema, type Db } from "@/db";
import type { Doc } from "@/db/schema";
import { STORE } from "./config";
import { sha256 } from "./crypto";
import { invoiceEmail, later, tellShop } from "./email";
import { UserError } from "./http";
import type { InvoiceData } from "./invoice-pdf";
import { readPrivate, readStored, savePrivate } from "./storage";
import { taxSetup, workOutTax } from "./tax";
import { SendError, sendInvoiceMessage, TEMPLATES, waReady } from "./whatsapp";

const { orders, orderItems, products, invoices, invoiceCounters, notifications } = schema;
type Order = typeof orders.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type Note = typeof notifications.$inferSelect;

/** India's financial year runs from April to March: "26-27". */
export function financialYear(d: Date) { const i = new Date(d.getTime() + 5.5 * 36e5), y = i.getUTCFullYear() - (i.getUTCMonth() < 3 ? 1 : 0); return `${String(y).slice(2)}-${String(y + 1).slice(2)}`; }

/**
 * Makes the invoice of an order, or its receipt once cash has been collected, and queues the messages. Runs inside the transaction that changes the
 * payment, so an order can't be paid without its invoice, have two, or leave a gap in the numbers. Calling it again changes nothing.
 */
async function issue(tx: Db, o: Order, notify: boolean) {
  await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, o.id)).for("update");
  const paid = o.paymentStatus === "paid", cod = o.paymentMethod === "cod", now = new Date(), [had] = await tx.select().from(invoices).where(eq(invoices.orderId, o.id));
  if (had) {
    if (!(cod && paid) || had.paidAt) return had;
    const [inv] = await tx.update(invoices).set({ paidAt: now, paymentRef: "Cash, collected on delivery" }).where(eq(invoices.id, had.id)).returning();
    if (notify) await queue(tx, inv.id, "receipt", o);
    return inv;
  }
  if (!(paid && (cod || o.razorpayPaymentId)) && !(cod && o.paymentStatus === "cod_due")) return null;
  const setup = taxSetup(); if (typeof setup === "string") throw new UserError(setup);
  const items = await tx.select({ i: orderItems, category: products.category }).from(orderItems).leftJoin(products, eq(products.id, orderItems.productId)).where(eq(orderItems.orderId, o.id)).orderBy(asc(orderItems.name), asc(orderItems.size), asc(orderItems.id));
  const year = financialYear(now), [{ last }] = await tx.insert(invoiceCounters).values({ year, last: 1 }).onConflictDoUpdate({ target: invoiceCounters.year, set: { last: sql`${invoiceCounters.last} + 1` } }).returning();
  const number = `TD/${year}/${String(last).padStart(5, "0")}`, ref = cod ? (paid ? "Cash, collected on delivery" : null) : o.razorpayPaymentId; // 14 characters; GST allows 16
  const data: InvoiceData = {
    number, date: now.toISOString(), seller: { name: STORE.name, legalName: setup?.legalName ?? null, gstin: setup?.gstin ?? null, address: STORE.address, email: STORE.email, phone: STORE.phoneShown },
    order: { number: o.number, placedAt: o.createdAt.toISOString() }, payment: { method: o.paymentMethod, status: paid ? "paid" : "due", ref, paidAt: paid ? now.toISOString() : null }, customer: { name: o.name, phone: o.phone, email: o.email, address: o.address },
    lines: items.map(({ i }) => ({ name: i.name, color: i.color, size: i.size, qty: i.qty, price: i.price, image: i.image })),
    subtotal: o.subtotal, discount: o.discount, coupon: o.couponCode, shipping: o.shipping, total: o.total, tax: setup && workOutTax(setup, items.map(({ i, category }) => ({ price: i.price, qty: i.qty, category })), o.discount, o.shipping, o.address.state),
  };
  const [inv] = await tx.insert(invoices).values({ orderId: o.id, number, data, paymentRef: ref, paidAt: paid ? now : null }).returning();
  if (notify) await queue(tx, inv.id, "invoice", o);
  return inv;
}
async function queue(tx: Db, invoiceId: string, doc: Doc, o: Order) {
  await tx.insert(notifications).values([{ invoiceId, doc, channel: "email" as const }, ...(waReady() && o.whatsappOptIn ? [{ invoiceId, doc, channel: "whatsapp" as const }] : [])]).onConflictDoNothing();
}
/** Used while a payment is being recorded: trouble with an invoice must never undo the payment. */
export async function issueSafely(tx: Db, o: Order) {
  try { return await tx.transaction((sp) => issue(sp as unknown as Db, o, true)); }
  catch (e) { console.error("Invoice:", o.number, e); tellShop(`No invoice for order ${o.number}`, `The order is fine, but its invoice couldn't be made. ${e instanceof UserError ? e.message : "Open the order to try again."}`, `/admin/orders/${o.number}`); return null; }
}
/** For orders from before invoices existed, or after the GST settings were put right. Sends nothing by itself. */
export async function createInvoice(orderId: string) {
  const db = await getDb(), [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  const inv = o && (await db.transaction((tx) => issue(tx as unknown as Db, o, false)));
  if (!inv) throw new UserError("Only paid orders and open cash on delivery orders get an invoice.");
  return inv;
}

// ---- the PDF

const thumb = async (url: string | null) => {
  if (!url) return null;
  try { const b = await Promise.race([readStored(url), new Promise<never>((_, no) => setTimeout(() => no(new Error("slow picture")), 6000))]); return await sharp(b).resize(152, 192, { fit: "contain", background: "#f2f0eb" }).flatten({ background: "#f2f0eb" }).jpeg({ quality: 82 }).toBuffer(); } catch { return null; }
};
/** The stored file. If it is gone, or could never be stored, the same document is drawn again from the saved facts. */
export async function getPdf(inv: Invoice, doc: Doc) {
  const key = doc === "receipt" ? "receiptFile" : "file", name = `${doc === "receipt" ? "Receipt" : "Invoice"}-${inv.number.replace(/\//g, "-")}.pdf`;
  if (doc === "receipt" && !(inv.data.payment.method === "cod" && inv.data.payment.status === "due" && inv.paidAt)) throw new UserError("There is no receipt for this order.", 404);
  if (inv[key]) try { return { name, body: await readPrivate(inv[key]!) }; } catch (e) { console.error("Invoice file:", e); }
  const { drawPdf } = await import("./invoice-pdf"); // only here, so the shop itself never depends on the PDF library
  const body = await drawPdf(inv.data, doc, await Promise.all(inv.data.lines.map((l) => thumb(l.image))), doc === "receipt" ? inv.paidAt!.toISOString() : undefined);
  const file = await savePrivate(`${inv.id}-${doc}.pdf`, body, "application/pdf").catch((e) => { console.error("Invoice file:", e); return null; });
  if (file) await (await getDb()).update(invoices).set({ [key]: file }).where(eq(invoices.id, inv.id));
  return { name, body };
}

// ---- sending

const WAIT = [5, 30, 180]; // minutes before the second, third and fourth try
/** Sends what is due. Every message is claimed first, so two servers or two webhooks never send the same one. */
export async function sendDue(invoiceId?: string) {
  const db = await getDb(), n = notifications, now = new Date(), only = invoiceId ? eq(n.invoiceId, invoiceId) : undefined;
  // The server stopped in the middle of sending. Email carries a fixed id, so mail programs drop a copy; WhatsApp doesn't, so a person decides.
  const stuck = and(eq(n.status, "sending"), lt(n.lockedUntil, now));
  await db.update(n).set({ status: "queued", lockedUntil: null }).where(and(stuck, eq(n.channel, "email")));
  await db.update(n).set({ status: "failed", failedAt: now, lockedUntil: null, error: "The server stopped while sending, so the message may or may not have arrived. Check before sending it again." }).where(and(stuck, eq(n.channel, "whatsapp")));
  const due = await db.select({ id: n.id }).from(n).where(and(eq(n.status, "queued"), lte(n.nextTry, now), only)).orderBy(asc(n.nextTry)).limit(50);
  for (const { id } of due) {
    const [x] = await db.update(n).set({ status: "sending", tries: sql`${n.tries} + 1`, lockedUntil: new Date(Date.now() + 3 * 6e4) }).where(and(eq(n.id, id), eq(n.status, "queued"))).returning();
    if (x) await sendOne(db, x);
  }
  return due.length;
}
async function sendOne(db: Db, x: Note) {
  const done = (v: Partial<Note>) => db.update(notifications).set({ lockedUntil: null, ...v }).where(eq(notifications.id, x.id));
  try {
    const [r] = await db.select({ inv: invoices, o: orders }).from(invoices).innerJoin(orders, eq(orders.id, invoices.orderId)).where(eq(invoices.id, x.invoiceId)), { inv, o } = r;
    if (x.auto && x.doc === "invoice" && ["cancelled", "returned"].includes(o.status)) return void (await done({ status: "skipped", error: "The order was cancelled first." }));
    const pdf = await getPdf(inv, x.doc);
    if (x.channel === "email") {
      const access = o.clientRef ? sha256("order-access:" + o.clientRef) : null; // the same key the customer got at checkout
      await invoiceEmail(o, inv.data, x.doc, pdf, access && sha256(access) === o.accessHash ? access : null, x.id);
      return void (await done({ status: "sent", sentAt: new Date(), error: null }));
    }
    if (!o.whatsappOptIn) throw new SendError("The customer hasn't agreed to WhatsApp messages.");
    const id = await sendInvoiceMessage({ phone: o.phone, template: x.doc === "receipt" ? TEMPLATES.receipt : inv.data.payment.status === "paid" ? TEMPLATES.paid : TEMPLATES.cod, values: [o.name.split(" ")[0], o.number, (o.total / 100).toLocaleString("en-IN", { minimumFractionDigits: o.total % 100 ? 2 : 0 })], pdf: pdf.body, filename: pdf.name });
    await done({ status: "accepted", providerId: id, error: null }); // taken by WhatsApp, not delivered: that is only known when they report it
  } catch (e) {
    const retry = !(e instanceof SendError) || e.retry, mins = WAIT[x.tries - 1], error = (e instanceof Error ? e.message : "Unknown error").slice(0, 400);
    if (!(e instanceof SendError)) console.error("Invoice message:", e);
    if (!retry || mins === undefined) return void (await done({ status: "failed", failedAt: new Date(), error }));
    await done({ status: "queued", nextTry: new Date(Date.now() + mins * 6e4), error });
    if (!process.env.VERCEL) setTimeout(() => void sendDue(x.invoiceId).catch(console.error), mins * 6e4 + 1000).unref(); // works without a scheduler too
  }
}
export const sendLater = (inv: { id: string } | null | undefined) => { if (inv) later(() => sendDue(inv.id)); };

/** An admin asks: a failed message is tried again, anything else goes out once more. Returns how it went. */
export async function sendAgain(orderId: string, doc: Doc, channel: Note["channel"]) {
  const db = await getDb(), n = notifications, [r] = await db.select({ inv: invoices, o: orders }).from(invoices).innerJoin(orders, eq(orders.id, invoices.orderId)).where(eq(invoices.orderId, orderId));
  if (!r) throw new UserError("Create the invoice first.");
  if (doc === "receipt" && !(r.inv.paidAt && r.inv.data.payment.status === "due")) throw new UserError("There is no receipt for this order.");
  if (channel === "whatsapp" && !waReady()) throw new UserError("WhatsApp isn't connected yet. The README has the steps.");
  if (channel === "whatsapp" && !r.o.whatsappOptIn) throw new UserError("This customer hasn't agreed to WhatsApp messages, so WhatsApp doesn't allow it. Send it by email.");
  const id = await db.transaction(async (tx) => {
    await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, r.inv.id)).for("update");
    const [last] = await tx.select().from(n).where(and(eq(n.invoiceId, r.inv.id), eq(n.channel, channel), eq(n.doc, doc))).orderBy(desc(n.createdAt)).limit(1);
    if (last?.status === "sending") throw new UserError("It is being sent right now.");
    if (last && ["failed", "queued"].includes(last.status)) { await tx.update(n).set({ status: "queued", tries: 0, nextTry: new Date(), failedAt: null }).where(eq(n.id, last.id)); return last.id; }
    return (await tx.insert(n).values({ invoiceId: r.inv.id, channel, doc, auto: false }).returning({ id: n.id }))[0].id;
  });
  await sendDue(r.inv.id);
  return (await db.select().from(n).where(eq(n.id, id)))[0];
}

/** WhatsApp reports what became of a message. Reports can repeat or arrive out of order, so a status only ever moves forward. */
export async function recordWhatsApp(s: { id: string; status: string; timestamp?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] }) {
  const n = notifications, at = new Date((Number(s.timestamp) || Date.now() / 1000) * 1000), db = await getDb();
  const step = ({ sent: [["accepted"], { status: "sent", sentAt: at }], delivered: [["accepted", "sent"], { status: "delivered", deliveredAt: at, sentAt: sql`coalesce(${n.sentAt}, ${at.toISOString()}::timestamptz)` }], read: [["accepted", "sent", "delivered"], { status: "read", readAt: at, deliveredAt: sql`coalesce(${n.deliveredAt}, ${at.toISOString()}::timestamptz)`, sentAt: sql`coalesce(${n.sentAt}, ${at.toISOString()}::timestamptz)` }], failed: [["accepted", "sent"], { status: "failed", failedAt: at, error: `WhatsApp couldn't deliver it: ${[s.errors?.[0]?.title ?? s.errors?.[0]?.message, s.errors?.[0]?.error_data?.details].filter(Boolean).join(". ").slice(0, 300) || "no reason given"}` }] } as Record<string, [Note["status"][], object]>)[s.status];
  if (!step) return true;
  await db.update(n).set(step[1]).where(and(eq(n.providerId, s.id), inArray(n.status, step[0])));
  return (await db.select({ id: n.id }).from(n).where(eq(n.providerId, s.id))).length > 0;
}
/** Someone answered STOP: no more WhatsApp messages about any of their orders. */
export const stopWhatsApp = async (from: string) => { await (await getDb()).update(orders).set({ whatsappOptIn: null }).where(eq(orders.phone, from.slice(-10))); };

export async function invoiceOf(orderId: string) {
  const db = await getDb(), [inv] = await db.select().from(invoices).where(eq(invoices.orderId, orderId));
  return inv ? { ...inv, notes: await db.select().from(notifications).where(eq(notifications.invoiceId, inv.id)).orderBy(desc(notifications.createdAt)) } : null;
}
