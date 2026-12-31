"use client";
import { useEffect, useRef, useState } from "react";
import { KOLAM } from "../brand/kolam";
import { calm, gsap } from "../ui/motion";

const PARTS = [
  ["Philosophy", "A garment is a place to put a story. Yours, mostly. We draw the first line and leave room for the rest."],
  ["How we design", "Every print starts as one continuous mark and is finished in a single ink. If it needs a second colour, the drawing isn't done yet."],
  ["Quality and comfort", "Heavy combed cotton, a collar that keeps its shape, and seams placed where your shoulders actually move."],
  ["Streetwear, from here", "Kolams drawn at doorsteps before sunrise. Rain that stops a city. The street outside gave us better graphics than any mood board."],
  ["Who we are", "A needle, a thread and a den to work in. It is all in the mark."],
];
/** One closed line around sixty-one dots, drawn by your scroll. */
export function Story() {
  const box = useRef<HTMLElement>(null), line = useRef<SVGPathElement>(null), tip = useRef<SVGCircleElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const p = line.current, el = box.current;
    if (!p || !el || calm()) return;
    const len = p.getTotalLength(), o = { t: 0 };
    p.style.strokeDasharray = String(len);
    const put = () => { p.style.strokeDashoffset = String(len * (1 - o.t)); const q = p.getPointAtLength(len * o.t); tip.current?.setAttribute("cx", String(q.x)); tip.current?.setAttribute("cy", String(q.y)); setAt(Math.min(PARTS.length - 1, Math.floor(o.t * PARTS.length * 0.999))); };
    const c = gsap.context(() => { put(); gsap.to(o, { t: 1, ease: "none", onUpdate: put, scrollTrigger: { trigger: el, start: "top 30%", end: "bottom bottom", scrub: 0.5 } }); });
    return () => c.revert();
  }, []);
  return (
    <section ref={box} className="on-dark relative bg-black text-chalk" aria-label="Our story">
      <div className="wrap grid md:grid-cols-2">
        <div className="sticky top-0 z-10 flex h-[46svh] items-center justify-center bg-black md:h-svh md:justify-start">
          <svg viewBox={`-.6 -.6 ${KOLAM.size + 0.2} ${KOLAM.size + 0.2}`} className="h-[38svh] md:h-[min(78svh,44vw)]" aria-hidden="true">
            <g fill="currentColor">{KOLAM.dots.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r=".06" />)}</g>
            <path ref={line} d={KOLAM.d} fill="none" stroke="currentColor" strokeWidth=".075" strokeLinejoin="round" />
            <circle ref={tip} r=".12" cx="-9" fill="currentColor" className="motion-reduce:hidden" />
          </svg>
        </div>
        <div className="pb-[12svh] md:py-[24svh]">
          {PARTS.map(([t, b], i) => (
            <div key={t} className={`flex min-h-[44svh] flex-col justify-center transition-opacity duration-500 motion-reduce:min-h-0 motion-reduce:py-8 motion-reduce:opacity-100 md:min-h-[52svh] ${i === at ? "" : "opacity-40"}`}>
              <h3 className="title text-4xl md:text-6xl">{t}</h3><p className="mt-5 max-w-[42ch] text-lg text-chalk/90 md:text-xl">{b}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
