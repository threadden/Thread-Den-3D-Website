"use client";
import { useState } from "react";
import { ORDER_STATUS } from "@/lib/config";
import { send } from "@/lib/store";
import { Field, Working } from "../ui/form";
import { Progress } from "./progress";
type T = { number: string; status: string; carrier: string | null; trackingNumber: string | null; events: { status: string; note: string; at: string }[] };
export function Track() {
  const [o, setO] = useState<T | null>(null), [bad, setBad] = useState(""), [busy, setBusy] = useState(false);
  return (
    <>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setBad(""); setO(null); try { setO(await send<T>("/api/orders", { action: "track", number: f.get("number"), email: f.get("email") })); } catch (x) { setBad((x as Error).message); } setBusy(false); }}>
        <Field label="Order number" name="number" placeholder="TD-XXXXXXXX" required autoComplete="off" className="uppercase [&_label]:normal-case" /><Field label="Email used for the order" name="email" type="email" autoComplete="email" required />
        {bad && <p role="alert" className="font-medium text-alert">{bad}</p>}<button className="btn" disabled={busy}>{busy ? <Working>Looking</Working> : "Track order"}</button>
      </form>
      {o && <section aria-live="polite" className="rule mt-12 pt-8"><h2 className="title text-3xl">{ORDER_STATUS[o.status]}</h2><div className="mt-6"><Progress status={o.status} /></div>{o.trackingNumber && <p className="mt-6">{o.carrier || "Courier"} tracking number: <b>{o.trackingNumber}</b></p>}<ol className="mt-6 space-y-3">{[...o.events].reverse().map((e, i) => <li key={i}><b className="font-semibold">{ORDER_STATUS[e.status]}</b>{e.note && `. ${e.note}`} <span className="block text-sm text-smoke">{new Date(e.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></li>)}</ol></section>}
    </>
  );
}
