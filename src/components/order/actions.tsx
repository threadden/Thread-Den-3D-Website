"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { pay as openPay } from "@/lib/pay";
import { PROBLEMS } from "@/lib/config";
import { send } from "@/lib/store";
import { Area, Select, Working } from "../ui/form";
export function OrderActions({ number, access, pay, cancel, report, who }: { number: string; access?: string; pay: boolean; cancel: boolean; report: boolean; who: { name: string; email: string; phone: string } }) {
  const [form, setForm] = useState<"cancel" | "problem" | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok?: string; bad?: string }>({}), router = useRouter();
  const run = async (f: () => Promise<string | void>) => { setBusy(true); setMsg({}); try { setMsg({ ok: (await f()) || "" }); setForm(null); router.refresh(); } catch (e) { setMsg({ bad: (e as Error).message }); } setBusy(false); };
  // a bank can confirm minutes after the window closes
  useEffect(() => { if (!pay) return; let n = 0; const t = setInterval(() => { if (++n > 45) return clearInterval(t); if (!document.hidden) router.refresh(); }, 8000); return () => clearInterval(t); }, [pay, router]);
  return (
    <div className="mt-8" aria-live="polite">
      {msg.ok && <p className="mb-4 border-l-2 border-ink pl-3 font-medium">{msg.ok}</p>}{msg.bad && <p role="alert" className="mb-4 border-l-2 border-alert pl-3 font-medium text-alert">{msg.bad}</p>}
      {!form && <div className="flex flex-wrap gap-3">
        {pay && <button type="button" className="btn" disabled={busy} onClick={() => run(async () => { const r = await send<{ razorpay: { key: string; orderId: string; amount: number } }>("/api/orders", { action: "pay", number, key: access }); return (await openPay(r.razorpay, who, number)) === "paid" ? "Payment received." : "Payment window closed. If money left your account, this page updates as soon as the bank confirms it."; })}>{busy ? <Working>Opening</Working> : "Finish payment"}</button>}
        {cancel && <button type="button" className="btn btn-line" onClick={() => setForm("cancel")}>Cancel order</button>}{report && <button type="button" className="btn btn-line" onClick={() => setForm("problem")}>Report a problem</button>}
      </div>}
      {form && <form className="max-w-lg space-y-4" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget), reason = String(d.get("reason")), problem = d.get("problem") ?? undefined; void run(async () => (await send<{ message: string }>("/api/orders", { action: form, number, key: access, reason, problem })).message); }}>{form === "problem" && <Select label="What is wrong?" name="problem" required defaultValue="" autoFocus><option value="" disabled>Choose</option>{PROBLEMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}<Area label={form === "cancel" ? "Why are you cancelling?" : "Tell us which piece and what happened"} name="reason" required minLength={3} maxLength={500} autoFocus={form === "cancel"} /><div className="flex gap-3"><button className="btn" disabled={busy}>{busy ? <Working>Sending</Working> : form === "cancel" ? "Cancel order" : "Send report"}</button><button type="button" className="btn btn-line" onClick={() => setForm(null)}>{form === "cancel" ? "Keep order" : "Go back"}</button></div></form>}
    </div>
  );
}
