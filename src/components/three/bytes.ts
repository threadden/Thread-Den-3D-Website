import manifest from "./assets.json";

/**
 * Downloads for the 3D view. No three.js in here, so files can start arriving while the 3D code is still loading.
 * Each file is fetched once however many garments use it, retried twice, and given up on if it stalls.
 */
const known = manifest as unknown as Record<string, [number, string]>;
const STALL = 9000; // ms without a single new byte

/** Close-up or light copy of a file, with its version attached so browsers never show an outdated one. */
export function asset(url: string, lite: boolean) {
  const m = url.match(/^\/(models|textures|prints)\/([^/]+?)\.(\w+)$/);
  let u = url;
  if (m) {
    const [, dir, name, ext] = m;
    const pick = dir === "prints" ? `/prints/${lite ? "lite" : "hi"}/${name}.webp` : lite ? `/${dir}/lite/${name}.${ext}` : url;
    if (known[pick]) u = pick;
  }
  return known[u] ? `${u}?v=${known[u][1]}` : u;
}

type Job = { p: Promise<Blob>; got: number; size: number };
const jobs = new Map<string, Job>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
export const onBytes = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };

async function once(url: string, job: Job, priority: RequestPriority): Promise<Blob> {
  const stop = new AbortController();
  let t = setTimeout(() => stop.abort(new Error("stalled")), STALL);
  try {
    const r = await fetch(url, { signal: stop.signal, priority });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { final: r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 });
    job.size ||= Number(!r.headers.get("content-encoding") && r.headers.get("content-length")) || 0;
    job.got = 0;
    if (!r.body) return await r.blob();
    const reader = r.body.getReader(), parts: BlobPart[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new Blob(parts, { type: r.headers.get("content-type") ?? "" });
      parts.push(value as BlobPart); job.got += value.length;
      clearTimeout(t); t = setTimeout(() => stop.abort(new Error("stalled")), STALL);
      tell();
    }
  } finally { clearTimeout(t); }
}
export function pull(url: string, priority: RequestPriority = "auto"): Promise<Blob> {
  const have = jobs.get(url);
  if (have) return have.p;
  const job = { got: 0, size: known[url.split("?")[0]]?.[0] ?? 0 } as Job;
  job.p = (async () => {
    for (let n = 1; ; n++) {
      try { const b = await once(url, job, priority); job.got = job.size = Math.max(job.size, b.size); tell(); return b; } catch (e) {
        if (n >= 3 || (e as { final?: boolean }).final) throw new Error(`${url}: ${e instanceof Error ? e.message : e}`);
        await new Promise((ok) => setTimeout(ok, 500 * n * n));
      }
    }
  })();
  job.p.catch(() => jobs.delete(url)); // a failure is never remembered, so trying again really tries again
  jobs.set(url, job);
  return job.p;
}
const parsed = new Set<string>();
/** The parsed copy is kept in bundle.ts from now on, so the raw file can go. */
export const landed = (url: string) => { jobs.delete(url); parsed.add(url); };
export const evicted = (url: string) => void parsed.delete(url);
/** Share of these files that has arrived, or null when a size isn't known. Never a guess. */
export function arrived(urls: string[]): number | null {
  let got = 0, size = 0;
  for (const u of urls) {
    if (parsed.has(u)) continue;
    const j = jobs.get(u), s = j?.size || known[u.split("?")[0]]?.[0];
    if (!s) return null;
    size += s; got += Math.min(s, j?.got ?? 0);
  }
  return size ? got / size : 1;
}

export type Pieces = { kind: string; printFront: { url: string } | null; printBack: { url: string } | null; modelUrl?: string | null };
/** Every file one garment needs. */
export function filesFor(g: Pieces, pose: "worn" | "hanger", lite: boolean) {
  if (g.modelUrl) { const shadow = asset("/textures/shadow-tee-hanger.webp", false); return { model: g.modelUrl, shadow, all: [g.modelUrl, shadow] }; }
  const p = g.kind === "tote" ? "hanger" : pose, f = {
    model: asset(`/models/${g.kind}-${p}.glb`, lite), detail: asset(`/textures/detail-${g.kind}.webp`, lite),
    knit: asset("/textures/knit-normal.webp", false), label: asset("/textures/label.png", false),
    front: g.printFront ? asset(g.printFront.url, lite) : undefined, back: g.printBack ? asset(g.printBack.url, lite) : undefined,
    hanger: p === "hanger" && g.kind !== "tote" ? asset("/models/hanger.glb", lite) : undefined, shadow: asset(`/textures/shadow-${g.kind}-${p}.webp`, false),
  };
  return { ...f, all: Object.values(f).filter((x): x is string => !!x) };
}
export const fetchAhead = (g: Pieces, pose: "worn" | "hanger", lite: boolean, priority: RequestPriority = "auto") => filesFor(g, pose, lite).all.forEach((u) => { if (!parsed.has(u)) pull(u, priority).catch(() => {}); });
