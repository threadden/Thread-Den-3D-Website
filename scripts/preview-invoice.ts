/** npm run invoice:preview   Draws sample invoices with your current settings, so you can look at them before the first order. Touches no order and sends nothing. */
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { STORE } from "../src/lib/config";
import { drawPdf, type InvoiceData } from "../src/lib/invoice-pdf";
import { taxSetup, workOutTax } from "../src/lib/tax";
for (const f of [".env", ".env.local"]) try { process.loadEnvFile(f); } catch {}
async function main() {
  const setup = taxSetup();
  if (typeof setup === "string") { console.log(`GST settings: ${setup}\nNo invoice can be made until this is right. Empty GSTIN if you are not registered.`); process.exit(1); }
  const lines = [{ name: "Unbroken Kolam Tee", color: "Black", size: "L", qty: 2, price: 149900, image: "/media/products/unbroken-kolam-tee/black-front.webp", category: "tees" }, { name: "Den Hoodie", color: "Charcoal", size: "M", qty: 1, price: 329900, image: null, category: "hoodies" }];
  const subtotal = 629700, discount = 62970, shipping = 0, now = new Date().toISOString();
  const d: InvoiceData = {
    number: "SAMPLE", date: now, seller: { name: STORE.name, legalName: setup?.legalName ?? null, gstin: setup?.gstin ?? null, address: STORE.address, email: STORE.email, phone: STORE.phoneShown }, order: { number: "TD-SAMPLE", placedAt: now },
    payment: { method: "razorpay", status: "paid", ref: "pay_sample", paidAt: now }, customer: { name: "Sample Customer", phone: "9000000000", email: "customer@example.com", address: { line1: "12 Sample Street", city: "Chennai", state: "Tamil Nadu", pin: "600001" } },
    lines, subtotal, discount, coupon: "SAMPLE10", shipping, total: subtotal - discount + shipping, tax: setup && workOutTax(setup, lines, discount, shipping, "Tamil Nadu"),
  };
  const pics = await Promise.all(lines.map((l) => (l.image ? readFile("public" + l.image).then((b) => sharp(b).resize(152, 192, { fit: "contain", background: "#f2f0eb" }).flatten({ background: "#f2f0eb" }).jpeg().toBuffer()).catch(() => null) : null)));
  await writeFile("invoice-sample.pdf", await drawPdf(d, "invoice", pics));
  await writeFile("invoice-sample-cod.pdf", await drawPdf({ ...d, payment: { method: "cod", status: "due", ref: null, paidAt: null } }, "invoice", pics));
  await writeFile("receipt-sample-cod.pdf", await drawPdf({ ...d, payment: { method: "cod", status: "due", ref: null, paidAt: null } }, "receipt", pics, now));
  console.log(`GST: ${setup ? `on, ${setup.gstin}` : "off, GSTIN is empty"}\nOpen invoice-sample.pdf, invoice-sample-cod.pdf and receipt-sample-cod.pdf.`);
}
main();
