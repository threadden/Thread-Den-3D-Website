/** Meta's official WhatsApp Business Cloud API, called directly. The token stays on the server and is never logged. */
import { hmac, safeEqual } from "./crypto";

/** The three messages Meta has to approve before they can be sent. The README has the exact text to paste into WhatsApp Manager. */
export const TEMPLATES = { paid: "thread_den_invoice", cod: "thread_den_invoice_cod", receipt: "thread_den_receipt" } as const;
const env = (k: string) => process.env[k]?.trim() || "";
export const waReady = () => !!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID"));
const base = () => env("WHATSAPP_API_BASE") || `https://graph.facebook.com/${env("WHATSAPP_API_VERSION") || "v27.0"}`; // the other base is for automated tests

/** `retry`: nothing was sent and it can be tried again by itself. Without it, a person has to look first. */
export class SendError extends Error { constructor(message: string, public retry = false) { super(message); } }
/** Shop orders only take ten-digit Indian mobile numbers. WhatsApp wants the country code and digits only. */
export function waNumber(phone: string) { const d = phone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); return /^[6-9]\d{9}$/.test(d) ? `91${d}` : null; }

type Answer = { id?: string; messages?: { id: string }[]; error?: { message?: string; code?: number; is_transient?: boolean; error_data?: { details?: string } } };
const BUSY = [1, 2, 4, 80007, 130429, 131000, 131016, 131056, 133016]; // Meta's own trouble, or too fast
async function call(what: string, body: BodyInit, json: boolean, unsure: boolean): Promise<Answer> {
  let r: Response, j: Answer;
  try {
    r = await fetch(`${base()}/${env("WHATSAPP_PHONE_NUMBER_ID")}/${what}`, { method: "POST", headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, ...(json && { "Content-Type": "application/json" }) }, body, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    j = await r.json();
  } catch { throw unsure ? new SendError("WhatsApp didn't answer, so the message may or may not have arrived. Check before sending it again.") : new SendError("WhatsApp couldn't be reached.", true); }
  if (!r.ok || j.error) { const e = j.error; throw new SendError(`WhatsApp refused it: ${[e?.message, e?.error_data?.details].filter(Boolean).join(". ").slice(0, 260) || `error ${r.status}`}`, !!e?.is_transient || r.status === 429 || BUSY.includes(e?.code ?? 0)); }
  return j;
}
/** Uploads the PDF to WhatsApp's own private store, then sends the approved message with it attached. Returns WhatsApp's id, which later reports what became of it. */
export async function sendInvoiceMessage(m: { phone: string; template: string; values: string[]; pdf: Buffer; filename: string }) {
  if (!waReady()) throw new SendError("WhatsApp isn't connected yet.");
  const to = waNumber(m.phone); if (!to) throw new SendError("This isn't an Indian mobile number.");
  const f = new FormData(); f.append("messaging_product", "whatsapp"); f.append("type", "application/pdf"); f.append("file", new Blob([new Uint8Array(m.pdf)], { type: "application/pdf" }), m.filename);
  const media = (await call("media", f, false, false)).id;
  if (!media) throw new SendError("WhatsApp didn't accept the PDF.", true);
  const text = (s: string) => ({ type: "text", text: s.replace(/\s+/g, " ").trim() || "-" }); // values can't hold line breaks
  const sent = await call("messages", JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template: { name: m.template, language: { code: env("WHATSAPP_LANGUAGE") || "en" }, components: [{ type: "header", parameters: [{ type: "document", document: { id: media, filename: m.filename } }] }, { type: "body", parameters: m.values.map(text) }] } }), true, true);
  const id = sent.messages?.[0]?.id; if (!id) throw new SendError("WhatsApp gave no message number, so we can't follow this message. Check before sending it again.");
  return id;
}
export const waSignatureOk = (raw: string, header: string) => { const s = env("WHATSAPP_APP_SECRET"); return !!s && safeEqual(header, `sha256=${hmac(raw, s)}`); };
export const waVerifyOk = (t: string) => { const s = env("WHATSAPP_VERIFY_TOKEN"); return !!s && safeEqual(t, s); };
