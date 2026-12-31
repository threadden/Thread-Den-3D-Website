import { readPublicUpload } from "@/lib/storage";

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[0-9a-f-]{36}\.(webp|glb)$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const f = await readPublicUpload(name);
    return new Response(new Uint8Array(f), {
      headers: {
        "Content-Type": name.endsWith("glb") ? "model/gltf-binary" : "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
