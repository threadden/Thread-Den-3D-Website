"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Product } from "@/lib/catalog";
import { isBuiltIn, productHref, SIZE_CHARTS, STORE, rupees } from "@/lib/config";
import { Pic } from "../brand/pic";
import { Stretch } from "../ui/motion";
import { BuyBox, SizeTable } from "./buy-box";
import { Look, ShopTheLook, type Spot } from "./look";
import { SwingTags } from "./swing-tags";
import { Viewer } from "./viewer";

export type Worn = { src: string; alt: string; spots: Spot[]; w: number; h: number; pos?: string };
export function ProductView({ p, start, rating, worn }: { p: Product; start: number; rating: { avg: number; n: number }; worn: Worn[] }) {
  const [color, setC] = useState(start), c = p.colors[color];
  const setColor = (i: number) => { setC(i); history.replaceState(null, "", productHref(p.slug, p.colors[i].name)); };
  const choice = p.colors.some((x) => x.name), wants3D = useRef(false), its = (t: string) => `${p.name}${c.name ? ` in ${c.name}` : ""}${t}`;
  const shots = [...c.photos.map((x) => [x.url, x.alt || its("")]), ...p.images.map((i) => [i.url, i.alt || p.name])].filter(Boolean) as [string, string][];
  return (
    <>
      <section className="lg:grid lg:grid-cols-[1fr_minmax(24rem,31vw)]" aria-label={p.name}>
        <div className="relative h-[78svh] bg-lit lg:sticky lg:top-0 lg:h-svh">
          {/* a model belongs to one colour, so another colour starts from its own photo and never from the last colour's model */}
          <Viewer key={c.view === "garment" ? "garment" : c.id} spec={{ kind: p.kind, hex: c.hex, ink: c.ink, printFront: p.printFront, printBack: p.printBack, modelUrl: c.modelUrl, yaw: c.yaw }} name={its("")} front={c.imageFront} back={c.imageBack} photos={c.photos} noModel={c.view === "photos"} ai={c.ai} wanted={wants3D.current} onWant={() => { wants3D.current = true; }} />
          {choice && <SwingTags colors={p.colors} value={color} onChange={setColor} className="absolute right-3 top-16 z-10 [--string:1rem] md:right-8 md:top-20 md:[--string:2.2rem]" />}
        </div>
        <div className="wrap flex flex-col justify-center bg-paper pb-14 pt-8 lg:min-h-svh lg:pl-10 lg:pt-28">
          {p.badge && <p className="mb-3 self-start bg-ink px-2 py-1 text-sm font-medium leading-none text-chalk">{p.badge}</p>}
          <h1 className="title text-4xl lg:text-[3.1vw]">{p.name}</h1>
          <a href="#reviews" className="link my-3 self-start text-sm">{rating.n ? `${rating.avg.toFixed(1)} out of 5 from ${rating.n} ${rating.n === 1 ? "review" : "reviews"}` : "No reviews yet"}</a>
          <BuyBox p={p} color={color} setColor={setColor} tags={false} />
          <p className="mt-7 max-w-[48ch]">{p.description}</p>
          <div className="mt-6">
            {(p.fit || p.fabric || p.care) && <Fold t="Fit and fabric" open>{[p.fit, p.fabric, p.care].filter(Boolean).map((t) => <p key={t} className="mt-2 first:mt-0">{t.replace(/\.?$/, ".")}</p>)}</Fold>}
            <Fold t="Shipping"><p>Free over {rupees(STORE.freeShippingFrom)}, otherwise {rupees(STORE.shippingFee)}. We pack within two working days and email a tracking number when it leaves.</p></Fold>
            <Fold t="If something is wrong"><p>If it arrives damaged, faulty or not what you ordered, tell us from your order page and we put it right. We don&apos;t take returns or exchanges for a change of mind or size, so check the size guide first, or <Link href="/contact" className="link">ask us</Link>. <Link href="/refund-policy" className="link">Cancellation and refund policy</Link></p></Fold>
          </div>
        </div>
      </section>
      <section aria-label="Pictures" className="bg-paper pb-24 pt-24 md:pt-36">
        <div className="wrap"><Stretch className="!whitespace-normal text-[11vw] md:text-[7.2vw]">{p.story || p.name}</Stretch></div>
        <ul className="no-bar wrap mt-12 flex snap-x snap-mandatory gap-3 overflow-x-auto md:gap-5" tabIndex={0} aria-label="Product photos">
          {shots.map(([s, a]) => <li key={s} className="relative aspect-[3/4] w-[78vw] shrink-0 snap-center bg-wall sm:w-[46vw] lg:w-[31vw]"><Pic src={s} alt={a} fill sizes="(min-width:1024px) 31vw, 78vw" quality={85} className="object-cover" /></li>)}
        </ul>
      </section>
      {worn.length > 0 && (
        <section aria-label="Seen in" className="wrap grid gap-6 bg-paper pb-28 md:grid-cols-12">
          {worn.map((w, i) => <figure key={w.src} className={i ? "md:col-span-5 md:pt-[8vw]" : "md:col-span-7"}><Look src={w.src} w={w.w} h={w.h} alt={w.alt} spots={w.spots} position={w.pos} className={i ? "aspect-[4/5]" : "aspect-[4/5] md:aspect-square"} sizes="(min-width:768px) 56vw, 100vw" /><figcaption className="mt-3 flex justify-end"><ShopTheLook spots={w.spots} className="link py-1 font-medium" /></figcaption></figure>)}
        </section>
      )}
      <section aria-label="Specifications" className="wrap grid gap-12 py-24 md:grid-cols-2 md:py-32">
        <div><h2 className="title text-3xl md:text-5xl">What it&apos;s made of</h2><dl className="mt-8">{[["Brand", p.brand], ["Fabric", p.fabric], ["Fit", p.fit], ["Care", p.care], ["Print", isBuiltIn(p.kind) && !p.brand ? (p.printFront || p.printBack ? "Single ink, drawn in-house" : "None") : ""], ["Colours", p.colors.map((x) => x.name).join(", ")]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="rule grid grid-cols-[7rem_1fr] gap-4 py-4"><dt className="font-semibold">{k}</dt><dd>{v}</dd></div>)}</dl></div>
        {(p.kind === "tote" || SIZE_CHARTS[p.kind]) && <div><h2 className="title text-3xl md:text-5xl">{p.kind === "tote" ? "What it holds" : "How it measures"}</h2><div className="mt-6">{p.kind === "tote" ? <p className="text-lg">{p.fit} A 15-inch laptop goes in flat.</p> : <SizeTable kind={p.kind} />}</div></div>}
      </section>
    </>
  );
}
const Fold = ({ t, children, open }: { t: string; children: React.ReactNode; open?: boolean }) => <details open={open} className="rule group last:border-b"><summary className="flex list-none items-center justify-between py-4 font-semibold [&::-webkit-details-marker]:hidden">{t}<span aria-hidden="true" className="text-2xl font-light leading-none transition-transform duration-300 group-open:rotate-45">+</span></summary><div className="pb-5 pr-8">{children}</div></details>;
