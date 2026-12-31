"use client";
import { useEffect, useRef, useState } from "react";
import type { ShownLook } from "@/lib/looks";
import { Look, ShopTheLook } from "../product/look";
import { calm, gsap, Reveal, scrollTo, ScrollTrigger, Stretch } from "../ui/motion";

type L = ShownLook;
// The room changes with the chapter
const ROOM: Record<string, [string, string]> = { "The kolam line": ["#4a443d", "#efece4"], Monsoon: ["#56656f", "#f3f1ec"], "After dark": ["#000000", "#efece4"], "Off the rail": ["#d9d5cc", "#000000"] };

/** The layout of the nine samples. A shop's own looks use own-lookbook.tsx, which fits any number of pictures. */
export function Lookbook({ looks }: { looks: L[] }) {
  const root = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const chapters = [...new Set(looks.map((l) => l.collection))];
  const [at, setAt] = useState(chapters[0]);
  useEffect(() => {
    const c = gsap.context(() => {
      const t = track.current;
      if (t && !calm() && innerWidth >= 768) gsap.to(t, { x: () => -(t.scrollWidth - innerWidth), ease: "none", scrollTrigger: { trigger: t.parentElement, start: "top top", end: () => `+=${t.scrollWidth - innerWidth}`, pin: true, scrub: 0.6, invalidateOnRefresh: true } });
      // the chapter is the last one whose top has passed the middle; reading the page keeps this right through the pinned part
      const mark = () => { const p = [...(root.current?.querySelectorAll<HTMLElement>("[data-ch]") ?? [])].filter((e) => e.getBoundingClientRect().top <= innerHeight * 0.55).pop(); if (p) setAt(p.dataset.ch!); };
      ScrollTrigger.create({ start: 0, end: "max", onUpdate: mark, onRefresh: mark });
    }, root);
    return () => c.revert();
  }, []); // eslint-disable-line
  const by = (c: string) => looks.filter((l) => l.collection === c), [bg, fg] = ROOM[at] ?? ROOM["Off the rail"];
  const [kolam, trio] = by("The kolam line"), [rain] = by("Monsoon"), dark = by("After dark"), rail = by("Off the rail");
  const cap = (l: L, big = false) => <div className="flex flex-wrap items-end justify-between gap-4"><div><h3 className={`title ${big ? "text-4xl md:text-6xl" : "text-3xl"}`}>{l.title}</h3><p className="mt-2">{l.line}</p></div><ShopTheLook spots={l.spots} className="link py-2 font-medium" /></div>;
  return (
    <div ref={root} className="transition-colors duration-1000" style={{ backgroundColor: bg, color: fg }}>
      <nav aria-label="Chapters" className="no-bar fixed inset-x-0 bottom-0 z-30 flex justify-start gap-1 overflow-x-auto p-3 md:inset-x-auto md:bottom-auto md:right-0 md:top-1/2 md:-translate-y-1/2 md:flex-col md:items-end md:p-0">{chapters.map((c) => <button key={c} type="button" aria-current={at === c ? "true" : undefined} onClick={() => { const e = document.querySelector<HTMLElement>(`[data-ch="${c}"]`); if (e) scrollTo(e); }} className="min-h-11 shrink-0 bg-paper/90 px-4 font-medium text-ink aria-[current]:bg-ink aria-[current]:text-chalk">{c}</button>)}</nav>

      <section data-ch="The kolam line">
        <Look src={kolam.src} w={kolam.w} h={kolam.h} alt={kolam.alt} spots={kolam.spots} priority className="h-svh text-chalk">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/50" />
          <div className="wrap pointer-events-none absolute inset-x-0 top-[13svh]"><h1 className="display pulled text-[15.5vw] md:text-[13vw]">Lookbook</h1></div>
          <div className="wrap absolute inset-x-0 bottom-20 z-[5] md:bottom-24"><p className="title text-3xl md:text-5xl">{kolam.title}</p><p className="mt-2">{kolam.line}</p></div>
        </Look>
        <div className="wrap grid gap-10 py-24 md:grid-cols-12 md:py-40"><Reveal side="left" className="aspect-[4/5] md:col-span-6"><Look src={trio.src} w={trio.w} h={trio.h} alt={trio.alt} spots={trio.spots} className="h-full w-full" sizes="(min-width:768px) 50vw, 100vw" /></Reveal><div className="self-end md:col-span-5 md:col-start-8">{cap(trio, true)}<p className="mt-10 max-w-[46ch]">The kolam arrived before the shirts did. One line, drawn in rice flour at the doorstep, gone by evening. We wanted one that would survive the wash.</p></div></div>
      </section>

      <section data-ch="Monsoon" className="wrap pb-24 md:pb-40">
        <Stretch className="text-[17vw] md:text-[16vw]">Monsoon</Stretch>
        <div className="mt-6 grid gap-8 md:grid-cols-12"><p className="max-w-[34ch] self-end md:col-span-3">Slate cotton, a print made of rain, and a pocket that stays dry. For the first evening the windows can stay open.</p><Reveal side="right" className="aspect-[4/5] md:col-span-7 md:col-start-6"><Look src={rain.src} w={rain.w} h={rain.h} alt={rain.alt} spots={rain.spots} className="h-full w-full" sizes="(min-width:768px) 58vw, 100vw" /></Reveal><div className="md:col-span-7 md:col-start-6">{cap(rain)}</div></div>
      </section>

      <section data-ch="After dark" className="overflow-hidden md:h-svh">
        <div ref={track} className="flex flex-col gap-14 py-20 md:h-svh md:w-max md:flex-row md:items-center md:gap-[5vw] md:px-[3.25rem] md:py-0">
          <h2 className="display wrap text-[17vw] md:px-0 md:text-[15vw] md:leading-[.85]">After<br />dark</h2>
          {dark.map((l, i) => <figure key={l.id} className={`wrap md:px-0 ${i % 2 ? "md:self-end md:pb-[9svh]" : ""}`}><Look src={l.src} w={l.w} h={l.h} alt={l.alt} spots={l.spots} className={i ? "aspect-square md:h-[56svh]" : "aspect-[4/5] md:h-[68svh]"} sizes="(min-width:768px) 62svh, 100vw" /><figcaption className="mt-4">{cap(l)}</figcaption></figure>)}
          <p className="wrap title max-w-[16ch] text-3xl md:px-0 md:text-5xl">The city is better after ten. Dress for the walk home.</p>
        </div>
      </section>

      <section data-ch="Off the rail" className="pb-32 pt-24 md:pt-40">
        <div className="wrap grid gap-x-6 gap-y-20 md:grid-cols-12">
          <figure className="md:col-span-7 md:col-start-6"><Reveal side="bottom" className="aspect-[4/5]"><Look src={rail[0].src} w={rail[0].w} h={rail[0].h} alt={rail[0].alt} spots={rail[0].spots} className="h-full w-full" sizes="(min-width:768px) 58vw, 100vw" /></Reveal><figcaption className="mt-4">{cap(rail[0])}</figcaption></figure>
          <figure className="md:col-span-5 md:-mt-[34vw]"><Reveal side="left" className="aspect-[4/5]"><Look src={rail[1].src} w={rail[1].w} h={rail[1].h} alt={rail[1].alt} spots={rail[1].spots} className="h-full w-full" sizes="(min-width:768px) 42vw, 100vw" /></Reveal><figcaption className="mt-4">{cap(rail[1])}</figcaption></figure>
        </div>
        <Reveal className="mt-24 h-[70svh] md:h-svh" drift={5}><Look src={rail[2].src} w={rail[2].w} h={rail[2].h} alt={rail[2].alt} spots={rail[2].spots} className="h-full w-full" position="38% 50%" /></Reveal>
        <div className="wrap mt-5">{cap(rail[2], true)}</div>
      </section>
    </div>
  );
}
