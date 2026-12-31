"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { rupees } from "@/lib/config";
import type { GarmentSpec } from "../three/garment";
import { calm, useLive, useScene, useTier } from "../three/live";
import { Safe3D } from "../three/safe";
import { fetchAhead, filesFor } from "../three/bytes";
import { Loader, useArrived } from "../brand/loader";
import { Pic } from "../brand/pic";
import { Magnetic, scrollTo } from "../ui/motion";
import { SwingTags } from "../product/swing-tags";
import type { RailItem, RailState } from "./rail-scene";

const OPEN_AT = 0.3; // same split as rail-scene, repeated so the 3D code stays out of the first download

const loadRail = () => import("./rail-scene");
export type StageItem = RailItem & { image: string | null };

export function Stage({ items, hero, heroImage, heroAlt }: { items: StageItem[]; hero: GarmentSpec | null; heroImage: string; heroAlt: string }) {
  const [tier, setTier, forced] = useTier();
  const box = useRef<HTMLElement>(null), pin = useRef<HTMLDivElement>(null);
  const state = useRef<RailState>({ progress: 0, drag: 0, velocity: 0, dragging: false, hover: -1, pointer: [0, 0], spin: 0, spinVel: 0, cover: 0, caption: null });
  const left = useRef<HTMLSpanElement>(null), right = useRef<HTMLSpanElement>(null), veil = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"hero" | "move" | "rail">("hero");
  const [hopeless, setHopeless] = useState(false), [begin, setBegin] = useState(false), [stock, setStock] = useState(false), [visible, setVisible] = useState(true), [covered, setCovered] = useState(false), [still, setStill] = useState(false);
  const [active, setActive] = useState(0), [focus, setFocus] = useState<number | null>(null), [color, setColor] = useState(0), [back, setBack] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wants = !!hero && (tier === "lite" || tier === "full"), rich = tier === "full";
  const live = useLive(wants && begin, "homepage rail"), Rail = useScene(loadRail, wants && begin, live), ready = live.status === "ready";
  const flat = !hero || tier === "off" || hopeless || live.status === "failed";
  const got = useArrived(hero ? filesFor(hero, "worn", !rich).all : [], wants && begin && !ready);

  // computers start at once; phones finish the page first, and leave the rest of the rail until someone heads for it
  useEffect(() => {
    if (!wants || !hero || begin) return;
    const go = () => { fetchAhead(hero, "worn", !rich); setBegin(true); };
    if (rich || scrollY > 10) return go();
    let t: ReturnType<typeof setTimeout>;
    const soon = () => { t = setTimeout(go, 350); };
    if (document.readyState === "complete") soon(); else addEventListener("load", soon, { once: true });
    addEventListener("scroll", go, { once: true, passive: true });
    return () => { clearTimeout(t); removeEventListener("load", soon); removeEventListener("scroll", go); };
  }, [wants, rich, begin, hero]);
  useEffect(() => {
    if (!ready || stock) return;
    const go = () => { items.forEach((i) => !i.flat && fetchAhead(i.spec, "hanger", true, "low")); setStock(true); };
    if (rich || phase !== "hero") { const t = setTimeout(go, phase === "hero" ? 700 : 0); return () => clearTimeout(t); }
  }, [ready, stock, rich, phase, items]);
  // if photos take over halfway down, stay where the pieces are
  useEffect(() => { if (flat && state.current.progress > 0.02) document.getElementById("rail-photos")?.scrollIntoView(); }, [flat]);

  useEffect(() => setStill(calm()), []);
  useEffect(() => {
    let parted = -1;
    const f = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const run = Math.max(1, r.height - innerHeight * 2); // the last screen is the next section sliding over
      const p = still ? 1 : Math.min(1, Math.max(0, -r.top / run));
      state.current.progress = p;
      setPhase(p > OPEN_AT * 0.86 ? "rail" : p > 0.035 ? "move" : "hero");
      if (still || flat) return;
      // headline parts like a curtain, tightening as it goes
      const o = Math.min(1, p / (OPEN_AT * 0.8));
      if (o !== parted) { parted = o; const w = `${(125 - 58 * o).toFixed(1)}%`;
      if (left.current) { left.current.style.transform = `translate3d(${(-o * o * 78).toFixed(2)}vw,0,0)`; left.current.style.fontStretch = o ? w : ""; }
      if (right.current) { right.current.style.transform = `translate3d(${(o * o * 78).toFixed(2)}vw,0,0)`; right.current.style.fontStretch = o ? w : ""; } }
      const cover = Math.min(1, Math.max(0, (-r.top - run) / innerHeight));
      if (veil.current) veil.current.style.opacity = String(cover * 0.5);
      state.current.cover = cover;
      setCovered(cover > 0.995);
    };
    f(); addEventListener("scroll", f, { passive: true }); addEventListener("resize", f);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    if (box.current) io.observe(box.current);
    return () => { removeEventListener("scroll", f); removeEventListener("resize", f); io.disconnect(); };
  }, [still, tier, flat]);

  // drag, swipe and flick
  useEffect(() => {
    const el = pin.current;
    if (!el || flat) return;
    let id = -1, x = 0, t = 0;
    const s = state.current;
    const down = (e: PointerEvent) => { if ((!still && s.progress < OPEN_AT * 0.86) || (e.target as HTMLElement).closest("a,button")) return; id = e.pointerId; x = e.clientX; t = e.timeStamp; s.dragging = true; s.velocity = s.spinVel = 0; };
    const move = (e: PointerEvent) => {
      s.pointer = [(e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)];
      if (e.pointerId !== id) return;
      const k = el.clientWidth < 768 ? 0.0026 : 0.0018, d = -(e.clientX - x) * k, dt = Math.max(8, e.timeStamp - t) / 1000;
      if (focus !== null) { const y = ((e.clientX - x) / el.clientWidth) * 6.5; s.spin += y; s.spinVel = s.spinVel * 0.5 + (y / dt) * 0.5; x = e.clientX; t = e.timeStamp; return; } // a piece in hand turns
      s.drag += d; s.velocity = s.velocity * 0.6 + (d / dt) * 0.4; x = e.clientX; t = e.timeStamp;
    };
    const up = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; s.dragging = false; s.velocity = Math.max(-4, Math.min(4, s.velocity)); s.spinVel = Math.max(-9, Math.min(9, s.spinVel)); if (e.timeStamp - t > 90) s.velocity = s.spinVel = 0; } };
    el.addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
  }, [flat, focus, still]);

  const pick = useCallback((i: number) => { if (state.current.progress < OPEN_AT * 0.86) return; setColor(0); setBack(false); setFocus(i); }, []);
  const step = useCallback((d: number) => { setColor(0); setBack(false); setFocus((f) => (f === null ? f : (f + d + items.length) % items.length)); }, [items.length]);
  useEffect(() => {
    if (focus === null) return;
    closeRef.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setFocus(null); if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [focus === null, step]); // eslint-disable-line
  useEffect(() => { if (phase !== "rail") setFocus(null); }, [phase]);

  const giveUp = useCallback(() => setHopeless(true), []);
  const goTo = (i: number) => { const n = items.length, d = (((i - active + n / 2) % n) + n) % n - n / 2; state.current.drag += d * 0.205; state.current.velocity = 0; };
  const turn = (b: boolean) => { const s = state.current; s.spin = Math.round(s.spin / (Math.PI * 2)) * Math.PI * 2; s.spinVel = 0; setBack(b); };
  const toRail = () => { const b = box.current; if (b) scrollTo(b.offsetTop + (b.offsetHeight - innerHeight * 2) * 0.33); };
  const f = focus !== null ? items[focus] : null, a = items[active];
  const show = "transition-[opacity,transform] duration-700 ease-cloth", off = "pointer-events-none translate-y-4 opacity-0";
  const heroOn = phase === "hero" || flat;

  return (
    <section ref={box} aria-label="Collection on the rail" className="relative" style={{ height: flat ? undefined : still ? "200svh" : "600svh", marginBottom: flat || still ? undefined : "-100svh" }}>
      <div ref={pin} className={flat ? "" : still ? "" : "sticky top-0 h-svh select-none overflow-hidden bg-lit"}>
       <div className={flat || still ? "" : "absolute inset-0"}>
        {/* hero type sits on the wall, behind the cloth */}
        <div className={`relative h-svh overflow-hidden ${still || flat ? "" : "!absolute inset-0"}`}>
          <h1 aria-label="Wear your story">
            <span ref={left} aria-hidden="true" className="display pulled absolute left-[clamp(1rem,3.2vw,3.25rem)] top-[13svh] block text-[19.5vw] md:top-[17svh] md:text-[10.4vw]">Wear<br />your</span>
            <span ref={right} aria-hidden="true" className="display pulled absolute bottom-[5.6rem] right-[clamp(1rem,3.2vw,3.25rem)] block text-[19.5vw] md:bottom-[10svh] md:text-[10.4vw]" style={{ animationDelay: ".12s" }}>story</span>
          </h1>
          {/* photo first, then the live garment takes over */}
          {heroImage && <Image src={heroImage} alt={heroAlt} width={720} height={960} priority sizes="(min-width:768px) 62vh, 100vw" className={`pointer-events-none absolute left-1/2 top-1/2 h-auto w-[118vw] max-w-none -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ${hero ? "md:h-[98svh]" : "!w-[62vw] md:h-[62svh]"} md:!w-auto ${(ready || phase !== "hero") && !still && !flat ? "opacity-0" : ""}`} />}
          {wants && !flat && begin && !ready && phase === "hero" && <Loader size="sm" progress={got} className="page absolute bottom-24 left-1/2 z-10 -translate-x-1/2 [animation-delay:.9s] [animation-fill-mode:backwards] md:bottom-10" />}
          <div className={`wrap absolute inset-x-0 bottom-6 z-20 flex flex-col gap-4 md:bottom-10 md:max-w-[27rem] ${show} ${heroOn || still ? "" : off}`}>
            <p className="hidden max-w-[34ch] md:block">Oversized cotton, drawn on in-house, one line at a time.</p>
            <div className="flex gap-3">
              <Magnetic className="flex-1 md:flex-none"><Link href="/shop" className="btn w-full">Shop now</Link></Magnetic>
              <Magnetic className="flex-1 md:flex-none"><button type="button" className="btn btn-line w-full" onClick={flat ? () => document.getElementById("rail-photos")?.scrollIntoView({ behavior: "smooth" }) : toRail}>Explore the rail</button></Magnetic>
            </div>
          </div>
        </div>

        {flat ? <FlatRail can={!!hero} items={items} failed={live.status === "failed"} on3D={() => { setHopeless(false); if (live.status === "failed") live.retry(); if (!wants || hopeless) setTier("lite"); }} /> : (
          <div className={still ? "relative h-svh overflow-hidden" : "absolute inset-0"}>
            <div className="absolute inset-0 z-10" aria-hidden="true" style={{ cursor: phase === "rail" && focus === null ? "grab" : undefined }}>
              {Rail && hero && (
                <Safe3D key={live.run} onError={live.fail}>
                  <Rail items={items} hero={hero} state={state} focus={focus} color={color} back={back} still={still} rich={rich} stock={stock} visible={visible && !covered} onPick={pick} onActive={setActive} onReady={live.ready} onFail={live.fail} onLost={live.lost} onHopeless={forced ? undefined : giveUp} />
                </Safe3D>
              )}
              {!ready && phase !== "hero" && <Loader progress={got} className="absolute inset-0 justify-center" />}
            </div>
            {/* the caption follows the piece it names; the ticks are the hangers, seen from far away */}
            <div className={`wrap absolute inset-x-0 bottom-5 z-20 md:bottom-9 ${show} ${(phase === "rail" || still) && !f ? "" : off}`} inert={!((phase === "rail" || still) && !f)}>
              <div ref={(e) => { state.current.caption = e; }} className="mx-auto w-fit">
                <button type="button" className="block text-center" onClick={() => pick(active)}>
                  <span key={a.id} className="block overflow-hidden"><span className="title rise block whitespace-nowrap pb-1 text-2xl md:text-[2rem]">{a.name}</span></span>
                  <span className="block">{rupees(a.price)}<span className="md:hidden">, tap to take it down</span></span>
                </button>
              </div>
              <div className="mt-5 flex items-end justify-between gap-6 md:mt-6">
                <p className="hidden text-sm md:block">Drag along the rail. Click a piece to take it down.</p>
                <div className="flex flex-1 items-end justify-between md:flex-none md:justify-end" role="group" aria-label="Pieces on the rail">
                  {items.map((x, i) => <button key={x.id} type="button" aria-label={`Bring ${x.name} to the middle`} aria-current={i === active ? "true" : undefined} onClick={() => goTo(i)} className="group flex h-9 w-full items-end justify-center md:w-6"><span className="h-2.5 w-px bg-ink transition-[height,width] duration-300 ease-cloth group-hover:h-5 group-aria-[current]:h-7 group-aria-[current]:w-[3px]" /></button>)}
                </div>
              </div>
            </div>
            {/* one garment, taken down */}
            {f && (
              <div className="pointer-events-none absolute inset-0 z-20" role="group" aria-label={f.name}>
                <button ref={closeRef} type="button" className="pointer-events-auto absolute left-4 top-20 border-b border-ink py-1 font-medium md:left-auto md:right-[clamp(1rem,3.2vw,3.25rem)] md:top-24" onClick={() => setFocus(null)}>Put it back</button>
                {f.colors.some((x) => x.name) && <SwingTags key={f.id} colors={f.colors} value={color} onChange={setColor} className="pointer-events-auto absolute right-4 top-16 [--string:.4rem] md:[--string:3rem] md:left-[calc(50%+min(21vw,42svh))] md:right-auto md:top-0" />}
                <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-wall from-55% to-transparent px-4 pb-6 pt-14 text-center md:inset-x-auto md:bottom-10 md:left-[clamp(1rem,3.2vw,3.25rem)] md:w-[24vw] md:items-start md:bg-none md:p-0 md:text-left">
                  <div className="flex w-full items-center justify-between md:block"><button type="button" aria-label="Previous garment" onClick={() => step(-1)} className="grid size-12 place-items-center md:hidden"><ArrowLeft strokeWidth={1.5} /></button><h2 key={f.id} className="overflow-hidden"><span className="title rise block pb-1 text-3xl md:text-[2.9vw]">{f.name}</span></h2><button type="button" aria-label="Next garment" onClick={() => step(1)} className="grid size-12 place-items-center md:hidden"><ArrowRight strokeWidth={1.5} /></button></div>
                  <p>{rupees(f.price)}{f.compareAt && <s className="ml-2 text-smoke">{rupees(f.compareAt)}</s>}</p>
                  <p className="hidden max-w-[30ch] md:block">{f.story} {f.flat ? "Drag to turn the photo over." : "Drag to turn it."}</p>
                  <div className="flex items-center gap-3">
                    <div className="flex border border-ink" role="group" aria-label="Side">{["Front", "Back"].map((s, i) => <button key={s} type="button" aria-pressed={back === !!i} onClick={() => turn(!!i)} className="h-11 px-4 font-medium aria-pressed:bg-ink aria-pressed:text-chalk">{s}</button>)}</div>
                    <Link href={`/product/${f.slug}?${f.colors[color].name ? `color=${encodeURIComponent(f.colors[color].name)}&` : ""}${f.flat ? "" : "from=rail"}`} className="btn min-h-11">View product</Link>
                  </div>
                </div>
                <button type="button" aria-label="Previous garment" onClick={() => step(-1)} className="pointer-events-auto absolute left-2 top-[42%] hidden size-12 place-items-center md:grid md:left-[clamp(1rem,3.2vw,3.25rem)]"><ArrowLeft strokeWidth={1.5} /></button>
                <button type="button" aria-label="Next garment" onClick={() => step(1)} className="pointer-events-auto absolute right-2 top-[42%] hidden size-12 place-items-center md:grid md:right-[clamp(1rem,3.2vw,3.25rem)]"><ArrowRight strokeWidth={1.5} /></button>
              </div>
            )}
          </div>
        )}
       </div>
        {!flat && !still && <div ref={veil} aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 bg-black opacity-0" />}
      </div>
      {/* The 3D rail is a canvas, so the same pieces are listed here for screen readers and search engines */}
      {!flat && <ul className="sr-only">{items.map((i) => <li key={i.id}><a href={`/product/${i.slug}`} tabIndex={-1}>{i.name}, {rupees(i.price)}</a></li>)}</ul>}
    </section>
  );
}

/** Photos of the same rail for devices without 3D. Labelled as photos, not passed off as models. */
function FlatRail({ items, failed, on3D, can }: { can: boolean; items: StageItem[]; failed: boolean; on3D: () => void }) {
  return (
    <div id="rail-photos" className="py-14">
      <div className="wrap mb-6 flex flex-wrap items-end justify-between gap-4"><h2 className="title text-4xl">On the rail</h2>{can && <p className="text-sm text-smoke">{failed ? "Showing photos for now." : "Showing photos on this device."} <button type="button" className="link py-2 text-ink" onClick={on3D}>{failed ? "Try the 3D rail again" : "Try the 3D rail"}</button></p>}</div>
      <ul className="no-bar wrap flex snap-x snap-mandatory gap-3 overflow-x-auto">{items.map((i) => <li key={i.id} className="w-[68vw] shrink-0 snap-center sm:w-[36vw] md:w-[24vw]"><Link href={`/product/${i.slug}`} className="block"><span className="relative block aspect-[3/4]">{i.image && <Pic src={i.image} alt={i.name} fill sizes="(min-width:768px) 24vw, 68vw" className="object-contain" />}</span><span className="block font-semibold">{i.name}</span><span>{rupees(i.price)}</span></Link></li>)}</ul>
    </div>
  );
}
