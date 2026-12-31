"use client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { type ElementType, type ReactNode, useEffect, useRef } from "react";
import { useShop } from "@/lib/store";

gsap.registerPlugin(ScrollTrigger);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let lenis: Lenis | null = null;
export const scrollTo = (y: number | HTMLElement) => (lenis ? lenis.scrollTo(y, { duration: 1.2 }) : typeof y === "number" ? window.scrollTo(0, y) : y.scrollIntoView());

export function SmoothScroll() {
  const panel = useShop((s) => s.panel), path = usePathname();
  useEffect(() => {
    if (calm() || matchMedia("(pointer: coarse)").matches) return; // phones already scroll smoothly
    lenis = new Lenis({ lerp: 0.11, anchors: true });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis?.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(tick); lenis?.destroy(); lenis = null; };
  }, []);
  useEffect(() => { if (panel) lenis?.stop(); else lenis?.start(); document.documentElement.style.overflow = panel && matchMedia("(pointer: coarse)").matches ? "clip" : ""; }, [panel]);
  useEffect(() => { lenis?.resize(); const t = setTimeout(() => ScrollTrigger.refresh(), 400); return () => clearTimeout(t); }, [path]);
  return null;
}
/** Headline that stretches from condensed to wide as it crosses the screen, like jersey being pulled. */
export function Stretch({ as: As = "h2", children, className = "", from = 62, to = 125 }: { as?: ElementType; children: ReactNode; className?: string; from?: number; to?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) return;
    const o = { w: from };
    const put = () => el.style.setProperty("--w", o.w.toFixed(1) + "%");
    const c = gsap.context(() => { put(); gsap.to(o, { w: to, ease: "none", onUpdate: put, scrollTrigger: { trigger: el, start: "top 98%", end: "top 45%", scrub: 0.4 } }); });
    return () => { c.revert(); el.style.removeProperty("--w"); };
  }, [from, to]);
  return <As ref={ref} className={`stretch ${className}`}>{children}</As>;
}
/** Picture opens like a curtain, then drifts slightly against the scroll. */
export function Reveal({ children, className = "", drift = 6, side = "bottom" }: { children: ReactNode; className?: string; drift?: number; side?: "bottom" | "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current, inner = el?.firstElementChild;
    if (!el || !inner || calm()) return;
    const shut = { bottom: "inset(100% 0 0 0)", left: "inset(0 100% 0 0)", right: "inset(0 0 0 100%)" }[side];
    const c = gsap.context(() => {
      gsap.fromTo(el, { clipPath: shut }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.15, ease: "power3.out", ...(el.getBoundingClientRect().top > innerHeight * 0.88 && { scrollTrigger: { trigger: el, start: "clamp(top 88%)", once: true } }) }); // already on screen: open straight away
      gsap.fromTo(inner, { yPercent: -drift, scale: 1 + drift / 50 }, { yPercent: drift, scale: 1 + drift / 50, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
    });
    return () => c.revert();
  }, [drift, side]);
  return <div ref={ref} className={`overflow-hidden ${className}`}><div className="relative h-full w-full">{children}</div></div>;
}
/** Pulls a button a few pixels towards the cursor. Mouse only. */
export function Magnetic({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span ref={ref} className={`inline-block transition-transform duration-500 ease-cloth ${className}`}
      onPointerMove={(e) => { if (e.pointerType !== "mouse" || calm() || !ref.current) return; const r = ref.current.getBoundingClientRect(); ref.current.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.16}px, ${(e.clientY - r.top - r.height / 2) * 0.26}px)`; }}
      onPointerLeave={() => { if (ref.current) ref.current.style.transform = ""; }}>
      {children}
    </span>
  );
}
export { gsap, ScrollTrigger, calm };
