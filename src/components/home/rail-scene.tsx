"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useGarment } from "@/components/three/bundle";
import { type Swing, still as rest, sun, Trail, useTone } from "@/components/three/cloth";
import { Garment, type GarmentSpec } from "@/components/three/garment";
import { KeepSmooth, Open, StudioLight, Wall, WallShadow, warm, WatchContext } from "@/components/three/studio";

export type RailItem = { id: string; slug: string; name: string; price: number; compareAt: number | null; story: string; spec: Omit<GarmentSpec, "hex" | "ink">; /** Made from photos: its pictures hang here, its 3D model waits on the product page. */ flat?: boolean; colors: { name: string; hex: string; ink: string; photo: string | null; photoBack: string | null }[] };
/** Shared with the page without re-rendering: scroll and pointer in, caption position out. */
export type RailState = { progress: number; drag: number; velocity: number; dragging: boolean; hover: number; pointer: [number, number]; spin: number; spinVel: number; cover: number; caption: HTMLElement | null };

const S = 0.205; // hangers sit this close
const BAR = 0.1405;
const { damp, lerp, clamp } = THREE.MathUtils;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
const TAU = Math.PI * 2;
export const OPEN_AT = 0.3; // share of the pinned scroll spent moving from hero to rail

type Props = { items: RailItem[]; hero: GarmentSpec; state: RefObject<RailState>; focus: number | null; color: number; back: boolean; still: boolean; rich: boolean; stock: boolean; onPick: (i: number) => void; onActive: (i: number) => void; onReady: () => void; onFail: (e: unknown) => void };
type Shade = { x: number; y: number; z: number; yaw: number; show: number };
type Slot = { g: THREE.Group | null; swing: Swing; haze: number; shade: Shade; yawTrail: Trail; xTrail: Trail; yaw: number; x: number; z: number; y: number; gap: number; ok: boolean };

function RailScene(p: Props & { visible: boolean; onLost: () => void; onHopeless?: () => void }) {
  const [go, setGo] = useState(false), max = p.rich ? 1.75 : 1.5;
  return (
    <Canvas shadows={p.rich ? { type: THREE.PCFShadowMap } : false} dpr={[1, max]} frameloop={go && p.visible ? "always" : "never"} camera={{ fov: 28, near: 0.1, far: 20, position: [0, -0.34, 2] }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} style={{ touchAction: "pan-y" }} resize={{ scroll: false, offsetSize: true }}
      onCreated={({ gl }) => { useTone(gl); gl.shadowMap.autoUpdate = false; }}>
      <StudioLight shadows={p.rich} />
      <Wall />
      <KeepSmooth max={max} onHopeless={p.onHopeless} />
      <WatchContext onLost={p.onLost} />
      <World {...p} go={() => setGo(true)} />
    </Canvas>
  );
}
export default memo(RailScene);

