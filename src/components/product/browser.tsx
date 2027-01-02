"use client";
import { SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/catalog";
import { COLLECTIONS, rupees } from "@/lib/config";
import { score, searchText } from "@/lib/search";
import { Stretch } from "../ui/motion";
import { CloseButton, Sheet } from "../ui/sheet";
import { QuickView } from "./quick-view";
import { Tile } from "./tile";

export type CategoryLink = { slug: string; name: string };
const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
function compareSize(a: string, b: string) {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  const na = /^\d+(?:\.\d+)?$/.test(a.trim()) ? Number(a) : NaN;
  const nb = /^\d+(?:\.\d+)?$/.test(b.trim()) ? Number(b) : NaN;
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (!Number.isNaN(na)) return -1;
  if (!Number.isNaN(nb)) return 1;
  const oa = /free|one/i.test(a) ? 1 : 0;
  const ob = /free|one/i.test(b) ? 1 : 0;
  if (oa !== ob) return oa - ob;
  return a.localeCompare(b, undefined, { numeric: true });
}

type F = { category: string; collection: string; q: string; size: string[]; color: string[]; max: number; stock: boolean; sort: string; view: string };
const PAGE = 12;
export function Browser({ all, categories, params }: { all: Product[]; categories: CategoryLink[]; params: Record<string, string | undefined> }) {
  const top = Math.max(...all.map((p) => p.price), 100), low = Math.min(...all.map((p) => p.price), top);
  const read = (g: (k: string) => string | null | undefined): F => ({ category: g("category") ?? "", collection: g("collection") ?? "", q: g("q") ?? "", size: g("size")?.split(",").filter(Boolean) ?? [], color: g("color")?.split(",").filter(Boolean) ?? [], max: Number(g("max")) || top, stock: g("stock") === "1", sort: g("sort") ?? "popular", view: g("view") ?? "grid" });
  const [f, setF] = useState<F>(() => read((k) => params[k])), [n, setN] = useState(PAGE), [panel, setPanel] = useState(false), [quick, setQuick] = useState<Product | null>(null);
  const key = JSON.stringify(params);
  // the address bar knows best: after Back, the page may come from memory without its filters
  useEffect(() => { const s = new URLSearchParams(location.search); setF(read((k) => s.get(k))); setN(PAGE); }, [key]); // eslint-disable-line
  const set = (x: Partial<F>) => {
    const next = { ...f, ...x };
    setF(next); setN(PAGE);
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) { if (k === "max" ? v !== top : k === "sort" ? v !== "popular" : k === "view" ? v !== "grid" : k === "stock" ? v : String(v)) s.set(k, k === "stock" ? "1" : String(v)); }
    history.replaceState(null, "", `/shop${s.size ? `?${s}` : ""}`);
  };
  const colors = useMemo(() => [...new Map(all.flatMap((p) => p.colors.filter((c) => c.name).map((c) => [c.name, c.hex]))).entries()], [all]);
  const sizes = useMemo(() => [...new Set(all.flatMap((p) => p.variants.map((v) => v.size)))].sort(compareSize), [all]);
  const list = useMemo(() => {
    const rank = new Map(all.map((p) => [p, score(f.q, `${searchText(p)} ${p.description}`, p.name)]));
    const r = all.filter((p) => {
      if (f.category && p.category !== f.category) return false;
      if (f.collection && !p.collections.includes(f.collection)) return false;
      if (p.price > f.max) return false;
      if (!rank.get(p)) return false;
      // size, colour and stock have to be true of the same variant
      const ids = p.colors.filter((c) => !f.color.length || f.color.includes(c.name)).map((c) => c.id);
      return p.variants.some((v) => ids.includes(v.colorId) && (!f.size.length || f.size.includes(v.size)) && (!(f.stock || f.size.length) || v.stock > 0));
    });
    const by: Record<string, (a: Product, b: Product) => number> = { popular: (a, b) => rank.get(b)! - rank.get(a)! || b.popularity - a.popularity, newest: (a, b) => b.createdAt.localeCompare(a.createdAt), low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price };
    return r.sort(by[f.sort] ?? by.popular);
  }, [all, f]);
  const col = COLLECTIONS.find((c) => c.id === f.collection), cat = categories.find((c) => c.slug === f.category);
  const title = f.q ? `“${f.q}”` : col?.name ?? cat?.name ?? "Everything";
  const chips: [string, Partial<F>][] = [...(col && cat ? [[cat.name, { category: "" }] as [string, Partial<F>]] : []), ...(f.q ? [[`Search: ${f.q}`, { q: "" }] as [string, Partial<F>]] : []), ...f.size.map((s) => [`Size ${s}`, { size: f.size.filter((x) => x !== s) }] as [string, Partial<F>]), ...f.color.map((s) => [s, { color: f.color.filter((x) => x !== s) }] as [string, Partial<F>]), ...(f.max < top ? [[`Under ${rupees(f.max)}`, { max: top }] as [string, Partial<F>]] : []), ...(f.stock ? [["In stock", { stock: false }] as [string, Partial<F>]] : [])];
  const clear = () => set({ category: "", collection: "", q: "", size: [], color: [], max: top, stock: false });
  const flip = (a: string[], x: string) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]);
  const chip = "min-h-11 border border-[#8f8a80] px-4 font-medium aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-chalk";
  const editorial = f.view === "editorial";
  const span = (i: number) => { const k = i % 7; return k === 0 ? "col-span-2 lg:col-span-6 lg:row-span-2" : k === 4 ? "col-span-2 lg:col-span-6 lg:col-start-7 lg:row-span-2" : k === 6 ? "col-span-2 sm:col-span-1 lg:col-span-3" : "col-span-1 lg:col-span-3"; };

  return (
    <div className="pb-28 pt-24 md:pt-32">
      <div className="wrap"><Stretch as="h1" key={title} from={80} className="!whitespace-normal text-[13vw] md:text-[8.4vw]">{title}</Stretch><p className="mt-5 max-w-[50ch]">{col?.line ?? "Open any piece to see it from every side."}</p></div>
      <nav aria-label="Categories" className="no-bar wrap mt-8 flex gap-6 overflow-x-auto">
        {[{ slug: "", name: "All" }, ...categories].map((c) => <button key={c.slug} type="button" aria-pressed={f.category === c.slug} onClick={() => set({ category: c.slug })} className="shrink-0 border-b-2 border-transparent py-2.5 text-lg font-medium aria-pressed:border-ink">{c.name}</button>)}
      </nav>
      <div className="sticky top-0 z-30 border-y border-line bg-wall/95 backdrop-blur-sm">
        <div className="wrap flex h-14 items-center gap-3 md:gap-6">
          <button type="button" className="flex h-11 items-center gap-2 font-medium" onClick={() => setPanel(true)}><SlidersHorizontal size={18} strokeWidth={1.6} />Filter{chips.length ? ` (${chips.length})` : ""}</button>
          <p className="hidden text-smoke sm:block" aria-live="polite">{list.length} {list.length === 1 ? "piece" : "pieces"}</p>
          <div className="ml-auto flex items-center gap-3 md:gap-6">
            <div className="hidden md:flex" role="group" aria-label="Layout">{[["grid", "Grid"], ["editorial", "Editorial"]].map(([v, t]) => <button key={v} type="button" aria-pressed={f.view === v} onClick={() => set({ view: v })} className="h-11 px-2 text-smoke aria-pressed:font-semibold aria-pressed:text-ink">{t}</button>)}</div>
            <label className="flex items-center gap-1"><span className="hidden text-smoke sm:inline">Sort by</span><span className="sr-only sm:hidden">Sort by</span><select value={f.sort} onChange={(e) => set({ sort: e.target.value })} className="h-11 bg-transparent font-medium"><option value="popular">Popular</option><option value="newest">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></label>
          </div>
        </div>
      </div>
      {chips.length > 0 && <div className="wrap mt-4 flex flex-wrap gap-2">{chips.map(([t, x]) => <button key={t} type="button" onClick={() => set(x)} className="flex min-h-10 items-center gap-2 bg-ink px-3 text-sm text-chalk">{t}<X size={14} aria-hidden="true" /><span className="sr-only">Remove filter</span></button>)}<button type="button" className="link px-2 text-sm" onClick={clear}>Clear all</button></div>}
      {list.length === 0 ? (
        <div className="wrap py-28"><p className="title text-4xl">Nothing fits those filters.</p><p className="mt-3">Remove one, or start again with everything.</p><button type="button" className="btn mt-6" onClick={clear}>Clear filters</button></div>
      ) : (
        <div className={`wrap mt-8 grid gap-x-3 md:gap-x-6 ${editorial ? "grid-cols-2 gap-y-12 lg:grid-cols-12" : "grid-cols-2 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 lg:gap-y-14"}`}>
          {list.slice(0, n).map((p, i) => <div key={p.id} className={editorial ? span(i) : ""}><Tile p={p} priority={i < 4} colorName={f.color[0]} big={editorial && (i % 7 === 0 || i % 7 === 4)} sizes={editorial && (i % 7 === 0 || i % 7 === 4) ? "(min-width:1024px) 48vw, 100vw" : undefined} onQuick={() => setQuick(p)} /></div>)}
        </div>
      )}
      {list.length > n && <div className="mt-16 flex flex-col items-center gap-4"><p className="text-smoke">Showing {n} of {list.length}</p><button type="button" className="btn btn-line" onClick={() => setN(n + PAGE)}>Load more</button></div>}

      <Sheet open={panel} onClose={() => setPanel(false)} label="Filters" from="left">
        <div className="wrap flex items-center justify-between pt-3"><h2 className="title text-2xl">Filter</h2><CloseButton onClick={() => setPanel(false)} /></div>
        <div className="wrap flex-1 space-y-8 py-6">
          <Group t="Collection">{COLLECTIONS.map((c) => <button key={c.id} type="button" className={chip} aria-pressed={f.collection === c.id} onClick={() => set({ collection: f.collection === c.id ? "" : c.id })}>{c.name}</button>)}</Group>
          <Group t="Size">{sizes.map((s) => <button key={s} type="button" className={chip} aria-pressed={f.size.includes(s)} onClick={() => set({ size: flip(f.size, s) })}>{s}</button>)}</Group>
          <Group t="Colour">{colors.map(([c, h]) => <button key={c} type="button" className={`${chip} flex items-center gap-2`} aria-pressed={f.color.includes(c)} onClick={() => set({ color: flip(f.color, c) })}><span className="size-4 rounded-full border border-current/40" style={{ background: h }} />{c}</button>)}</Group>
          <div><label htmlFor="max" className="flex justify-between font-semibold"><span>Price up to</span><span>{rupees(f.max)}</span></label><input id="max" type="range" min={low} max={top} step={10000} value={f.max} onChange={(e) => set({ max: Math.min(top, Number(e.target.value)) })} onDoubleClick={() => set({ max: top })} className="mt-3 h-11 w-full accent-black" /></div>
          <label className="flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" checked={f.stock} onChange={(e) => set({ stock: e.target.checked })} className="size-5 accent-black" />In stock only</label>
        </div>
        <div className="wrap rule sticky bottom-0 flex gap-2 bg-paper py-4"><button type="button" className="btn btn-line" onClick={clear}>Clear</button><button type="button" className="btn flex-1" onClick={() => setPanel(false)}>Show {list.length} {list.length === 1 ? "piece" : "pieces"}</button></div>
      </Sheet>
      <QuickView p={quick} onClose={() => setQuick(null)} />
    </div>
  );
}
const Group = ({ t, children }: { t: string; children: React.ReactNode }) => <div role="group" aria-label={t}><h3 className="mb-3 font-semibold">{t}</h3><div className="flex flex-wrap gap-2">{children}</div></div>;
