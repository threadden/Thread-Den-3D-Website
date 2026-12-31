/** npm run whatsapp:check   Reads your WhatsApp settings back from Meta. Free, changes nothing and sends no message. */
import { TEMPLATES, waReady } from "../src/lib/whatsapp";
for (const f of [".env", ".env.local"]) try { process.loadEnvFile(f); } catch {}
const e = (k: string) => process.env[k]?.trim() ?? "", base = e("WHATSAPP_API_BASE") || `https://graph.facebook.com/${e("WHATSAPP_API_VERSION") || "v27.0"}`;
async function ask(p: string) { const r = await fetch(`${base}/${p}`, { headers: { Authorization: `Bearer ${e("WHATSAPP_TOKEN")}` }, signal: AbortSignal.timeout(20_000) }), j = await r.json(); if (j.error) throw new Error(j.error.message); return j; }
async function main() {
  for (const k of ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"]) console.log(`${e(k) ? "found  " : "MISSING"}  ${k}`);
  if (!waReady()) { console.log("\nWhatsApp is OFF. Invoices still go out by email."); process.exit(1); }
  const n = await ask(`${e("WHATSAPP_PHONE_NUMBER_ID")}?fields=display_phone_number,verified_name,status,quality_rating`); console.log(`\nNumber: ${n.display_phone_number}, shown as "${n.verified_name}", status ${n.status ?? "unknown"}`);
  if (!e("WHATSAPP_BUSINESS_ACCOUNT_ID")) return console.log("Add WHATSAPP_BUSINESS_ACCOUNT_ID to check the message templates too.");
  const t = (await ask(`${e("WHATSAPP_BUSINESS_ACCOUNT_ID")}/message_templates?fields=name,status,language,category&limit=200`)).data as { name: string; status: string; language: string; category: string }[], lang = e("WHATSAPP_LANGUAGE") || "en";
  let ok = true;
  for (const name of Object.values(TEMPLATES)) { const x = t.find((y) => y.name === name && y.language === lang), good = x?.status === "APPROVED"; ok &&= good; console.log(`${good ? "ready  " : "NOT YET"}  ${name} (${lang}): ${x ? `${x.status}, ${x.category}` : "not found"}`); }
  if (!e("WHATSAPP_APP_SECRET") || !e("WHATSAPP_VERIFY_TOKEN")) console.log("\nWithout the app secret and verify token, messages go out but the shop never learns if they arrived.");
  console.log(ok ? "\nReady to send." : "\nMessages can only be sent once all three templates are approved.");
}
main().catch((x: Error) => { console.log(`\nWhatsApp said: ${x.message}`); process.exit(1); });
