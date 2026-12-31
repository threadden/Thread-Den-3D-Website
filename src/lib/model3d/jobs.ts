import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { getDb, schema } from "@/db";
import type { Angle } from "@/db/schema";
import { UserError } from "../http";
import { checkGlb, putModel, readStored } from "../storage";
import { tidyModel } from "./glb";
import { provider } from "./meshy";
import { ProviderError, type Trouble } from "./provider";

const { modelJobs: J, productColors: C, productImages: I } = schema;
export type Job = typeof J.$inferSelect;
const RUNNING = ["waiting", "processing", "saving"] as const;
const running = (s: string) => (RUNNING as readonly string[]).includes(s);
/** Meshy asks callers to allow at least 60 minutes. After this a model counts as failed, whatever the service says. */
const LIMIT = (Number(process.env.MODEL_JOB_MINUTES) || 75) * 60_000;
const BUSY_LIMIT = 30 * 60_000, LEASE = 5 * 60_000, TRIES = 4, BIGGEST = 120e6;
const soon = (s: number) => new Date(Date.now() + s * 1000);

const get = async (id: string) => (await (await getDb()).select().from(J).where(eq(J.id, id)))[0] as Job | undefined;
const put = async (id: string, x: Partial<Job>) => { await (await getDb()).update(J).set(x).where(eq(J.id, id)); };
/** Ends a job. Never overwrites one that has already ended another way, such as a cancel that came first. */
const fail = async (j: Job, t: Trouble, canResume = false) => { await (await getDb()).update(J).set({ status: "failed", error: t.message, errorKind: t.kind, canResume, finishedAt: new Date(), lockedUntil: null }).where(and(eq(J.id, j.id), inArray(J.status, [...RUNNING]))); };

/** The photos a model can be made from: close-ups and worn photos are left out, and named angles go first. */
export function choosePhotos<T extends { angle: Angle }>(all: T[], max: number) {
  const usable = all.filter((p) => p.angle !== "detail"), out: T[] = [];
  for (const a of ["front", "back", "left", "right"]) { const p = usable.find((x) => x.angle === a); if (p) out.push(p); }
  for (const p of usable) if (!out.includes(p) && out.length < max) out.push(p);
  return out.slice(0, max);
}
async function photosOf(colorId: string) {
  const db = await getDb();
  const [c] = await db.select().from(C).where(eq(C.id, colorId));
  if (!c) throw new UserError("Save the product first, then generate its 3D model.", 404);
  const rows = await db.select({ url: I.url, angle: I.angle }).from(I).where(eq(I.colorId, colorId)).orderBy(asc(I.position));
  const photos = rows.length ? rows : ([[c.imageFront, "front"], [c.imageBack, "back"]] as const).flatMap(([url, angle]) => (url ? [{ url, angle: angle as Angle }] : []));
  return { c, photos };
}
/** Turns stored photos into what the service receives. Anything unusable is found here, before a credit is spent. */
async function prepare(photos: { url: string; angle: Angle }[]) {
  const seen = new Set<string>(), out: { data: string; angle: Angle }[] = [];
  for (const p of photos) {
    let jpg: Buffer;
    try {
      const raw = await readStored(p.url), m = await sharp(raw).metadata();
      if (Math.min(m.width ?? 0, m.height ?? 0) < 256) throw new ProviderError({ kind: "photos", message: `The ${p.angle} photo is too small (${m.width} × ${m.height} pixels). Replace it with one at least 800 pixels wide.` });
      jpg = await sharp(raw).resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toBuffer();
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      console.error("[model] photo:", e);
      throw new ProviderError({ kind: "photos", message: `The ${p.angle === "other" ? "extra" : p.angle} photo can't be opened. Replace it, save, and try again.` });
    }
    const h = createHash("sha256").update(jpg).digest("hex");
    if (seen.has(h)) continue; // the same picture twice adds nothing
    seen.add(h); out.push({ data: `data:image/jpeg;base64,${jpg.toString("base64")}`, angle: p.angle });
  }
  return out;
}

