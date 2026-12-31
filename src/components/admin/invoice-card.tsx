"use client";
import { useActionState } from "react";
import { invoiceAction } from "@/app/actions/admin";
import type { Doc, NoteStatus } from "@/db/schema";
import { Pill } from "./ui";

export type NoteView = { id: string; channel: "email" | "whatsapp"; doc: Doc; auto: boolean; status: NoteStatus; error: string | null; tries: number; when: string; next: string | null };
const WORD: Record<NoteView["channel"], Record<NoteStatus, string>> = {
  email: { queued: "Email waiting", sending: "Email being sent", accepted: "Email sent", sent: "Email sent", delivered: "Email sent", read: "Email sent", failed: "Email failed", skipped: "Email not sent" },
  whatsapp: { queued: "WhatsApp waiting", sending: "WhatsApp being sent", accepted: "Handed to WhatsApp", sent: "WhatsApp sent", delivered: "WhatsApp delivered", read: "WhatsApp read", failed: "WhatsApp failed", skipped: "WhatsApp not sent" },
};
export const NotePill = ({ n }: { n: Pick<NoteView, "channel" | "status"> }) => <Pill bad={n.status === "failed"} strong={["sent", "delivered", "read"].includes(n.status)}>{WORD[n.channel][n.status]}</Pill>;

function Do({ id, act, doc, channel, children, quiet }: { id: string; act: "create" | "send"; doc?: Doc; channel?: string; children: string; quiet?: boolean }) {
  const [s, go, busy] = useActionState(invoiceAction, {});
  return <form action={go}><input type="hidden" name="id" value={id} /><input type="hidden" name="act" value={act} />{doc && <input type="hidden" name="doc" value={doc} />}{channel && <input type="hidden" name="channel" value={channel} />}<button disabled={busy} className={`btn min-h-11 w-full ${quiet ? "btn-line" : ""}`}>{busy ? "Working…" : children}</button>{(s.error || s.ok) && <p role="status" className={`mt-2 text-sm ${s.error ? "text-alert" : ""}`}>{s.error ?? s.ok}</p>}</form>;
}
/** Everything about one order's invoice: number, files, what was sent, and sending it again. */
export function InvoiceCard({ orderId, number, order, made, docs, notes, whatsapp }: { orderId: string; number: string | null; order: string; made: string | null; docs: Doc[]; notes: NoteView[]; whatsapp: "ready" | "off" | "no-consent" }) {
  if (!number) return <section className="border border-line p-4"><h2 className="font-semibold">Invoice</h2><p className="mb-3 mt-1 text-sm text-smoke">This order has no invoice yet.</p><Do id={orderId} act="create">Create invoice</Do></section>;
  return (
    <section className="border border-ink p-4"><h2 className="font-semibold">Invoice {number}</h2><p className="mt-1 text-sm text-smoke">Invoice generated {made}</p>
      {docs.map((d) => {
        const mine = notes.filter((n) => n.doc === d), url = `/api/invoices/${order}?doc=${d}`, bad = (c: string) => mine.find((n) => n.channel === c)?.status === "failed";
        return <div key={d} className="mt-4 border-t border-line pt-4">
          <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-medium">{d === "receipt" ? "Cash receipt" : "Invoice"}</span><span className="flex gap-4 text-sm"><a className="link" href={url + "&view"} target="_blank" rel="noreferrer">View</a><a className="link" href={url}>Download</a></span></p>
          {mine.length > 0 && <ul className="mt-3 space-y-3 text-sm">{mine.map((n) => <li key={n.id}><NotePill n={n} /> <span className="text-smoke">{n.when}{!n.auto && ", sent again by an admin"}{n.tries > 1 && `, ${n.tries} tries`}</span>{n.error && <span className={`mt-1 block break-words ${n.status === "failed" ? "text-alert" : "text-smoke"}`}>{n.error}</span>}{n.status === "queued" && n.next && n.tries > 0 && <span className="block text-smoke">Next try {n.next}</span>}</li>)}</ul>}
          <div className="mt-4 space-y-2"><Do id={orderId} act="send" doc={d} channel="email" quiet={!bad("email")}>{bad("email") ? "Try email again" : mine.some((n) => n.channel === "email") ? "Resend by email" : "Send by email"}</Do>
            {whatsapp === "ready" && <Do id={orderId} act="send" doc={d} channel="whatsapp" quiet={!bad("whatsapp")}>{bad("whatsapp") ? "Try WhatsApp again" : mine.some((n) => n.channel === "whatsapp") ? "Resend on WhatsApp" : "Send on WhatsApp"}</Do>}</div>
        </div>;
      })}
      {whatsapp !== "ready" && <p className="mt-4 border-t border-line pt-3 text-sm text-smoke">{whatsapp === "off" ? "WhatsApp isn't connected yet. The README has the steps." : "The customer didn't ask for WhatsApp messages, so only email is used."}</p>}
    </section>
  );
}
