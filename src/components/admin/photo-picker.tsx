"use client";
import { ArrowLeft, ArrowRight, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Angle } from "@/db/schema";
import { ANGLES } from "@/lib/config";
import { Loader } from "../brand/loader";

export type P = { key: string; id?: string; url: string | null; preview: string; original?: string | null; angle: Angle; state: "ok" | "up" | "bad"; error?: string; file?: File; low?: boolean };
export type SetPhotos = (f: (l: P[]) => P[]) => void;
const OK = ["image/jpeg", "image/png", "image/webp"];
let n = 0;
export const newKey = () => `p${Date.now().toString(36)}${n++}`;

/** Big camera files are made smaller here first: quicker on a phone connection, and under the size limit of most hosts. */
async function lighter(f: File): Promise<File> {
  if (f.size < 4e6) return f;
  try {
    const b = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, 3000 / Math.max(b.width, b.height)), c = document.createElement("canvas");
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height); b.close();
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    return out && out.size < f.size ? new File([out], f.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : f;
  } catch { return f; }
}
/** Sends one photo to the shop's storage. Throws with a sentence the admin can act on. */
export async function sendPhoto(f: File): Promise<{ url: string; original: string | null; width: number; height: number }> {
  const d = new FormData(); d.append("file", await lighter(f));
  const r = await fetch("/api/admin/photos", { method: "POST", body: d }).catch(() => { throw new Error("No connection. Your photo is still here: try again."); }), j = await r.json().catch(() => ({ error: r.status === 413 ? "This photo is too large for the server. Use one under 4 MB." : "The upload didn't finish. Try again." }));
  if (!r.ok) throw new Error(j.error ?? "The upload didn't finish. Try again.");
  return j;
}
let line: Promise<unknown> = Promise.resolve(); // one after another: a slow connection copes better
/** Uploads one photo. The form keeps it whatever happens, so a failure only needs "Try again". */
export function upload(p: P, set: SetPhotos) {
  const put = (x: Partial<P>) => set((l) => l.map((q) => (q.key === p.key ? { ...q, ...x } : q)));
  line = line.then(async () => {
    try {
      const j = await sendPhoto(p.file!);
      put({ url: j.url, original: j.original, state: "ok", error: undefined, low: Math.min(j.width, j.height) < 800 });
    } catch (e) { put({ state: "bad", error: (e as Error).message }); }
  });
}
const guess = (name: string): Angle | null => { const m = name.toLowerCase().match(/(?:^|[^a-z])(front|back|left|right|detail|close)(?:[^a-z]|$)/)?.[1]; return m === "close" ? "detail" : ((m as Angle) ?? null); };