/** Called only when an admin presses Generate. The database allows one running job per colour, so a second press can't pay twice. */
export async function startJob(colorId: string, adminId: string) {
  const p = provider();
  if (!p.ready()) throw new UserError("3D generation isn't connected yet. Add MESHY_API_KEY to .env.local and restart the shop. You can still publish with photos.", 503);
  const { c, photos } = await photosOf(colorId), chosen = choosePhotos(photos, p.photos);
  if (!chosen.length) throw new UserError(photos.length ? "Close-ups alone aren't enough. Add a photo of the whole garment from the front." : "Add at least a front photo, save, and try again.");
  const db = await getDb(), [last] = await db.select().from(J).where(and(eq(J.colorId, colorId), eq(J.source, "ai"))).orderBy(desc(J.createdAt)).limit(1);
  // the last try ended in a lost connection: ask first whether it arrived, before sending the same photos again
  const lost = last?.status === "failed" && !last.providerTask && ["network", "service"].includes(last.errorKind ?? "") && Date.now() - +last.createdAt < 36e5 && JSON.stringify(last.photos.map((x) => x.url)) === JSON.stringify(chosen.map((x) => x.url));
  const [j] = await db.insert(J).values({ productId: c.productId, colorId, provider: p.id, photos: chosen, createdBy: adminId, ...(lost && { startedAt: last.startedAt ?? last.createdAt, errorKind: "unsure" }) }).onConflictDoNothing().returning();
  if (!j) throw new UserError("A model for this colour is already being made.", 409);
  return j;
}
/** After a lost connection we ask the service whether the request arrived after all, so nobody pays twice. */
async function adopt(j: Job) {
  const db = await getDb(), ids = await provider().since(j.startedAt ?? j.createdAt);
  if (!ids.length) return null;
  const known = await db.select({ t: J.providerTask }).from(J).where(and(eq(J.provider, j.provider), inArray(J.providerTask, ids)));
  const free = ids.filter((x) => !known.some((k) => k.t === x));
  const others = await db.select({ id: J.id }).from(J).where(and(eq(J.source, "ai"), ne(J.id, j.id), isNull(J.providerTask), inArray(J.status, [...RUNNING])));
  return free.length === 1 && !others.length ? free[0] : null; // only when there's no doubt whose it is
}
async function send(j: Job) {
  const p = provider(), images = await prepare(j.photos);
  const found = j.errorKind === "unsure" ? await adopt(j) : null;
  const t = found ? { task: found, wait: 1 } : await p.create(images);
  await put(j.id, { providerTask: t.task, status: "processing", startedAt: new Date(), tries: 0, error: null, errorKind: null, nextCheck: soon(t.wait) });
}
async function fetchModel(url: string | undefined) {
  if (!url) throw new Error("no model address in the answer");
  const u = new URL(url);
  if (u.protocol !== "https:" && !process.env.MESHY_API_BASE?.startsWith("http:")) throw new Error("model address isn't https");
  const r = await fetch(u, { signal: AbortSignal.timeout(120_000), cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`download answered ${r.status}`);
  const parts: Uint8Array[] = []; let n = 0;
  for await (const x of r.body as unknown as AsyncIterable<Uint8Array>) { n += x.length; if (n > BIGGEST) throw new Error("model is too large"); parts.push(x); }
  const size = Number(r.headers.get("content-length"));
  if (size && !r.headers.get("content-encoding") && n < size) throw new Error("download was cut off");
  return Buffer.concat(parts);
}
/** Downloads the finished model, checks it opens, makes it light and stores it with the shop's own files. */
async function collect(j: Job, url?: string) {
  let step: Trouble = { kind: "download", message: "The model is finished, but it couldn't be downloaded. Fetch it again: this doesn't use more credits." };
  try {
    const raw = await fetchModel(url ?? (await provider().read(j.providerTask!)).model);
    step = { kind: "model", message: "The file that came back isn't a usable 3D model. Fetch it again, or generate a new one." };
    const m = await tidyModel(raw, true);
    step = { kind: "storage", message: "The model is finished, but it couldn't be saved to the shop's storage. Check the storage settings or free disk space, then fetch it again: this doesn't use more credits." };
    const modelUrl = await putModel(m.body);
    await (await getDb()).update(J).set({ status: "ready", modelUrl, bytes: m.body.length, triangles: m.triangles, finishedAt: new Date(), error: null, errorKind: null, canResume: false, lockedUntil: null }).where(and(eq(J.id, j.id), eq(J.status, "saving")));
  } catch (e) {
    console.error(`[model] job ${j.id}, ${step.kind}:`, e);
    if (j.tries + 1 >= TRIES || step.kind === "model") return fail(j, step, true);
    await put(j.id, { tries: j.tries + 1, nextCheck: soon(2 * 2 ** j.tries) });
  }
}

/** Moves one job one step forward. Safe to call from anywhere, any number of times: a lease lets only one caller work at a time. */
export async function advance(id: string): Promise<Job | undefined> {
  const db = await getDb();
  const [j] = await db.update(J).set({ lockedUntil: new Date(Date.now() + LEASE) }).where(and(eq(J.id, id), inArray(J.status, [...RUNNING]), lt(J.nextCheck, new Date(Date.now() + 50)), or(isNull(J.lockedUntil), lt(J.lockedUntil, new Date())))).returning();
  if (!j) return get(id);
  try {
    if (j.status === "waiting") {
      if (j.errorKind === "sending") j.errorKind = "unsure"; // the shop's server stopped in the middle of sending
      if (Date.now() - +j.createdAt > BUSY_LIMIT) await fail(j, { kind: "busy", message: "Meshy had no free place for half an hour. Try again later." });
      else { await put(id, { errorKind: "sending" }); await send(j); }
    } else if (j.status === "saving") await collect(j);
    else {
      const r = await provider().read(j.providerTask!);
      if (r.state === "done") { await put(id, { status: "saving", progress: 100, ahead: null, credits: r.credits, tries: 0 }); await collect({ ...j, status: "saving", tries: 0 }, r.model); }
      else if (r.state === "failed") { await put(id, { credits: r.credits }); await fail(j, r.error!); }
      else if (r.state === "cancelled") await put(id, { status: "cancelled", credits: r.credits, finishedAt: new Date() });
      else if (Date.now() - +(j.startedAt ?? j.createdAt) > LIMIT) await fail(j, { kind: "timeout", message: "This model took far too long, so we stopped waiting. Check once more: if Meshy has finished it, you'll get it without paying again." }, true);
      else await put(id, { progress: r.progress ?? j.progress, ahead: r.ahead, nextCheck: soon(r.wait), tries: 0, error: null, errorKind: null });
    }
  } catch (e) {
    const t: Trouble = e instanceof ProviderError ? e.t : { kind: "service", message: "Something went wrong on the shop's server. Try again." };
    if (!(e instanceof ProviderError)) console.error(`[model] job ${id}:`, e);
    if (j.status === "waiting") {
      if (t.kind === "busy") await put(id, { error: t.message, errorKind: "busy", nextCheck: soon(t.wait ?? 10) });
      else if (t.again && j.tries + 1 < TRIES) await put(id, { tries: j.tries + 1, error: t.message, errorKind: t.unsure ? "unsure" : null, nextCheck: soon(t.wait ?? 3 * 2 ** j.tries) });
      else await fail(j, t);
    } else if (t.again && Date.now() - +(j.startedAt ?? j.createdAt) <= LIMIT) await put(id, { error: t.message, errorKind: t.kind, tries: j.tries + 1, nextCheck: soon(Math.min(60, t.wait ?? 3 * 2 ** Math.min(j.tries, 4))) }); // a missed check says nothing about the model itself
    else await fail(j, t, t.kind !== "gone");
  } finally { await db.update(J).set({ lockedUntil: null }).where(eq(J.id, id)); }
  return get(id);
}
const driving = ((globalThis as unknown as { __tdDrive?: Set<string> }).__tdDrive ??= new Set<string>());
/** Follows a job to its end in the background. If the server stops, opening the product or the scheduled sweep picks it up again. */
export async function drive(id: string) {
  if (driving.has(id)) return;
  driving.add(id);
  try {
    for (;;) {
      const j = await advance(id);
      if (!j || !running(j.status)) return;
      await new Promise((r) => setTimeout(r, Math.min(60_000, Math.max(700, +j.nextCheck - Date.now()))));
    }
  } catch (e) { console.error(`[model] job ${id} paused:`, e); } finally { driving.delete(id); }
}
export async function unfinished(productId?: string) {
  const rows = await (await getDb()).select({ id: J.id }).from(J).where(and(inArray(J.status, [...RUNNING]), productId ? eq(J.productId, productId) : undefined));
  return rows.map((r) => r.id).filter((id) => !driving.has(id));
}

/** Tries a failed job again without paying: only for models the service has already made or may still be making. */
export async function resumeJob(id: string) {
  const j = await get(id);
  if (!j || j.status !== "failed" || !j.canResume || !j.providerTask) throw new UserError("This one can't be fetched again. Generate a new model instead.", 409);
  try { await put(id, { status: "processing", error: null, errorKind: null, canResume: false, tries: 0, startedAt: new Date(), finishedAt: null, nextCheck: new Date(), lockedUntil: null }); }
  catch { throw new UserError("A model for this colour is already being made.", 409); }
  return (await get(id))!;
}
export async function cancelJob(id: string) {
  const db = await getDb(), j = await get(id);
  if (!j || !["waiting", "processing"].includes(j.status)) throw new UserError("This model isn't being made any more.", 409);
  if (!j.providerTask) {
    const [x] = await db.update(J).set({ status: "cancelled", finishedAt: new Date(), error: null }).where(and(eq(J.id, id), eq(J.status, "waiting"), isNull(J.providerTask), or(isNull(J.lockedUntil), lt(J.lockedUntil, new Date())))).returning({ id: J.id });
    if (!x) throw new UserError("The photos are being sent right now. Try again in a few seconds.", 409);
    return;
  }
  try { if (!(await provider().cancel(j.providerTask))) throw new UserError("Meshy has already started, so this can't be cancelled and its credits will be used. It will be ready for you to look at soon.", 409); }
  catch (e) { if (!(e instanceof ProviderError)) throw e; if (e.t.kind !== "gone") throw new UserError(e.message, 502); }
  // a cancelled task vanishes from Meshy at once, so a status check on its way may have filed it as missing: it was cancelled
  await db.update(J).set({ status: "cancelled", finishedAt: new Date(), credits: 0, error: null, errorKind: null, canResume: false }).where(and(eq(J.id, id), or(eq(J.status, "processing"), and(eq(J.status, "failed"), eq(J.errorKind, "gone")))));
}

/** Puts a model in the shop. Nothing reaches customers before an admin has done this. */
export async function approveJob(id: string, yaw: number) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [j] = await tx.select().from(J).where(eq(J.id, id));
    if (!j || j.status !== "ready" || !j.modelUrl) throw new UserError("There's no finished model to approve.", 409);
    await tx.update(J).set({ approval: "approved", yaw, decidedAt: new Date() }).where(eq(J.id, id));
    await tx.update(C).set({ modelUrl: j.modelUrl, modelSource: j.source, modelJob: j.id, modelYaw: yaw, photosOnly: false }).where(eq(C.id, j.colorId));
  });
}
export async function rejectJob(id: string) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [j] = await tx.update(J).set({ approval: "rejected", decidedAt: new Date() }).where(and(eq(J.id, id), eq(J.status, "ready"))).returning();
    if (!j) throw new UserError("There's no finished model to reject.", 409);
    await tx.update(C).set({ modelUrl: null, modelSource: null, modelJob: null, modelYaw: 0 }).where(and(eq(C.id, j.colorId), eq(C.modelJob, id))); // if it was live, it comes down
  });
}
/** Photos instead of 3D, and back again. The approved model is kept. */
export async function setPhotosOnly(colorId: string, on: boolean) {
  const [c] = await (await getDb()).update(C).set({ photosOnly: on }).where(eq(C.id, colorId)).returning({ id: C.id });
  if (!c) throw new UserError("Save the product first.", 404);
}
/** The admin's own GLB. It goes through the same check, preview and approval as a generated one. */
export async function addModel(colorId: string, file: File, adminId: string) {
  if (file.size > 60e6) throw new UserError("3D models can be up to 60 MB.");
  const db = await getDb(), [c] = await db.select().from(C).where(eq(C.id, colorId));
  if (!c) throw new UserError("Save the product first, then add its 3D model.", 404);
  const raw = Buffer.from(await file.arrayBuffer());
  checkGlb(raw);
  const m = await tidyModel(raw, false), modelUrl = await putModel(m.body);
  await db.insert(J).values({ productId: c.productId, colorId, source: "upload", provider: "upload", status: "ready", modelUrl, bytes: m.body.length, triangles: m.triangles, createdBy: adminId, finishedAt: new Date() });
}

