import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { adminOnly } from "@/lib/auth";
import { api, UserError } from "@/lib/http";
import { addModel, approveJob, cancelJob, drive, overview, rejectJob, resumeJob, setPhotosOnly, startJob, unfinished } from "@/lib/model3d/jobs";
import { parse } from "@/lib/validate";

export const maxDuration = 300; // on hosts that stop a function, the page or the sweep picks the job up again
const id = z.uuid({ error: "Something is missing from that request." });
const ask = z.discriminatedUnion("do", [
  z.object({ do: z.literal("generate"), color: id }), z.object({ do: z.literal("retry"), job: id }), z.object({ do: z.literal("cancel"), job: id }),
  z.object({ do: z.literal("approve"), job: id, yaw: z.number().min(-7).max(7).default(0) }), z.object({ do: z.literal("reject"), job: id }),
  z.object({ do: z.literal("photos"), color: id, on: z.boolean() }),
]);
const live = () => revalidateTag("catalog", { expire: 0 });

export const GET = api(async (req) => {
  await adminOnly();
  const product = parse(id, new URL(req.url).searchParams.get("product"));
  const stalled = await unfinished(product);
  if (stalled.length) after(() => Promise.all(stalled.map(drive)));
  return overview(product);
});
export const POST = api(async (req) => {
  const u = await adminOnly();
  if (req.headers.get("content-type")?.startsWith("multipart/")) {
    const f = await req.formData().catch(() => { throw new UserError("The upload was cut off. Try again."); }), file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new UserError("Choose a GLB file.");
    await addModel(parse(id, f.get("color")), file, u.id);
    return { ok: true };
  }
  const b = parse(ask, await req.json());
  if (b.do === "generate") { const j = await startJob(b.color, u.id); after(() => drive(j.id)); return { job: j.id }; }
  if (b.do === "retry") { const j = await resumeJob(b.job); after(() => drive(j.id)); return { job: j.id }; }
  if (b.do === "cancel") await cancelJob(b.job);
  if (b.do === "approve") { await approveJob(b.job, b.yaw); live(); }
  if (b.do === "reject") { await rejectJob(b.job); live(); }
  if (b.do === "photos") { await setPhotosOnly(b.color, b.on); live(); }
  return { ok: true };
});