function World({ items, hero, state, focus, color, back, still, rich, stock, visible, onPick, onActive, onReady, onFail, go }: Props & { visible: boolean; go: () => void }) {
  const lead = useGarment(still && !items[0].flat ? items[0].spec : hero, still ? "hanger" : "worn", !rich, true, onFail);
  const n = items.length, LOOP = n * S;
  const heroRef = useRef<THREE.Group>(null), heroSwing = useRef<Swing>(rest()), heroShade = useRef<Shade | null>({ x: 0, y: 0, z: 0, yaw: 0, show: 0 });
  const heroTrail = useMemo(() => [new Trail(46, 4.6), new Trail(58, 6)], []);
  const bar = useRef<THREE.Group>(null), barHaze = useRef<THREE.MeshStandardMaterial>(null);
  const slots = useMemo<Slot[]>(() => items.map(() => ({ g: null, swing: rest(), haze: 0, shade: { x: 0, y: 0, z: 0, yaw: 0, show: 0 }, yawTrail: new Trail(), xTrail: new Trail(52, 5.2), yaw: 1.3, x: 9, z: 0, y: 0, gap: 0, ok: false })), [items]);
  const offset = useRef(0), active = useRef(-1), was = useRef<number | null>(null), t = useRef(0), enter = useRef(0), idleYaw = useRef(Math.PI), last = useRef<number | null>(null);
  const { camera, size } = useThree();
  const order = useMemo(() => { const near = items.map((_, i) => i).sort((a, b) => Math.min(a, n - a) - Math.min(b, n - b)), o: number[] = []; near.forEach((i, k) => { o[i] = k; }); return o; }, [items, n]);
  // garments join a few at a time, so no single frame has to do all the work
  const [hung, setHung] = useState(3), next = useCallback(() => setHung((k) => k + 1), []), beat = useRef(0);

  useFrame(({ gl }, raw) => {
    const dt = Math.min(raw, 0.05), s = state.current;
    if (rich) gl.shadowMap.needsUpdate = beat.current++ % 2 === 0; // cloth shades cloth at half rate: the eye can't tell
    if (!s) return;
    t.current += still ? 0 : dt;
    enter.current = still ? 1 : Math.min(1, enter.current + dt / 1.9);
    const tall = size.width / size.height < 0.8, T = t.current;
    const pr = still ? 1 : s.progress, open = still ? 1 : clamp01(pr / OPEN_AT), o = ease(open);
    const [mx, my] = focus === null && !still ? s.pointer : [0, 0];

    // ---- rail travel: scrolling walks along it, dragging adds to that, and it never runs out
    if (!s.dragging) { s.drag += s.velocity * dt; s.velocity *= Math.exp(-2.6 * dt); }
    const target = (still ? 0 : clamp01((pr - OPEN_AT) / (1 - OPEN_AT)) * LOOP * 0.86) + s.drag;
    offset.current = still && !s.dragging ? target : damp(offset.current, target, 7, dt);
    const speed = last.current === null ? 0 : (offset.current - last.current) / Math.max(dt, 0.001); last.current = offset.current;

    // ---- camera: one move back from the garment to the room
    const zHero = tall ? 3.35 : 2.2, zRail = tall ? 3.55 : 2.9;
    const cz = lerp(zHero, zRail, o) + Math.sin(open * Math.PI) * 0.35;
    camera.position.x = damp(camera.position.x, mx * 0.1 + clamp(speed * 0.05, -0.06, 0.06), 3.2, dt);
    camera.position.y = damp(camera.position.y, lerp(tall ? -0.35 : -0.345, tall ? -0.44 : -0.405, o) + my * 0.05 - s.cover * 0.2, 5, dt);
    camera.position.z = still ? cz : damp(camera.position.z, cz, 9, dt);
    camera.lookAt(camera.position.x * 0.45, camera.position.y, 0);
    // the sun crosses the wall as you scroll
    sun.uSun.value.set(lerp(tall ? -0.12 : -0.35, 0.3, o) + (pr - OPEN_AT) * (pr > OPEN_AT ? 0.7 : 0) + mx * 0.02, lerp(-0.42, -0.5, o), still ? 0.8 : ease(clamp01(enter.current * 1.5 - 0.1)) * lerp(0.9, 0.8, o));

    // ---- hero: arrives turning, idles showing its back print, then turns edge-on and joins the rail
    const e = 1 - Math.pow(1 - enter.current, 3.2);
    idleYaw.current = Math.PI + Math.sin(T * 0.42) * 0.42 + (1 - e) * -3.6;
    const edge = Math.PI * 1.5, swap = 0.46, spin = ease(clamp01(open / swap));
    const hy = lerp(idleYaw.current + mx * 0.4, edge, spin), hq = ease(clamp01((open - swap) / (1 - swap)));
    const hx = 0, hyPos = (tall ? 0.075 : -0.012) + (1 - e) * -0.5 + Math.sin(T * 0.9) * 0.012 * (1 - o), hz = 0.3 - (tall ? 0.2 : 0);
    const handed = open >= swap && slots[0].ok; // the hero waits, edge-on, until its place on the rail is ready
    if (heroRef.current) {
      const g = heroRef.current;
      g.visible = !handed;
      g.position.set(hx, hyPos, hz);
      g.rotation.set(my * 0.05, hy, Math.sin(T * 0.6) * 0.012);
      const w = heroSwing.current;
      w.twist = heroTrail[0].step(hy, dt, 0.7); w.x = 0; w.z = heroTrail[1].step(hyPos * 0.4, dt, 0.05) * 0.8;
    }
    Object.assign(heroShade.current!, { x: hx, y: hyPos, z: hz, yaw: hy, show: handed ? 0 : e });

    // ---- which piece faces you: the one under the cursor, else the one nearest the middle
    const mid = ((Math.round(offset.current / S) % n) + n) % n;
    const a = focus ?? (s.hover >= 0 ? s.hover : mid);
    if (a !== active.current) { active.current = a; onActive(a); }
    const edgeX = (camera.position.z + 0.3) * Math.tan((14 * Math.PI) / 180) * (size.width / size.height) + 0.42; // nothing past the edge of the screen is drawn
    const gapFor = tall ? 0.17 : 0.265, wrap = (x: number) => ((x + LOOP / 2) % LOOP + LOOP) % LOOP - LOOP / 2;
    const ax = wrap(a * S - offset.current);
    if (was.current !== focus) { // unwind whole turns so nothing spins its way home
      const q = was.current !== null ? slots[was.current] : null, turns = Math.round(s.spin / TAU) * TAU;
      if (q) { q.yaw -= turns; q.yawTrail.reset(); }
      s.spin = focus === null ? s.spin - turns : 0; s.spinVel = 0; was.current = focus;
    }
    if (focus !== null) { if (!s.dragging) { s.spin += s.spinVel * dt; s.spinVel *= Math.exp(-3 * dt); } } else { s.spin = damp(s.spin, 0, 6, dt); s.spinVel = 0; }

    slots.forEach((q, i) => {
      const g = q.g;
      if (!g) return;
      const foc = focus === i, on = i === a && open > 0.8, base = wrap(i * S - offset.current);
      const d = wrap(base - ax);
      q.gap = damp(q.gap, on || foc ? 0 : Math.sign(d || 1) * gapFor * (focus !== null ? 1.5 : 1), still ? 40 : 6.5, dt);
      // garments slide in along the rail from both sides, nearest first
      const lane = Math.abs(base) / (LOOP / 2), arrive = still ? 1 : 1 - Math.pow(1 - clamp01((open - 0.18 - lane * 0.22) / 0.55), 3);
      const isHero = i === 0 && !still, shownArrive = isHero ? 1 : arrive;
      const railX = base + q.gap + Math.sign(base || 1) * (1 - shownArrive) * 2.6;
      const facing = Math.atan2(camera.position.x - railX, camera.position.z);
      let yaw = foc ? (back ? Math.PI : 0) + s.spin : on ? mx * 0.16 + facing * 0.5 : facing + 1.27 + Math.sin(i * 12.9) * 0.09;
      let x = foc ? 0 : railX, z = foc ? (tall ? 0.42 : 0.62) : on ? 0.13 : focus !== null ? -0.1 : 0, y = foc ? (tall ? -0.02 : -0.1) : 0;
      if (isHero && open < 1) { yaw = lerp(edge - TAU, yaw, hq); x = lerp(hx, x, hq); y = lerp(hyPos, y, hq); z = lerp(hz, z, hq); q.yaw = yaw; q.x = x; q.y = y; q.z = z; }
      if (Math.abs(x - q.x) > LOOP * 0.6) { q.x = x; q.xTrail.reset(); } // wrapped round to the other end, out of sight
      const k = still ? 40 : foc ? 5.2 : 7.5;
      q.x = foc || focus !== null || isHero ? damp(q.x, x, k, dt) : damp(q.x, x, still ? 40 : 14, dt);
      q.y = damp(q.y, y, k, dt); q.z = damp(q.z, z, k, dt); q.yaw = damp(q.yaw, yaw, still ? 40 : foc && s.dragging ? 16 : 5.6, dt);
      q.haze = damp(q.haze, focus !== null && !foc ? 0.86 : 0, 5, dt);
      const lagX = q.xTrail.step(q.x, dt, 0.1);
      g.visible = q.ok && Math.abs(q.x) < edgeX && (!isHero || open >= swap || still);
      // the hook swings on the bar, then the cloth trails behind that
      const lean = clamp(lagX * 0.8, -0.07, 0.07), breeze = still ? 0 : Math.sin(T * 0.8 + i * 1.7) * 0.006;
      g.rotation.set(0, 0, 0); g.rotateZ(lean + breeze); g.rotateY(q.yaw);
      g.position.set(q.x + Math.sin(lean + breeze) * BAR, q.y + (1 - Math.cos(lean + breeze)) * BAR, q.z); // swing from the hook, not the collar
      q.swing.twist = still ? 0 : q.yawTrail.step(q.yaw, dt, 0.6);
      q.swing.x = still ? 0 : lagX * 0.55 * Math.cos(q.yaw); q.swing.z = still ? 0 : lagX * 0.55 * Math.sin(q.yaw);
      Object.assign(q.shade, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, show: g.visible ? 1 - q.haze * 0.7 : 0 });
    });
    if (bar.current) bar.current.position.y = still ? 0 : (1 - ease(clamp01((open - 0.12) / 0.5))) * 0.75;
    if (barHaze.current) barHaze.current.opacity = damp(barHaze.current.opacity, focus !== null ? 0.16 : 1, 5, dt);
    // caption sits under the piece it describes
    if (s.caption) { const px = clamp(((slots[a].x / (camera.position.z * Math.tan((14 * Math.PI) / 180) * (size.width / size.height))) * size.width) / 2, -size.width * 0.33, size.width * 0.33); s.caption.style.transform = `translate3d(${(tall ? 0 : px).toFixed(1)}px,0,0)`; }
  });

  return (
    <>
      <Open bundle={lead} visible={visible} onGo={go} onReady={onReady} />
      {!still && lead && <><group ref={heroRef}><Garment spec={hero} b={lead} shadows={rich} swing={heroSwing} fine /></group>{lead.shadow && <WallShadow tex={lead.shadow} control={heroShade} />}</>}
      <group ref={bar}>
        <mesh position-y={BAR} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.0075, 0.0075, 14, 20]} /><meshStandardMaterial ref={barHaze} transparent color="#55524c" metalness={1} roughness={0.34} /></mesh>
        <mesh position={[0, BAR - 0.13, -0.255]} rotation-z={Math.PI / 2} renderOrder={-2}><planeGeometry args={[0.03, 14]} /><shaderMaterial transparent depthWrite={false} vertexShader="varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }" fragmentShader="varying vec2 v; void main(){ float d = abs(v.x-.5)*2.; gl_FragColor = vec4(.15,.115,.08, .17*(1.-d*d)*(1.-d)); }" /></mesh>
      </group>
      {lead && (stock || still) && slots.map((q, i) => { const o = order[i]; return o < hung && <Piece key={items[i].id} it={items[i]} q={q} color={focus === i ? color : 0} rich={rich} still={still} state={state} index={i} held={focus === i} onPick={onPick} onHung={next} />; })}
    </>
  );
}

