"use client";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useActionState, useRef, useState } from "react";
import { lookAction, saveLook } from "@/app/actions/admin";
import type { LookSpot } from "@/db/schema";
import { Area, Field, Note, Working } from "../ui/form";
import { keep } from "../ui/keep";
import { sendPhoto } from "./photo-picker";

type Prod = { id: string; name: string; live: boolean; colors: { id: string; name: string; image: string | null }[] };
type S = { key: number; x: number; y: number; productId: string | null; colorId: string | null };
type LookIn = { id: string; src: string; w: number; h: number; title: string; line: string; chapter: string; alt: string; live: boolean; spots: LookSpot[] };
const inside = (n: number) => Math.min(97, Math.max(3, n));

export function LookForm({ look, products, chapters }: { look: LookIn | null; products: Prod[]; chapters: string[] }) {
  const [state, act, saving] = useActionState(saveLook, {});
  const [pic, setPic] = useState(look ? { src: look.src, w: look.w, h: look.h } : null), [up, setUp] = useState<{ busy?: boolean; bad?: string }>({});
  const [spots, setSpots] = useState<S[]>(() => (look?.spots ?? []).map((s, i) => ({ ...s, productId: products.some((p) => p.id === s.productId) ? s.productId : null, key: i }))), [on, setOn] = useState<number | null>(null), [find, setFind] = useState("");
  const next = useRef(1000), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), drag = useRef<{ key: number; moved: boolean } | null>(null);
  const change = (key: number, x: Partial<S>) => setSpots((l) => l.map((s) => (s.key === key ? { ...s, ...x } : s)));
  const where = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: inside(((e.clientX - r.left) / r.width) * 100), y: inside(((e.clientY - r.top) / r.height) * 100) }; };
  const add = (p: { x: number; y: number }) => { if (spots.length >= 12) return; const key = next.current++; setSpots((l) => [...l, { key, ...p, productId: null, colorId: null }]); setOn(key); setFind(""); };
  const drop = (key: number) => { setSpots((l) => l.filter((s) => s.key !== key)); if (on === key) setOn(null); };
  const choose = async (f?: File) => {
    if (!f) return;
    setUp({ busy: true });
    try { const r = await sendPhoto(f); setPic({ src: r.url, w: r.width, h: r.height }); setUp(r.width < 1000 ? { bad: `This photo is only ${r.width} pixels wide, so it may look soft on large screens.` } : {}); } catch (e) { setUp({ bad: (e as Error).message }); }
    if (input.current) input.current.value = "";
  };
  const active = spots.find((s) => s.key === on), hits = products.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()));
  const face = (p?: Prod, c?: string | null) => (p?.colors.find((k) => k.id === c) ?? p?.colors[0])?.image ?? null;
  const thumb = (src: string | null) => <span className="relative block h-14 w-11 shrink-0 bg-wall">{src && <Image src={src} alt="" fill sizes="44px" className="object-contain" />}</span>;
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Photo file" onChange={(e) => choose(e.target.files?.[0])} />
        {pic ? <>
          <p className="mb-3 font-medium">Tap a garment to place a plus. Drag a plus to move it.</p>
          <div className="relative mx-auto w-fit max-w-full">
            <div ref={box} className="relative cursor-crosshair touch-manipulation select-none overflow-hidden bg-wall" style={{ aspectRatio: `${pic.w} / ${pic.h}`, width: `min(100%, calc(76svh * ${(pic.w / pic.h).toFixed(4)}))`, minWidth: "min(100%, 16rem)" }} data-w="look"
              onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === "IMG") add(where(e)); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pic.src} alt="The photo of this look" width={pic.w} height={pic.h} draggable={false} className="block h-full w-full" />
              {spots.map((s, i) => { const p = products.find((x) => x.id === s.productId); return (
                <button key={s.key} type="button" aria-label={`Plus ${i + 1}, ${p?.name ?? "no product yet"}. Arrow keys move it.`} aria-pressed={on === s.key} className="absolute grid size-12 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab place-items-center active:cursor-grabbing" style={{ left: `${s.x}%`, top: `${s.y}%` }}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { key: s.key, moved: false }; }}
                  onPointerMove={(e) => { const d = drag.current; if (!d || d.key !== s.key) return; const to = where(e); if (!d.moved && Math.hypot(to.x - s.x, to.y - s.y) < 1) return; d.moved = true; change(s.key, to); }}
                  onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onClick={() => { setOn(s.key); setFind(""); }}
                  onKeyDown={(e) => { const m = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (m) { e.preventDefault(); change(s.key, { x: inside(s.x + m[0]), y: inside(s.y + m[1]) }); } else if (e.key === "Delete") drop(s.key); }}>
                  <span className={`grid size-8 place-items-center rounded-full text-sm font-semibold shadow-[0_2px_10px_rgb(0_0_0/.4)] ${on === s.key ? "bg-ink text-chalk outline outline-2 outline-chalk" : p ? "bg-paper text-ink" : "bg-alert text-chalk"}`}>{i + 1}</span>
                </button>); })}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" className="btn btn-line min-h-11" disabled={up.busy} onClick={() => input.current?.click()}>{up.busy ? <Working>Uploading</Working> : "Change photo"}</button><button type="button" className="btn btn-line min-h-11" disabled={spots.length >= 12} onClick={() => add({ x: 50, y: 50 })}><Plus size={16} aria-hidden="true" /> Add a plus in the middle</button></div>
        </> : <button type="button" disabled={up.busy} onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }} className="grid min-h-[26rem] w-full place-items-center border border-dashed border-[#8f8a80] bg-paper p-8 text-center transition-colors hover:border-ink">
          {up.busy ? <Working>Uploading</Working> : <span><ImagePlus size={30} strokeWidth={1.3} className="mx-auto mb-4" aria-hidden="true" /><span className="block text-lg font-semibold">Add a photo</span><span className="mt-1 block max-w-[38ch] text-smoke">Someone wearing your clothes, or the clothes laid out. JPG, PNG or WebP, at least 1600 pixels wide if you can.</span></span>}
        </button>}
        {up.bad && <p role="alert" className="mt-3 border-l-2 border-alert pl-3 text-alert">{up.bad}</p>}
      </div>

      <div className="space-y-8">
        {pic && <section aria-label="Products in this look"><h2 className="title mb-3 text-xl">Products in this look</h2>
          {!spots.length && <p className="text-smoke">None yet. Tap a garment in the photo.</p>}
          <ol>{spots.map((s, i) => { const p = products.find((x) => x.id === s.productId), open = on === s.key; return (
            <li key={s.key} className={`border-t border-line py-3 ${open ? "bg-paper px-3" : ""}`}>
              <div className="flex items-center gap-3"><span className="w-5 shrink-0 font-semibold">{i + 1}</span>{thumb(face(p, s.colorId))}
                <button type="button" aria-expanded={open} onClick={() => { setOn(open ? null : s.key); setFind(""); }} className="min-h-11 min-w-0 flex-1 text-left"><span className="block truncate font-medium">{p?.name ?? "Choose a product"}</span><span className={`block text-sm ${p && !p.live ? "text-alert" : "text-smoke"}`}>{p && !p.live ? "Not published, so this plus stays hidden" : p ? (open ? "Close" : "Change") : "Needed before you can save"}</span></button>
                <button type="button" aria-label={`Remove plus ${i + 1}`} onClick={() => drop(s.key)} className="grid size-11 shrink-0 place-items-center text-smoke hover:text-alert"><Trash2 size={17} strokeWidth={1.6} /></button></div>
              {open && p && p.colors.length > 1 && <label className="mt-3 block text-sm"><span className="mb-1 block font-medium">Colour in the photo</span><select className="field" value={s.colorId ?? p.colors[0].id} onChange={(e) => change(s.key, { colorId: e.target.value })}>{p.colors.map((c) => <option key={c.id} value={c.id}>{c.name || "Only colour"}</option>)}</select></label>}
              {open && active && <div className="mt-3"><Field label={p ? "Choose another product" : "Find a product"} type="search" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Type a name" />
                <ul className="mt-2 max-h-72 overflow-y-auto border border-line bg-paper">{hits.map((h) => <li key={h.id}><button type="button" aria-pressed={h.id === s.productId} onClick={() => { change(s.key, { productId: h.id, colorId: h.colors[0]?.id ?? null }); if (h.colors.length < 2) setOn(null); }} className="flex w-full items-center gap-3 p-2 text-left hover:bg-wall aria-pressed:bg-wall">{thumb(face(h))}<span>{h.name}{!h.live && <span className="block text-sm text-alert">Not published</span>}</span></button></li>)}{!hits.length && <li className="p-4 text-smoke">{products.length ? "No product has that name." : "Add a product first, under Products."}</li>}</ul></div>}
            </li>); })}</ol>
        </section>}
        <form className="space-y-4" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}
          onSubmit={keep(act)}>
          <input type="hidden" name="id" value={look?.id ?? ""} /><input type="hidden" name="src" value={pic?.src ?? ""} /><input type="hidden" name="spots" value={JSON.stringify(spots.map(({ x, y, productId, colorId }) => ({ x, y, productId, colorId })))} />
          <h2 className="title text-xl">Words</h2>
          <Field label="Title" name="title" defaultValue={look?.title} maxLength={80} hint="Shown under the photo. Needed to publish." />
          <Field label="One line (optional)" name="line" defaultValue={look?.line} maxLength={200} />
          <Field label="Chapter (optional)" name="chapter" defaultValue={look?.chapter} maxLength={40} list="chapters" hint="Looks with the same chapter are shown together, like Summer or After dark." /><datalist id="chapters">{chapters.map((c) => <option key={c} value={c} />)}</datalist>
          <Area label="Describe the photo (optional)" name="alt" defaultValue={look?.alt} maxLength={200} hint="Read out to people who can't see it, and used by Google. Left empty, we use the product names." />
          <Note state={state} />
          <div className="flex flex-wrap gap-3"><button name="live" value="1" className="btn" disabled={saving || !pic || up.busy}>{saving ? <Working>Saving</Working> : look?.live ? "Save" : "Publish"}</button><button name="live" value="0" className="btn btn-line" disabled={saving || !pic || up.busy}>{look?.live ? "Hide from lookbook" : "Save draft"}</button></div>
        </form>
        {look && <form action={lookAction} onSubmit={(e) => { if (!confirm("Delete this look? The products stay in the shop.")) e.preventDefault(); }}><input type="hidden" name="id" value={look.id} /><button name="act" value="delete" className="link text-alert">Delete look</button></form>}
      </div>
    </div>
  );
}
