"use client";
import { Minus, Plus, Rotate3d } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Photo } from "@/lib/catalog";
import type { GarmentSpec, Pose } from "../three/garment";
import { calm, useLive, useScene, useTier } from "../three/live";
import { fetchAhead, filesFor } from "../three/bytes";
import { Safe3D } from "../three/safe";
import { Loader, useArrived } from "../brand/loader";
import { Pic } from "../brand/pic";
import type { View } from "./viewer-scene";

const loadScene = () => import("./viewer-scene");
const TAU = Math.PI * 2;
const ANGLES: [string, Partial<View>][] = [["Front", { yaw: 0, pitch: 0, zoom: 1, y: 0 }], ["Side", { yaw: -1.25, pitch: 0, zoom: 1, y: 0 }], ["Back", { yaw: Math.PI, pitch: 0, zoom: 1, y: 0 }], ["Collar", { yaw: 0.18, pitch: 0.34, zoom: 2.3, y: 0.24 }]];
const ROUND: typeof ANGLES = [ANGLES[0], ["Left", { yaw: -TAU / 4, pitch: 0, zoom: 1, y: 0 }], ANGLES[2], ["Right", { yaw: TAU / 4, pitch: 0, zoom: 1, y: 0 }]]; // models made from photos

/**
 * Photo first, always. Computers bring in the 3D garment by themselves; phones do when asked, so browsing stays light.
 * If 3D can't run or doesn't arrive, the photo stays and everything around it works as before.
 */
