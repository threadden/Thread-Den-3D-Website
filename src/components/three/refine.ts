import * as THREE from "three";

/** Hands the thread back every few milliseconds so scrolling and taps never wait for this. */
const breathe = () => new Promise<void>((ok) => setTimeout(ok, 0));
const pace = () => { let t = performance.now(); return () => { if (performance.now() - t < 6) return false; t = performance.now(); return true; }; };

/**
 * Splits every triangle into four and rounds the new points off along the surface normals (Phong tessellation).
 * Done in the browser, in small slices, so close views get smooth outlines without a bigger download or a frozen page.
 */
export function refine(src: THREE.BufferGeometry): Promise<THREE.BufferGeometry> {
  return (src.userData.refining ??= build(src).then((g) => (src.userData.fine = g)));
}
async function build(src: THREE.BufferGeometry): Promise<THREE.BufferGeometry> {
  const index = src.index;
  if (!index) return src;
  const late = pace();
  const names = Object.keys(src.attributes), n0 = src.attributes.position.count, mid = new Map<number, number>(), pairs: number[] = [], tri = new Uint32Array(index.count * 4);
  const half = (a: number, b: number) => { const k = a < b ? a * n0 + b : b * n0 + a; let m = mid.get(k); if (m === undefined) { m = n0 + pairs.length / 2; pairs.push(a, b); mid.set(k, m); } return m; };
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2), ab = half(a, b), bc = half(b, c), ca = half(c, a);
    tri.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], i * 4);
    if (i % 768 === 0 && late()) await breathe();
  }
  const out = new THREE.BufferGeometry(), N = n0 + pairs.length / 2;
  for (const name of names) {
    const s = src.attributes[name] as THREE.BufferAttribute, w = s.itemSize, d = new Float32Array(N * w);
    for (let i = 0; i < n0; i++) { for (let k = 0; k < w; k++) d[i * w + k] = s.getComponent(i, k); if (i % 512 === 0 && late()) await breathe(); }
    for (let i = 0; i < pairs.length; i += 2) { for (let k = 0; k < w; k++) d[(n0 + i / 2) * w + k] = (d[pairs[i] * w + k] + d[pairs[i + 1] * w + k]) / 2; if (i % 1024 === 0 && late()) await breathe(); }
    out.setAttribute(name, new THREE.BufferAttribute(d, w));
  }
  const p = out.attributes.position.array as Float32Array, q = out.attributes.normal.array as Float32Array;
  for (let i = 0; i < pairs.length; i += 2) {
    const m = (n0 + i / 2) * 3, move = [0, 0, 0];
    for (const e of [pairs[i] * 3, pairs[i + 1] * 3]) { const h = (p[e] - p[m]) * q[e] + (p[e + 1] - p[m + 1]) * q[e + 1] + (p[e + 2] - p[m + 2]) * q[e + 2]; for (let k = 0; k < 3; k++) move[k] += h * q[e + k] * 0.42; }
    for (let k = 0; k < 3; k++) p[m + k] += move[k];
    const l = Math.hypot(q[m], q[m + 1], q[m + 2]) || 1; for (let k = 0; k < 3; k++) q[m + k] /= l;
    if (i % 1024 === 0 && late()) await breathe();
  }
  out.setIndex(new THREE.BufferAttribute(N > 65535 ? tri : new Uint16Array(tri), 1));
  out.computeBoundingSphere();
  return out;
}