type PieceProps = { it: RailItem; q: Slot; color: number; rich: boolean; still: boolean; state: RefObject<RailState>; index: number; held: boolean; onPick: (i: number) => void; onHung: () => void };
/** One garment on the rail. If its model can't be loaded, its photo hangs there instead and everything else carries on. */
const Piece = memo(function Piece({ it, q, color, rich, still, state, index, held, onPick, onHung }: PieceProps) {
  const c = it.colors[color] ?? it.colors[0], [photo, setPhoto] = useState(false), root = useRef<THREE.Group>(null), told = useRef(false);
  const { gl, camera, scene } = useThree();
  const tell = useCallback(() => { if (!told.current) { told.current = true; onHung(); } }, [onHung]);
  const b = useGarment(it.spec, "hanger", true, !it.flat, (e) => { console.error(`[3D] ${it.name}:`, e); setPhoto(true); q.ok = true; tell(); });
  useEffect(() => { if (it.flat) { setPhoto(true); q.ok = true; tell(); } }, [it.flat]); // eslint-disable-line
  useEffect(() => {
    if (!b || !root.current) return;
    let here = true;
    q.haze = still ? 0 : 1; // steps out of the light instead of popping in
    warm(gl, root.current, camera, scene, [b]).then(() => { if (here) { q.ok = true; tell(); } });
    return () => { here = false; };
  }, [b]); // eslint-disable-line
  useEffect(() => () => { q.ok = false; q.g = null; }, [q]);
  const swing = useMemo(() => ({ current: q.swing }), [q]), haze = useMemo(() => ({ get current() { return q.haze; } }) as RefObject<number>, [q]), shade = useMemo(() => ({ current: q.shade }), [q]);
  return (
    <>
      <group ref={(g) => { root.current = g; q.g = g; }} position={[9, 0, 0]} visible={false}>
        <group position-y={it.spec.kind === "tote" ? -0.115 : 0}>
          {b && <Garment spec={{ ...it.spec, hex: c.hex, ink: c.ink }} b={b} shadows={rich} swing={swing} haze={haze} />}
          {photo && c.photo && (it.flat ? <Card front={c.photo} back={c.photoBack} haze={haze} /> : <Photo url={c.photo} haze={haze} />)}
        </group>
        <mesh position={[0, -0.35, 0]} visible={false}
          onPointerOver={(e) => { e.stopPropagation(); if (e.pointerType === "mouse" && state.current) { state.current.hover = index; document.body.style.cursor = "pointer"; } }}
          onPointerOut={() => { if (state.current?.hover === index) state.current.hover = -1; document.body.style.cursor = ""; }}
          onClick={(e) => { e.stopPropagation(); if (e.delta < 6 && !held) onPick(index); }}>
          <boxGeometry args={[0.56, 0.95, 0.16]} />
        </mesh>
      </group>
      {b?.shadow && <WallShadow tex={b.shadow} control={shade} />}
    </>
  );
});
/** The product photo at life size: it was taken with a matching camera, so it sits naturally among its neighbours. */
function Photo({ url, haze }: { url: string; haze: RefObject<number> }) {
  const m = useRef<THREE.MeshBasicMaterial>(null), [t, set] = useState<THREE.Texture | null>(null);
  useEffect(() => { let on = true, x: THREE.Texture | null = null; new THREE.TextureLoader().loadAsync(url).then((v) => { x = v; v.colorSpace = THREE.SRGBColorSpace; if (on) set(v); else v.dispose(); }, () => {}); return () => { on = false; x?.dispose(); }; }, [url]);
  useFrame(() => { if (m.current) { m.current.opacity = 1 - (haze.current ?? 0) * 0.85; m.current.alphaTest = 0.5 * m.current.opacity; } });
  return t && <mesh position={[0, -0.355, 0]}><planeGeometry args={[0.7, 0.933]} /><meshBasicMaterial ref={m} map={t} transparent alphaTest={0.5} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}
