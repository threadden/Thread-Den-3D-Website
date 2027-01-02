"use client";
import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/catalog";
import { SIZE_CHARTS, STORE, rupees } from "@/lib/config";
import { useShop } from "@/lib/store";
import { Qty } from "../ui/form";
import { CloseButton, Sheet } from "../ui/sheet";
import { SwingTags } from "./swing-tags";

export function BuyBox({ p, color, setColor, tags = true }: { p: Product; color: number; setColor: (i: number) => void; tags?: boolean }) {
  const { add, saved, toggleSaved, open } = useShop(), router = useRouter();
  const c = p.colors[color];
  const sizes = useMemo(() => p.variants.filter((v) => v.colorId === c.id).sort((a, b) => compareSize(a.size, b.size)), [p, c.id]);
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0].size : null), [qty, setQty] = useState(1), [warn, setWarn] = useState(false), [guide, setGuide] = useState(false);
  // another colour keeps the chosen size when it has it, and picks it for you when there is only one
  useEffect(() => { if (!sizes.some((s) => s.size === size)) setSize(sizes.length === 1 ? sizes[0].size : null); }, [sizes]); // eslint-disable-line
  const v = sizes.find((s) => s.size === size), soldOut = sizes.every((s) => s.stock === 0), liked = saved.includes(p.id);
  useEffect(() => { if (v && qty > Math.max(1, v.stock)) setQty(Math.max(1, v.stock)); }, [v, qty]);
  const take = (go?: boolean) => {
    if (!v) { setWarn(true); document.getElementById(`sizes-${p.id}`)?.focus(); return; }
    if (!v.stock) return;
    add({ variantId: v.id, productId: p.id, slug: p.slug, name: p.name, color: c.name, size: v.size, price: p.price, image: c.imageFront, qty });
    if (go) { open(null); router.push("/checkout"); }
  };
  const off = p.compareAt ? Math.round((1 - p.price / p.compareAt) * 100) : 0;
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-3 text-xl"><span className="font-semibold">{rupees(p.price)}</span>{p.compareAt && <><s className="text-base text-smoke"><span className="sr-only">Was </span>{rupees(p.compareAt)}</s><span className="text-base">{off}% off</span></>}</p>
      {tags && c.name && <div className="mt-5"><p className="text-sm"><span className="font-medium">Colour:</span> {c.name}</p><SwingTags colors={p.colors} value={color} onChange={setColor} className="mt-1 [--string:.6rem]" /></div>}
      <fieldset className="mt-6">
        <legend className="sr-only">Size</legend>
        <div className="mb-2 flex items-center justify-between text-sm"><span className="font-medium" aria-hidden="true">Size</span>{SIZE_CHARTS[p.kind] && <button type="button" className="link py-1" onClick={() => setGuide(true)}>Size guide</button>}</div>
        <div id={`sizes-${p.id}`} tabIndex={-1} style={{ gridTemplateColumns: `repeat(${sizes.length <= 5 ? Math.max(1, sizes.length) : sizes.length % 4 ? (sizes.length % 3 ? 5 : 3) : 4}, minmax(0, 1fr))` }} className={`grid gap-px p-px outline-none ${warn ? "[&>label]:shadow-[0_0_0_1px_var(--color-alert)]" : "[&>label]:shadow-[0_0_0_1px_#8f8a80]"}`}>
          {sizes.map((s) => (
            <label key={s.size} className={`relative grid h-12 place-items-center bg-wall font-medium has-[:checked]:bg-ink has-[:checked]:text-chalk has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${s.stock ? "hover:bg-paper" : "text-[#7d786f]"}`}>
              <input type="radio" name={`size-${p.id}`} value={s.size} checked={size === s.size} onChange={() => { setSize(s.size); setWarn(false); }} className="sr-only" aria-label={`${s.size}${s.stock ? "" : ", sold out"}`} />
              {s.size}{!s.stock && <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top_right,transparent_calc(50%-.5px),currentColor_calc(50%-.5px),currentColor_calc(50%+.5px),transparent_calc(50%+.5px))] opacity-50" />}
            </label>
          ))}
        </div>
        <p role={warn ? "alert" : undefined} aria-live="polite" className={`mt-2 min-h-6 text-sm ${warn ? "font-medium text-alert" : "text-smoke"}`}>{warn ? "Choose a size first." : soldOut ? `${c.name || "This piece"} is sold out${sizes.length > 1 ? " in every size" : ""}.` : v ? (v.stock === 0 ? `Size ${v.size} is sold out${c.name ? ` in ${c.name}` : ""}.` : v.stock <= 5 ? `Only ${v.stock} left.` : "In stock.") : ""}</p>
      </fieldset>
      <div className="mt-3 flex gap-2"><Qty value={qty} max={Math.min(STORE.maxQty, v?.stock || STORE.maxQty)} onChange={setQty} label={p.name} /><button type="button" className="btn min-w-0 flex-1 px-3" disabled={soldOut || v?.stock === 0} onClick={() => take()}>{soldOut || v?.stock === 0 ? "Sold out" : "Add to bag"}</button><button type="button" aria-pressed={liked} aria-label={liked ? "Remove from wishlist" : "Save to wishlist"} className="grid w-13 shrink-0 place-items-center border border-ink" onClick={() => toggleSaved(p.id)}><Heart size={20} strokeWidth={1.5} fill={liked ? "currentColor" : "none"} /></button></div>
      <button type="button" className="btn btn-line mt-2 w-full" disabled={soldOut || v?.stock === 0} onClick={() => take(true)}>Buy now</button>
      <Sheet open={guide} onClose={() => setGuide(false)} label="Size guide"><SizeGuide kind={p.kind} fit={p.fit} close={() => setGuide(false)} /></Sheet>
    </div>
  );
}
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
export function SizeTable({ kind }: { kind: string }) {
  const c = SIZE_CHARTS[kind];
  if (!c) return null;
  return <table className="w-full text-left"><thead><tr className="border-b border-ink"><th className="py-3 pr-3 font-semibold">Size</th>{c.cols.map((h) => <th key={h} className="py-3 pr-3 align-bottom font-semibold">{h}</th>)}</tr></thead><tbody>{Object.entries(c.rows).map(([s, r]) => <tr key={s} className="border-b border-line"><th className="py-3 pr-3 font-semibold">{s}</th>{r.map((n, i) => <td key={i} className="py-3 pr-3 tabular-nums">{n} cm</td>)}</tr>)}</tbody></table>;
}
function SizeGuide({ kind, fit, close }: { kind: string; fit: string; close: () => void }) {
  return <div className="wrap pb-10 pt-3"><div className="flex items-center justify-between"><h2 className="title text-2xl">Size guide</h2><CloseButton onClick={close} /></div><p className="mb-6 mt-3">{fit}</p><SizeTable kind={kind} /><p className="mt-5 text-sm text-smoke">These are garment measurements, laid flat. Compare them with a similar piece you already own and like the fit of.</p></div>;
}
