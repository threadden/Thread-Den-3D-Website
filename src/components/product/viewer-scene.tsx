"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useGarment } from "@/components/three/bundle";
import { type Swing, still as rest, sun, Trail, useTone } from "@/components/three/cloth";
import { Garment, type GarmentSpec, type Pose } from "@/components/three/garment";
import { KeepSmooth, Open, StudioLight, Wall, WallShadow, warm, WatchContext } from "@/components/three/studio";

export type View = { yaw: number; pitch: number; zoom: number; y: number; vel: number; dragging: boolean; auto: boolean; wake?: () => void };
type P = { spec: GarmentSpec; pose: Pose; view: RefObject<View>; rich: boolean; still: boolean; arrived: boolean; visible: boolean; onReady: () => void; onFail: (e: unknown) => void; onLost: () => void; onHopeless?: () => void; onBusy: (b: boolean) => void };

/** Draws only while something moves. Once the garment has settled the graphics card rests until it's touched again. */
function ViewerScene(p: P) {
  const [go, setGo] = useState(false), max = p.rich ? 2 : 1.75;
  return (
    <Canvas shadows={p.rich ? { type: THREE.PCFShadowMap } : false} dpr={[1, max]} frameloop={go && p.visible ? "demand" : "never"} camera={{ fov: 26, near: 0.05, far: 12, position: [0, -0.34, 2.2] }} gl={{ antialias: true, alpha: true }} style={{ touchAction: "pan-y" }} resize={{ scroll: false, offsetSize: true }} onCreated={({ gl }) => useTone(gl)}>
      <StudioLight shadows={p.rich} size={1536} />
      <Wall />
      <KeepSmooth max={max} onHopeless={p.onHopeless} />
      <WatchContext onLost={p.onLost} />
      <Rig {...p} go={() => setGo(true)} />
    </Canvas>
  );
}
export default memo(ViewerScene);

const TAU = Math.PI * 2;
function Rig({ spec, pose, view, rich, still, arrived, visible, onReady, onFail, onBusy, go }: P & { go: () => void }) {
  const next = useGarment(spec, pose, !rich, true, onFail, onBusy);
  const awake = useRef(130), turned = useRef(0);
  const { gl, scene, camera, size, invalidate } = useThree(), [b, setB] = useState(next);
  // a change of pose or model is prepared behind the one on show, then swapped in a single frame
  useEffect(() => { if (!next || next === b) return; if (!b) return setB(next); let here = true; void warm(gl, scene, camera, scene, [next]).then(() => { if (here) setB(next); }); return () => { here = false; }; }, [next]); // eslint-disable-line
  useEffect(() => { const v = view.current; if (v) v.wake = () => invalidate(); return () => { if (v) v.wake = undefined; }; }, [view, invalidate]);
  useEffect(() => { awake.current = 130; invalidate(); }, [b, visible, spec, size, invalidate]); // eslint-disable-line
  const g = useRef<THREE.Group>(null), swing = useRef<Swing>(rest()), shade = useRef<{ x: number; y: number; z: number; yaw: number; show: number } | null>({ x: 0, y: 0, z: 0.3, yaw: 0, show: 1 });
  const at = useRef({ yaw: arrived ? 0 : -1.5, pitch: 0, zoom: arrived ? 1.06 : 0.9, y: 0 }), trail = useMemo(() => new Trail(46, 4.6), []), sway = useMemo(() => new Trail(70, 7), []);
  // changing between worn and hanger gives the cloth a small shake
  const kick = useRef(0);
  useEffect(() => { kick.current = 0.35; }, [b, spec.hex]);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), v = view.current, a = at.current;
    if (!v || !g.current) return;
    if (v.auto && !still && !v.dragging) { v.yaw += dt * 0.26; if ((turned.current += dt * 0.26) > TAU) { v.auto = false; v.yaw = Math.round(v.yaw / TAU) * TAU + 0.35; } } // one full turn, then rest
    if (!v.dragging && Math.abs(v.vel) > 0.01) { v.yaw += v.vel * dt; v.vel *= Math.exp(-2.6 * dt); }
    const k = still ? 60 : v.dragging ? 18 : 4.6;
    for (const f of ["yaw", "pitch", "zoom", "y"] as const) a[f] = THREE.MathUtils.damp(a[f], v[f], k, dt);
    kick.current *= Math.exp(-9 * dt);
    const moving = v.dragging || (v.auto && !still) || Math.abs(v.vel) > 0.01 || (["yaw", "pitch", "zoom", "y"] as const).some((f) => Math.abs(a[f] - v[f]) > 0.0006);
    awake.current = moving ? 130 : awake.current - Math.min(1, raw * 60); // a little longer, for the cloth to come to rest
    if (awake.current > 0) invalidate();
    swing.current.twist = still ? 0 : trail.step(a.yaw + kick.current, dt, 0.75);
    swing.current.z = still ? 0 : sway.step(a.pitch * 0.3, dt, 0.06);
    g.current.rotation.set(a.pitch, a.yaw, 0);
    const fit = Math.max(2.08, 1.78 / Math.min(1, (size.width / size.height) * 1.02));
    camera.position.set(0, -0.35 + a.y, fit / a.zoom + 0.2);
    camera.rotation.set(0, 0, 0);
    sun.uSun.value.set(-0.28 + Math.sin(a.yaw) * 0.05, -0.44, 0.85);
    Object.assign(shade.current!, { yaw: a.yaw, show: 1 - Math.min(0.5, Math.abs(a.pitch)) });
  });
  // pitch pivots around the middle of the garment
  return (
    <>
      <Open bundle={b} visible={visible} onGo={go} onReady={onReady} />
      <group position={[0, -0.36, 0.22]}><group ref={g}><group position-y={0.36}>{b && <Garment spec={spec} b={b} shadows={rich} swing={swing} fine />}</group></group></group>
      {!spec.modelUrl && b?.shadow && <WallShadow tex={b.shadow} control={shade} />}
    </>
  );
}
