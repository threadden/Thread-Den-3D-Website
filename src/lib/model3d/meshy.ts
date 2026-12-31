import "server-only";
import type { Angle } from "@/db/schema";
import { type Provider, ProviderError, type Reading, type Trouble } from "./provider";

/**
 * Meshy, Multi-Image to 3D, API v2.  https://docs.meshy.ai/api/v2/multi-image-to-3d
 * The key is read here, on the server, and goes nowhere but Meshy.
 */
const env = () => ({ key: process.env.MESHY_API_KEY?.trim(), base: (process.env.MESHY_API_BASE || "https://api.meshy.ai").replace(/\/$/, ""), model: process.env.MESHY_MODEL || "meshy-7.5" });
type Fail = { type?: string; code?: string | null; message?: string };
type Task = { id: string; status: "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED"; progress?: number; created_at?: number; preceding_tasks?: number; consumed_credits?: number; task_error?: Fail | null; output?: { model_urls?: { glb?: string } } | null };

const seconds = (r: Response) => Math.min(120, Math.max(1, Number(r.headers.get("retry-after")) || 5));
function explain(status: number, f: Fail, wait: number): Trouble {
  const c = f.code ?? "";
  if (status === 401 || c.startsWith("api_key")) return { kind: "setup", message: "Meshy didn't accept the API key. Check MESHY_API_KEY in .env.local, then restart the shop." };
  if (c === "plan_upgrade_required") return { kind: "setup", message: "Meshy's API needs a Pro plan or higher. Upgrade the plan on meshy.ai, then try again." };
  if (c === "credit_limit_reached") return { kind: "credits", message: "This API key has reached the credit limit set for it on meshy.ai. Raise the limit, then try again." };
  if (status === 402) return { kind: "credits", message: "The Meshy account doesn't have enough credits. Add credits on meshy.ai, then try again. Nothing was charged." };
  if (c.startsWith("moderation")) return { kind: "photos", message: "Meshy's content check refused these photos. Use photos of the garment alone, on a hanger or laid flat, without people or brand logos." };
  if (status === 403) return { kind: "setup", message: "Meshy refused this request. Check the API key's permissions and allowed addresses on meshy.ai." };
  if (status === 429) return { kind: "busy", message: "Meshy is busy with other models. Yours is waiting for a free place.", again: true, wait };
  if (status >= 500) return { kind: "service", message: "Meshy is having trouble right now. Try again in a few minutes.", again: true, wait: Math.max(wait, 10), unsure: true };
  if (status === 404) return { kind: "gone", message: "Meshy no longer has this model. Generate it again." };
  if (c === "input_file_invalid" || c === "input_download_failed") return { kind: "photos", message: "Meshy couldn't read one of the photos. Replace it with a new JPG or PNG, then try again." };
  return { kind: "service", message: `Meshy refused the request: ${(f.message ?? `error ${status}`).slice(0, 200)}` };
}
async function call(path: string, init: RequestInit = {}, limit = 30_000) {
  const { key, base } = env();
  if (!key) throw new ProviderError({ kind: "setup", message: "3D generation isn't connected yet. Add MESHY_API_KEY to .env.local and restart the shop." });
  let r: Response;
  try { r = await fetch(`${base}/openapi/v2${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store", signal: AbortSignal.timeout(limit) }); }
  catch (e) {
    console.error("[model] Meshy can't be reached:", e instanceof Error ? e.message : e);
    throw new ProviderError({ kind: "network", message: "The connection to Meshy was lost. Check the internet connection, then try again.", again: true, unsure: true });
  }
  if (r.ok || r.status === 409) return r;
  const f = (await r.json().catch(() => ({}))) as Fail, t = explain(r.status, f, seconds(r));
  console.error(`[model] Meshy answered ${r.status} ${f.code ?? ""}: ${f.message ?? ""}`);
  throw new ProviderError(t);
}
/** Why a finished task failed, in words that say what to do next. Meshy doesn't charge for failed tasks. */
function taskTrouble(f: Fail | null | undefined): Trouble {
  if (f?.code === "image_too_complex") return { kind: "photos", message: "The photos are too busy for Meshy to follow. Use a plain background with only the garment in the picture." };
  if (f?.code?.startsWith("moderation_blocked") || f?.code === "provider_content_refused") return explain(403, { code: "moderation" }, 0);
  if (f?.type === "invalid_input") return { kind: "photos", message: `Meshy couldn't make a model from these photos${f.message ? ` (${f.message.slice(0, 160).replace(/\.$/, "")})` : ""}. Try clearer photos or more angles.` };
  if (f?.type === "timeout") return { kind: "timeout", message: "Meshy ran out of time on this one. Credits aren't used for failed models, so try again.", again: true };
  return { kind: "service", message: "Meshy couldn't finish this model because of a problem on their side. Credits aren't used for failed models, so try again.", again: true };
}
/** Meshy wants the front first, then the left, back and right. */
const ORDER: Angle[] = ["front", "left", "back", "right", "other"];

export const meshy: Provider = {
  id: "meshy", name: "Meshy", site: "https://www.meshy.ai",
  ready: () => !!env().key,
  cost: { credits: 30, note: "Meshy's list price for a textured model made from several photos" },
  photos: 4,
  async create(images) {
    const sorted = [...images].sort((a, b) => ORDER.indexOf(a.angle) - ORDER.indexOf(b.angle));
    const r = await call("/multi-image-to-3d", { method: "POST", body: JSON.stringify({
      image_urls: sorted.map((i) => i.data), ai_model: env().model, should_texture: true, texture_model: "meshy-7", texture_resolution: "2k",
      image_enhancement: false, // use the photos exactly as they are: redrawing them could change a print
      enable_pbr: false, should_remesh: true, topology: "triangle", target_polycount: 50000, target_formats: ["glb"],
    }) }, 60_000);
    const t = (await r.json().catch(() => null)) as Task | null;
    if (!t?.id) throw new ProviderError({ kind: "service", message: "Meshy's answer couldn't be read. Try again in a few minutes.", again: true, unsure: true });
    return { task: t.id, wait: seconds(r) };
  },
  async read(task) {
    const r = await call(`/tasks/${encodeURIComponent(task)}`), t = (await r.json().catch(() => null)) as Task | null;
    if (!t?.status) throw new ProviderError({ kind: "service", message: "Meshy's answer couldn't be read.", again: true });
    const state = ({ PENDING: "queued", IN_PROGRESS: "working", SUCCEEDED: "done", FAILED: "failed", CANCELED: "cancelled" } as const)[t.status] ?? "working";
    return { state, wait: seconds(r), credits: t.consumed_credits ?? null, model: t.output?.model_urls?.glb, progress: state === "working" && typeof t.progress === "number" ? Math.min(100, Math.max(0, Math.round(t.progress))) : null, ahead: state === "queued" && typeof t.preceding_tasks === "number" ? t.preceding_tasks : null, error: state === "failed" ? taskTrouble(t.task_error) : undefined } satisfies Reading;
  },
  async cancel(task) { return (await call(`/tasks/${encodeURIComponent(task)}`, { method: "DELETE" })).status !== 409; },
  async since(t) {
    const j = (await (await call("/tasks?type=multi-image-to-3d&page_size=20")).json()) as { data?: Task[] };
    return (j.data ?? []).filter((x) => (x.created_at ?? 0) >= +t - 2000).map((x) => x.id);
  },
  async balance() { try { return ((await (await call("/balance", {}, 8000)).json()) as { balance?: number }).balance ?? null; } catch { return null; } },
};
export const provider = (): Provider => meshy;
