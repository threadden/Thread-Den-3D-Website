"use client";
import { Minus, Plus, RotateCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Angle } from "@/db/schema";
import { ANGLES } from "@/lib/config";
import type { JobView, Overview } from "@/lib/model3d/jobs";
import { Loader } from "../brand/loader";
import { Safe3D } from "../three/safe";
import type { Handle, Light } from "./model-inspector";
import { Pill } from "./ui";

const Inspector = dynamic(() => import("./model-inspector"), { ssr: false });
export type Subject = { key: string; id?: string; name: string; photos: { url: string | null; preview: string; angle: Angle }[]; changed: boolean };
const LIGHTS: [Light, string][] = [["studio", "Studio"], ["day", "Daylight"], ["lamp", "Lamp"], ["side", "Side light"]];
const VIEWS: [Angle, string, number][] = [["front", "Front", 0], ["left", "Left", -Math.PI / 2], ["back", "Back", Math.PI], ["right", "Right", Math.PI / 2]];
const busy = (j?: JobView) => !!j && ["waiting", "processing", "saving"].includes(j.status);
const label = (j: JobView, live: boolean): [string, boolean?] => live ? ["Approved, in the shop"] : j.status === "waiting" ? ["Waiting for generation"] : j.status === "processing" ? ["Processing"] : j.status === "saving" ? ["Model generated"] : j.status === "cancelled" ? ["Cancelled"] : j.status === "failed" ? [j.canResume || ["network", "service", "busy", "timeout"].includes(j.errorKind ?? "") ? "Retry required" : "Failed", true] : j.approval === "approved" ? ["Approved before"] : j.approval === "rejected" ? ["Rejected"] : ["Preview ready"];
const ago = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const mb = (n: number) => (n < 1e6 ? `${Math.round(n / 1e3)} KB` : `${(n / 1e6).toFixed(1)} MB`);

/** What would make these photos better for 3D. Honest advice before a credit is spent. */
function advice(ps: { angle: Angle }[]) {
  const use = ps.filter((p) => p.angle !== "detail"), has = (a: Angle) => use.some((p) => p.angle === a);
  if (!use.length) return "Add a photo of the whole garment from the front first.";
  if (!has("front")) return "Choose which photo shows the front. Without it the model may face the wrong way.";
  if (!has("back")) return "There is no back photo, so the AI will invent the back. Add one if you can.";
  if (!has("left") && !has("right")) return "Front and back are covered. Photos of the sides would help with sleeves and depth.";
  return "";
}

