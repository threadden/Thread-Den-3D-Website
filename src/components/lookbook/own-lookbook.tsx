"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ShownLook } from "@/lib/looks";
import { Look, ShopTheLook } from "../product/look";
import { gsap, Reveal, scrollTo, ScrollTrigger, Stretch } from "../ui/motion";

const ROOMS: [string, string][] = [["#000000", "#efece4"], ["#d9d5cc", "#000000"], ["#4a443d", "#efece4"], ["#56656f", "#f3f1ec"]]; // the room changes with the chapter
const wide = (l: ShownLook) => l.w > l.h * 1.1;

/**
 * Lays out any number of pictures. Each keeps its own proportions, so no garment is cut off and every plus stays on its piece.
 * Wide pictures take the full width; upright ones hang in pairs of different sizes, and the pairs swap sides.
 */
export function OwnLookbook({ looks }: { looks: ShownLook[] }) {
  const root = useRef<HTMLDivElement>(null), [first, ...rest] = looks;
  const names = [...new Set(looks.map((l) => l.collection))], [at, setAt] = useState(0), tabs = names.filter(Boolean);
  useEffect(() => {
    const c = gsap.context(() => {
      const mark = () => { const p = [...(root.current?.querySelectorAll<HTMLElement>("[data-ch]") ?? [])].filter((e) => e.getBoundingClientRect().top <= innerHeight * 0.55).pop(); if (p) setAt(Number(p.dataset.ch)); };
      ScrollTrigger.create({ start: 0, end: "max", onUpdate: mark, onRefresh: mark });
    }, root);
    return () => c.revert();
  }, []);
  const [bg, fg] = ROOMS[at % ROOMS.length], land = wide(first);
  const cap = (l: ShownLook, big = false) => <figcaption className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2"><div>{l.title && <h3 className={`title ${big ? "text-3xl md:text-5xl" : "text-2xl md:text-3xl"}`}>{l.title}</h3>}{l.line && <p className="mt-2 max-w-[52ch]">{l.line}</p>}</div>{l.spots.length > 0 && <ShopTheLook spots={l.spots} className="link shrink-0 py-2 font-medium" />}</figcaption>;
  const frame = (l: ShownLook, side: "left" | "right" | "bottom", sizes: string) => <div style={{ aspectRatio: `${l.w} / ${l.h}` }}><Reveal side={side} drift={0} className="h-full"><Look src={l.src} w={l.w} h={l.h} alt={l.alt} spots={l.spots} className="h-full w-full" sizes={sizes} /></Reveal></div>;
  const chapter = (name: string) => {
    const out: ReactNode[] = [], list = rest.filter((l) => l.collection === name); let turn = 0;
    for (let i = 0; i < list.length; i++) {
      const l = list[i], next = list[i + 1];
      if (wide(l)) { out.push(<figure key={l.id} className="md:col-span-12">{frame(l, "bottom", "100vw")}{cap(l, true)}</figure>); continue; }
      const flip = turn++ % 2 === 1;
      if (next && !wide(next)) {
        out.push(<figure key={l.id} className={flip ? "self-end md:col-span-4" : "md:col-span-7"}>{frame(l, "left", flip ? "(min-width:768px) 33vw, 100vw" : "(min-width:768px) 58vw, 100vw")}{cap(l)}</figure>,
          <figure key={next.id} className={flip ? "md:col-span-7 md:col-start-6" : "self-end md:col-span-4 md:col-start-9"}>{frame(next, "right", flip ? "(min-width:768px) 58vw, 100vw" : "(min-width:768px) 33vw, 100vw")}{cap(next)}</figure>);
        i++;
      } else out.push(<figure key={l.id} className={flip ? "md:col-span-6" : "md:col-span-6 md:col-start-7"}>{frame(l, flip ? "left" : "right", "(min-width:768px) 50vw, 100vw")}{cap(l)}</figure>);
    }
    return out;
  };
  return (
    <div ref={root} className="transition-colors duration-1000" style={{ backgroundColor: bg, color: fg }}>
      {tabs.length > 1 && <nav aria-label="Chapters" className="no-bar fixed inset-x-0 bottom-0 z-30 flex justify-start gap-1 overflow-x-auto p-3 md:inset-x-auto md:bottom-auto md:right-0 md:top-1/2 md:-translate-y-1/2 md:flex-col md:items-end md:p-0">{names.map((c, i) => c && <button key={c} type="button" aria-current={at === i ? "true" : undefined} onClick={() => { const e = root.current?.querySelector<HTMLElement>(`[data-ch="${i}"]`); if (e) scrollTo(e); }} className="min-h-11 shrink-0 bg-paper/90 px-4 font-medium text-ink aria-[current]:bg-ink aria-[current]:text-chalk">{c}</button>)}</nav>}
      {names.map((name, i) => (
        <section key={name || "start"} data-ch={i} className="pb-24 md:pb-36">
          {i === 0 && (land ? (
            <figure className="relative">
              <h1 className="display wrap pb-6 pt-28 text-[15.5vw] md:pointer-events-none md:absolute md:inset-x-0 md:top-[13svh] md:z-[5] md:p-0 md:px-[3.25rem] md:text-[13vw]">Lookbook</h1>
              <div className="md:!aspect-auto md:h-svh" style={{ aspectRatio: `${first.w} / ${first.h}` }}><Look src={first.src} w={first.w} h={first.h} alt={first.alt} spots={first.spots} priority className="h-full w-full"><div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-b from-black/45 via-transparent to-transparent md:block" /></Look></div>
              <div className="wrap">{cap(first, true)}</div>
            </figure>
          ) : (
            <figure className="wrap grid items-end gap-x-6 pt-28 md:min-h-svh md:grid-cols-12 md:pb-10 md:pt-28">
              <div className="md:order-2 md:col-span-5 md:col-start-8"><h1 className="display mb-6 text-[15.5vw] md:hidden">Lookbook</h1><div className="mx-auto max-w-full md:max-h-[84svh]" style={{ aspectRatio: `${first.w} / ${first.h}` }}><Look src={first.src} w={first.w} h={first.h} alt={first.alt} spots={first.spots} priority className="h-full w-full" sizes="(min-width:768px) 42vw, 100vw" /></div></div>
              <div className="md:order-1 md:col-span-7"><p aria-hidden="true" className="display hidden text-[8.6vw] md:block">Lookbook</p>{cap(first, true)}</div>
            </figure>
          ))}
          {i > 0 && name && <Stretch className="wrap mb-10 pt-6 text-[14vw] md:mb-14 md:text-[10vw]">{name}</Stretch>}
          <div className={`wrap grid gap-x-6 gap-y-16 md:grid-cols-12 md:gap-y-28 ${i === 0 && rest.some((l) => l.collection === name) ? "pt-20 md:pt-36" : ""}`}>{chapter(name)}</div>
        </section>
      ))}
    </div>
  );
}
