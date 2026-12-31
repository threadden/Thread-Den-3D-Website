import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { UserError } from "./http";

const DATA = process.env.DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), ".data");
export const UPLOAD_DIR = path.join(/* turbopackIgnore: true */ DATA, "uploads");

/** Untouched originals. This folder is never served, and on Supabase it needs its own private bucket. */
const ORIGINALS = path.join(/* turbopackIgnore: true */ DATA, "originals");
async function keepOriginal(name: string, body: Buffer, type: string) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
  try {
    if (url && key) {
      if (!bucket) return null;
      const r = await fetch(`${url}/storage/v1/object/${bucket}/${name}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type }, body: new Uint8Array(body) });
      if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    } else { await mkdir(ORIGINALS, { recursive: true }); await writeFile(path.join(ORIGINALS, name), body); }
    return name;
  } catch (e) { console.error("The original photo wasn't kept:", e); return null; } // the shop's own copy is safe, so the upload still counts
}
/** Invoices. Kept where no public address leads: a private folder, or the private Supabase bucket. Null when there is no such bucket. */
const PRIVATE = path.join(/* turbopackIgnore: true */ DATA, "invoices");
export async function savePrivate(name: string, body: Buffer, type: string) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
  if (url && key) {
    if (!bucket) return null;
    const r = await fetch(`${url}/storage/v1/object/${bucket}/invoices/${name}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type, "x-upsert": "true" }, body: new Uint8Array(body), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    return `supabase:invoices/${name}`;
  }
  if (process.env.VERCEL) return null; // its disk is wiped
  await mkdir(PRIVATE, { recursive: true }); await writeFile(path.join(PRIVATE, name), body, { mode: 0o600 });
  return `invoices/${name}`;
}
export async function readPrivate(file: string) {
  if (!file.startsWith("supabase:")) return readFile(path.join(PRIVATE, path.basename(file)));
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
  const r = await fetch(`${url}/storage/v1/object/authenticated/${bucket}/${file.slice(9)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
/** Is this one of our own stored files? Anything else in a form is refused. */
export function isStored(url: string, ext: "webp" | "glb") {
  const { SUPABASE_URL: base, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  const name = url.startsWith("/uploads/") ? url.slice(9) : base && url.startsWith(`${base}/storage/v1/object/public/${bucket}/`) ? url.slice(`${base}/storage/v1/object/public/${bucket}/`.length) : "";
  return new RegExp(`^[0-9a-f-]{36}\\.${ext}$`).test(name) || (ext === "webp" && /^\/media\/[\w./-]+\.webp$/.test(url) && !url.includes(".."));
}
/** Reads back one of our own files on the server. */
export async function readStored(url: string) {
  if (url.startsWith("/uploads/")) return readFile(path.join(UPLOAD_DIR, path.basename(url)));
  if (url.startsWith("/media/") && !url.includes("..")) return readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", url));
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function put(name: string, body: Buffer, type: string) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  if (url && key) {
    const r = await fetch(`${url}/storage/v1/object/${bucket}/${name}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type, "Cache-Control": "max-age=31536000" }, body: new Uint8Array(body) });
    if (!r.ok) throw new UserError(`Supabase Storage refused the upload (${r.status}). Check the bucket name and that it is public.`);
    return `${url}/storage/v1/object/public/${bucket}/${name}`;
  }
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, name), body);
  return `/uploads/${name}`;
}
const FORMATS: Record<string, [ext: string, type: string]> = { jpeg: ["jpg", "image/jpeg"], png: ["png", "image/png"], webp: ["webp", "image/webp"] };
const shrink = (b: Buffer, max: number) => sharp(b, { limitInputPixels: 6e7 }).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 95 }).toBuffer({ resolveWithObject: true });
/** Re-encodes every image, which strips metadata and anything that isn't really a picture. */
export async function saveImage(file: File, max = 2000) {
  if (file.size > 15e6) throw new UserError("Images can be up to 15 MB.");
  const out = await shrink(Buffer.from(await file.arrayBuffer()), max).catch(() => { throw new UserError("That file isn't an image we can read. Use JPG, PNG or WebP."); });
  return put(`${randomUUID()}.webp`, out.data, "image/webp");
}
/** A product photo: checked, saved for the shop without its location data, and the original kept privately. */
export async function savePhoto(file: File) {
  if (file.size > 20e6) throw new UserError("Photos can be up to 20 MB.");
  const raw = Buffer.from(await file.arrayBuffer());
  if (/^ftyp(heic|heix|mif1|msf1|hevc)/.test(raw.toString("latin1", 4, 12))) throw new UserError("This is a HEIC photo from an iPhone. Export it as JPG, or set Settings > Camera > Formats to Most Compatible.");
  const m = await sharp(raw, { limitInputPixels: 6e7 }).metadata().catch(() => null), f = m && FORMATS[m.format ?? ""];
  if (!m || !f) throw new UserError("That file isn't a photo we can read. Use JPG, PNG or WebP.");
  if (Math.min(m.width ?? 0, m.height ?? 0) < 200) throw new UserError(`This photo is only ${m.width} × ${m.height} pixels. Use one that is at least 800 pixels wide.`);
  const out = await shrink(raw, 2400).catch(() => { throw new UserError("This photo is damaged and can't be opened. Take it again or export a new copy."); });
  const id = randomUUID();
  const url = await put(`${id}.webp`, out.data, "image/webp");
  return { url, original: await keepOriginal(`${id}.${f[0]}`, raw, f[1]), width: out.info.width, height: out.info.height };
}
/** Is this really a self-contained GLB? Returns its description, or explains what's wrong. */
export function checkGlb(b: Buffer) {
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2) throw new UserError("That isn't a GLB file. Export as glTF 2.0 binary (.glb).");
  let json;
  try { json = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))); } catch { throw new UserError("This GLB is damaged. Export it again."); }
  if (b.readUInt32LE(8) > b.length) throw new UserError("This GLB is incomplete. Upload it again.");
  if (JSON.stringify([json.buffers, json.images]).match(/"uri":"(?!data:)/)) throw new UserError("This GLB points to outside files. Export with textures embedded.");
  return json as { materials?: { name?: string }[]; meshes?: unknown[] };
}
export const putModel = (b: Buffer) => put(`${randomUUID()}.glb`, b, "model/gltf-binary");
/** One GLB for the whole product. `tints` is true when its cloth takes each colour. */
export async function saveModel(file: File) {
  if (file.size > 20e6) throw new UserError("3D models can be up to 20 MB. Compress it first: the README shows how.");
  const b = Buffer.from(await file.arrayBuffer()), json = checkGlb(b);
  return { url: await putModel(b), tints: !!json.materials?.some((m) => /fabric|tint/i.test(m.name ?? "")) };
}
