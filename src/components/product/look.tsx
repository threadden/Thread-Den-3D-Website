"use client";
import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { rupees, productHref } from "@/lib/config";
import { Sheet, CloseButton } from "../ui/sheet";

export type Spot = { x: number; y: number; slug: string; name: string; price: number; color: string; image: string | null };
/** A picture whose clothes can be tapped. */
export function Look({ src, alt, spots, children, className = "", sizes = "100vw", priority, position = "50% 50%", w, h }: { w: number; h: number; src: string; alt: string; spots: Spot[]; children?: ReactNode; className?: string; sizes?: string; priority?: boolean; position?: string }) {
  const [open, setOpen] = useState<number | null>(null), box = useRef<HTMLDivElement>(null);
  // The picture is cropped to fill its frame, so hotspots are placed by the same crop. Ones that fall outside are hidden.
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setSize([el.offsetWidth, el.offsetHeight]));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const at = (s: Spot) => {
    if (!size) return null;
    const k = Math.max(size[0] / w, size[1] / h), [px, py] = position.split(" ").map((v) => parseFloat(v) / 100);
    const x = (((size[0] - w * k) * px + (s.x / 100) * w * k) / size[0]) * 100, y = (((size[1] - h * k) * py + (s.y / 100) * h * k) / size[1]) * 100;
    return x > 4 && x < 96 && y > 4 && y < 96 ? { x, y } : null;
  };
  useEffect(() => {
    if (open === null) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null), d = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(null);
    addEventListener("keydown", k); addEventListener("pointerdown", d);
    return () => { removeEventListener("keydown", k); removeEventListener("pointerdown", d); };
  }, [open]);
  return (
    <div ref={box} className={`relative ${className}`}>
      <Image src={src} alt={alt} fill sizes={sizes} quality={85} priority={priority} className="object-cover" style={{ objectPosition: position }} />
      {spots.map((s, i) => { const q = at(s); return q && (
        <div key={s.slug + i} className="absolute z-10" style={{ left: `${q.x}%`, top: `${q.y}%` }}>
          <button type="button" aria-expanded={open === i} aria-label={`Show ${s.name}`} onClick={() => setOpen(open === i ? null : i)} className="group absolute grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center">
            <span className="grid size-7 place-items-center rounded-full bg-paper text-ink shadow-[0_2px_10px_rgb(0_0_0/.35)] transition-transform duration-300 group-hover:scale-125"><Plus size={15} strokeWidth={2} className={`transition-transform duration-300 ${open === i ? "rotate-45" : ""}`} /></span>
          </button>
          {open === i && (
            <Link href={productHref(s.slug, s.color)} className={`page absolute flex w-60 items-center gap-3 bg-paper p-2 pr-3 text-ink ${q.x > 55 ? "right-5" : "left-5"} ${q.y > 60 ? "bottom-5" : "top-5"}`}>
              {s.image && <Image src={s.image} alt="" width={56} height={75} className="bg-wall" />}<span><span className="block font-semibold leading-tight">{s.name}</span><span className="text-sm">{rupees(s.price)}{s.color && `, ${s.color}`}</span></span>
            </Link>
          )}
        </div>
      ); })}
      {children}
    </div>
  );
}
export function ShopTheLook({ spots, className = "btn" }: { spots: Spot[]; className?: string }) {
  const [on, set] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => set(true)}>Shop the look</button>
      <Sheet open={on} onClose={() => set(false)} label="Shop the look">
        <div className="wrap flex items-center justify-between pt-3 text-ink"><h2 className="title text-2xl">In this look</h2><CloseButton onClick={() => set(false)} /></div>
        <ul className="wrap mt-4 pb-10 text-ink">{spots.map((s, i) => <li key={s.slug + i} className="rule first:border-0"><Link href={productHref(s.slug, s.color)} className="flex items-center gap-4 py-4">{s.image && <Image src={s.image} alt="" width={96} height={128} className="bg-wall" />}<span><span className="block text-lg font-semibold leading-tight">{s.name}</span><span className="mt-1 block">{s.color && `${s.color}, `}{rupees(s.price)}</span><span className="link mt-3 inline-block">Choose a size</span></span></Link></li>)}</ul>
      </Sheet>
    </>
  );
}
