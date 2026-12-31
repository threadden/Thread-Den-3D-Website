"use client";
import { Heart } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Product } from "@/lib/catalog";
import { rupees, productHref } from "@/lib/config";
import { useShop } from "@/lib/store";
import { Monogram } from "../brand/logo";
import { Pic } from "../brand/pic";

/** The garment hangs straight on the page. Hover turns it around. */
export function Tile({ p, onQuick, sizes = "(min-width:1024px) 24vw, (min-width:640px) 33vw, 50vw", big = false, priority, colorName }: { p: Product; onQuick?: () => void; sizes?: string; big?: boolean; priority?: boolean; colorName?: string }) {
  const [i, setI] = useState<number | null>(null);
  const { saved, toggleSaved } = useShop();
  const at = i ?? Math.max(0, p.colors.findIndex((c) => c.name === colorName)), c = p.colors[at], liked = saved.includes(p.id);
  const out = p.variants.every((v) => !v.stock), href = productHref(p.slug, c.name);
  const [hover, setHover] = useState(false); // phones never turn the tile, so they skip the second picture
  useEffect(() => setHover(matchMedia("(hover: hover)").matches), []);
  const fit = p.kind === "photo" ? "object-cover" : "object-contain"; // photographs fill the frame, cut-outs hang in it
  // show the printed side first
  const sides = p.printBack && (!p.printFront || p.printBack.w > p.printFront.w) ? [c.imageBack, c.imageFront] : [c.imageFront, c.imageBack];
  if (!sides[0]) sides.reverse();
  return (
    <article className="group relative">
      <div className="relative aspect-[3/4] [perspective:1200px]">
        <Link href={href} aria-label={p.name} className="absolute inset-0 block">
          {!sides[0] && !sides[1] && <span className="absolute inset-0 grid place-items-center bg-lit"><Monogram className="w-16 opacity-25" /></span>}
          {sides[0] && <Pic src={sides[0]} alt={`${p.name}${c.name ? ` in ${c.name}` : ""}`} fill sizes={sizes} priority={priority} className={`${fit} transition-[opacity,transform] duration-500 ease-cloth ${sides[1] ? "motion-safe:group-hover:[transform:rotateY(24deg)] [@media(hover:hover)]:group-hover:opacity-0" : ""}`} />}
          {sides[1] && hover && <Image key={sides[1]} src={sides[1]} alt="" fill sizes={sizes} className={`${fit} opacity-0 transition-[opacity,transform] duration-500 ease-cloth motion-safe:[transform:rotateY(-24deg)] motion-safe:group-hover:[transform:none] [@media(hover:hover)]:group-hover:opacity-100`} />}
        </Link>
        {(p.badge || out) && <span className={`pointer-events-none absolute left-2 top-2 px-2 py-1 text-sm font-medium leading-none ${out ? "bg-paper text-smoke" : "bg-ink text-chalk"}`}>{out ? "Sold out" : p.badge}</span>}
        <button type="button" aria-pressed={liked} aria-label={`${liked ? "Remove" : "Save"} ${p.name} ${liked ? "from" : "to"} wishlist`} onClick={() => toggleSaved(p.id)} className="absolute right-0 top-0 grid size-11 place-items-center"><Heart size={20} strokeWidth={1.5} fill={liked ? "currentColor" : "none"} /></button>
        {onQuick && <button type="button" onClick={onQuick} aria-label={`Quick view of ${p.name}`} className="btn absolute inset-x-3 bottom-3 min-h-11 translate-y-2 opacity-0 transition-all duration-300 focus-visible:translate-y-0 focus-visible:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 [@media(hover:none)]:hidden">Quick view</button>}
      </div>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div><h3 className={`font-semibold leading-tight ${big ? "text-xl md:text-2xl" : ""}`}><Link href={href} tabIndex={-1}>{p.name}</Link></h3><p className="mt-0.5">{rupees(p.price)}{p.compareAt && <s className="ml-2 text-smoke">{rupees(p.compareAt)}</s>}</p></div>
        <div className="flex max-w-[45%] flex-wrap justify-end" role="group" aria-label="Colours">{p.colors.some((k) => k.name) && p.colors.map((k, n) => <button key={k.id} type="button" aria-label={k.name} aria-pressed={n === at} onClick={() => setI(n)} className="grid size-7 place-items-center"><span className={`size-4 rounded-full border border-black/30 ${n === at ? "outline outline-offset-2" : ""}`} style={{ background: k.hex }} /></button>)}</div>
      </div>
    </article>
  );
}
