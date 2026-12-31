"use client";
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { onBytes } from "./bytes";

export type Tier = "checking" | "off" | "lite" | "full";
const CHOICE = "td-3d";
let found: Tier | null = null; // asked once per visit: every check costs a graphics context
/** Decides how much 3D a device should get. "off" covers no WebGL, software rendering, data saver and very small memory. */
export function useTier(): [Tier, (t: Tier) => void, boolean] {
  const [tier, set] = useState<Tier>("checking"), [forced, setForced] = useState(false);
  useEffect(() => {
    let pick: string | null = null;
    try { pick = sessionStorage.getItem(CHOICE); } catch {}
    if (pick === "lite" || pick === "full" || pick === "off") { setForced(true); return set(pick); }
    set((found ??= detect()));
  }, []);
  const choose = useCallback((t: Tier) => { try { sessionStorage.setItem(CHOICE, t); } catch {} setForced(true); set(t); }, []);
  return [tier, choose, forced];
}
function detect(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? "") || (nav.deviceMemory ?? 8) <= 1) return "off";
  let gl: WebGL2RenderingContext | null = null;
  try { gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }); } catch {}
  if (!gl) return "off";
  const info = gl.getExtension("WEBGL_debug_renderer_info"), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "", room = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  if (/swiftshader|llvmpipe|software|basic render/i.test(name) || room < 4096) return "off";
  return matchMedia("(pointer: coarse)").matches || innerWidth < 768 || (nav.hardwareConcurrency ?? 8) <= 4 || nav.connection?.effectiveType === "3g" ? "lite" : "full";
}

const QUIET = 15, LIMIT = 45; // seconds
export type Live = { status: "loading" | "ready" | "failed"; run: number; ready: () => void; fail: (e: unknown) => void; lost: () => void; retry: () => void };
/**
 * Every 3D view goes through this. It ends in "ready" or "failed", never in between:
 * silence for 15 s, 45 s in total, a missing file or a graphics card that keeps giving up all count as failed.
 * `run` changes when the view has to be built again from nothing.
 */
export function useLive(on: boolean, what: string): Live {
  const [s, set] = useState<{ status: Live["status"]; run: number }>({ status: "loading", run: 0 });
  const losses = useRef(0), quiet = useRef(0);
  const fail = useCallback((e: unknown) => { console.error(`[3D] ${what}:`, e); set((x) => (x.status === "failed" ? x : { ...x, status: "failed" })); }, [what]);
  const ready = useCallback(() => set((x) => (x.status === "loading" ? { ...x, status: "ready" } : x)), []);
  const retry = useCallback(() => { losses.current = 0; set((x) => ({ status: "loading", run: x.run + 1 })); }, []);
  const lost = useCallback(() => {
    if (++losses.current > 2) return fail(new Error("graphics context lost three times"));
    console.warn(`[3D] ${what}: graphics context lost, starting again`);
    set((x) => ({ ...x, status: "loading" }));
    setTimeout(() => set((x) => (x.status === "loading" ? { ...x, run: x.run + 1 } : x)), 600);
  }, [fail, what]);
  useEffect(() => {
    if (!on || s.status !== "loading") return;
    quiet.current = 0;
    let all = 0;
    const off = onBytes(() => { quiet.current = 0; });
    // counts ticks, not clock time: a hidden tab or a busy moment is not a stall
    const t = setInterval(() => { if (document.hidden) return; quiet.current++; if (quiet.current > QUIET || ++all > LIMIT) fail(new Error("took too long")); }, 1000);
    return () => { off(); clearInterval(t); };
  }, [on, s.status, s.run, fail]);
  return { ...s, ready, fail, lost, retry };
}

/** Loads the 3D code on demand. Unlike React.lazy, a dropped connection can be tried again. */
export function useScene<P>(load: () => Promise<{ default: ComponentType<P> }>, on: boolean, live: Live) {
  const [C, set] = useState<ComponentType<P> | null>(null);
  useEffect(() => {
    if (!on || C || live.status === "failed") return;
    let here = true;
    load().then((m) => { if (here) set(() => m.default); }, (e) => { if (here) live.fail(e); });
    return () => { here = false; };
  }, [on, C, live.run, live.status === "failed"]); // eslint-disable-line
  return C;
}
export const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
