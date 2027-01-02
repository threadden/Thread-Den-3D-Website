/** Pure helpers for computing which uploaded media files are unreferenced and safe to delete. */
export function findUnreferencedFiles(candidates: Iterable<string | null | undefined>, stillUsed: Iterable<string | null | undefined>): string[] {
  const used = new Set<string>();
  for (const x of stillUsed) {
    if (x) used.add(x);
  }
  const unique = new Set<string>();
  for (const c of candidates) {
    if (c && !used.has(c)) unique.add(c);
  }
  return [...unique];
}

export function slugifyCategory(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

/** Extracts the validated UUID upload filename if `url` belongs to configured upload storage (never bundled `/media` or `/prints` assets). */
export function matchStoredUploadName(
  url: string,
  opts: { supabaseUrl?: string; supabaseBucket?: string; s3PublicUrl?: string } = {},
): string | null {
  let name = "";
  if (url.startsWith("/uploads/")) name = url.slice(9);
  else if (opts.s3PublicUrl && url.startsWith(`${opts.s3PublicUrl}/uploads/`)) name = url.slice(`${opts.s3PublicUrl}/uploads/`.length);
  else if (opts.supabaseUrl && opts.supabaseBucket) {
    const base = opts.supabaseUrl.trim().replace(/\/+$/, "");
    const encodedPrefix = `${base}/storage/v1/object/public/${encodeURIComponent(opts.supabaseBucket)}/`;
    const rawPrefix = `${base}/storage/v1/object/public/${opts.supabaseBucket}/`;
    if (url.startsWith(encodedPrefix)) name = url.slice(encodedPrefix.length);
    else if (url.startsWith(rawPrefix)) name = url.slice(rawPrefix.length);
  }
  return /^[0-9a-f-]{36}\.(webp|glb)$/.test(name) ? name : null;
}