export function ModelStudio({ productId, subjects, at, setAt }: { productId?: string; subjects: Subject[]; at: number; setAt: (i: number) => void }) {
  const [d, setD] = useState<Overview | null>(null), [err, setErr] = useState(""), [note, setNote] = useState(""), [doing, setDoing] = useState(""), [pick, setPick] = useState<string | null>(null), [offline, setOffline] = useState(false);
  const c = subjects[Math.min(at, subjects.length - 1)], file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    if (!productId) return;
    try { const r = await fetch(`/api/admin/models?product=${productId}`, { cache: "no-store" }), j = await r.json(); if (!r.ok) throw new Error(j.error); setD(j); setOffline(false); } catch { setOffline(true); }
  }, [productId]);
  const some = !!d?.jobs.some(busy);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!some && !offline) return; const t = setInterval(() => { if (!document.hidden) void load(); }, 2500); return () => clearInterval(t); }, [some, offline, load]);
  const act = async (what: string, body: object | FormData, ok = "") => {
    setErr(""); setNote(""); setDoing(what);
    try {
      const r = await fetch("/api/admin/models", { method: "POST", ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }), j = await r.json().catch(() => ({ error: r.status === 413 ? "This file is too large for the server." : "The server didn't answer properly. Try again." }));
      if (!r.ok) throw new Error(j.error);
      setPick(null); setNote(ok);
    } catch (e) { setErr(e instanceof TypeError ? "No connection. Nothing was sent. Try again." : (e as Error).message); }
    await load(); setDoing("");
  };

  if (!productId || !c?.id) return <Box><p className="max-w-[62ch]">Add your photos above, then save this {productId ? "colour" : "product as a draft"}. The Generate button appears here, and nothing is sent anywhere until you press it.</p><button name="next" value="3d" className="btn btn-line mt-4 min-h-11">{productId ? "Save and continue to 3D" : "Save draft and continue to 3D"}</button></Box>;
  if (!d) return <Box><div className="grid min-h-48 place-items-center">{offline ? <p>This part couldn&apos;t load. <button type="button" className="link" onClick={() => void load()}>Try again</button></p> : <Loader />}</div></Box>;

  const p = d.provider, col = d.colors.find((x) => x.id === c.id), jobs = d.jobs.filter((j) => j.colorId === c.id), now = jobs.find(busy), live = jobs.find((j) => j.id === col?.modelJob);
  const latest = jobs[0], fresh = jobs.find((j) => j.status === "ready" && j.approval === "pending");
  const show = now ? undefined : (jobs.find((j) => j.id === pick && j.modelUrl) ?? (latest?.status === "failed" ? undefined : fresh) ?? live);
  const old = !!col?.modelUrl && !live, tip = advice(c.photos), usable = c.photos.filter((x) => x.angle !== "detail").length;
  const again = jobs.some((j) => j.source === "ai" && j.status === "ready");
  const spent = d.jobs.reduce((n, j) => n + (j.credits ?? 0), 0);

  const generate = p.ready && !now && (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={`btn min-h-11 ${show ? "btn-line" : ""}`} disabled={!!doing || c.changed || !usable} onClick={() => void act("generate", { do: "generate", color: c.id })}>{doing === "generate" ? "Sending photos" : again ? "Regenerate model" : "Generate 3D model"}</button>
        <p className="text-sm text-smoke">Uses about {p.credits} {p.name} credits.{p.balance !== null && ` You have ${p.balance.toLocaleString("en-IN")}.`}</p>
      </div>
      {c.changed && <p className="text-sm">The photos have changed. <button name="next" value="3d" className="link">Save them first</button></p>}
    </div>
  );
  const own = <><button type="button" className="btn btn-line min-h-11" disabled={!!doing || !!now} onClick={() => file.current?.click()}>{doing === "upload" ? "Checking the file" : show ? "Upload replacement model" : "Upload my own GLB"}</button><input ref={file} type="file" aria-label="3D model file" accept=".glb,model/gltf-binary" className="sr-only" tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const b = new FormData(); b.append("file", f); b.append("color", c.id!); void act("upload", b, "Your model is ready to check below."); }} /></>;

  return (
    <Box>
      {subjects.length > 1 && <div className="no-bar mb-6 flex gap-5 overflow-x-auto border-b border-line" role="tablist" aria-label="Colour">{subjects.map((s, i) => <button key={s.key} type="button" role="tab" aria-selected={s.key === c.key} onClick={() => { setAt(i); setPick(null); setErr(""); setNote(""); }} className="shrink-0 border-b-2 border-transparent pb-2 font-medium text-smoke aria-selected:border-ink aria-selected:text-ink">{s.name || "New colour"}</button>)}</div>}

      {!p.ready && (
        <div className="mb-6 border-l-2 border-ink pl-4">
          <p className="font-semibold">AI generation isn&apos;t connected yet</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5"><li>Open an account on <a className="link" href={p.site} target="_blank" rel="noreferrer">meshy.ai</a>. Its API needs the Pro plan or higher.</li><li>Create an API key in its developer settings.</li><li>Put it in <code>.env.local</code> as <code>MESHY_API_KEY</code>, then restart the shop.</li></ol>
          <p className="mt-2 text-sm text-smoke">Until then you can publish with photos, or upload a GLB you already have.</p>
        </div>
      )}
      {offline && <p role="status" className="mb-4 text-sm text-alert">The connection dropped. Work on the server carries on, and this updates when you&apos;re back.</p>}

      {now ? <Making key={now.id} j={now} name={p.name} busy={!!doing} cancel={() => void act("cancel", { do: "cancel", job: now.id }, "Cancelled. No credits were used.")} /> : (
        <>
          {latest?.status === "failed" && !pick && (
            <div className="mb-6 border-l-2 border-alert pl-4" role="alert">
              <p className="font-semibold">{label(latest, false)[0]}</p><p className="mt-1 max-w-[62ch]">{latest.error}</p>
              <p className="mt-1 text-sm text-smoke">Your photos and product details are safe.{latest.credits ? ` ${p.name} counted ${latest.credits} credits.` : ""}</p>
              {latest.canResume && <button type="button" className="btn mt-3 min-h-11" disabled={!!doing} onClick={() => void act("retry", { do: "retry", job: latest.id })}>Fetch it again, no extra credits</button>}
            </div>
          )}
          {show ? <Preview key={show.id} j={show} live={show.id === col?.modelJob} photos={c.photos} photosOnly={!!col?.photosOnly} busy={!!doing} act={act} />
            : col?.modelUrl && old ? <p className="mb-6">This colour shows a 3D model you uploaded earlier.</p>
            : latest?.status !== "failed" && <p className="mb-6 max-w-[62ch]">{latest?.status === "cancelled" ? "The last one was cancelled. " : ""}{p.ready ? `${p.name} builds a 3D model from your photos, usually within a few minutes. You check it here before any customer sees it.` : "This colour is shown with photos."}</p>}
          {!show && c.photos.length > 0 && p.ready && <Sent photos={c.photos} max={p.photos} />}
          {p.ready && tip && <p className="mb-4 max-w-[62ch] border-l-2 border-line pl-3 text-sm">{tip}</p>}
          <div className="flex flex-wrap items-start gap-3">{generate}{own}{(col?.modelUrl || col?.photosOnly) && <button type="button" className="btn btn-line min-h-11" disabled={!!doing} onClick={() => void act("photos", { do: "photos", color: c.id, on: !col.photosOnly }, col.photosOnly ? "3D is showing again." : "The shop now shows photos for this one. The model is kept.")}>{col.photosOnly ? "Show 3D again" : "Use original images instead"}</button>}</div>
        </>
      )}
      <div aria-live="polite">{err && <p role="alert" className="mt-4 border-l-2 border-alert pl-3 font-medium text-alert">{err}</p>}{note && <p className="mt-4 border-l-2 border-ink pl-3 font-medium">{note}</p>}</div>

      {jobs.length > 0 && (
        <details className="mt-8"><summary className="link w-fit">History ({jobs.length}){spent > 0 && <span className="text-smoke">, {spent} credits for this product</span>}</summary>
          <div className="relative mt-3 overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-sm"><thead><tr className="border-b border-ink">{["Started", "Made by", "Photos", "Credits", "Status", ""].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead><tbody>{jobs.map((j) => { const [t, bad] = label(j, j.id === col?.modelJob); return <tr key={j.id} className="border-b border-line align-top"><td className="py-2 pr-3">{ago(j.createdAt)}</td><td className="py-2 pr-3">{j.source === "ai" ? p.name : "Your upload"}</td><td className="py-2 pr-3">{j.photos.length || ""}</td><td className="py-2 pr-3 tabular-nums">{j.credits ?? (j.source === "ai" && !busy(j) ? "Not reported" : "")}</td><td className="py-2 pr-3"><Pill strong={j.id === col?.modelJob} bad={bad}>{t}</Pill>{j.error && <span className="mt-1 block max-w-[36ch] text-smoke">{j.error}</span>}</td><td className="py-2">{j.modelUrl && <button type="button" className="link" onClick={() => setPick(j.id)}>Look at it</button>}</td></tr>; })}</tbody></table></div></details>
      )}
    </Box>
  );
}
const Box = ({ children }: { children: React.ReactNode }) => <div className="border border-line p-4 md:p-6">{children}</div>;

