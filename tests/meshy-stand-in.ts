/** A stand-in for Meshy's API v2, written from its documentation, so tests never use the real service or spend credits. */
import { createServer, type Server } from "node:http";

export type Mode = "ok" | "stuck" | "down" | "busy" | "poor" | "badkey" | "lost" | "taskfail" | "badfile" | "nofile" | "queue" | "cutoff";
type Task = { id: string; mode: Mode; reads: number; created: number };
const KNOWN = ["image_urls", "ai_model", "should_texture", "texture_model", "texture_resolution", "image_enhancement", "enable_pbr", "should_remesh", "topology", "target_polycount", "target_formats"];

export function standIn(port: number, key: string, glb: () => Buffer, wait = 1) {
  const s = { mode: "ok" as Mode, creates: 0, tasks: [] as Task[], last: null as null | { image_urls: string[]; [k: string]: unknown }, busyLeft: 0, badLeft: 0, balance: 1000 };
  const base = `http://localhost:${port}`;
  const view = (t: Task) => {
    const n = t.reads, st = t.mode === "stuck" ? (n < 1 ? "PENDING" : "IN_PROGRESS") : t.mode === "queue" ? "PENDING" : n < 1 ? "PENDING" : n < 4 ? "IN_PROGRESS" : t.mode === "taskfail" ? "FAILED" : "SUCCEEDED";
    return { id: t.id, type: "multi-image-to-3d", status: st, progress: st === "SUCCEEDED" ? 100 : st === "IN_PROGRESS" ? Math.min(95, n * 30) : 0, created_at: t.created, preceding_tasks: st === "PENDING" ? 2 : 0, consumed_credits: st === "FAILED" ? 0 : 30,
      task_error: st === "FAILED" ? { type: "invalid_input", code: "image_too_complex", message: "The image is too complex.", doc_url: null } : null, output: st === "SUCCEEDED" ? { model_urls: { glb: `${base}/files/${t.id}.glb?n=${n}` } } : null };
  };
  const server: Server = createServer((q, r) => {
    const parts: Buffer[] = [];
    q.on("data", (d) => parts.push(d)); q.on("end", () => {
      const json = (code: number, b: unknown, h: Record<string, string> = {}) => { r.writeHead(code, { "Content-Type": "application/json", "Retry-After": String(wait), ...h }); r.end(JSON.stringify(b)); };
      const url = new URL(q.url!, base), body = Buffer.concat(parts).toString();
      if (url.pathname === "/_set") { Object.assign(s, JSON.parse(body)); return json(200, {}); }
      if (url.pathname === "/_state") return json(200, { ...s, last: s.last && { ...s.last, image_urls: s.last.image_urls.map((u) => u.slice(0, 30)) } });
      if (url.pathname.startsWith("/files/")) {
        const t = s.tasks.find((x) => url.pathname.includes(x.id))!;
        if ((t.mode === "nofile" || t.mode === "cutoff" || t.mode === "badfile") && s.badLeft-- > 0) {
          if (t.mode === "nofile") { r.writeHead(503); return r.end(); }
          if (t.mode === "badfile") { r.writeHead(200); return r.end("<html>not a model</html>"); }
          const g = glb(); r.writeHead(200, { "Content-Length": g.length }); r.write(g.subarray(0, g.length / 2)); return setTimeout(() => r.destroy(), 30);
        }
        r.writeHead(200, { "Content-Type": "model/gltf-binary" }); return r.end(glb());
      }
      if (s.mode === "down") return json(503, { type: "service_unavailable", code: "service_unavailable", message: "Try later", doc_url: null });
      if (q.headers.authorization !== `Bearer ${key}` || s.mode === "badkey") return json(401, { type: "authentication_error", code: "api_key_invalid", message: "Invalid API key", doc_url: null });
      const p = url.pathname.replace("/openapi/v2", "");
      if (p === "/balance") return json(200, { balance: s.balance, monthly_credits: s.balance, permanent_credits: 0, monthly_resets_at: null });
      if (p === "/multi-image-to-3d" && q.method === "POST") {
        const b = JSON.parse(body), odd = Object.keys(b).find((k) => !KNOWN.includes(k));
        if (odd) return json(400, { type: "invalid_input", code: "parameter_unknown", message: `Unknown parameter ${odd}`, doc_url: null });
        if (!(b.image_urls?.length >= 1 && b.image_urls.length <= 4) || b.image_urls.some((u: string) => !/^data:image\/(jpeg|png|webp);base64,/.test(u))) return json(400, { type: "invalid_input", code: "parameter_invalid_value", message: "image_urls", doc_url: null });
        if (b.should_texture && !["meshy-7", "meshy-n1"].includes(b.texture_model)) return json(400, { type: "invalid_input", code: "parameter_missing", message: "texture_model", doc_url: null });
        if (s.mode === "poor") return json(402, { type: "insufficient_credits", code: "insufficient_credits", message: "Not enough credits", doc_url: null });
        if (s.mode === "busy" && s.busyLeft-- > 0) return json(429, { type: "rate_limited", code: "concurrent_task_limit_reached", message: "Too many tasks", doc_url: null });
        s.creates++; s.last = b;
        const t: Task = { id: `task_${Date.now()}_${s.creates}`, mode: s.mode, reads: 0, created: Date.now() };
        s.tasks.unshift(t);
        if (s.mode === "lost") { s.mode = "ok"; t.mode = "ok"; return q.socket.destroy(); } // made, but the answer never arrives
        return json(202, view(t), { Location: `/openapi/v2/tasks/${t.id}` });
      }
      if (p === "/tasks") return json(200, { data: s.tasks.map(view), has_more: false });
      const t = s.tasks.find((x) => p === `/tasks/${x.id}`);
      if (!t) return json(404, { type: "not_found", code: "task_not_found", message: "Not found", doc_url: null });
      if (q.method === "DELETE") { if (view(t).status !== "PENDING") return json(409, { type: "conflict", code: "task_in_progress", message: "Task has started", doc_url: null }); s.tasks.splice(s.tasks.indexOf(t), 1); setTimeout(() => { r.writeHead(200); r.end(); }, 1500); return; } // gone at once and for good, while the answer may still be on its way
      const v = view(t); t.reads++; json(200, v);
    });
  }).listen(port);
  return { state: s, server };
}