/** A photographed piece on the rail: a 3 by 4 print on a thread, with the back photo on its back. */
function Card({ front, back, haze }: { front: string; back: string | null; haze: RefObject<number> }) {
  const [maps, set] = useState<(THREE.Texture | null)[]>([]), mats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  useEffect(() => {
    let on = true; const made: THREE.Texture[] = [];
    const get = (u: string | null) => (u ? new THREE.TextureLoader().loadAsync(small(u)).then((v) => {
      const i = v.image as HTMLImageElement, a = i.width / i.height / 0.75; // fills the print, cropped evenly like a photo in a frame
      v.colorSpace = THREE.SRGBColorSpace; v.anisotropy = 4;
      if (a > 1) { v.repeat.x = 1 / a; v.offset.x = (1 - 1 / a) / 2; } else { v.repeat.y = a; v.offset.y = (1 - a) / 2; }
      if (on) made.push(v); else v.dispose();
      return v;
    }, () => null) : Promise.resolve(null));
    void Promise.all([get(front), get(back)]).then((m) => { if (on) set(m); });
    return () => { on = false; made.forEach((x) => x.dispose()); };
  }, [front, back]);
  useFrame(() => mats.current.forEach((m) => { if (m) m.opacity = 1 - (haze.current ?? 0) * 0.85; }));
  const face = (i: number) => <mesh position={[0, 0, i ? -0.002 : 0.002]} rotation-y={i ? Math.PI : 0}><planeGeometry args={[0.54, 0.72]} /><meshBasicMaterial key={maps[i]?.uuid ?? "none"} ref={(m) => { mats.current[i] = m; }} map={maps[i] ?? null} color={maps[i] ? "#ffffff" : "#e9e5dc"} transparent toneMapped={false} /></mesh>;
  return (
    <group position={[0, -0.384, 0]}>
      <mesh><boxGeometry args={[0.57, 0.75, 0.003]} /><meshStandardMaterial ref={(m) => { mats.current[2] = m as unknown as THREE.MeshBasicMaterial; }} color="#f4f1ea" roughness={0.9} transparent /></mesh>
      {face(0)}{face(1)}
      {[-0.16, 0.16].map((x) => <mesh key={x} position={[x / 2, 0.458, 0]} rotation-z={x > 0 ? 0.88 : -0.88}><cylinderGeometry args={[0.0016, 0.0016, 0.21, 5]} /><meshStandardMaterial color="#1a1a1a" /></mesh>)}
    </group>
  );
}
/** The picture service's 640-pixel copy is plenty for a print on the rail. */
const small = (u: string) => `/_next/image?url=${encodeURIComponent(u)}&w=640&q=75`;
