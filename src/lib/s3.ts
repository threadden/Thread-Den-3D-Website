import "server-only";
import { createHash, createHmac } from "node:crypto";

const sha256Hex = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmacBuf = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

export type S3Config = {
  endpoint?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  privateBucket?: string;
  publicUrl?: string;
};

export function s3Config(): S3Config | null {
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.S3_BUCKET?.trim();
  if (!accessKeyId || !secretAccessKey || !bucket) return null;
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/$/, "") || undefined;
  const region = process.env.S3_REGION?.trim() || "auto";
  const privateBucket = process.env.S3_PRIVATE_BUCKET?.trim() || undefined;
  const publicUrl = process.env.S3_PUBLIC_URL?.trim().replace(/\/$/, "") || undefined;
  return { endpoint, region, accessKeyId, secretAccessKey, bucket, privateBucket, publicUrl };
}

function targetUrl(cfg: S3Config, bucket: string, key: string) {
  const safeKey = key.split("/").map(rfc3986).join("/");
  if (cfg.endpoint) {
    const base = new URL(cfg.endpoint);
    if (base.protocol !== "https:" && base.protocol !== "http:") throw new Error("S3_ENDPOINT must use http or https.");
    const prefix = base.pathname.replace(/\/$/, "");
    return { url: `${base.origin}${prefix}/${rfc3986(bucket)}/${safeKey}`, host: base.host, path: `${prefix}/${rfc3986(bucket)}/${safeKey}` };
  }
  const host = `${bucket}.s3.${cfg.region}.amazonaws.com`;
  return { url: `https://${host}/${safeKey}`, host, path: `/${safeKey}` };
}

function sign(cfg: S3Config, method: "PUT" | "GET" | "DELETE", host: string, canonicalUri: string, payloadHash: string, extraHeaders: Record<string, string>) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const allHeaders: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...Object.fromEntries(Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v.trim()])),
  };
  const keys = Object.keys(allHeaders).sort();
  const canonicalHeaders = keys.map((k) => `${k}:${allHeaders[k]}\n`).join("");
  const signedHeaders = keys.join(";");
  const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmacBuf("AWS4" + cfg.secretAccessKey, dateStamp);
  const kRegion = hmacBuf(kDate, cfg.region);
  const kService = hmacBuf(kRegion, "s3");
  const kSigning = hmacBuf(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return {
    ...extraHeaders,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export async function s3Put(cfg: S3Config, bucket: string, key: string, body: Buffer, contentType: string, cacheControl?: string) {
  const { url, host, path } = targetUrl(cfg, bucket, key);
  const extra: Record<string, string> = { "Content-Type": contentType };
  if (cacheControl) extra["Cache-Control"] = cacheControl;
  const headers = sign(cfg, "PUT", host, path, sha256Hex(body), extra);
  const res = await fetch(url, { method: "PUT", headers, body: new Uint8Array(body), signal: AbortSignal.timeout(25_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Object storage PUT answered ${res.status}.`);
}

export async function s3Get(cfg: S3Config, bucket: string, key: string): Promise<Buffer> {
  const { url, host, path } = targetUrl(cfg, bucket, key);
  const headers = sign(cfg, "GET", host, path, sha256Hex(""), {});
  const res = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(25_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Object storage GET answered ${res.status}.`);
  return Buffer.from(await res.arrayBuffer());
}

export async function s3Delete(cfg: S3Config, bucket: string, key: string): Promise<boolean> {
  const { url, host, path } = targetUrl(cfg, bucket, key);
  const headers = sign(cfg, "DELETE", host, path, sha256Hex(""), {});
  const res = await fetch(url, { method: "DELETE", headers, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  return res.ok || res.status === 404;
}
