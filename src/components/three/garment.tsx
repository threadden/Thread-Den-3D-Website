"use client";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Bundle, Part } from "./bundle";
import type { Swing } from "./cloth";
import { dye, type Fabric, makeFabric, moving, setPrint, type PrintSpec } from "./fabric";
import { refine } from "./refine";

export type GarmentSpec = { kind: string; hex: string; ink: string; printFront: PrintSpec; printBack: PrintSpec; modelUrl?: string | null; yaw?: number };
export type Pose = "worn" | "hanger";
/** glTF compression stores a scale on each node, so geometry and node transform travel together. */
const place = (n: Part) => ({ position: n.position, quaternion: n.quaternion, scale: n.scale });

type Props = { spec: GarmentSpec; b: Bundle; shadows?: boolean; swing?: RefObject<Swing>; haze?: RefObject<number>; hanger?: boolean; fine?: boolean };
/** `fine` is for close views: extra geometry, visible knit. Files stay in the shared store, so nothing here disposes them. */
export function Garment({ spec, b, ...p }: Props) {
  return <group dispose={null}>{b.detail ? <BuiltIn spec={spec} b={b} {...p} /> : <Uploaded spec={spec} b={b} shadows={p.shadows ?? true} />}</group>;
}
/** The rounded-off copy, once it's ready. The plain one is shown until then. */
function useFine(g: THREE.BufferGeometry | undefined, on?: boolean) {
  const [fine, set] = useState<THREE.BufferGeometry | null>(() => (on && g?.userData.fine) || null);
  useEffect(() => { if (!on || !g) return; let here = true; void refine(g).then((x) => { if (here) set(x); }); return () => { here = false; }; }, [g, on]);
  return fine && g?.userData.fine === fine ? fine : g;
}

function BuiltIn({ spec, b, shadows = true, swing, haze, hanger = true, fine }: Props) {
  const mat = useMemo(() => {
    const m = makeFabric({ detail: b.detail!, knit: b.knit! }, !!fine);
    setPrint(m, "Front", b.front ?? null, spec.printFront); setPrint(m, "Back", b.back ?? null, spec.printBack);
    dye(m, spec.hex, spec.ink, true);
    return m;
  }, [b, fine]); // eslint-disable-line
  const cloth = useFine(b.model.parts.find((x) => x.name === "fabric")?.geometry, fine);
  useEffect(() => { setPrint(mat, "Front", b.front ?? null, spec.printFront); setPrint(mat, "Back", b.back ?? null, spec.printBack); }, [mat, b, spec.printFront, spec.printBack]);
  useEffect(() => dye(mat, spec.hex, spec.ink), [mat, spec.hex, spec.ink]);

  const parts = useMemo(() => {
    const o: { n: Part; m: THREE.Material; depth: THREE.Material }[] = [];
    b.model.parts.forEach((n) => {
      const name = n.name, node = new THREE.Vector4(n.position.x, n.position.y, n.position.z, n.scale.x);
      const u = { uSwing: mat.u.uSwing, uNode: { value: node } };
      let m: THREE.Material = mat;
      if (name === "fabric") mat.u.uNode.value.copy(node);
      else if (name === "cord") m = moving(new THREE.MeshStandardMaterial({ roughness: 1, color: "#e4dfd2" }), u, "cord", true, mat.u);
      else if (name === "label") m = moving(new THREE.MeshStandardMaterial({ map: b.label, roughness: 0.8, side: THREE.DoubleSide }), u, "label", true, mat.u);
      else m = moving(new THREE.MeshStandardMaterial({ color: "#b9b4a8", metalness: 1, roughness: 0.3 }), u, "metal", true, mat.u);
      o.push({ n, m, depth: moving(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), u, "depth", false) });
    });
    return o;
  }, [b, mat]);
  useEffect(() => () => { mat.dispose(); parts.forEach((p) => { p.m.dispose(); p.depth.dispose(); }); }, [mat, parts]);

  const air = useRef(0); // its own clock, so cloth picks up where it left off after a pause
  useFrame((_, dt) => {
    const u = mat.u;
    air.current += Math.min(dt, 0.05);
    if (u.uDye.value < 1) u.uDye.value = Math.min(1, u.uDye.value + Math.min(dt, 0.05) * 1.05);
    const w = swing?.current;
    if (w) u.uSwing.value.set(w.twist, w.x, w.z, air.current);
    if (haze) u.uHaze.value = haze.current ?? 0;
  });
  return (
    <group>
      {parts.map(({ n, m, depth }, i) => <mesh key={i} geometry={m === mat ? cloth : n.geometry} material={m} customDepthMaterial={depth} {...place(n)} castShadow={shadows && m === mat} receiveShadow={shadows} />)}
      {hanger && b.hanger && <Hanger parts={b.hanger.parts} shadows={shadows} haze={mat.u} wide={spec.kind === "tee" || spec.kind === "tank" ? 0.86 : 0.76} />}
    </group>
  );
}

function Hanger({ parts: src, shadows, haze, wide }: { parts: Part[]; shadows: boolean; haze: Fabric["u"]; wide: number }) {
  const parts = useMemo(() => { const u = { uSwing: { value: new THREE.Vector4() }, uNode: { value: new THREE.Vector4(0, 0, 0, 1) } }; return src.map((n) => ({ n, m: moving(n.material.clone(), u, "hanger", false, haze) })); }, [src, haze]);
  useEffect(() => () => parts.forEach((p) => p.m.dispose()), [parts]);
  // the shoulders narrow, the hook keeps its shape
  return <group>{parts.map(({ n, m }, i) => <group key={i} scale={n.name === "wood" ? [wide, 1, 0.78] : 1}><mesh geometry={n.geometry} material={m} {...place(n)} castShadow={shadows} /></group>)}</group>;
}

/** GLB uploaded in the admin: centred and scaled to fit. A material named "fabric" takes the chosen colour. */
function Uploaded({ spec, b, shadows }: { spec: GarmentSpec; b: Bundle; shadows: boolean }) {
  const scene = b.model.scene;
  const mats = useRef<THREE.MeshStandardMaterial[]>([]);
  const obj = useMemo(() => {
    const c = scene.clone(true);
    mats.current = [];
    c.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = shadows;
      const one = (x: THREE.Material) => { if (!/fabric|tint/i.test(x.name)) return x; const k = x.clone() as THREE.MeshStandardMaterial; mats.current.push(k); return k; };
      m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
    });
    const box = new THREE.Box3().setFromObject(c), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 0.74 / Math.max(size.y, size.x * 0.9, size.z * 0.9, 1e-4);
    c.scale.multiplyScalar(k);
    c.position.sub(mid.multiplyScalar(k)).add(new THREE.Vector3(0, -0.36, 0));
    return c;
  }, [scene, shadows]);
  const target = useMemo(() => new THREE.Color(spec.hex), [spec.hex]);
  useFrame((_, dt) => mats.current.forEach((m) => m.color?.lerp(target, 1 - Math.exp(-6 * dt))));
  return <group rotation-y={spec.yaw ?? 0}><primitive object={obj} /></group>;
}
