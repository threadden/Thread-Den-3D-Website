import { after } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { drive, unfinished } from "@/lib/model3d/jobs";
import { sendDue } from "@/lib/invoices";
import { releaseExpired } from "@/lib/orders";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const s = process.env.CRON_SECRET;
  if (!s || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${s}`)) {
    return new Response("Not allowed", { status: 401 });
  }
  try {
    const models = await unfinished();
    after(() => Promise.all(models.map(drive)));
    const released = await releaseExpired();
    after(() => sendDue()); // invoices whose email or WhatsApp message is waiting for another try
    return Response.json({ ok: true, released, models: models.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron/sweep] Failed:", e instanceof Error ? e.message : e);
    return Response.json({ ok: false, error: "Sweep failed." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
