/** Draws the invoice and the cash receipt as PDF. Everything comes in as data; nothing is looked up here. */
import path from "node:path";
import PDFDocument from "pdfkit";
import { MONOGRAM, WORDMARK } from "../components/brand/paths";
import type { Tax } from "./tax";

export type InvoiceData = {
  number: string; date: string;
  seller: { name: string; legalName: string | null; gstin: string | null; address: string[]; email: string; phone: string };
  order: { number: string; placedAt: string };
  payment: { method: "razorpay" | "cod"; status: "paid" | "due"; ref: string | null; paidAt: string | null };
  customer: { name: string; phone: string; email: string; address: { line1: string; line2?: string; city: string; state: string; pin: string } };
  lines: { name: string; color: string; size: string; qty: number; price: number; image: string | null }[];
  subtotal: number; discount: number; coupon: string | null; shipping: number; total: number; tax: Tax | null;
};
const FONTS = path.join(/* turbopackIgnore: true */ process.cwd(), "src", "assets", "fonts");
const money = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const PAPER = "#f2f0eb", SOFT = "#5d5952", LINE = "#c6c2b8", L = 44, R = 551.28, W = R - L, END = 742;
type Face = "text" | "bold" | "wide";

/** `pictures` are small JPEGs in the order of the lines; null where there is none. */
export async function drawPdf(d: InvoiceData, doc: "invoice" | "receipt" = "invoice", pictures: (Buffer | null)[] = [], paidAt = d.payment.paidAt): Promise<Buffer> {
  const receipt = doc === "receipt", paid = receipt || d.payment.status === "paid", title = receipt ? "Payment receipt" : d.tax ? "Tax invoice" : "Invoice";
  const pdf = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, font: path.join(FONTS, "Archivo-Regular.ttf"), info: { Title: `${title} ${d.number}`, Author: "Thread Den" } });
  const parts: Buffer[] = [], ready = new Promise<Buffer>((ok, no) => { pdf.on("data", (b: Buffer) => parts.push(b)); pdf.on("end", () => ok(Buffer.concat(parts))); pdf.on("error", no); });
  for (const [k, f] of [["text", "Archivo-Regular"], ["bold", "Archivo-SemiBold"], ["wide", "Archivo-Wide"], ["tamil", "NotoSans-Tamil"], ["hindi", "NotoSans-Devanagari"]]) pdf.registerFont(k, path.join(FONTS, `${f}.ttf`));

  /** Names and addresses can be in Tamil or Hindi. Anything no font here can draw becomes a question mark instead of an empty box. */
  const runs = (s: string, face: Face) => {
    const own = (pdf.font(face) as unknown as { _font: { font: { hasGlyphForCodePoint(c: number): boolean } } })._font.font, r: { font: string; s: string }[] = [];
    for (const c of s.normalize("NFC").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")) {
      const n = c.codePointAt(0)!, font = n >= 0xb80 && n <= 0xbff ? "tamil" : n >= 0x900 && n <= 0x97f ? "hindi" : face, ch = font === face && !own.hasGlyphForCodePoint(n) ? "?" : c;
      if (r.at(-1)?.font === font || (r.length && ch === " ")) r.at(-1)!.s += ch; else r.push({ font, s: ch });
    }
    return r;
  };
  /** Writes and returns where the text ended. */
  const put = (s: string, x: number, y: number, o: { w?: number; size?: number; face?: Face; color?: string; align?: "left" | "right" } = {}) => {
    const r = runs(s || " ", o.face ?? "text"), opt = { width: o.w ?? R - x, align: o.align ?? ("left" as const), lineGap: 1.5 };
    pdf.fontSize(o.size ?? 9).fillColor(o.color ?? "#000");
    if (r.length === 1) pdf.font(r[0].font).text(r[0].s, x, y, opt);
    else r.forEach((q, i) => { pdf.font(q.font); if (i) pdf.text(q.s, { ...opt, continued: i < r.length - 1 }); else pdf.text(q.s, x, y, { ...opt, continued: true }); });
    return pdf.y;
  };
  const rule = (y: number, color = LINE, w = 0.6) => pdf.moveTo(L, y).lineTo(R, y).lineWidth(w).strokeColor(color).stroke();
  const shape = (p: { d: string }, x: number, y: number, k: number, color = "#000") => { pdf.save().translate(x, y).scale(k).path(p.d).fill(color, "even-odd").restore(); };

  // ---- head
  shape(MONOGRAM, L, 40, 54 / MONOGRAM.h); shape(WORDMARK, L, 104, 132 / WORDMARK.w);
  put(title, 250, 42, { w: R - 250, size: 27, face: "wide", align: "right" });
  put(paid ? "Paid" : "Not paid yet. Cash on delivery", 250, 78, { w: R - 250, size: 11, face: "bold", align: "right", color: paid ? "#000" : "#7b2d26" });
  let y = 104;
  const s = d.seller;
  for (const t of [...(s.legalName && s.legalName.toLowerCase() !== s.name.toLowerCase() ? [s.legalName] : []), ...s.address, `${s.phone}   ${s.email}`, ...(s.gstin ? [`GSTIN ${s.gstin}`] : [])]) y = put(t, 250, y, { w: R - 250, size: 8.5, align: "right", color: SOFT });

  // ---- facts
  y = Math.max(y, 130) + 16; rule(y, "#000", 1); y += 14;
  const c = d.customer, a = c.address, half = L + W / 2 + 6;
  put(receipt ? "Received from" : "Billed and delivered to", L, y, { size: 8.5, color: SOFT });
  let ly = put(c.name, L, y + 14, { w: W / 2 - 14, size: 12, face: "bold" }) + 2;
  for (const t of [a.line1, a.line2, `${a.city}, ${a.state} ${a.pin}`, `+91 ${c.phone}`, c.email]) if (t) ly = put(t, L, ly, { w: W / 2 - 14 });
  if (d.tax) ly = put(`Place of supply: ${d.tax.state}${d.tax.code ? ` (${d.tax.code})` : ""}`, L, ly + 3, { w: W / 2 - 14, color: SOFT });
  let ry = y;
  const facts: [string, string][] = [
    [receipt ? "For invoice" : "Invoice number", d.number], [receipt ? "Receipt date" : "Invoice date", day(receipt && paidAt ? paidAt : d.date)], ["Order", d.order.number], ["Order date", day(d.order.placedAt)],
    ["Payment method", d.payment.method === "cod" ? "Cash on delivery" : "Online, through Razorpay"], ["Payment status", paid ? "Paid" : "Due on delivery"],
    ...(paid && d.payment.method === "razorpay" && d.payment.ref ? [["Payment reference", d.payment.ref] as [string, string]] : []), ...(paid && paidAt ? [["Paid on", day(paidAt)] as [string, string]] : []),
  ];
  for (const [k, v] of facts) { put(k, half, ry, { w: 96, color: SOFT }); ry = put(v, half + 98, ry, { w: R - half - 98, face: "bold" }) + 2.5; }
  y = Math.max(ly, ry) + 18;

  // ---- pieces
  const t = d.tax, col = t ? { qty: 300, price: 330, a: 390, b: 420, sum: 484 } : { qty: 340, price: 380, a: 0, b: 0, sum: 466 };
  const head = () => {
    pdf.rect(L, y, W, 20).fill("#000"); const h = y + 5.5, o = { size: 8.5, face: "bold" as Face, color: PAPER };
    put("Item", L + 8, h, { ...o, w: 150 }); put("Qty", col.qty - 20, h, { ...o, w: 36, align: "right" }); put("Unit price", col.price, h, { ...o, w: t ? 54 : 76, align: "right" });
    if (t) { put("GST", col.a, h, { ...o, w: 26, align: "right" }); put("Taxable value", col.b, h, { ...o, w: 58, align: "right" }); }
    put("Amount", col.sum, h, { ...o, w: R - col.sum - 8, align: "right" }); y += 28;
  };
  const room = (h: number, again = false) => { if (y + h <= END) return; pdf.addPage(); y = 48; if (again) head(); };
  head();
  d.lines.forEach((i, n) => {
    room(58, true);
    const pic = pictures[n], x = L + (pictures.some(Boolean) ? 48 : 8), w = col.qty - 24 - x, top = y;
    if (pic) try { pdf.rect(L, y, 38, 48).fill(PAPER); pdf.image(pic, L, y, { fit: [38, 48], align: "center", valign: "center" }); } catch {}
    let b = put(i.name, x, y + 1, { w, size: 10, face: "bold" });
    b = put([i.color && `Colour ${i.color}`, `Size ${i.size}`, t?.lines[n].hsn && `HSN ${t.lines[n].hsn}`].filter(Boolean).join(", "), x, b + 1, { w, size: 8.5, color: SOFT });
    put(String(i.qty), col.qty - 20, top + 2, { w: 36, align: "right" }); put(money(i.price), col.price, top + 2, { w: t ? 54 : 76, align: "right" });
    if (t) { put(`${t.lines[n].rate}%`, col.a, top + 2, { w: 26, align: "right" }); put(money(t.lines[n].taxable), col.b, top + 2, { w: 58, align: "right" }); }
    put(money(i.price * i.qty), col.sum, top + 2, { w: R - col.sum - 8, face: "bold", align: "right" });
    y = Math.max(b, pictures.some(Boolean) ? top + 48 : 0) + 7; rule(y); y += 8;
  });

  // ---- sums
  const sums: [string, string][] = [["Subtotal", money(d.subtotal)], ...(d.discount ? [[`Discount${d.coupon ? ` (${d.coupon})` : ""}`, `−${money(d.discount)}`] as [string, string]] : []), ["Shipping", d.shipping ? money(d.shipping) : "Free"]];
  if (t) for (const r of t.totals) sums.push(...((t.inter ? [[`IGST ${r.rate}% on ${money(r.taxable)}`, money(r.tax)]] : [[`CGST ${r.rate / 2}% on ${money(r.taxable)}`, money(r.tax / 2)], [`SGST ${r.rate / 2}% on ${money(r.taxable)}`, money(r.tax / 2)]]) as [string, string][]));
  room(sums.length * 15 + 100); y += 2;
  const sx = 306;
  sums.forEach(([k, v], i) => { if (t && i === sums.length - t.totals.length * (t.inter ? 1 : 2)) { put("Included in the prices above:", sx, y, { size: 8, color: SOFT }); y += 13; } put(k, sx, y, { w: 158, color: SOFT }); put(v, 460, y, { w: R - 468, align: "right" }); y += 15; });
  y += 4; pdf.rect(sx - 12, y, R - sx + 12, 34).fill(paid ? "#000" : "#7b2d26");
  put(paid ? "Amount paid" : "To pay on delivery", sx, y + 11.5, { w: 140, size: 10, face: "bold", color: PAPER }); put(money(d.total), 430, y + 8.5, { w: R - 440, size: 14, face: "wide", color: PAPER, align: "right" }); y += 52;
  const notes = [receipt ? "We received this amount in cash when the order was delivered." : paid ? "Thank you for shopping with THREAD DEN." : "This invoice is not proof of payment. You get a receipt once the cash has been collected.", ...(t ? ["Tax is not payable on reverse charge."] : []), "Made by computer, valid without a signature."];
  room(notes.length * 13); for (const x of notes) y = put(x, L, y, { size: 8.5, color: SOFT }) + 1;

  // ---- foot of every page
  const { count } = pdf.bufferedPageRange();
  for (let i = 0; i < count; i++) { pdf.switchToPage(i); rule(790); put(`Questions about this order? ${s.email}, ${s.phone}`, L, 798, { size: 8, color: SOFT, w: 380 }); put(`${d.number}${count > 1 ? `, page ${i + 1} of ${count}` : ""}`, 400, 798, { size: 8, color: SOFT, w: R - 400, align: "right" }); }
  pdf.end();
  return ready;
}
