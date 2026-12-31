import { after } from "next/server";
import { getDb, schema } from "@/db";
import type { Doc } from "@/db/schema";
import type { InvoiceData } from "./invoice-pdf";
import { SendError } from "./whatsapp";
import { ORDER_STATUS, STORE, rupees, siteUrl, optionText } from "./config";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Sends once the shopper already has their answer, so a slow mail server never holds up an order. */
export function later(job: () => Promise<unknown>) {
  const run = () => job().catch((e) => console.error("Email:", e));
  try { after(run); } catch { void run(); }
}
type Mail = { to: string; subject: string; text: string; link?: { label: string; url: string }; private?: boolean; /** Extra HTML between the text and the button. */ html?: string; files?: { filename: string; content: Buffer }[]; /** Fixed for a message that may be tried again: mail programs drop the second copy. */ id?: string };
export const mailReady = () => Boolean(process.env.SMTP_HOST);
/** A note to the shop's own inbox. */
export const tellShop = (subject: string, text: string, path: string) => later(() => sendMail({ to: STORE.email, subject, text, link: { label: "Open admin", url: siteUrl() + path } }));
export async function sendMail(m: Mail): Promise<{ sent: true } | { sent: false; error: string; retry: boolean }> {
  const body = m.text + (m.link ? `\n\n${m.link.label}: ${m.link.url}` : "");
  let status = "not sent: SMTP is not set up", retry = false;
  if (process.env.SMTP_HOST) {
    try {
      const nodemailer = (await import("nodemailer")).default;
      const port = Number(process.env.SMTP_PORT || 587);
      const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
      await t.sendMail({
        from: process.env.MAIL_FROM || `Thread Den <${STORE.email}>`, replyTo: STORE.email, to: m.to, subject: m.subject, text: body, attachments: m.files?.map((f) => ({ ...f, contentType: "application/pdf" })), ...(m.id && { messageId: `<${m.id}@${new URL(siteUrl()).hostname}>` }),
        html: `<div style="font:16px/1.55 Helvetica,Arial,sans-serif;color:#000;max-width:520px;margin:0 auto;padding:32px 20px"><p style="font-size:20px;letter-spacing:.22em;margin:0 0 32px">THREAD DEN</p>${esc(m.text).split("\n\n").map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("")}${m.html ?? ""}${m.link ? `<p style="margin-top:28px"><a href="${esc(m.link.url)}" style="background:#000;color:#fff;padding:14px 22px;text-decoration:none">${esc(m.link.label)}</a></p>` : ""}<p style="margin-top:44px;padding-top:18px;border-top:1px solid #ccc;font-size:13px;color:#555">Thread Den<br>${STORE.address.map(esc).join("<br>")}<br><a href="tel:${STORE.phone}" style="color:#555">${STORE.phoneShown}</a> &nbsp; <a href="mailto:${STORE.email}" style="color:#555">${STORE.email}</a></p></div>`,
      });
      status = "sent";
    } catch (e) {
      const x = e as { responseCode?: number; code?: string }; retry = x.responseCode ? x.responseCode < 500 : x.code !== "EAUTH" && x.code !== "EENVELOPE"; // a wrong password or address won't fix itself
      status = "failed: " + (e instanceof Error ? e.message : "unknown error").slice(0, 200);
    }
  } else if (process.env.NODE_ENV !== "production") {
    console.log(`\n[email to ${m.to}] ${m.subject}\n${body}\n`);
  }
  // Links that sign people in never go into the log.
  await (await getDb()).insert(schema.emailLog).values({ recipient: m.to, subject: m.subject, body: m.private ? "(contents hidden)" : body, status });
  return status === "sent" ? { sent: true } : { sent: false, error: process.env.SMTP_HOST ? `The mail server said: ${status.slice(8)}` : "Email isn't connected yet.", retry };
}

