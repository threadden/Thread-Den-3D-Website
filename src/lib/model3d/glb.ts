import "server-only";
import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, getBounds, meshopt, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { UserError } from "../http";
import { checkGlb } from "../storage";

const MOST = 80_000; // triangles
/**
 * Opens a GLB completely, so a broken one is caught here and not on a customer's phone, then makes it light:
 * unused data removed, textures as WebP up to 2048 pixels, geometry compressed with meshopt.
 */
export async function tidyModel(body: Buffer, ai: boolean): Promise<{ body: Buffer; triangles: number }> {
  checkGlb(body);
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const doc = await io.readBinary(new Uint8Array(body)).catch((e) => { console.error("[model] unreadable GLB:", e); throw new UserError("This 3D model can't be opened. Export it again without Draco compression."); });
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root = doc.getRoot(), count = () => root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + Math.floor((p.getIndices()?.getCount() ?? p.getAttribute("POSITION")?.getCount() ?? 0) / 3), 0);
  const scene = root.getDefaultScene() ?? root.listScenes()[0], box = scene && getBounds(scene), size = box ? box.max.map((x, i) => x - box.min[i]) : [];
  if (count() < 50 || !size.every(Number.isFinite) || Math.max(0, ...size) < 1e-6) throw new UserError("This 3D model is empty.");
  if (ai) for (const m of root.listMaterials()) { m.setName("photo").setMetallicFactor(0).setRoughnessFactor(0.92).setMetallicRoughnessTexture(null); } // cloth, never metal, and never tinted
  await doc.transform(dedup(), prune({ keepAttributes: true }), weld());
  if (count() > MOST) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: MOST / count(), error: 0.002 }));
  const triangles = count();
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048], quality: 88 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  return { body: Buffer.from(await io.writeBinary(doc)), triangles };
}
