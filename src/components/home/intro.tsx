"use client";
import { useEffect, useRef, useState } from "react";
import { Loader, useArrived } from "../brand/loader";
import { Wordmark } from "../brand/logo";
import { filesFor, type Pieces } from "../three/bytes";
import { useTier } from "../three/live";

const LEAST = 1100, MOST = 2600; // ms. The page behind is already usable, so this never holds anyone for longer.
/** Opening screen, once per visit. Lifts as soon as the hero garment is here. Any key, tap or scroll skips it. */
export function Intro({ hero }: { hero: Pieces | null }) {
  const [on, setOn] = useState(true), [leaving, setLeaving] = useState(false), [live, setLive] = useState(false), t0 = useRef(0);
  const [tier] = useTier(), full = tier === "full";
  const p = useArrived(hero && full ? filesFor(hero, "worn", false).all : [], live && full);
  useEffect(() => {
    const seen = (() => { try { return sessionStorage.getItem("td-intro"); } catch { return null; } })();
    if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return setOn(false);
    try { sessionStorage.setItem("td-intro", "1"); } catch {}
    t0.current = performance.now(); setLive(true);
    const leave = () => setLeaving(true), a = setTimeout(leave, MOST);
    const ev = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    ev.forEach((e) => addEventListener(e, leave, { once: true, passive: true }));
    return () => { clearTimeout(a); ev.forEach((e) => removeEventListener(e, leave)); };
  }, []);
  useEffect(() => { // phones and photo-only devices have nothing to wait for
    if (!live || tier === "checking" || (full && p !== 1)) return;
    const t = setTimeout(() => setLeaving(true), Math.max(200, LEAST - (performance.now() - t0.current)));
    return () => clearTimeout(t);
  }, [live, tier, full, p]);
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => setOn(false), 850); return () => clearTimeout(t); }, [leaving]);
  if (!on) return null;
  return (
    <div className="intro fixed inset-0 z-[60] grid place-items-center bg-black text-chalk motion-reduce:hidden" style={{ clipPath: leaving ? "inset(0 0 100% 0)" : "inset(0 0 0% 0)", transition: "clip-path .85s cubic-bezier(.76,0,.2,1)" }}>
      <div className={`flex flex-col items-center transition-opacity duration-300 ${leaving ? "opacity-0" : ""}`}><Loader size="lg" progress={p} /><Wordmark className="loader-word mt-8 w-40 md:w-52" /></div>
      <button type="button" className="absolute bottom-6 right-6 p-3 text-sm underline underline-offset-4" onClick={() => setLeaving(true)}>Skip</button>
      <noscript><style>{".intro{display:none}"}</style></noscript>
    </div>
  );
}
