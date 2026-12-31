import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { UserError } from "./http";
import { checkGlb } from "./glb";
import { s3Config, s3Get, s3Put } from "./s3";

export { checkGlb };

const DATA = process.env.DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), ".data");
export const UPLOAD_DIR = path.join(/* turbopackIgnore: true */ DATA, "uploads");
const ORIGINALS = path.join(/* turbopackIgnore: true */ DATA, "originals");
const PRIVATE = path.join(/* turbopackIgnore: true */ DATA, "invoices");

if (process.env.RAILWAY_ENVIRONMENT && !s3Config() && !process.env.SUPABASE_URL && !process.env.DATA_DIR) {
  console.warn("[storage] Running on Railway without S3_BUCKET, SUPABASE_URL, or a persistent volume DATA_DIR. Uploaded files and saved PDFs may be lost on redeploy.");
}

/** Confines a resolved file path strictly inside `baseDir`. */
function safeJoin(baseDir: string, name: string) {
  const base = path.resolve(baseDir);
  const full = path.resolve(base, path.basename(name));
  if (!full.startsWith(base + path.sep)) throw new UserError("Invalid file path.", 400);
  return full;
}

/** Resolves the private bucket for S3-compatible storage without ever mixing private files into a publicly exposed bucket. */
function privateS3Bucket() {
  const cfg = s3Config();
  if (!cfg) return null;
  if (cfg.privateBucket) return { cfg, bucket: cfg.privateBucket };
  // Safe only when no public URL exposes the main bucket directly.
  if (!cfg.publicUrl) return { cfg, bucket: cfg.bucket };
  return null;
}

