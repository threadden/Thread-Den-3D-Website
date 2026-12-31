"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { texturesOf, type Bundle } from "./bundle";
import { RAY, sun, WALL_Z, WINDOW_GLSL } from "./cloth";

/** Soft studio light built from panels: nothing is downloaded. The key light is the sun through the window. */
export function StudioLight({ shadows, size = 1024 }: { shadows: boolean; size?: number }) {
  return (
    <>
      <Room />
      <directionalLight position={[-2.2, 2.4, 3.6]} intensity={2.5} color="#fffdf9" castShadow={shadows} shadow-mapSize={[size, size]} shadow-radius={3} shadow-bias={-0.0006} shadow-normalBias={0.006}>
        <orthographicCamera attach="shadow-camera" args={[-2.2, 2.2, 1.3, -1.5, 0.5, 8]} />
      </directionalLight>
      <directionalLight position={[-3.4, 0.4, 0.5]} intensity={0.9} color="#fffaf2" />
    </>
  );
}
const PANELS: [number, string, [number, number, number], [number, number]][] = [[2.4, "#fffefa", [-5, 2, 2], [4, 6]], [1, "#eef2ff", [5, 1, 1], [3, 6]], [2, "#ffffff", [0, 5, -3], [8, 3]], [0.5, "#d9cfc0", [0, -4, 1], [8, 8]]];
/** Four light panels, photographed once into a small reflection map. */
function Room() {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const room = new THREE.Scene(), quad = new THREE.PlaneGeometry(), pm = new THREE.PMREMGenerator(gl);
    room.background = new THREE.Color("#7f7b75");
    const mats = PANELS.map(([k, c, at, [w, h]]) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false }), o = new THREE.Mesh(quad, m); o.position.set(...at); o.scale.set(w, h, 1); o.lookAt(0, 0, 0); room.add(o); return m; });
    const rt = pm.fromScene(room, 0, 0.1, 100, { size: 64 });
    scene.environment = rt.texture;
    pm.dispose(); quad.dispose(); mats.forEach((m) => m.dispose());
    return () => { scene.environment = null; rt.dispose(); };
  }, [gl, scene]);
  return null;
}

/**
 * Watches the frame rate. When a device struggles it lowers sharpness one step at a time, and undoes a step that
 * didn't help (a screen capped at 30 Hz is not a slow one). If even that is hopeless, it reports back.
 */
export function KeepSmooth({ max, onHopeless }: { max: number; onHopeless?: () => void }) {
  const setDpr = useThree((s) => s.setDpr), m = useRef({ n: 0, t: 0, skip: 30, dpr: 0, before: 0, bad: 0, done: false });
  useFrame((_, dt) => {
    const q = m.current;
    if (q.dpr === 0) q.dpr = Math.min(window.devicePixelRatio, max);
    if (q.skip-- > 0) return;
    if (dt > 0.3) { q.n = q.t = 0; if (++q.bad > 12) { q.bad = -1e9; onHopeless?.(); } return; } // one long gap is a pause; a dozen in a row is a slideshow
    q.n++; q.t += dt;
    if (q.t < 1.6) return;
    const fps = q.n / q.t;
    q.n = q.t = 0;
    if (fps > 12) q.bad = Math.min(q.bad, 0); else if ((q.bad += 4) > 12) { q.bad = -1e9; onHopeless?.(); }
    if (q.done) return;
    const put = (d: number) => { q.dpr = d; q.skip = 12; setDpr(d); };
    if (q.before && fps < q.before * 1.1 && fps > 24) { q.done = true; return put(Math.min(window.devicePixelRatio, max, q.dpr / 0.8)); }
    q.before = 0;
    if (fps < 45 && q.dpr > 0.85) { q.before = fps; put(Math.max(0.85, q.dpr * 0.8)); }
  });
  return null;
}

/** Tells the page when the graphics context goes away. The page then builds a fresh one, which works on every browser. */
export function WatchContext({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement, f = (e: Event) => { e.preventDefault(); onLost(); };
    el.addEventListener("webglcontextlost", f);
    return () => el.removeEventListener("webglcontextlost", f);
  }, [gl, onLost]);
  return null;
}