type O = typeof schema.orders.$inferSelect;
export function orderEmail(o: O, items: { name: string; color: string; size: string; qty: number; price: number }[], accessToken?: string) {
  const lines = items.map((i) => `${i.qty} × ${i.name}, ${optionText(i.color, i.size)} (${rupees(i.price * i.qty)})`).join("\n");
  return sendMail({
    to: o.email, subject: `Order ${o.number} is confirmed`,
    text: `Hi ${o.name.split(" ")[0]},\n\nThanks for your order. We're getting it ready.\n\n${lines}\n\nTotal ${rupees(o.total)}${o.paymentMethod === "cod" ? ", to pay in cash on delivery" : ", paid online"}.\n\nDelivering to ${o.address.line1}, ${o.address.city} ${o.address.pin}.`,
    link: { label: "View your order", url: `${siteUrl()}/order/${o.number}${accessToken ? `?key=${accessToken}` : ""}` },
  });
}
/** Order confirmation with the PDF attached, or the receipt after cash was collected. Throws when it can't be sent. */
export async function invoiceEmail(o: O, d: InvoiceData, doc: Doc, pdf: { name: string; body: Buffer }, access: string | null, id: string) {
  const cod = d.payment.method === "cod", due = cod && doc === "invoice" && d.payment.status === "due", first = o.name.split(" ")[0];
  const rows: [string, string][] = [["Subtotal", rupees(d.subtotal)], ...(d.discount ? [[`Discount${d.coupon ? ` (${d.coupon})` : ""}`, `−${rupees(d.discount)}`] as [string, string]] : []), ["Shipping", d.shipping ? rupees(d.shipping) : "Free"], [due ? "To pay on delivery" : "Amount paid", rupees(d.total)]];
  const intro = doc === "receipt" ? `We have received your cash payment of ${rupees(d.total)} for order ${o.number}. Your receipt is attached.` : due ? `Thank you for shopping with THREAD DEN. Your order ${o.number} is confirmed, and we are getting it ready.\n\nPlease have ${rupees(d.total)} ready in cash when it arrives. Your invoice is attached. You get a receipt once you have paid.` : `Thank you for shopping with THREAD DEN. We have received your payment of ${rupees(d.total)}, your order ${o.number} is confirmed, and we are getting it ready.\n\nYour invoice is attached.`;
  const td = 'style="padding:10px 0;border-top:1px solid #ccc;vertical-align:top"', tr = 'style="padding:10px 0;border-top:1px solid #ccc;text-align:right;white-space:nowrap;vertical-align:top"';
  const html = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font:15px/1.45 Helvetica,Arial,sans-serif;margin-top:24px">${d.lines.map((l) => `<tr><td ${td}><strong>${esc(l.name)}</strong><br><span style="color:#555">${esc(optionText(l.color, l.size))}, quantity ${l.qty}</span></td><td ${tr}>${rupees(l.price * l.qty)}</td></tr>`).join("")}${rows.map(([k, v], i) => { const last = i === rows.length - 1, s = `padding:${last ? 12 : 4}px 0;${i === 0 || last ? "border-top:1px solid #000;" : ""}${last ? "font-size:18px;font-weight:bold;" : ""}`; return `<tr><td style="${s}">${esc(k)}</td><td style="${s}text-align:right">${esc(v)}</td></tr>`; }).join("")}</table><p style="color:#555;font-size:14px">Invoice ${esc(d.number)}${!cod && d.payment.ref ? `<br>Payment reference ${esc(d.payment.ref)}` : ""}<br>Delivering to ${esc([o.address.line1, o.address.line2, o.address.city, `${o.address.state} ${o.address.pin}`].filter(Boolean).join(", "))}</p>`;
  const r = await sendMail({
    to: o.email, id, subject: doc === "receipt" ? `Payment received for THREAD DEN order #${o.number}` : `Your THREAD DEN Order Invoice – Order #${o.number}`, text: `Hi ${first},\n\n${intro}`, html, files: [{ filename: pdf.name, content: pdf.body }],
    ...(access ? { link: { label: "View your order", url: `${siteUrl()}/order/${o.number}?key=${access}` } } : o.userId ? { link: { label: "View your order", url: `${siteUrl()}/order/${o.number}` } } : {}),
  });
  if (!r.sent) throw new SendError(r.error, r.retry);
}
export function statusEmail(o: O, note = "") {
  const track = o.trackingNumber ? `\n\n${o.carrier || "Courier"} tracking number: ${o.trackingNumber}` : "";
  return sendMail({ to: o.email, subject: `Order ${o.number}: ${ORDER_STATUS[o.status].toLowerCase()}`, text: `Hi ${o.name.split(" ")[0]},\n\nYour order ${o.number} is now ${ORDER_STATUS[o.status].toLowerCase()}.${note ? `\n\n${note}` : ""}${track}`, link: { label: "Track your order", url: `${siteUrl()}/track` } });
}
