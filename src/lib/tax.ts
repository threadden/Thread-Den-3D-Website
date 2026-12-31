/**
 * GST on invoices. Off until the shop's own GSTIN and rates are in the environment file: nothing here is assumed or filled in for you.
 * Shop prices already contain the tax, so it is worked out of them and the customer never pays more than the price shown.
 */
const CODES: Record<string, string> = { "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh" };
export const stateCode = (name: string) => Object.keys(CODES).find((k) => CODES[k] === name) ?? null;

export type TaxSetup = { gstin: string; legalName: string; state: string; tiers: { upTo: number; rate: number }[]; hsn: Record<string, string> };
/** The last character of a GSTIN is a checksum, which catches most typing mistakes. */
export function gstinOk(g: string) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) || !CODES[g.slice(0, 2)]) return false;
  const A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ", n = [...g.slice(0, 14)].reduce((t, c, i) => { const x = A.indexOf(c) * (i % 2 ? 2 : 1); return t + Math.floor(x / 36) + (x % 36); }, 0);
  return A[(36 - (n % 36)) % 36] === g[14];
}
/** null: no GST on invoices. A string: something is filled in, but not right, so no invoice is made until it is. */
export function taxSetup(env: Record<string, string | undefined> = process.env): TaxSetup | null | string {
  const gstin = env.GSTIN?.trim().toUpperCase();
  if (!gstin) return null;
  if (!gstinOk(gstin)) return "GSTIN isn't a valid number. Copy it from your registration certificate.";
  const legalName = env.GST_LEGAL_NAME?.trim();
  if (!legalName) return "GST_LEGAL_NAME is empty. Enter the name on your registration certificate.";
  const tiers = (env.GST_RATES ?? "").split(",").filter((x) => x.trim()).map((x) => { const [a, b] = x.split(":").map((y) => y.trim()); return { upTo: a === "*" ? Infinity : Number(a) * 100, rate: b ? Number(b) : NaN }; }).sort((a, b) => a.upTo - b.upTo);
  if (!tiers.length || tiers.some((t) => !(t.upTo > 0) || !(t.rate >= 0 && t.rate <= 40)) || tiers.at(-1)!.upTo !== Infinity) return "GST_RATES isn't complete. Write it as price limit:percent, and end with *:percent for everything above.";
  return { gstin, legalName, state: CODES[gstin.slice(0, 2)], tiers, hsn: Object.fromEntries((env.GST_HSN ?? "").split(",").map((x) => x.split(":").map((y) => y.trim())).filter(([k, v]) => k && /^\d{4,8}$/.test(v ?? ""))) };
}

export type TaxLine = { hsn: string | null; rate: number; taxable: number; tax: number };
export type Tax = { state: string; code: string | null; inter: boolean; lines: TaxLine[]; shipping: TaxLine | null; totals: { rate: number; taxable: number; tax: number }[] };
/** An even number of paise of tax, so CGST and SGST are always equal halves and everything still adds up to what was paid. */
function out(gross: number, rate: number) { const tax = 2 * Math.round((gross * rate) / (100 + rate) / 2); return { taxable: gross - tax, tax }; }
/** Splits a discount over the lines by value, to the paisa. */
export function share(amounts: number[], discount: number) {
  const sum = amounts.reduce((a, b) => a + b, 0); let done = 0, run = 0;
  return amounts.map((a) => { run += a; const upTo = sum ? Math.round((discount * run) / sum) : 0, mine = upTo - done; done = upTo; return mine; });
}
export function workOutTax(s: TaxSetup, lines: { price: number; qty: number; category: string | null }[], discount: number, shipping: number, state: string): Tax {
  const off = share(lines.map((l) => l.price * l.qty), discount);
  const each = lines.map((l, i) => {
    const gross = l.price * l.qty - off[i], piece = gross / l.qty;
    const rate = s.tiers.find((t) => piece / (1 + t.rate / 100) <= t.upTo)!.rate; // the limit is about the price of one piece without tax
    return { hsn: (l.category && s.hsn[l.category]) || null, rate, ...out(gross, rate) };
  });
  const top = Math.max(...each.map((e) => e.rate)); // delivery follows the goods it carries: the highest rate among them
  const ship = shipping ? { hsn: null, rate: top, ...out(shipping, top) } : null, totals = new Map<number, { rate: number; taxable: number; tax: number }>();
  for (const e of [...each, ...(ship ? [ship] : [])]) { const t = totals.get(e.rate) ?? { rate: e.rate, taxable: 0, tax: 0 }; t.taxable += e.taxable; t.tax += e.tax; totals.set(e.rate, t); }
  return { state, code: stateCode(state), inter: state !== s.state, lines: each, shipping: ship, totals: [...totals.values()].sort((a, b) => a.rate - b.rate) };
}