/** Untouched originals. Never served publicly; stored in a private bucket/prefix or private local directory. */
async function keepOriginal(name: string, body: Buffer, type: string) {
  const priv = privateS3Bucket();
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
  try {
    if (priv) {
      await s3Put(priv.cfg, priv.bucket, `originals/${name}`, body, type);
    } else if (url && key) {
      if (!bucket) return null;
      const r = await fetch(`${url}/storage/v1/object/${bucket}/${name}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type }, body: new Uint8Array(body), signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    } else {
      await mkdir(ORIGINALS, { recursive: true });
      await writeFile(safeJoin(ORIGINALS, name), body, { mode: 0o600 });
    }
    return name;
  } catch (e) {
    console.error("The original photo wasn't kept:", e);
    return null; // the shop's own copy is safe, so the upload still counts
  }
}

/** Invoices & receipts. Kept where no public address leads: private S3 bucket, private Supabase bucket, or private local directory. */
export async function savePrivate(name: string, body: Buffer, type: string) {
  const safeName = path.basename(name);
  const priv = privateS3Bucket();
  if (priv) {
    await s3Put(priv.cfg, priv.bucket, `invoices/${safeName}`, body, type);
    return `s3:invoices/${safeName}`;
  }
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
  if (url && key) {
    if (!bucket) return null;
    const r = await fetch(`${url}/storage/v1/object/${bucket}/invoices/${safeName}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type, "x-upsert": "true" }, body: new Uint8Array(body), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    return `supabase:invoices/${safeName}`;
  }
  if (s3Config()?.publicUrl && !s3Config()?.privateBucket) {
    console.warn("[storage] Set S3_PRIVATE_BUCKET to persist invoices securely in object storage.");
    return null;
  }
  if (process.env.VERCEL) return null; // serverless disk is wiped
  await mkdir(PRIVATE, { recursive: true });
  await writeFile(safeJoin(PRIVATE, safeName), body, { mode: 0o600 });
  return `invoices/${safeName}`;
}

export async function readPrivate(file: string) {
  if (file.startsWith("s3:")) {
    const priv = privateS3Bucket();
    if (!priv) throw new Error("S3 private storage is not configured.");
    return s3Get(priv.cfg, priv.bucket, file.slice(3));
  }
  if (file.startsWith("supabase:")) {
    const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_PRIVATE_BUCKET: bucket } = process.env;
    if (!url || !key || !bucket) throw new Error("Supabase private storage is not configured.");
    const r = await fetch(`${url}/storage/v1/object/authenticated/${bucket}/${file.slice(9)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  return readFile(safeJoin(PRIVATE, file));
}

/** Is this one of our own stored files? Anything else in a form is refused. */
export function isStored(url: string, ext: "webp" | "glb") {
  const { SUPABASE_URL: base, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  const s3Pub = s3Config()?.publicUrl;
  let name = "";
  if (url.startsWith("/uploads/")) name = url.slice(9);
  else if (s3Pub && url.startsWith(`${s3Pub}/uploads/`)) name = url.slice(`${s3Pub}/uploads/`.length);
  else if (base && url.startsWith(`${base}/storage/v1/object/public/${bucket}/`)) name = url.slice(`${base}/storage/v1/object/public/${bucket}/`.length);
  return new RegExp(`^[0-9a-f-]{36}\\.${ext}$`).test(name) || (ext === "webp" && /^\/media\/[\w./-]+\.webp$/.test(url) && !url.includes(".."));
}

/** Reads a public upload (image or GLB) by validated filename from configured storage backend. */
export async function readPublicUpload(name: string): Promise<Buffer> {
  if (!/^[0-9a-f-]{36}\.(webp|glb)$/.test(name)) throw new UserError("Not found", 404);
  const s3 = s3Config();
  if (s3) return s3Get(s3, s3.bucket, `uploads/${name}`);
  const { SUPABASE_URL: url, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  if (url) {
    const r = await fetch(`${url}/storage/v1/object/public/${bucket}/${name}`, { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new Error(`Supabase answered ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  return readFile(safeJoin(UPLOAD_DIR, name));
}

/** Reads back one of our own files on the server. */
export async function readStored(url: string) {
  if (url.startsWith("/uploads/")) return readPublicUpload(path.basename(url));
  if (url.startsWith("/media/") && !url.includes("..")) {
    const pub = path.resolve(process.cwd(), "public");
    const full = path.resolve(pub, "." + url);
    if (!full.startsWith(pub + path.sep)) throw new UserError("Invalid file path.", 400);
    return readFile(full);
  }
  const s3 = s3Config();
  if (s3?.publicUrl && url.startsWith(`${s3.publicUrl}/uploads/`)) {
    return s3Get(s3, s3.bucket, `uploads/${path.basename(url)}`);
  }
  const { SUPABASE_URL: base, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  if (base && url.startsWith(`${base}/storage/v1/object/public/${bucket}/`)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Storage answered ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }
  throw new UserError("Unrecognized storage URL.", 400);
}

async function put(name: string, body: Buffer, type: string) {
  const safeName = path.basename(name);
  const s3 = s3Config();
  if (s3) {
    try {
      await s3Put(s3, s3.bucket, `uploads/${safeName}`, body, type, "public, max-age=31536000, immutable");
    } catch (e) {
      console.error("[storage] S3 upload failed:", e instanceof Error ? e.message : e);
      throw new UserError("The file couldn't be saved to object storage. Check your S3 settings and try again.", 502);
    }
    return s3.publicUrl ? `${s3.publicUrl}/uploads/${safeName}` : `/uploads/${safeName}`;
  }
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPABASE_BUCKET: bucket = "thread-den" } = process.env;
  if (url && key) {
    const r = await fetch(`${url}/storage/v1/object/${bucket}/${safeName}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": type, "Cache-Control": "max-age=31536000" }, body: new Uint8Array(body), signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new UserError(`Supabase Storage refused the upload (${r.status}). Check the bucket name and that it is public.`);
    return `${url}/storage/v1/object/public/${bucket}/${safeName}`;
  }
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(safeJoin(UPLOAD_DIR, safeName), body);
  return `/uploads/${safeName}`;
}

const FORMATS: Record<string, [ext: string, type: string]> = { jpeg: ["jpg", "image/jpeg"], png: ["png", "image/png"], webp: ["webp", "image/webp"] };
const shrink = (b: Buffer, max: number) => sharp(b, { limitInputPixels: 6e7 }).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 95 }).toBuffer({ resolveWithObject: true });

/** Re-encodes allowed raster images (JPG/PNG/WebP) to WebP, stripping metadata and rejecting SVG/HTML/invalid files. */
export async function saveImage(file: File, max = 2000) {
  if (file.size > 15e6) throw new UserError("Images can be up to 15 MB.");
  const raw = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(raw, { limitInputPixels: 6e7 }).metadata().catch(() => null);
  if (!meta?.format || !FORMATS[meta.format]) throw new UserError("That file isn't a supported image. Use JPG, PNG or WebP.");
  const out = await shrink(raw, max).catch(() => { throw new UserError("That file isn't an image we can read. Use JPG, PNG or WebP."); });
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

export const putModel = (b: Buffer) => put(`${randomUUID()}.glb`, b, "model/gltf-binary");

/** One GLB for the whole product. `tints` is true when its cloth takes each colour. */
export async function saveModel(file: File) {
  if (file.size > 20e6) throw new UserError("3D models can be up to 20 MB. Compress it first: the README shows how.");
  const b = Buffer.from(await file.arrayBuffer()), json = checkGlb(b);
  return { url: await putModel(b), tints: !!json.materials?.some((m) => /fabric|tint/i.test(m.name ?? "")) };
}