function Sent({ photos, max }: { photos: Subject["photos"]; max: number }) {
  const use = photos.filter((x) => x.angle !== "detail"), named = use.filter((x) => x.angle !== "other"), list = [...named, ...use.filter((x) => x.angle === "other")].slice(0, max);
  return <div className="mb-5"><p className="mb-2 text-sm font-medium">Photos that will be used</p><ul className="flex flex-wrap gap-3">{list.map((x) => <li key={x.preview} className="w-20 text-sm"><img src={x.preview} alt="" className="aspect-[3/4] w-full bg-wall object-cover" />{ANGLES.find((a) => a.id === x.angle)?.name}</li>)}</ul></div>;
}

/** Shows only what the service reports. A percentage appears when there is a real one. */
function Making({ j, name, cancel, busy: b }: { j: JobView; name: string; cancel: () => void; busy: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - j.createdAt) / 1000)), time = s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`;
  const step = j.status === "waiting" ? 0 : j.status === "processing" ? 1 : 2, real = j.status === "processing" && j.progress !== null;
  const what = j.status === "waiting" ? (j.error ?? `Sending your photos to ${name}.`) : j.status === "saving" ? "The model is finished. Checking it and saving it to your shop." : real ? `${name} is building the model: ${j.progress}%.` : j.ahead ? `In ${name}'s queue, with ${j.ahead} ahead of yours.` : `In ${name}'s queue.`;
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center">
      <ul className="flex flex-wrap gap-2" aria-label="Photos being used">{j.photos.map((x) => <li key={x.url} className="w-20"><img src={x.url} alt={`${ANGLES.find((a) => a.id === x.angle)?.name} photo`} className="aspect-[3/4] w-full bg-wall object-cover" /></li>)}</ul>
      <div className="flex flex-col items-center py-6 text-center" role="status" aria-live="polite">
        <Loader quiet size="lg" progress={real ? j.progress! / 100 : null} />
        <ol className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">{["Waiting for generation", "Processing", "Model generated"].map((t, i) => <li key={t} aria-current={i === step ? "step" : undefined} className={i === step ? "border-b-2 border-ink font-semibold" : i < step ? "text-ink" : "text-smoke"}>{t}</li>)}</ol>
        <p className="mt-3 max-w-[44ch]">{what}{j.status === "processing" && j.error ? ` ${j.error} We keep checking.` : ""}</p>
        <p className="mt-1 text-sm text-smoke" aria-hidden="true">{time} so far{s > 420 ? ". This is longer than usual, but it is still being checked" : ""}.</p>
        <p className="mt-1 text-sm text-smoke">You can leave this page. The work carries on.</p>
        {j.queued && <button type="button" className="link mt-3 py-1" disabled={b} onClick={cancel}>Cancel</button>}
      </div>
    </div>
  );
}

type Act = (what: string, body: object, ok?: string) => Promise<void>;
function Preview({ j, live, photos, photosOnly, busy: b, act }: { j: JobView; live: boolean; photos: Subject["photos"]; photosOnly: boolean; busy: boolean; act: Act }) {
  const [yaw, setYaw] = useState(j.yaw), [light, setLight] = useState<Light>("studio"), [plain, setPlain] = useState(false), [st, setSt] = useState<"wait" | "ok" | "bad">("wait"), [run, setRun] = useState(0);
  const from = j.photos.length ? j.photos.map((x) => ({ preview: x.url, angle: x.angle })) : photos;
  const [side, setSide] = useState<number>(0), handle = useRef<Handle | null>(null), ref = from[Math.min(side, from.length - 1)];
  const go = (a: Angle, y: number) => { handle.current?.look(y); const i = from.findIndex((x) => x.angle === a); if (i >= 0) setSide(i); };
  const seg = "h-10 px-3 text-sm font-medium aria-pressed:bg-ink aria-pressed:text-chalk", grp = "flex border border-ink", turned = Math.abs(yaw - j.yaw) > 0.01;
  const front = () => { const a = handle.current?.angle() ?? 0; let y = yaw - a; y = Math.atan2(Math.sin(y), Math.cos(y)); setYaw(y); handle.current?.look(0); };
  return (
    <div className="mb-8">
      <div className="mb-3 flex flex-wrap items-center gap-3"><Pill strong={live}>{label(j, live)[0]}</Pill>{live && photosOnly && <span className="text-sm">Hidden: the shop shows photos right now.</span>}<span className="text-sm text-smoke">{j.source === "ai" ? "Made by AI from your photos" : "Uploaded by you"}{j.bytes ? `, ${mb(j.bytes)}` : ""}</span></div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="relative h-[26rem] touch-none bg-lit md:h-[34rem]">
          {st !== "bad" && <Safe3D key={run} onError={(e) => { console.error("[3D] preview:", e); setSt("bad"); }}><Inspector url={j.modelUrl!} yaw={yaw} light={light} plain={plain} handle={handle} onReady={() => setSt("ok")} onFail={(e) => { console.error("[3D] preview:", e); setSt("bad"); }} /></Safe3D>}
          {st === "wait" && <Loader className="absolute inset-0 justify-center" />}
          {st === "bad" && <div className="grid h-full place-items-center p-6 text-center"><p>The preview couldn&apos;t open on this device. <button type="button" className="link" onClick={() => { setSt("wait"); setRun(run + 1); }}>Try again</button></p></div>}
          <div className="absolute right-3 top-3 flex border border-ink bg-wall/85"><button type="button" aria-label="Zoom out" className="grid size-10 place-items-center" onClick={() => handle.current?.zoom(1.25)}><Minus size={16} /></button><button type="button" aria-label="Zoom in" className="grid size-10 place-items-center" onClick={() => handle.current?.zoom(0.8)}><Plus size={16} /></button></div>
        </div>
        {ref && <div className="min-w-0"><div className="aspect-[3/4] max-h-[28.5rem] w-full bg-wall"><img src={ref.preview} alt={`Your photo: ${ANGLES.find((a) => a.id === ref.angle)?.name}`} className="h-full w-full object-contain" /></div><div className="no-bar mt-2 flex gap-2 overflow-x-auto" role="group" aria-label="Your photos">{from.map((x, i) => <button key={x.preview} type="button" aria-label={`Compare with photo ${i + 1}`} aria-pressed={i === side} onClick={() => setSide(i)} className="w-12 shrink-0 border border-line aria-pressed:border-ink"><img src={x.preview} alt="" className="aspect-[3/4] w-full object-cover" /></button>)}</div></div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <div className={grp} role="group" aria-label="View">{VIEWS.map(([a, t, y]) => <button key={a} type="button" className={seg} onClick={() => go(a, y)}>{t}</button>)}</div>
        <div className={grp} role="group" aria-label="Light">{LIGHTS.map(([l, t]) => <button key={l} type="button" aria-pressed={light === l} className={seg} onClick={() => setLight(l)}>{t}</button>)}</div>
        <button type="button" aria-pressed={plain} className={`${seg} border border-ink`} onClick={() => setPlain(!plain)}>Shape only</button>
        <button type="button" className="flex h-10 items-center gap-2 px-2 text-sm underline underline-offset-4" onClick={front}><RotateCw size={15} />Make this view the front</button>
      </div>
      <p className="mt-2 text-sm text-smoke">Drag to turn. Scroll or pinch to zoom. Drag with the right button or two fingers to move.</p>
      {j.source === "ai" && <p className="mt-4 max-w-[68ch] text-sm">Compare the neckline, sleeves, hem, print and colour with your photo. This is an AI approximation, not a scan of the garment: parts your photos don&apos;t show are guessed, and cloth looks stiffer than it is. If the print or shape is wrong, regenerate it or use your photos.</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        {(!live || turned) && <button type="button" className="btn min-h-11" disabled={b || st !== "ok"} onClick={() => void act("approve", { do: "approve", job: j.id, yaw }, "Approved. Customers see it once the product is live.")}>{live ? "Save the new front" : "Approve 3D model"}</button>}
        {j.approval !== "rejected" && <button type="button" className="btn btn-line min-h-11" disabled={b} onClick={() => void act("reject", { do: "reject", job: j.id }, live ? "Rejected and taken out of the shop. Photos are shown instead." : "Rejected. Customers never saw it.")}>Reject model</button>}
      </div>
    </div>
  );
}
