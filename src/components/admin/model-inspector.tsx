"use client";
import { Canvas, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useTone } from "../three/cloth";
import { drop, loadModel } from "../three/bundle";
import { StudioLight } from "../three/studio";

export type Light = "studio" | "day" | "lamp" | "side";
export type Handle = { look: (yaw: number, pitch?: number) => void; zoom: (k: number) => void; angle: () => number };
/** The admin's view of a new model: turn, zoom and move freely, under four kinds of light, with or without its picture. */
export default function Inspector({ url, yaw, light, plain, handle, onReady, onFail }: { url: string; yaw: number; light: Light; plain: boolean; handle: RefObject<Handle | null>; onReady: () => void; onFail: (e: unknown) => void }) {
  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 28, near: 0.05, far: 30, position: [0, 0, 2.3] }} gl={{ antialias: true, alpha: true }} resize={{ offsetSize: true }} onCreated={({ gl }) => useTone(gl)}>
      {light === "studio" && <StudioLight shadows={false} />}
      {light === "day" && <><hemisphereLight args={["#dfeaff", "#b9ae9c", 1.7]} /><directionalLight position={[2, 4, 3]} intensity={3.4} color="#fffdf5" /></>}
      {light === "lamp" && <><ambientLight intensity={0.55} color="#ffd9b0" /><pointLight position={[1.1, 1.3, 1.5]} intensity={9} color="#ffb870" /></>}
      {light === "side" && <><ambientLight intensity={0.28} /><directionalLight position={[-4, 0.6, 0.5]} intensity={4.2} /></>}
      <Model url={url} yaw={yaw} plain={plain} onReady={onReady} onFail={onFail} />
      <Controls handle={handle} />
      <Redraw on={`${light}${plain}${yaw}${url}`} />
    </Canvas>
  );
}
function Redraw({ on }: { on: string }) { const go = useThree((s) => s.invalidate); useEffect(() => { go(); const t = setTimeout(go, 120); return () => clearTimeout(t); }, [on, go]); return null; }
function Controls({ handle }: { handle: RefObject<Handle | null> }) {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = false; c.minDistance = 0.35; c.maxDistance = 6; c.zoomToCursor = true;
    c.addEventListener("change", () => invalidate());
    const place = (y: number, p: number, d: number) => { c.target.set(0, 0, 0); camera.position.set(Math.sin(y) * Math.cos(p) * d, Math.sin(p) * d, Math.cos(y) * Math.cos(p) * d); c.update(); invalidate(); };
    handle.current = { look: (y, p = 0) => place(y, p, 2.3), zoom: (k) => { camera.position.sub(c.target).multiplyScalar(k).clampLength(0.35, 6).add(c.target); c.update(); invalidate(); }, angle: () => c.getAzimuthalAngle() };
    return () => { handle.current = null; c.dispose(); };
  }, [camera, gl, handle, invalidate]);
  return null;
}
function Model({ url, yaw, plain, onReady, onFail }: { url: string; yaw: number; plain: boolean; onReady: () => void; onFail: (e: unknown) => void }) {
  const [src, set] = useState<THREE.Object3D | null>(null), go = useThree((s) => s.invalidate);
  useEffect(() => { let on = true; loadModel(url).then((m) => { if (on) { set(m.scene); requestAnimationFrame(() => { go(); onReady(); }); } }, (e) => { if (on) onFail(e); }); return () => { on = false; drop(url); }; }, [url]); // eslint-disable-line
  const obj = useMemo(() => {
    if (!src) return null;
    const c = src.clone(true), clay = new THREE.MeshStandardMaterial({ color: "#c9c4ba", roughness: 0.9, side: THREE.DoubleSide });
    if (plain) c.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) m.material = clay; });
    const box = new THREE.Box3().setFromObject(c), size = box.getSize(new THREE.Vector3()), k = 0.9 / Math.max(size.x, size.y, size.z, 1e-4);
    c.scale.multiplyScalar(k); c.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(k));
    return c;
  }, [src, plain]);
  return obj && <group rotation-y={yaw}><primitive object={obj} /></group>;
}