export function PhotoPicker({ photos, set, angled = true, label, max = 20 }: { photos: P[]; set: SetPhotos; angled?: boolean; label: string; max?: number }) {
  const input = useRef<HTMLInputElement>(null), swap = useRef<HTMLInputElement>(null), replacing = useRef<string | null>(null), id = useId();
  const [over, setOver] = useState(false), [drag, setDrag] = useState<string | null>(null), [note, setNote] = useState("");
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const blob = (f: File) => { const u = URL.createObjectURL(f); made.current.push(u); return u; };
  const fine = (f: File) => OK.includes(f.type);
  const why = (f: File) => (/hei[cf]/i.test(f.type + f.name) ? `${f.name} is a HEIC photo. Export it as JPG, or set your iPhone's camera format to Most Compatible.` : `${f.name} isn't a JPG, PNG or WebP photo.`);
  const add = (files: File[]) => {
    const good = files.filter(fine).slice(0, max - photos.length), bad = files.filter((f) => !fine(f));
    setNote([...bad.map(why), files.length - bad.length > good.length ? `Up to ${max} photos fit here.` : ""].filter(Boolean).join(" "));
    const has = new Set(photos.map((p) => p.angle)), fresh = good.map((file): P => {
      let angle = angled ? guess(file.name) : "other";
      if (!angle) angle = photos.length || has.has("front") ? "other" : "front"; // the first photo is nearly always the front; everything else is asked, not guessed
      if (angle !== "other" && angle !== "detail" && has.has(angle)) angle = "other";
      has.add(angle);
      return { key: newKey(), url: null, preview: blob(file), angle, state: "up", file };
    });
    set((l) => [...l, ...fresh]);
    fresh.forEach((p) => upload(p, set));
  };
  const replace = (f?: File) => {
    const k = replacing.current, old = photos.find((p) => p.key === k);
    if (!f || !old) return;
    if (!fine(f)) return setNote(why(f));
    const p: P = { key: newKey(), url: null, preview: blob(f), angle: old.angle, state: "up", file: f };
    set((l) => l.map((x) => (x.key === k ? p : x))); upload(p, set);
  };
  const move = (from: number, to: number) => set((l) => { if (to < 0 || to >= l.length) return l; const a = [...l]; a.splice(to, 0, ...a.splice(from, 1)); return a; });
  const files = (d: DataTransfer) => [...d.files];
  const icon = "grid size-10 place-items-center disabled:opacity-25";
  return (
    <div>
      <div onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); add(files(e.dataTransfer)); }}
        className={`border border-dashed p-5 transition-colors ${over ? "border-ink bg-wall" : "border-[#8f8a80]"}`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><button type="button" className="btn btn-line min-h-11" onClick={() => input.current?.click()}><ImagePlus size={18} />Add photos</button><p id={id} className="text-sm text-smoke">or drop them here. JPG, PNG or WebP, up to 20 MB each.</p></div>
        <input ref={input} type="file" aria-label={label} aria-describedby={id} accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <input ref={swap} type="file" aria-label="Replacement photo" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => { replace(e.target.files?.[0]); e.target.value = ""; }} />
        {photos.length > 0 && (
          <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4">
            {photos.map((p, i) => (
              <li key={p.key} draggable onDragStart={(e) => { setDrag(p.key); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { if (!drag) return; e.preventDefault(); move(photos.findIndex((x) => x.key === drag), i); setDrag(null); }} className={`min-w-0 ${drag === p.key ? "opacity-40" : ""}`}>
                <div className="relative aspect-[3/4] cursor-grab overflow-hidden bg-wall">
                  <img src={p.preview} alt={`Photo ${i + 1}, ${ANGLES.find((a) => a.id === p.angle)?.name}`} draggable={false} className={`h-full w-full object-cover ${p.state === "ok" ? "" : "opacity-35"}`} />
                  {i === 0 && <span className="absolute left-0 top-0 bg-ink px-2 py-1 text-sm font-medium leading-none text-chalk">Main photo</span>}
                  {p.state === "up" && <Loader size="sm" label="Uploading" className="absolute inset-0 justify-center" />}
                  {p.state === "bad" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-paper/85 p-3 text-center text-sm"><p role="alert" className="font-medium text-alert">{p.error}</p>{p.file && <button type="button" className="link" onClick={() => { set((l) => l.map((x) => (x.key === p.key ? { ...x, state: "up", error: undefined } : x))); upload(p, set); }}>Try again</button>}</div>}
                </div>
                {angled && <select aria-label={`Photo ${i + 1} shows`} className="field mt-2 !min-h-10 !px-2 text-sm" value={p.angle} onChange={(e) => { const a = e.target.value as Angle; set((l) => l.map((x) => (x.key === p.key ? { ...x, angle: a } : x.angle === a && a !== "other" && a !== "detail" ? { ...x, angle: "other" } : x))); }}>{ANGLES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
                <div className="-mx-1 mt-1 flex justify-between"><button type="button" className={icon} disabled={!i} aria-label={`Move photo ${i + 1} earlier`} onClick={() => move(i, i - 1)}><ArrowLeft size={16} /></button><button type="button" className={icon} disabled={i === photos.length - 1} aria-label={`Move photo ${i + 1} later`} onClick={() => move(i, i + 1)}><ArrowRight size={16} /></button><button type="button" className={icon} aria-label={`Replace photo ${i + 1}`} title="Replace" onClick={() => { replacing.current = p.key; swap.current?.click(); }}><RefreshCw size={16} /></button><button type="button" className={icon} aria-label={`Remove photo ${i + 1}`} title="Remove" onClick={() => set((l) => l.filter((x) => x.key !== p.key))}><Trash2 size={16} /></button></div>
                {i > 0 && <button type="button" className="link text-sm" onClick={() => move(i, 0)}>Make main photo</button>}
                {p.low && <p className="mt-1 text-sm text-alert">Low resolution. A sharper photo gives a better 3D model.</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {note && <p role="alert" className="mt-2 text-sm text-alert">{note}</p>}
    </div>
  );
}
