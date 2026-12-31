"use client";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { SIZES } from "@/lib/config";

export type Z = { size: string; stock: number | null; was?: number; sku: string; active: boolean };
const COMMON = ["XS", ...SIZES, "3XL", "Free size"];
/** Starts empty. Only sizes the admin picks are ever sold. */
export function SizeEditor({ sizes, set, of }: { sizes: Z[]; set: (z: Z[]) => void; of: string }) {
  const [own, setOwn] = useState(""), put = (i: number, x: Partial<Z>) => set(sizes.map((z, k) => (k === i ? { ...z, ...x } : z)));
  const add = (size: string) => { const s = size.trim(); if (s && !sizes.some((z) => z.size.toLowerCase() === s.toLowerCase())) set([...sizes, { size: s, stock: null, sku: "", active: true }].sort((a, b) => rank(a.size) - rank(b.size))); };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Add sizes${of}`}>
        {COMMON.map((s) => { const on = sizes.some((z) => z.size.toLowerCase() === s.toLowerCase()); return <button key={s} type="button" disabled={on} aria-label={`Add size ${s}${of}`} onClick={() => add(s)} className="h-11 min-w-11 border border-[#8f8a80] px-3 font-medium hover:border-ink disabled:border-ink disabled:bg-ink disabled:text-chalk">{s}</button>; })}
        <span className="flex"><input value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(own); setOwn(""); } }} maxLength={20} aria-label={`Another size${of}`} placeholder="Other, like 32" className="field !min-h-11 !w-36" /><button type="button" className="btn btn-line min-h-11 px-4" onClick={() => { add(own); setOwn(""); }}>Add</button></span>
      </div>
      {sizes.length ? (
        <div className="relative mt-4 overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-sm"><thead><tr className="border-b border-ink"><th className="py-2 pr-3 font-semibold">Size</th><th className="py-2 pr-3 font-semibold">Pieces in stock</th><th className="py-2 pr-3 font-semibold">SKU</th><th className="py-2 pr-3 font-semibold">Selling</th><th><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{sizes.map((z, i) => <tr key={z.size} className="border-b border-line"><td className="py-2 pr-3 text-base font-semibold">{z.size}</td>
            <td className="py-2 pr-3"><input type="number" inputMode="numeric" min={0} value={z.stock ?? ""} onChange={(e) => put(i, { stock: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label={`Stock of ${z.size}${of}`} placeholder="0" className="field !min-h-10 !w-24" /></td>
            <td className="py-2 pr-3"><input value={z.sku} onChange={(e) => put(i, { sku: e.target.value })} maxLength={60} aria-label={`SKU of ${z.size}${of}`} placeholder="Made for you" className="field !min-h-10" /></td>
            <td className="py-2 pr-3"><input type="checkbox" checked={z.active} onChange={(e) => put(i, { active: e.target.checked })} aria-label={`Sell ${z.size}${of}`} className="size-5 accent-black" /></td>
            <td className="py-2"><button type="button" className="grid size-10 place-items-center" aria-label={`Remove size ${z.size}${of}`} onClick={() => set(sizes.filter((_, k) => k !== i))}><Trash2 size={16} /></button></td></tr>)}</tbody></table></div>
      ) : <p className="mt-3 text-sm text-smoke">No sizes yet. Choose only the ones you bought.</p>}
    </div>
  );
}
const rank = (s: string) => { const i = COMMON.indexOf(s); return i < 0 ? 50 + (parseFloat(s) || 0) : i; };
