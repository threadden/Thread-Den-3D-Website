"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { evicted, filesFor, landed, pull } from "./bytes";
import type { GarmentSpec, Pose } from "./garment";

/** Parsed models and decoded pictures, shared by everything that shows them and freed when nothing has for a while. */
type Slot = { p: Promise<unknown>; v?: unknown; uses: number; free: (v: never) => void };
const slots = new Map<string, Slot>();
const KEEP = 24;
function take<T>(key: string, make: () => Promise<T>, free: (v: T) => void): Promise<T> {
  let s = slots.get(key);
  if (!s) {
    const n: Slot = { p: make(), uses: 0, free: free as Slot["free"] };
    n.p.then((v) => { n.v = v; }, () => { if (slots.get(key) === n) slots.delete(key); });
    slots.set(key, (s = n));
  }
  s.uses++;
  return s.p as Promise<T>;
}
export function drop(key: string) {
  const s = slots.get(key);
  if (!s) return;
  s.uses = Math.max(0, s.uses - 1);
  if (s.uses) return;
  slots.delete(key); slots.set(key, s); // most recently used goes last
  const idle = [...slots].filter(([, x]) => !x.uses && x.v);
  for (const [k, x] of idle.slice(0, Math.max(0, idle.length - KEEP))) { x.free(x.v as never); slots.delete(k); evicted(k.split("#")[0]); }
}

export type Part = { name: string; geometry: THREE.BufferGeometry; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3; material: THREE.Material };
type Model = { parts: Part[]; scene: THREE.Group };
async function parse(url: string): Promise<Model> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(await (await pull(url)).arrayBuffer(), "");
  landed(url);
  const parts: Part[] = [];
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) parts.push({ name: (m.material as THREE.Material).name, geometry: m.geometry, position: m.position, quaternion: m.quaternion, scale: m.scale, material: m.material as THREE.Material }); });
  if (!parts.length) throw new Error(`${url}: no meshes inside`);
  return { parts, scene };
}
const freeModel = (m: Model) => m.scene.traverse((o) => {
  const x = o as THREE.Mesh;
  if (!x.isMesh) return;
  (x.geometry.userData.fine as THREE.BufferGeometry | undefined)?.dispose(); x.geometry.dispose();
  for (const mat of [x.material].flat()) { for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose(); mat.dispose(); }
});
export const loadModel = (url: string) => take(url, () => parse(url), freeModel);

type Tex = "map" | "mask" | "data" | "color" | "knit";
/** Decoded away from the main thread, then stored in as few channels as the picture really uses. */
async function decode(url: string, as: Tex, flip: boolean) {
  const bmp = await createImageBitmap(await pull(url), { imageOrientation: flip ? "flipY" : "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  landed(url);
  const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
  t.flipY = false;
  t.colorSpace = as === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (as === "map") t.format = THREE.RGFormat; // seams and stitch height
  if (as === "mask") t.format = THREE.RedFormat; // one-ink print
  t.unpackAlignment = 1;
  if (as === "knit") t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = as === "data" ? 1 : 8;
  t.needsUpdate = true;
  return t;
}
export const loadTexture = (url: string, as: Tex, flip: boolean) => take(url, () => decode(url, as, flip), (t) => { t.dispose(); (t.image as unknown as ImageBitmap).close?.(); });

export type Bundle = { kind: string; pose: Pose; model: Model; detail?: THREE.Texture; knit?: THREE.Texture; label?: THREE.Texture; front?: THREE.Texture; back?: THREE.Texture; hanger?: Model; shadow?: THREE.Texture };
export const texturesOf = (b: Bundle) => [b.detail, b.knit, b.label, b.front, b.back, b.shadow].filter((t): t is THREE.Texture => !!t);
export function loadGarment(spec: Omit<GarmentSpec, "hex" | "ink">, pose: Pose, lite: boolean) {
  const f = filesFor(spec, pose, lite), held: string[] = [];
  const m = (u: string) => { held.push(u); return loadModel(u); }, t = (u: string | undefined, as: Tex, flip = false) => { if (!u) return undefined; held.push(u); return loadTexture(u, as, flip); };
  const ink = (u?: string) => t(u, u?.startsWith("/prints/") ? "mask" : "data", true);
  const all = "detail" in f ? [m(f.model), t(f.detail, "map"), t(f.knit, "knit"), t(f.label, "color"), ink(f.front), ink(f.back), f.hanger && m(f.hanger), t(f.shadow, "data", true)] as const : [m(f.model), undefined, undefined, undefined, undefined, undefined, undefined, t(f.shadow, "data", true)] as const;
  const p = Promise.all(all).then(([model, detail, knit, label, front, back, hanger, shadow]) => ({ kind: spec.kind, pose: spec.kind === "tote" ? "hanger" : pose, model, detail, knit, label, front, back, hanger: hanger || undefined, shadow }) as Bundle);
  let done = false;
  return { p, free: () => { if (done) return; done = true; held.forEach(drop); } };
}

/** The garment to show. While another one loads the last keeps hanging, so nothing blinks. */
export function useGarment(spec: Omit<GarmentSpec, "hex" | "ink">, pose: Pose, lite: boolean, on: boolean, fail: (e: Error) => void, busy?: (b: boolean) => void) {
  const [got, set] = useState<Bundle | null>(null), held = useRef<(() => void) | null>(null);
  const key = filesFor(spec, pose, lite).all.join("|");
  useEffect(() => {
    if (!on) return;
    let live = true;
    const l = loadGarment(spec, pose, lite), wait = setTimeout(() => busy?.(true), 160);
    l.p.then((b) => { clearTimeout(wait); if (!live) return l.free(); held.current?.(); held.current = l.free; busy?.(false); set(b); }, (e: Error) => { clearTimeout(wait); l.free(); if (live) { busy?.(false); fail(e); } });
    return () => { live = false; clearTimeout(wait); };
  }, [key, on]); // eslint-disable-line
  useEffect(() => () => { held.current?.(); held.current = null; }, []);
  return got;
}