export function Viewer({ spec, name, front, back, auto = false, photos, only3D = false, noModel = false, ai = false, wanted = false, onWant }: {
  spec: GarmentSpec; name: string; front: string | null; back: string | null; auto?: boolean; only3D?: boolean;
  /** Real photos to look through, next to the 3D view or instead of it. */ photos?: Photo[];
  /** This colour has photos only. */ noModel?: boolean;
  /** The model was made from photos by AI, and says so. */ ai?: boolean;
  /** 3D was already asked for, in another colour. */ wanted?: boolean; onWant?: () => void;
}) {
  const [tier, setTier, forced] = useTier(), arrived = useSearchParams().get("from") === "rail";
  const [pose, setPose] = useState<Pose>(arrived ? "hanger" : "worn"), [still, setStill] = useState(false), [at, setAt] = useState<string | null>(null), [flip, setFlip] = useState(false);
  const [n, setN] = useState(0), [peek, setPeek] = useState(false);
  const [asked, setAsked] = useState(wanted), [hopeless, setHopeless] = useState(false), [visible, setVisible] = useState(true), [busy, setBusy] = useState(false);
  const view = useRef<View>({ yaw: arrived ? 0 : 0.35, pitch: 0, zoom: 1, y: 0, vel: 0, dragging: false, auto: !arrived });
  const el = useRef<HTMLDivElement>(null);
  const rich = tier === "full", able = !noModel && (tier === "lite" || rich) && !hopeless, on = able && (rich || asked || arrived || auto);
  const model = useLive(on, name), Scene = useScene(loadScene, on, model);
  const failed = on && model.status === "failed", live = on && !failed, ready = live && model.status === "ready";
  const got = useArrived(filesFor(spec, pose, !rich).all, live && !ready);
  const giveUp = useCallback(() => setHopeless(true), []);
  const wake = () => view.current.wake?.();
  useEffect(() => setStill(calm()), []);
  useEffect(() => { if (on) fetchAhead(spec, pose, !rich); }, [on]); // eslint-disable-line
  useEffect(() => { const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting)); if (el.current) io.observe(el.current); return () => io.disconnect(); }, []);

  useEffect(() => {
    const d = el.current;
    if (!d || !live) return;
    const pts = new Map<number, [number, number]>();
    let last = 0, pinch = 0;
    const v = view.current;
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; pts.set(e.pointerId, [e.clientX, e.clientY]); v.dragging = true; v.auto = false; v.vel = 0; wake(); last = e.timeStamp; if (pts.size === 2) pinch = gap() / v.zoom; };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      wake();
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { v.zoom = Math.min(3, Math.max(1, gap() / pinch)); return; }
      const k = (Math.PI * 1.25) / d.clientWidth;
      v.yaw += dx * k; v.vel = v.vel * 0.5 + ((dx * k) / Math.max(0.008, (e.timeStamp - last) / 1000)) * 0.5; last = e.timeStamp;
      v.pitch = Math.max(-0.5, Math.min(0.6, v.pitch + dy * 0.004));
      setAt(null);
    };
    const up = (e: PointerEvent) => { if (pts.delete(e.pointerId) && !pts.size) { v.dragging = false; v.vel = Math.max(-7, Math.min(7, v.vel)); if (e.timeStamp - last > 90) v.vel = 0; } };
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); zoom(v.zoom * Math.exp(-e.deltaY * 0.01)); };
    d.addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up); d.addEventListener("wheel", wheel, { passive: false });
    return () => { d.removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); d.removeEventListener("wheel", wheel); };
  }, [live]); // eslint-disable-line

  const zoom = (z: number) => { const v = view.current; v.zoom = Math.min(3, Math.max(1, z)); v.auto = false; if (v.zoom === 1) v.y = 0; wake(); };
  const go = ([n, a]: (typeof ANGLES)[number]) => { const v = view.current; const turns = Math.round((v.yaw - (a.yaw ?? 0)) / TAU) * TAU; Object.assign(v, a, { yaw: (a.yaw ?? 0) + turns, vel: 0, auto: false }); setAt(n); wake(); };
  const key = (e: React.KeyboardEvent) => {
    const v = view.current, d = { ArrowLeft: -0.35, ArrowRight: 0.35 }[e.key];
    if (d) { e.preventDefault(); v.yaw += d; v.auto = false; setAt(null); wake(); }
    if (e.key === "+" || e.key === "=") zoom(v.zoom * 1.3);
    if (e.key === "-") zoom(v.zoom / 1.3);
  };
  const seg = "h-11 px-3.5 font-medium aria-pressed:bg-ink aria-pressed:text-chalk";
  const many = !!photos?.length && (noModel || !!spec.modelUrl), list = many ? photos! : [], shown = list[Math.min(n, list.length - 1)];
  const photo = many ? shown.url : ((flip ? back : front) ?? front), looking = many && (peek || !live), sides = spec.modelUrl ? ROUND : ANGLES;
  const start = () => { setHopeless(false); if (!able) setTier("lite"); setAsked(true); setPeek(false); onWant?.(); if (model.status === "failed") model.retry(); };

  return (
    <div className="relative h-full w-full">
      <div ref={el} tabIndex={live ? 0 : -1} role="group" aria-label={live ? `3D view of ${name}. Use the left and right arrow keys to turn it, plus and minus to zoom.` : `Photo of ${name}`} onKeyDown={live ? key : undefined} className={`absolute inset-0 touch-pan-y select-none ${live && !peek ? "cursor-grab active:cursor-grabbing" : ""}`}>
        {photo && (!arrived || !live) && <div className={`absolute inset-0 transition-opacity duration-500 ${ready && !peek ? "opacity-0" : ""} ${peek ? "z-10 bg-lit" : ""}`}><Pic src={photo} alt={many ? shown.alt : `${name}, ${flip ? "back" : "front"}`} fill priority sizes="(min-width:1024px) 60vw, 100vw" still={live} className="pointer-events-none object-contain" /></div>}
        {live && Scene && <Safe3D key={`${model.run}${spec.modelUrl ?? ""}`} onError={model.fail}><div className="page absolute inset-0"><Scene spec={spec} pose={pose} view={view} rich={rich} still={still} arrived={arrived} visible={visible} onReady={model.ready} onFail={model.fail} onLost={model.lost} onHopeless={forced ? undefined : giveUp} onBusy={setBusy} /></div></Safe3D>}
        {live && !ready && !peek && <Loader size={photo && !arrived ? "sm" : "md"} progress={got} className={`page [animation-delay:.35s] [animation-fill-mode:backwards] ${photo && !arrived ? "absolute bottom-20 left-1/2 -translate-x-1/2 md:bottom-24" : "absolute inset-0 justify-center"}`} />}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-end justify-between gap-2 p-4 md:p-6">
        {looking && list.length > 1 && <div className="no-bar pointer-events-auto flex w-full gap-1.5 overflow-x-auto" role="group" aria-label="Photos">{list.map((x, i) => <button key={x.url} type="button" aria-label={`Photo ${i + 1}: ${x.alt}`} aria-pressed={i === n} onClick={() => setN(i)} className="relative h-16 w-12 shrink-0 border border-line bg-wall aria-pressed:border-ink aria-pressed:outline aria-pressed:outline-1 aria-pressed:outline-ink"><Pic src={x.url} alt="" fill sizes="48px" className="object-cover" /></button>)}</div>}
        {live ? (
          <>
            {ai && <p className="w-full text-sm"><span className="bg-wall/85 box-decoration-clone px-1.5 py-0.5">{peek ? "Real photos of this piece." : "3D view made from photos by AI. The photos show the exact piece."}</span></p>}
            {peek ? <span /> : <div className="pointer-events-auto flex border border-ink bg-wall/80" role="group" aria-label="View">{sides.map((a) => <button key={a[0]} type="button" aria-pressed={at === a[0]} className={seg} onClick={() => go(a)}>{a[0]}</button>)}</div>}
            <div className="pointer-events-auto flex gap-2">
              {spec.kind !== "tote" && !spec.modelUrl && <div className="flex border border-ink bg-wall/80" role="group" aria-label="Shown">{(["worn", "hanger"] as Pose[]).map((p) => <button key={p} type="button" aria-pressed={pose === p} className={`relative ${seg}`} onClick={() => setPose(p)}>{p === "worn" ? "Worn" : "Hanger"}{busy && pose === p && <span aria-hidden="true" className="loader-line !absolute inset-x-2 bottom-1"><i /><b /></span>}</button>)}</div>}
              {many && !only3D && <div className="flex border border-ink bg-wall/80" role="group" aria-label="Show">{(["3D", "Photos"] as const).map((x) => <button key={x} type="button" aria-pressed={peek === (x === "Photos")} className={seg} onClick={() => { setPeek(x === "Photos"); wake(); }}>{x}</button>)}</div>}
              {!peek && <div className="hidden border border-ink bg-wall/80 sm:flex"><button type="button" aria-label="Zoom out" className="grid size-11 place-items-center" onClick={() => zoom(view.current.zoom / 1.35)}><Minus size={18} /></button><button type="button" aria-label="Zoom in" className="grid size-11 place-items-center" onClick={() => zoom(view.current.zoom * 1.35)}><Plus size={18} /></button></div>}
            </div>
          </>
        ) : noModel ? null : tier !== "checking" ? (
          <div className="pointer-events-auto flex w-full items-center justify-between gap-3">
            {back && !many ? <div className="flex border border-ink bg-wall/80" role="group" aria-label="Side">{["Front", "Back"].map((s, i) => <button key={s} type="button" aria-pressed={flip === !!i} className={seg} onClick={() => setFlip(!!i)}>{s}</button>)}</div> : <span />}
            <div className="flex items-center gap-3">{failed && <p role="status" className="hidden text-sm sm:block">3D isn&apos;t available right now.</p>}<button type="button" className="flex h-11 items-center gap-2 border border-ink bg-wall/80 px-3.5 font-medium transition-colors hover:bg-ink hover:text-chalk" onClick={start}><Rotate3d size={18} strokeWidth={1.6} /> {failed || hopeless ? "Try 3D again" : "View in 3D"}</button></div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
