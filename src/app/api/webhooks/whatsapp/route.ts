import { recordWhatsApp, stopWhatsApp } from "@/lib/invoices";
import { waSignatureOk, waVerifyOk } from "@/lib/whatsapp";

/** Meta calls this once, when you save the webhook address. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return q.get("hub.mode") === "subscribe" && waVerifyOk(q.get("hub.verify_token") ?? "") ? new Response(q.get("hub.challenge") ?? "") : new Response("Not allowed", { status: 403 });
}
type Value = { statuses?: Parameters<typeof recordWhatsApp>[0][]; messages?: { from: string; type: string; text?: { body?: string }; button?: { text?: string } }[] };
/** Delivery reports: sent, delivered, read or failed. Only messages signed with the app secret count. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!waSignatureOk(raw, req.headers.get("x-hub-signature-256") ?? "")) return new Response("Bad signature", { status: 401 });
  let b: { entry?: { changes?: { value?: Value }[] }[] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Response("Bad JSON", { status: 400 });
    b = parsed as typeof b;
  } catch { return new Response("Bad JSON", { status: 400 }); }
  for (const v of (b.entry ?? []).flatMap((e) => e.changes ?? []).map((c) => c.value ?? {})) {
    for (const s of v.statuses ?? []) if (!(await recordWhatsApp(s))) { await new Promise((r) => setTimeout(r, 1500)); await recordWhatsApp(s); } // the report can beat our own note of the message id
    for (const m of v.messages ?? []) if (/^\s*(stop|unsubscribe)\s*[.!]?\s*$/i.test(m.text?.body ?? m.button?.text ?? "")) await stopWhatsApp(m.from);
  }
  return Response.json({ ok: true });
}
