"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/catalog";
import { optionText, rupees } from "@/lib/config";
import { useShop } from "@/lib/store";

/** Pick a size for each piece, then add them in one go. */
export function Together({ items, fromOrders }: { items: Product[]; fromOrders: boolean }) {
  const add = useShop((s) => s.add);
  const opts = items.map((p) => p.variants.filter((v) => v.stock > 0).map((v) => ({ ...v, c: p.colors.find((c) => c.id === v.colorId)! })).sort((a, b) => p.colors.indexOf(a.c) - p.colors.indexOf(b.c)));
  const [pick, setPick] = useState<string[]>(opts.map((o) => (o.length === 1 ? o[0].id : ""))), [warn, setWarn] = useState(false);
  const sum = items.reduce((s, p) => s + p.price, 0);
  return (
    <section aria-labelledby="tg" className="bg-paper py-24">
      <div className="wrap">
        <h2 id="tg" className="title text-3xl md:text-5xl">{fromOrders ? "Often bought together" : "Goes well with"}</h2>
        <div className="mt-10 grid items-end gap-6 md:grid-cols-4">
          {items.map((p, i) => {
            const v = opts[i].find((o) => o.id === pick[i]), c = v?.c ?? p.colors[0];
            return (
              <div key={p.id}>
                <Link href={`/product/${p.slug}`} className="relative block aspect-[3/4] bg-wall">{c.imageFront && <Image src={c.imageFront} alt={`${p.name}${c.name ? ` in ${c.name}` : ""}`} fill sizes="(min-width:768px) 24vw, 90vw" className="object-contain" />}</Link>
                <p className="mt-3 flex justify-between gap-2 font-semibold"><span>{p.name}</span><span className="font-normal">{rupees(p.price)}</span></p>
                <label className="mt-2 block"><span className="sr-only">{p.colors.some((c) => c.name) ? "Colour and size" : "Size"} of {p.name}</span><select className="field" value={pick[i]} aria-invalid={warn && !pick[i]} onChange={(e) => { setPick(pick.map((x, k) => (k === i ? e.target.value : x))); setWarn(false); }}><option value="">{p.colors.some((c) => c.name) ? "Choose colour and size" : "Choose a size"}</option>{opts[i].map((o) => <option key={o.id} value={o.id}>{optionText(o.c.name, o.size)}</option>)}</select></label>
              </div>
            );
          })}
          <div className="md:col-span-1"><p className="text-lg">All {items.length} for <span className="font-semibold">{rupees(sum)}</span></p><button type="button" className="btn mt-3 w-full" onClick={() => { if (pick.some((x) => !x)) return setWarn(true); items.forEach((p, i) => { const v = opts[i].find((o) => o.id === pick[i])!; add({ variantId: v.id, productId: p.id, slug: p.slug, name: p.name, color: v.c.name, size: v.size, price: p.price, image: v.c.imageFront, qty: 1 }); }); }}>Add all to bag</button><p role={warn ? "alert" : undefined} className="mt-2 min-h-6 text-sm text-alert">{warn && "Choose a colour and size for each piece."}</p></div>
        </div>
      </div>
    </section>
  );
}
