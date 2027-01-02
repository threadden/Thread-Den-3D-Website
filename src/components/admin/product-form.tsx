"use client";
import { Camera, Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import type { State } from "@/app/actions/account";
import { saveProduct } from "@/app/actions/admin";
import type { Print, products } from "@/db/schema";
import { BADGES, COLLECTIONS, isBuiltIn, KINDS, rupees } from "@/lib/config";
import { keep } from "../ui/keep";
import { Viewer } from "../product/viewer";
import { Area, Field, Note, Select, Working } from "../ui/form";
import { ModelStudio } from "./model-studio";
import { newKey, type P, PhotoPicker, upload } from "./photo-picker";
import { DeleteProductButton } from "./product-delete";
import { SizeEditor, type Z } from "./size-editor";

const Snapshot = dynamic(() => import("./snapshot"), { ssr: false });
export type C = { key: string; id?: string; plain: boolean; name: string; hex: string; ink: string; model: string | null; yaw: number; photos: P[]; sizes: Z[] };
type Pr = { url: string | null; w: number; x: number; y: number; removed: boolean };
const sec = "border-t border-ink pt-5", h2 = "mb-4 text-xl font-semibold";
const fromPrint = (p: Print | null | undefined, w: number, y: number): Pr => ({ url: p?.url ?? null, w: (p?.w ?? w) * 100, x: (p?.x ?? 0) * 100, y: (p?.y ?? y) * 100, removed: false });
const sent = (l: P[]) => l.filter((x) => x.url).map(({ id, url, original, angle }) => ({ id, url, original, angle }));
const mark = (l: P[]) => JSON.stringify(l.map((x) => [x.url ?? x.key, x.angle]));

export type CategoryOption = { slug: string; name: string };
/** A new product starts with nothing chosen: no colour, no size, no stock, no category. */
export function ProductForm({ p, colors, images = [], saved, categories }: { p?: typeof products.$inferSelect; colors?: C[]; images?: P[]; saved?: string; categories: CategoryOption[] }) {
  const [s, act, wait] = useActionState<State, FormData>(saveProduct, {});
  const [kind, setKind] = useState<string>(p?.kind ?? "photo"), [at, setAt] = useState(0), [shooting, setShooting] = useState<string | null>(null), [shotBad, setShotBad] = useState("");
  const [cs, setCs] = useState<C[]>(() => (colors?.length ? colors : [{ key: "one", plain: true, name: "", hex: "#D9D4C9", ink: "#151515", model: null, yaw: 0, photos: [], sizes: [] }]));
  const [shared, setShared] = useState<P[]>(images), before = useRef(new Map(cs.map((c) => [c.key, mark(c.photos)])));
  const [fr, setFr] = useState(fromPrint(p?.printFront, 0.3, -0.34)), [bk, setBk] = useState(fromPrint(p?.printBack, 0.38, -0.35)), [model, setModel] = useState<string | null>(p?.modelUrl ?? null);
  const [price, setPrice] = useState(p?.price ? String(p.price / 100) : ""), [cost, setCost] = useState(p?.costPrice != null ? String(p.costPrice / 100) : "");
  const top = useRef<HTMLDivElement>(null);
  const plain = cs.length === 1 && cs[0].plain, own = isBuiltIn(kind);
  const c = cs[Math.min(at, cs.length - 1)];
  const set = (key: string, x: Partial<C>) => setCs((l) => l.map((k) => (k.key === key ? { ...k, ...x } : k)));
  const setPhotos = (key: string) => (f: (l: P[]) => P[]) => setCs((l) => l.map((k) => (k.key === key ? { ...k, photos: f(k.photos) } : k)));
  const pr = (q: Pr) => (q.url && !q.removed ? { url: q.url, w: q.w / 100, x: q.x / 100, y: q.y / 100 } : null);
  const cloth = /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#D9D4C9";
  const spec = useMemo(() => ({ kind: own ? kind : "tee", hex: cloth, ink: c.ink, printFront: own ? pr(fr) : null, printBack: own ? pr(bk) : null, modelUrl: c.model ?? model, yaw: c.model ? c.yaw : 0 }), [kind, cloth, c.ink, c.model, c.yaw, fr, bk, model]); // eslint-disable-line
  const all = [...cs.flatMap((k) => k.photos), ...shared], uploading = all.some((x) => x.state === "up"), broken = all.filter((x) => x.state === "bad").length;
  const margin = Number(price) > 0 && Number(cost) > 0 ? Number(price) - Number(cost) : null, live = p?.status === "active";
  useEffect(() => { if (s.error) top.current?.scrollIntoView({ block: "center" }); }, [s]);
  useEffect(() => { if (saved && location.hash === "#model") document.getElementById("model")?.scrollIntoView(); }, [saved]);

  /** The first colour takes over the photos and sizes already entered; removing the last one gives them back. */
  const addColour = () => {
    if (plain) return setCs((l) => [{ ...l[0], plain: false, name: "", hex: "" }]);
    setCs([...cs, { key: newKey(), plain: false, name: "", hex: "", ink: c.ink, model: null, yaw: 0, photos: [], sizes: [] }]); setAt(cs.length);
  };
  const dropColour = (k: C) => { setAt(0); if (cs.length > 1) return setCs(cs.filter((x) => x.key !== k.key)); setCs([{ ...k, plain: true, name: "", hex: "#D9D4C9" }]); };
  const save = (value: string, text: string, line = false) => <button key={value} name="status" value={value} disabled={wait || uploading} className={`btn ${line ? "btn-line" : ""}`}>{wait ? <Working>Saving</Working> : uploading ? "Photos uploading" : text}</button>;
  const buttons = live ? <>{save("active", "Save changes")}{save("draft", "Hide from shop", true)}</> : <>{save("draft", "Save draft", true)}{save("active", "Publish")}</>;

  const printBox = (side: "Front" | "Back", q: Pr, setQ: (x: Pr) => void) => (
    <fieldset className="min-w-0 space-y-3 border border-line p-4">
      <legend className="px-1 font-semibold">{side} print</legend>
      <label className="block text-sm"><span className="mb-1 block font-medium">{q.url && !q.removed ? "Replace artwork" : "Artwork"}</span><input type="file" name={`print${side}`} accept="image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) setQ({ ...q, url: URL.createObjectURL(f), removed: false }); }} className="w-full" /></label>
      <p className="text-sm text-smoke">PNG with a transparent background. It prints in one ink: the colour comes from each colourway below.</p>
      {q.removed && <input type="hidden" name={`print${side}Remove`} value="1" />}
      {([["W", "w", "Width", 2, 60], ["X", "x", "Left to right", -30, 30], ["Y", "y", "Height on garment", -75, 0]] as const).map(([n, k, t, a, b]) => <label key={k} className="grid grid-cols-[7.5rem_minmax(0,1fr)_3.4rem] items-center gap-2 text-sm"><span>{t}</span><input type="range" name={`print${side}${n}`} min={a} max={b} step={0.5} value={q[k]} onChange={(e) => setQ({ ...q, [k]: Number(e.target.value) })} className="accent-black" /><span className="text-right tabular-nums">{Math.abs(q[k]).toFixed(k === "w" ? 0 : 1)} cm</span></label>)}
      {q.url && !q.removed && <button type="button" className="link text-sm" onClick={() => setQ({ ...q, removed: true })}>Remove print</button>}
    </fieldset>
  );

  const shoot = (k: C, i: number) => <button type="button" className="btn btn-line min-h-11 max-w-full !whitespace-normal" disabled={!!shooting} onClick={() => { setAt(i); setShotBad(""); setShooting(k.key); }}><Camera size={18} />{shooting === k.key ? "Taking photos" : "Make photos from the 3D garment"}</button>;

  return (
    <div className="min-w-0 [&_fieldset]:min-w-0 [&_input[type=file]]:max-w-full xl:grid xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-12">
      <form onSubmit={(e) => { if (uploading) { e.preventDefault(); return; } keep(act)(e); }} className="min-w-0 space-y-10">
        {/* what Enter or a side button saves with, unless one of the main buttons says otherwise */}
        <input type="hidden" name="status" value={live ? "active" : "draft"} />
        <div ref={top} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="title text-3xl md:text-4xl">{p ? p.name : "New product"}</h1><div className="flex flex-wrap items-center gap-3">{live && <Link href={`/product/${p!.slug}`} className="link mr-2">View in shop</Link>}{buttons}</div></div>
          <Note state={s.error ? s : saved ? { ok: saved === "draft" ? "Saved as a draft. Customers can't see it yet." : "Saved. The shop is up to date." } : {}} />
          {broken > 0 && <p className="text-sm text-alert">{broken === 1 ? "One photo hasn't" : `${broken} photos haven't`} uploaded. Try again or remove {broken === 1 ? "it" : "them"}, or {broken === 1 ? "it" : "they"} won&apos;t be saved.</p>}
        </div>
        <input type="hidden" name="id" value={p?.id ?? ""} />
        <input type="hidden" name="colors" value={JSON.stringify(cs.map(({ key, id, plain, name, hex, ink, sizes, photos }) => ({ key, id, plain, name, hex, ink, sizes: sizes.map((z) => ({ ...z, stock: z.stock ?? undefined })), photos: sent(photos) })))} />
        <input type="hidden" name="shared" value={JSON.stringify(sent(plain ? [] : shared))} />
        <section className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]"><Field label="Product name" name="name" defaultValue={p?.name} required maxLength={120} /><Field label="SKU" name="sku" defaultValue={p?.sku ?? ""} maxLength={40} hint="Your own code, optional" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Select label="Category" name="category" defaultValue={p?.category ?? ""}>
                <option value="">Choose a category</option>
                {categories.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}
              </Select>
              <Link href="/admin/categories" className="link mt-1.5 inline-block text-xs text-smoke">Manage categories</Link>
            </div>
            <Field label="Brand" name="brand" defaultValue={p?.brand} maxLength={80} hint="Leave empty for THREAD DEN" />
          </div>
          <Area label="Description" name="description" defaultValue={p?.description} maxLength={4000} />
          <div className="grid gap-4 sm:grid-cols-3"><Field label="Purchase price (₹)" name="cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} hint="Only admins see this" /><Field label="Selling price (₹)" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} hint="What customers pay" /><Field label="Price before discount (₹)" name="compareAt" inputMode="decimal" defaultValue={p?.compareAt ? p.compareAt / 100 : ""} hint="Optional, shown crossed out" /></div>
          {margin !== null && <p className="text-sm">{margin >= 0 ? <>You keep {rupees(Math.round(margin * 100))} on each piece, {Math.round((margin / Number(price)) * 100)}% of the selling price, before delivery and fees.</> : <span className="text-alert">The selling price is below what you paid.</span>}</p>}
          <Field label="Fabric or material" name="fabric" defaultValue={p?.fabric} maxLength={200} />
        </section>

        <section className={sec}><h2 className={h2}>{plain ? "Photos and sizes" : "Colours, photos and sizes"}</h2>
          <p className="mb-5 max-w-[68ch] text-smoke">One front photo is enough to publish. For a 3D model, also add the back, left and right: more angles generally give a better result, because the AI has to guess what it can&apos;t see. Use a plain background, even light and the whole garment in the picture.</p>
          {plain ? (
            <div className="space-y-7"><PhotoPicker label="Product photos" photos={c.photos} set={setPhotos(c.key)} /><div><h3 className="mb-3 font-semibold">Sizes and stock</h3><SizeEditor of="" sizes={c.sizes} set={(sizes) => set(c.key, { sizes })} /></div></div>
          ) : (
            <div className="space-y-6">{cs.map((k, i) => (
              <fieldset key={k.key} className={`space-y-6 border p-4 md:p-5 ${c.key === k.key ? "border-ink" : "border-line"}`} onFocus={() => setAt(i)}>
                <legend className="px-1 font-semibold">{k.name || `Colour ${i + 1}`}</legend>
                <div className="flex flex-wrap items-end gap-4"><Field label="Colour name" value={k.name} onChange={(e) => set(k.key, { name: e.target.value })} maxLength={40} className="min-w-44 flex-1" />
                  <Swatch label={own ? "Cloth colour code" : "Colour code"} value={k.hex} set={(hex) => set(k.key, { hex })} />{own && <Swatch label="Print ink" value={k.ink} set={(ink) => set(k.key, { ink })} />}
                  <button type="button" className="flex h-12 items-center gap-2 px-2" onClick={() => dropColour(k)}><Trash2 size={18} />Remove<span className="sr-only"> {k.name || `colour ${i + 1}`}</span></button></div>
                <PhotoPicker label={`Photos of ${k.name || `colour ${i + 1}`}`} photos={k.photos} set={setPhotos(k.key)} />
                <div><h3 className="mb-3 font-semibold">Sizes and stock</h3><SizeEditor of={` in ${k.name || `colour ${i + 1}`}`} sizes={k.sizes} set={(sizes) => set(k.key, { sizes })} />
                  {!k.sizes.length && cs.some((x) => x.key !== k.key && x.sizes.length) && <button type="button" className="link mt-3 text-sm" onClick={() => set(k.key, { sizes: cs.find((x) => x.key !== k.key && x.sizes.length)!.sizes.map((z) => ({ size: z.size, stock: null, sku: "", active: true })) })}>Use the same sizes as {cs.find((x) => x.key !== k.key && x.sizes.length)!.name || "the other colour"}</button>}</div>
                {own && shoot(k, i)}
              </fieldset>
            ))}</div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2"><button type="button" className="btn btn-line min-h-11" onClick={addColour}><Plus size={18} />{plain ? "This product has colours" : "Add another colour"}</button>{plain && <p className="max-w-[46ch] text-sm text-smoke">Optional. Without it, customers only choose a size.</p>}</div>
          {plain && own && <div className="mt-4">{shoot(c, 0)}</div>}
          {!plain && <details className="mt-6" open={shared.length > 0}><summary className="link w-fit">Photos for every colour</summary><div className="mt-3"><PhotoPicker angled={false} label="Photos for every colour" photos={shared} set={setShared} max={30} /></div></details>}
          {shotBad && <p role="alert" className="mt-3 text-sm text-alert">{shotBad}</p>}
        </section>

        <section id="model" className={`${sec} scroll-mt-6`}><h2 className={h2}>3D model from your photos</h2>
          <ModelStudio productId={p?.id} at={at} setAt={setAt} subjects={cs.map((k) => ({ key: k.key, id: k.id, name: k.name, photos: k.photos, changed: !!k.id && mark(k.photos) !== before.current.get(k.key) }))} />
          <details className="mt-5" open={kind !== "photo"}><summary className="link w-fit">Other ways to show it in 3D</summary>
            <div className="mt-4"><Select label="How this product is shown" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} hint={own ? "The shop draws this garment itself and adds your print. Good for blanks you print on." : kind === "custom" ? "One model that takes each colour's code. Name its cloth material \"fabric\"." : undefined}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select>
              {own ? <div className="mt-4 grid gap-4 md:grid-cols-2">{printBox("Front", fr, setFr)}{printBox("Back", bk, setBk)}</div> : <><input type="hidden" name="printFrontRemove" value="1" /><input type="hidden" name="printBackRemove" value="1" /></>}
              {kind !== "photo" && <><label className="mt-4 block text-sm"><span className="mb-1 block font-medium">One 3D model for every colour (GLB{own ? ", optional" : ""})</span><input type="file" name="model" accept=".glb,model/gltf-binary" onChange={(e) => { const f = e.target.files?.[0]; if (f) setModel(URL.createObjectURL(f)); }} /></label><p className="mt-1 text-sm text-smoke">{own ? "Replaces the built-in garment. " : ""}Up to 20 MB. If its cloth can&apos;t change colour, products with several colours show photos instead.</p>{model && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="modelRemove" className="size-4 accent-black" />Remove the uploaded model</label>}</>}
            </div></details>
        </section>

        <section className={`${sec} space-y-4`}><h2 className={h2}>In the shop</h2>
          <Field label="One-line story" name="story" defaultValue={p?.story} hint="Shown large on the product page and on the rail." maxLength={200} />
          <Area label="Fit" name="fit" defaultValue={p?.fit} /><Area label="Care" name="care" defaultValue={p?.care} />
          <Select label="Badge" name="badge" defaultValue={p?.badge ?? ""} className="sm:max-w-60"><option value="">None</option>{BADGES.map((b) => <option key={b}>{b}</option>)}</Select>
          <fieldset><legend className="mb-2 text-sm font-medium">Collections</legend><div className="flex flex-wrap gap-x-5 gap-y-1">{COLLECTIONS.map((x) => <label key={x.id} className="flex min-h-10 items-center gap-2"><input type="checkbox" name="collections" value={x.id} defaultChecked={p?.collections.includes(x.id)} className="size-5 accent-black" />{x.name}</label>)}</div></fieldset>
          <label className="flex min-h-10 items-center gap-2 font-medium"><input type="checkbox" name="featured" defaultChecked={p?.featured} className="size-5 accent-black" />Hang it on the homepage rail</label>
        </section>
        <div className="flex flex-wrap items-center gap-3">{buttons}<Note state={{ error: s.error }} /></div>
      </form>
      <aside className="mt-10 xl:mt-0"><div className="sticky top-6"><p className="mb-2 font-semibold">In the shop{c.name ? `: ${c.name}` : ""}</p>
        <div className="relative h-[31rem] overflow-hidden bg-wall">{kind === "photo" && !c.model ? (c.photos.some((x) => x.url) ? <Viewer key={mark(c.photos)} noModel spec={spec} name={p?.name ?? "New product"} front={null} back={null} photos={c.photos.filter((x) => x.url).map((x) => ({ url: x.url!, alt: "Product photo", angle: x.angle }))} /> : <p className="grid h-full place-items-center p-8 text-center text-smoke">Your main photo appears here.</p>) : kind === "custom" && !model && !c.model ? <p className="grid h-full place-items-center p-8 text-center text-smoke">Your 3D model appears here.</p> : <Viewer key={c.model ?? "g"} auto only3D spec={spec} name={p?.name ?? "New product"} front={own && !model && !c.model ? (c.photos.find((x) => x.url)?.url ?? null) : null} back={null} />}</div>
        {p && <div className="mt-8"><DeleteProductButton id={p.id} name={p.name} redirectToList className="link text-alert" /></div>}</div></aside>
      {shooting && <Snapshot key={shooting} spec={spec} fail={(e) => { console.error("[3D] product photos:", e); setShotBad("The photos couldn't be made because the 3D model didn't load. Check the model file, then try again."); setShooting(null); }} done={(a, b) => {
        const put = setPhotos(shooting), two = ([[a, "front"], [b, "back"]] as const).map(([file, angle]): P => ({ key: newKey(), url: null, preview: URL.createObjectURL(file), angle, state: "up", file }));
        put((l) => [...two, ...l.filter((x) => x.angle !== "front" && x.angle !== "back")]); two.forEach((x) => upload(x, put)); setShooting(null);
      }} />}
    </div>
  );
}
/** A colour code, typed or picked. Empty until the admin chooses one. */
function Swatch({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const ok = /^#[0-9a-f]{6}$/i.test(value);
  return <div className="flex items-end"><Field label={label} value={value} onChange={(e) => { const v = e.target.value.trim(); set(/^[0-9a-f]{6}$/i.test(v) ? `#${v}` : v); }} placeholder="#1F3A5F" maxLength={7} className="w-36" /><label className="relative block size-12 shrink-0 cursor-pointer border border-l-0 border-[#8f8a80]" style={{ background: ok ? value : "linear-gradient(to top right, transparent calc(50% - .5px), #8f8a80 0, #8f8a80 calc(50% + .5px), transparent 0)" }}><span className="sr-only">Pick the {label.toLowerCase()}</span><input type="color" value={ok ? value : "#888888"} onChange={(e) => set(e.target.value.toUpperCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label></div>;
}
