"use client";
import { useEffect, useRef, useState } from "react";
import { rupees } from "@/lib/config";
import { type Line, send, useShop } from "@/lib/store";

export type Quote = { items: { variantId: string; stock: number; price: number; qty: number }[]; subtotal: number; discount: number; shipping: number; total: number; coupon: string | null; couponPercent: number | null; couponError: string | null; onlinePayment: boolean };
export type QuoteState = { data: Quote | null; error: string | null; busy: boolean; again: () => void };

/** Asks the server to price the bag whenever it changes. */
export function useQuote(lines: Line[], code: string): QuoteState {
  const [s, set] = useState<Omit<QuoteState, "again">>({ data: null, error: null, busy: true });
  const n = useRef(0), [turn, setTurn] = useState(0);
  const key = lines.map((l) => l.variantId + l.qty).join() + code;
  useEffect(() => {
    const me = ++n.current;
    if (!lines.length) return set({ data: null, error: null, busy: false });
    set((x) => ({ ...x, busy: true }));
    const t = setTimeout(() => send<Quote>("/api/cart", { lines: lines.map(({ variantId, qty }) => ({ variantId, qty })), code: code || undefined })
      .then((data) => me === n.current && set({ data, error: null, busy: false })).catch((e: Error) => me === n.current && set((x) => ({ ...x, error: e.message, busy: false }))), 180);
    return () => clearTimeout(t);
  }, [key, turn]); // eslint-disable-line
  return { ...s, again: () => setTurn((x) => x + 1) };
}
/** Coupon box and totals, shared by the bag and checkout. */
export function BagTotals({ q }: { q: QuoteState }) {
  const { code, setCode } = useShop();
  const [draft, setDraft] = useState(code);
  useEffect(() => setDraft(code), [code]);
  const d = q.data;
  return (
    <div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCode(draft.trim().toUpperCase()); }}>
        <label htmlFor="coupon" className="sr-only">Coupon code</label>
        <input id="coupon" className="field uppercase placeholder:normal-case" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Coupon code" autoComplete="off" aria-invalid={!!d?.couponError} aria-describedby="coupon-note" />
        {d?.coupon ? <button type="button" className="btn btn-line" onClick={() => { setCode(""); setDraft(""); }}>Remove</button> : <button className="btn btn-line" disabled={!draft.trim()}>Apply</button>}
      </form>
      <p id="coupon-note" aria-live="polite" className={`mt-1.5 text-sm ${d?.couponError ? "text-alert" : "text-smoke"}`}>{d?.couponError ?? (d?.coupon ? `${d.coupon} takes ${d.couponPercent}% off.` : "")}</p>
      <dl className={`mt-2 space-y-1 transition-opacity ${q.busy ? "opacity-50" : ""}`}>
        <Row k="Subtotal" v={d ? rupees(d.subtotal) : "…"} />
        {!!d?.discount && <Row k="Discount" v={`−${rupees(d.discount)}`} />}
        <Row k="Shipping" v={d ? (d.shipping ? rupees(d.shipping) : "Free") : "…"} />
        <div className="flex justify-between pt-1.5 text-lg font-semibold"><dt>Total</dt><dd data-testid="total">{d ? rupees(d.total) : "…"}</dd></div>
      </dl>
      {q.error && <p role="alert" className="mt-2 text-sm text-alert">{q.error}</p>}
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between"><dt className="text-smoke">{k}</dt><dd>{v}</dd></div>;
