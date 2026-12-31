import { UserError } from "./http";

/** Validates that a buffer is a self-contained glTF 2.0 binary (.glb) and returns its JSON descriptor. */
export function checkGlb(b: Buffer) {
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2) {
    throw new UserError("That isn't a GLB file. Export as glTF 2.0 binary (.glb).");
  }
  const totalLen = b.readUInt32LE(8);
  const jsonLen = b.readUInt32LE(12);
  const chunkType = b.readUInt32LE(16);
  if (totalLen > b.length || jsonLen === 0 || 20 + jsonLen > b.length || chunkType !== 0x4e4f534a) {
    throw new UserError("This GLB is incomplete or damaged. Export it again.");
  }
  let json;
  try {
    json = JSON.parse(b.toString("utf8", 20, 20 + jsonLen));
  } catch {
    throw new UserError("This GLB is damaged. Export it again.");
  }
  if (JSON.stringify([json.buffers, json.images]).match(/"uri":"(?!data:)/)) {
    throw new UserError("This GLB points to outside files. Export with textures embedded.");
  }
  return json as { materials?: { name?: string }[]; meshes?: unknown[] };
}
