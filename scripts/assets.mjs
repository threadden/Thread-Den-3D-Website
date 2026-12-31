/**
 * Prepares 3D files for the web: `npm run assets`
 *  - lighter garments for the rail and for phones  -> public/models/lite
 *  - prints as WebP, one for close-ups and one for everything else -> public/prints/hi, public/prints/lite
 *  - smaller stitch and seam maps -> public/textures/lite
 *  - src/components/three/assets.json: size and version of each file. Sizes give the loader real progress,
 *    versions make browsers fetch a file again only when it has changed.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize, meshopt, prune, weld } from "@gltf-transform/functions";
import { compactPrimitive } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const pub = "public";
for (const d of ["models/lite", "prints/hi", "prints/lite", "textures/lite"]) mkdirSync(`${pub}/${d}`, { recursive: true });
const files = (d, re) => readdirSync(`${pub}/${d}`).filter((f) => re.test(f));

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const compact = () => (doc) => doc.getRoot().listMeshes().forEach((m) => m.listPrimitives().forEach((p) => compactPrimitive(p)));
/**
 * Fewer triangles where cloth is flat, every one kept near an edge: hems and cuffs are folded double there,
 * and thinning them shows as nicks. Fold shading and normals count towards the error, so creases stay too.
 */
function thin(prim, ratio, rings) {
  const P = prim.getAttribute("POSITION"), n = P.getCount(), pos = new Float32Array(P.getArray()), idx = new Uint32Array(prim.getIndices().getArray());
  const ids = new Map(), id = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`; if (!ids.has(k)) ids.set(k, ids.size); id[i] = ids.get(k); }
  const uses = new Map(), near = Array.from({ length: ids.size }, () => []);
  for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = id[idx[i + e]], b = id[idx[i + ((e + 1) % 3)]], k = a < b ? `${a}_${b}` : `${b}_${a}`; uses.set(k, (uses.get(k) ?? 0) + 1); near[a].push(b); near[b].push(a); }
  const keep = new Uint8Array(ids.size);
  let front = new Set([...uses].filter(([, c]) => c === 1).flatMap(([k]) => k.split("_").map(Number)));
  for (let r = 0; r <= rings; r++) { const next = new Set(); for (const v of front) { if (keep[v]) continue; keep[v] = 1; near[v].forEach((x) => next.add(x)); } front = next; }
  const lock = new Uint8Array(n).map((_, i) => keep[id[i]]);
  const N = prim.getAttribute("NORMAL"), C = prim.getAttribute("COLOR_0"), w = C ? 5 : 3, at = new Float32Array(n * w), t = [];
  for (let i = 0; i < n; i++) { N.getElement(i, t); at.set(t.slice(0, 3), i * w); if (C) { C.getElement(i, t); at.set(t.slice(0, 2), i * w + 3); } }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, w, C ? [0.35, 0.35, 0.35, 0.5, 0.5] : [0.35, 0.35, 0.35], lock, Math.floor((idx.length * ratio) / 3) * 3, 0.02);
  prim.setIndices(prim.getIndices().clone().setArray(out));
}
const tris = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
for (const f of files("models", /\.glb$/)) {
  const doc = await io.read(`${pub}/models/${f}`), before = tris(doc);
  await doc.transform(dequantize(), weld());
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (p.getIndices().getCount() > 3000) thin(p, 0.4, 4);
  await doc.transform(compact(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await io.write(`${pub}/models/lite/${f}`, doc);
  console.log(f.padEnd(24), before, "->", tris(doc), "triangles");
}
for (const f of files("prints", /\.png$/)) {
  // Only the shape of the ink matters (its colour comes from the product), so one grey channel is enough:
  // smaller to download and a quarter of the graphics memory.
  const to = f.replace(".png", ".webp"), src = await sharp(`${pub}/prints/${f}`).ensureAlpha().extractChannel(3).png().toBuffer();
  await sharp(src).webp({ quality: 88, effort: 6 }).toFile(`${pub}/prints/hi/${to}`);
  await sharp(src).resize({ width: 700, height: 900, fit: "inside", withoutEnlargement: true }).webp({ quality: 84, effort: 6 }).toFile(`${pub}/prints/lite/${to}`);
}
for (const f of files("textures", /^detail-.*\.webp$/)) await sharp(`${pub}/textures/${f}`).resize({ width: 1536 }).webp({ quality: 86, effort: 6 }).toFile(`${pub}/textures/lite/${f}`);

const list = {};
for (const d of ["models", "models/lite", "prints/hi", "prints/lite", "textures", "textures/lite"]) for (const f of files(d, /\.(glb|webp|png)$/)) {
  const b = readFileSync(`${pub}/${d}/${f}`);
  list[`/${d}/${f}`] = [b.length, createHash("sha1").update(b).digest("hex").slice(0, 8)];
}
writeFileSync("src/components/three/assets.json", JSON.stringify(list, null, 0).replace(/\],/g, "],\n") + "\n");
