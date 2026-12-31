"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useGarment } from "../three/bundle";
import { sun, useTone } from "../three/cloth";
import { Garment, type GarmentSpec } from "../three/garment";
import { StudioLight } from "../three/studio";
/** Photographs the 3D garment, front and back, on a transparent background. */
export default function Snapshot({ spec, done, fail }: { spec: GarmentSpec; done: (front: File, back: File) => void; fail: (e: Error) => void }) {
  return <div className="pointer-events-none fixed left-[-3000px] top-0 h-[960px] w-[720px]" aria-hidden="true"><Canvas dpr={1.5} shadows gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }} camera={{ fov: 24, position: [0, -0.36, spec.kind === "tote" ? 1.75 : 2.5], near: 0.1, far: 10 }} onCreated={({ gl, camera }) => { camera.rotation.set(0, 0, 0); camera.updateProjectionMatrix(); useTone(gl); sun.uSun.value.z = 0; }}><StudioLight shadows /><Shoot spec={spec} done={done} fail={fail} /></Canvas></div>;
}
function Shoot({ spec, done, fail }: { spec: GarmentSpec; done: (a: File, b: File) => void; fail: (e: Error) => void }) {
  const b = useGarment(spec, "worn", false, true, fail);
  const g = useRef<THREE.Group>(null), n = useRef(0), front = useRef<File | null>(null), { gl } = useThree();
  const snap = (name: string) => new Promise<File>((ok) => gl.domElement.toBlob((b) => ok(new File([b!], name, { type: "image/png" })), "image/png"));
  useFrame(() => {
    sun.uSun.value.z = 0; // even studio light, no window
    if (!g.current || !b) return; n.current++;
    if (n.current === 12) void snap("front.png").then((f) => { front.current = f; });
    if (n.current === 16) g.current.rotation.y = Math.PI;
    if (n.current === 26) void snap("back.png").then((b) => { const wait = () => (front.current ? done(front.current, b) : setTimeout(wait, 50)); wait(); });
  });
  return <group ref={g} position-y={spec.kind === "tote" ? -0.27 : 0}>{b && <Garment spec={spec} b={b} fine />}</group>;
}
