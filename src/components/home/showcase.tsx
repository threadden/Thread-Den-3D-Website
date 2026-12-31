"use client";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { rupees } from "@/lib/config";
import type { ShowItem } from "@/lib/showcase";
import { Monogram } from "../brand/logo";
import { Pic } from "../brand/pic";
import { Reveal, Stretch } from "../ui/motion";

const Viewer = dynamic(() => import("../product/viewer").then((m) => m.Viewer), { ssr: false });

/**
 * One product at a time, five seconds each. The thread under the picture is the clock itself: when it is pulled through, the next piece comes in,
 * so what people see and what happens can't drift apart. It waits for a mouse, a finger, keyboard focus, a hidden tab, and a picture that is still loading.
 */
export function Showcase({ title, line, action, more, items, cell = "", shape, side, wide }: { title: string; line: string; action: string; more: { href: string; text: string }; items: ShowItem[]; cell?: string; shape: string; side?: "left" | "right"; /** Picture left, words right, name across the whole width. */ wide?: boolean }) {
  const [at, setAt] = useState(0), [was, setWas] = useState<number | null>(null), [dir, setDir] = useState(1), [seen, setSeen] = useState<number[]>([0]);
  const [hover, setHover] = useState(false), [focus, setFocus] = useState(false), [touch, setTouch] = useState(false), [stopped, setStopped] = useState(false);
  const [near, setNear] = useState(false), [view, setView] = useState(false), [awake, setAwake] = useState(true), [calm, setCalm] = useState(true); // calm until we know better
  const root = useRef<HTMLElement>(null), ready = useRef(new Set<number>()), want = useRef<{ to: number; d: number; asked: boolean } | null>(null), late = useRef<ReturnType<typeof setTimeout>>(undefined), start = useRef<{ x: number; y: number } | null>(null), moved = useRef(false), shown = useRef(0);
  const n = items.length, many = n > 1, cur = Math.min(at, n - 1), next = (cur + 1) % n;
  const held = hover || focus || touch || stopped || !view || !awake;

  const fetchToo = useCallback((...x: number[]) => setSeen((s) => { const add = x.filter((i) => !s.includes(i)); return add.length ? [...s, ...new Set(add)] : s; }), []);
  const show = useCallback((to: number, d: number) => {
    want.current = null; clearTimeout(late.current); fetchToo(to);
    if (to !== shown.current) { setWas(shown.current); setDir(d); setAt((shown.current = to)); }
  }, [fetchToo]);
  /** The piece on screen stays until the next picture has arrived, so there is never an empty frame. A press waits a second at most. */
  const go = useCallback((to: number, d: number, asked = true) => {
    clearTimeout(late.current);
    if (ready.current.has(to)) return show(to, d);
    want.current = { to, d, asked }; fetchToo(to);
    late.current = setTimeout(() => show(to, d), asked ? 1000 : 8000);
  }, [show, fetchToo]);
  const step = (d: 1 | -1) => go(((want.current?.to ?? cur) + d + n) % n, d);
  const settled = (i: number) => { ready.current.add(i); const w = want.current; if (w?.to === i && (w.asked || !held)) show(i, w.d); };
  useEffect(() => () => clearTimeout(late.current), []);

  useEffect(() => {
    const el = root.current!, m = matchMedia("(prefers-reduced-motion: reduce)"), still = () => setCalm(m.matches), tab = () => setAwake(!document.hidden);
    const a = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); a.disconnect(); } }, { rootMargin: "500px" }), b = new IntersectionObserver(([e]) => setView(e.isIntersecting), { threshold: 0.3 });
    still(); tab(); a.observe(el); b.observe(el); m.addEventListener("change", still); document.addEventListener("visibilitychange", tab);
    return () => { a.disconnect(); b.disconnect(); m.removeEventListener("change", still); document.removeEventListener("visibilitychange", tab); };
  }, []);
  // only the next picture is fetched ahead, and the previous one once somebody reaches for it
  useEffect(() => { if (near) fetchToo(cur, next); }, [near, cur, next, fetchToo]);
  useEffect(() => { if (near && (hover || focus || touch)) fetchToo((cur - 1 + n) % n); }, [near, hover, focus, touch, cur, n, fetchToo]);
  // a change that was due while somebody was looking happens once they leave
  useEffect(() => { const w = want.current; if (!w || w.asked) return; if (held) clearTimeout(late.current); else go(w.to, w.d, false); }, [held, go]);

  const up = (x: number, y: number) => {
    const s = start.current; start.current = null; setTouch(false);
    if (!s || !many) return;
    const dx = x - s.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(y - s.y) * 1.3) { moved.current = true; step(dx < 0 ? 1 : -1); }
  };
  const state = (i: number) => (i === cur ? (was === null ? "" : "show-in") : i === was ? "show-out" : "invisible opacity-0");
  const p = items[cur], icon = "grid size-11 place-items-center border border-current transition-colors hover:bg-ink hover:text-chalk [.on-dark_&]:hover:border-chalk [.on-dark_&]:hover:bg-chalk [.on-dark_&]:hover:text-ink", soft = "text-smoke [.on-dark_&]:text-chalk/70";
  return (
    <section ref={root} role="group" aria-roledescription={many ? "carousel" : undefined} aria-label={title} className={`min-w-0 ${cell}`} data-held={held || undefined}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(true); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(false); }}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) setFocus(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false); }}>
      <Stretch className={wide ? "text-[12.4vw]" : "text-[11.5vw] md:text-[min(4.6vw,5rem)]"}>{title}</Stretch>
      <p className={`mb-5 flex flex-wrap justify-between gap-x-4 ${wide ? "mt-3 md:mb-8 md:text-lg" : "mt-2"}`}><span>{line}</span><Link href={more.href} className="link shrink-0">{more.text}</Link></p>

      <div className={wide ? "md:grid md:grid-cols-12 md:gap-x-6" : ""}>
      <Reveal side={side} drift={0} className={`${shape} ${wide ? "md:col-span-7" : ""}`}>
        <div className="absolute inset-0 touch-pan-y select-none overflow-hidden transition-colors duration-[900ms]" style={{ background: `color-mix(in srgb, ${p.hex} 13%, #e6e2da)` }}
          onPointerDown={(e) => { moved.current = false; if (e.pointerType === "mouse" && e.button) return; start.current = { x: e.clientX, y: e.clientY }; if (e.pointerType !== "mouse") setTouch(true); }}
          onPointerUp={(e) => up(e.clientX, e.clientY)} onPointerCancel={() => { start.current = null; setTouch(false); }}
          onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }} onDragStart={(e) => e.preventDefault()}>
          {items.map((x, i) => (seen.includes(i) || i === cur) && (
            <div key={x.id} aria-hidden={i !== cur} inert={i !== cur} className={`absolute inset-0 ${state(i)}`} style={{ "--d": dir } as CSSProperties}>
              {x.spec ? (i === cur && view ? <Viewer auto only3D spec={x.spec} ai={x.ai} name={x.name} front={null} back={null} /> : null) : (
                <Link href={x.href} aria-label={`${action}: ${x.name}`} draggable={false} className="absolute inset-0 block">
                  {/* a photograph keeps its full frame; the wall in its corner carries on to the edges */}
                  {x.photo && x.image && <Image src={x.image} alt="" fill sizes="64px" draggable={false} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="origin-top-left scale-[9] object-cover object-left-top blur-[3px]" />}
                  <span className={`absolute block ${x.photo ? "inset-0" : "inset-x-[5%] bottom-[3%] top-[6%]"} ${many && !calm && i === cur ? "show-zoom" : ""}`}>
                    {x.image ? <Pic src={x.image} alt={x.alt} fill draggable={false} loading={near ? "eager" : "lazy"} sizes="(min-width:768px) 44vw, 92vw" className="object-contain" onSettled={() => settled(i)} /> : <Blank done={() => settled(i)} />}
                  </span>
                </Link>
              )}
              {x.spec && <Blank done={() => settled(i)} hidden />}
            </div>
          ))}
          <p className="pointer-events-none absolute left-3 top-3 z-10 flex gap-1 text-sm font-medium leading-none md:left-4 md:top-4"><span key={p.id} className="show-text bg-ink px-2.5 py-1.5 text-chalk">{p.note}</span>{p.out && <span className="bg-paper px-2.5 py-1.5 text-ink">Sold out</span>}</p>
        </div>
      </Reveal>

      <div className={wide ? "md:col-span-5 md:flex md:flex-col-reverse md:justify-between md:pl-[3vw]" : ""}>
      {many && (
        <div className="mt-3 flex items-center gap-4">
          <div className="flex min-w-0 flex-1 gap-1.5">{items.map((x, i) => (
            <button key={x.id} type="button" aria-label={`Show ${x.name}, ${i + 1} of ${n}`} aria-current={i === cur ? "true" : undefined} onPointerEnter={() => fetchToo(i)} onFocus={() => fetchToo(i)} onClick={() => go(i, i > cur ? 1 : -1)} className="group flex h-11 min-w-0 flex-1 items-center">
              <span className="relative block h-[2px] w-full overflow-hidden bg-current/35 transition-colors group-hover:bg-current/60">{i === cur && (calm ? <i className="absolute inset-0 bg-current" /> : <i key={at} className="show-clock absolute inset-0 bg-current" onAnimationEnd={() => go(next, 1, false)} />)}</span>
            </button>))}</div>
          <div className="flex shrink-0">
            {!calm && <button type="button" className={`${icon} border-r-0`} aria-label={stopped ? "Start changing by itself" : "Stop changing by itself"} onClick={() => setStopped(!stopped)}>{stopped ? <Play size={16} strokeWidth={1.6} /> : <Pause size={16} strokeWidth={1.6} />}</button>}
            <button type="button" className={`${icon} border-r-0`} aria-label={`Previous in ${title.toLowerCase()}`} onClick={() => step(-1)}><ArrowLeft size={18} strokeWidth={1.6} /></button>
            <button type="button" className={icon} aria-label={`Next in ${title.toLowerCase()}`} onClick={() => step(1)}><ArrowRight size={18} strokeWidth={1.6} /></button>
          </div>
        </div>
      )}

      {/* all descriptions share one cell, so the page below never moves when they change */}
      <div className="mt-3 grid" aria-live={held || calm ? "polite" : "off"}>
        {items.map((x, i) => (
          <div key={x.id} aria-hidden={i !== cur} inert={i !== cur} className={`flex flex-col [grid-area:1/1] ${i === cur ? "" : "invisible"}`}>
            <div key={i === cur ? `on${at}` : "off"} className={i === cur && was !== null ? "show-words" : ""}>
              <h3 className={`title text-2xl ${wide ? "md:text-[min(3.6vw,3.6rem)]" : "md:text-3xl"}`}><Link href={x.href}>{x.name}</Link></h3>
              <p className="mt-1.5 text-lg font-medium">{rupees(x.price)}{x.compareAt && <s className={`ml-2 font-normal ${soft}`}>{rupees(x.compareAt)}</s>}{x.facts && <span className={`ml-3 text-base font-normal ${soft}`}>{x.facts}</span>}</p>
              {x.story && <p className="mt-1.5 line-clamp-2 max-w-[46ch]">{x.story}</p>}
            </div>
            <Link href={x.href} className="btn mt-auto self-start" style={{ marginTop: "1.25rem" }}>{action}</Link>
          </div>
        ))}
      </div>
      </div>
      </div>
    </section>
  );
}
/** No picture: the mark holds the place, and the slide still counts as ready. */
function Blank({ done, hidden }: { done: () => void; hidden?: boolean }) {
  useEffect(done, []); // eslint-disable-line
  return hidden ? null : <span className="absolute inset-0 grid place-items-center"><Monogram className="w-20 opacity-25" /></span>;
}