const frame = () => new Promise<void>((ok) => { const t = setTimeout(ok, 60); requestAnimationFrame(() => { clearTimeout(t); ok(); }); });
const sent = new WeakMap<THREE.WebGLRenderer, WeakSet<THREE.Texture>>();
/** Uploads pictures one per frame and compiles shaders in the background, so nothing stalls when a garment first appears. */
export async function warm(gl: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, bundles: Bundle[]) {
  let done = sent.get(gl);
  if (!done) sent.set(gl, (done = new WeakSet()));
  for (const t of bundles.flatMap(texturesOf)) { if (done.has(t)) continue; if (gl.getContext().isContextLost()) return; gl.initTexture(t); done.add(t); await frame(); }
  await gl.compileAsync(what, camera, what === scene ? null : scene);
}
/** Prepares everything in the scene, starts it, and reports once it has really been drawn. */
export function Open({ bundle, visible, onGo, onReady }: { bundle: Bundle | null; visible: boolean; onGo: () => void; onReady: () => void }) {
  const { gl, scene, camera } = useThree(), n = useRef(-1);
  useEffect(() => {
    if (!bundle || n.current >= 0) return;
    let here = true;
    warm(gl, scene, camera, scene, [bundle]).then(() => { if (!here) return; n.current = 0; onGo(); });
    return () => { here = false; };
  }, [bundle, gl, scene, camera]); // eslint-disable-line
  useEffect(() => { if (!visible && bundle) onReady(); }, [visible, bundle]); // eslint-disable-line
  useFrame((s) => { if (n.current < 0 || n.current > 2) return; s.invalidate(); if (++n.current === 2) onReady(); });
  return null;
}

const quad = "varying vec3 vWorld; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }";
/** The wall is the page itself. This only lays shade on it, so type painted there is lit like everything else. */
export function Wall({ shade = 0.17 }: { shade?: number }) {
  const m = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...sun, uShade: { value: shade } }, vertexShader: quad, fragmentShader: `varying vec3 vWorld; uniform float uShade; ${WINDOW_GLSL}
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
    void main(){ float l = mix(1., windowLight(vWorld), uSun.z); float t = n(vWorld.xy*5.)*.5+n(vWorld.xy*23.)*.3+n(vWorld.xy*90.)*.2;
      float a = uShade*(1.-l)*mix(.82, 1.14, t)+(t-.5)*.035+smoothstep(.3, 2.2, length(vWorld.xy*vec2(.8, 1.)+vec2(0., .3)))*.05;
      gl_FragColor = vec4(.16, .125, .09, clamp(a, 0., 1.)); }` }), [shade]);
  useEffect(() => () => m.dispose(), [m]);
  return <mesh position={[0, -0.2, WALL_Z - 0.01]} renderOrder={-3} material={m}><planeGeometry args={[14, 9]} /></mesh>;
}

/** Soft silhouette thrown on the wall. Cheap enough for phones, and never bands like a shadow map. */
export function WallShadow({ tex, control }: { tex: THREE.Texture; control: RefObject<{ x: number; y: number; z: number; yaw: number; show: number } | null> }) {
  const ref = useRef<THREE.Mesh>(null);
  const m = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uMap: { value: tex }, uA: { value: 0 }, uBlur: { value: 0 } }, vertexShader: quad, fragmentShader: "varying vec2 vUv; uniform sampler2D uMap; uniform float uA, uBlur; void main(){ vec2 q = vUv; float a = texture2D(uMap, q, uBlur).a*.4; float r = .006*exp2(uBlur); a += .15*(texture2D(uMap, q+vec2(r,0.), uBlur).a+texture2D(uMap, q-vec2(r,0.), uBlur).a+texture2D(uMap, q+vec2(0.,r), uBlur).a+texture2D(uMap, q-vec2(0.,r), uBlur).a); vec2 e = smoothstep(0., .08, q)*smoothstep(0., .08, 1.-q); gl_FragColor = vec4(.15, .115, .08, a*e.x*e.y*uA); }" }), [tex]);
  useEffect(() => () => m.dispose(), [m]);
  useFrame(() => {
    const c = control.current, o = ref.current;
    if (!c || !o) return;
    o.visible = c.show > 0.01;
    const far = Math.min(0.75, Math.max(0, c.z - WALL_Z)), thin = Math.abs(Math.cos(c.yaw)) + 0.3 * Math.abs(Math.sin(c.yaw));
    o.position.set(c.x + (RAY.x / -RAY.z) * far, c.y - 0.36875 + (RAY.y / -RAY.z) * far * 0.8, WALL_Z);
    o.scale.set(Math.min(1.05, thin) * (1 + far * 0.12), 1 + far * 0.12, 1);
    m.uniforms.uBlur.value = far * 4.2;
    m.uniforms.uA.value = c.show * (0.46 - far * 0.34);
  });
  return <mesh ref={ref} renderOrder={-2} material={m}><planeGeometry args={[1.1, 1.2375]} /></mesh>;
}