let purse: { at: number; n: number | null } | null = null;
/** Everything the admin panel shows. The key itself never leaves the server; only whether there is one. */
export async function overview(productId: string, fresh = false) {
  const db = await getDb(), p = provider();
  const [jobs, colors] = await Promise.all([
    db.select().from(J).where(eq(J.productId, productId)).orderBy(desc(J.createdAt)).limit(80),
    db.select({ id: C.id, modelUrl: C.modelUrl, modelSource: C.modelSource, modelJob: C.modelJob, modelYaw: C.modelYaw, photosOnly: C.photosOnly }).from(C).where(eq(C.productId, productId)),
  ]);
  if (p.ready() && (fresh || !purse || Date.now() - purse.at > 60_000)) purse = { at: Date.now(), n: await p.balance() };
  return {
    provider: { name: p.name, site: p.site, ready: p.ready(), credits: p.cost.credits, note: p.cost.note, photos: p.photos, balance: p.ready() ? (purse?.n ?? null) : null }, colors,
    jobs: jobs.map((j) => ({ id: j.id, colorId: j.colorId, source: j.source, status: j.status, approval: j.approval, progress: j.progress, ahead: j.ahead, queued: j.status === "waiting" || (j.status === "processing" && j.progress === null), photos: j.photos, modelUrl: j.modelUrl, bytes: j.bytes, triangles: j.triangles, yaw: j.yaw, error: j.error, errorKind: j.errorKind, canResume: j.canResume, credits: j.credits, createdAt: +j.createdAt, finishedAt: j.finishedAt ? +j.finishedAt : null })),
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;
export type JobView = Overview["jobs"][number];
