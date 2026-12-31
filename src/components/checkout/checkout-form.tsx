"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { STATES, rupees, optionText } from "@/lib/config";
import { pay } from "@/lib/pay";
import { send, useShop } from "@/lib/store";
import { address, checkout as schema, fieldErrors } from "@/lib/validate";
import { Page } from "../shell/page";
import { BagTotals, useQuote } from "../shell/quote";
import { EmptyHanger } from "../shell/panels";
import { Field, Select, Working } from "../ui/form";

type Addr = { id: string; name: string; phone: string; line1: string; line2: string; city: string; state: string; pin: string };
type Placed = { number: string; access: string; razorpay?: { key: string; orderId: string; amount: number } };
const blank = { name: "", email: "", phone: "", line1: "", line2: "", city: "", state: "", pin: "" };

export function CheckoutForm({ user, saved, online, codOn, whatsapp }: { user: { name: string; email: string; phone: string } | null; saved: Addr[]; online: boolean; codOn: boolean; whatsapp: boolean }) {
  const { lines, code, clear, synced } = useShop(), q = useQuote(lines, code), router = useRouter();
  const first = saved[0];
  const [f, setF] = useState({ ...blank, ...(user ?? {}), ...(first ? { name: first.name, phone: first.phone, line1: first.line1, line2: first.line2, city: first.city, state: first.state, pin: first.pin } : {}) });
  const [err, setErr] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [oops, setOops] = useState(""), [picked, setMethod] = useState<"razorpay" | "cod">("razorpay"), [wa, setWa] = useState(false);
  const cod = useCod(f, codOn), near = cod.is === "near";
  const method = near && (picked === "cod" || !online) ? "cod" : "razorpay", closed = !online && !near; // cash only counts while this exact address allows it
  const bind = (k: keyof typeof blank, path = k as string) => ({ name: k, value: f[k], error: err[path], onChange: (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); if (err[path]) setErr({ ...err, [path]: "" }); } });
  const blocked = q.data && (q.data.items.length < lines.length || q.data.items.some((i) => i.stock < i.qty));

  if (synced && !lines.length && !busy) return <Page title="Checkout"><EmptyHanger /><p className="mt-6 text-xl">Your bag is empty, so there&apos;s nothing to check out.</p><Link href="/shop" className="btn mt-6">Shop everything</Link></Page>;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = { name: f.name, email: f.email, phone: f.phone, address: { line1: f.line1, line2: f.line2, city: f.city, state: f.state, pin: f.pin }, method, whatsapp: whatsapp && wa ? true : undefined, code: code || undefined, lines: lines.map(({ variantId, qty }) => ({ variantId, qty })) };
    const r = schema.safeParse(body);
    if (!r.success) { const x = fieldErrors(r.error); setErr(x); const k = Object.keys(x)[0].split(".").pop(); (e.currentTarget.elements.namedItem(k!) as HTMLElement | null)?.focus(); return; }
    setErr({}); setOops(""); setBusy(true);
    // one reference per checkout: a double tap, a retry or a refresh reaches the same order
    const what = JSON.stringify(body); let ref = "";
    try { const old = JSON.parse(sessionStorage.getItem("td-checkout") ?? "null"); if (old?.what === what) ref = old.ref; } catch {}
    ref ||= crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
    try { sessionStorage.setItem("td-checkout", JSON.stringify({ what, ref })); } catch {}
    try {
      const o = await send<Placed>("/api/checkout", { ...body, ref, expect: q.data?.total });
      if (o.razorpay) { try { await pay(o.razorpay, r.data, o.number); } catch (x) { console.warn(x); } } // the order page shows the true state either way
      router.push(`/order/${o.number}?key=${o.access}`);
      clear(); try { sessionStorage.removeItem("td-checkout"); } catch {}
    } catch (x) { setOops((x as Error).message); setBusy(false); q.again(); }
  };

  return (
    <Page wide title="Checkout" lead={user ? undefined : <>Checking out as a guest. <Link className="link" href="/login?next=/checkout">Sign in</Link> to use a saved address.</>}>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,44rem)_minmax(22rem,27rem)] lg:gap-20">
        <form id="co" onSubmit={submit} noValidate className="max-w-[44rem] space-y-10">
          <fieldset className="space-y-4"><legend className="title mb-4 text-2xl">Contact</legend>
            <Field label="Full name" autoComplete="name" {...bind("name")} />
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" hint="For the courier" {...bind("phone")} /><Field label="Email" type="email" autoComplete="email" hint="For your invoice and order updates" {...bind("email")} /></div>
            {whatsapp && <label className="flex cursor-pointer gap-3"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} className="mt-1 size-5 shrink-0 accent-black" /><span>Also send my invoice and payment messages from Thread Den to this number on WhatsApp.<span className="block text-sm text-smoke">Reply STOP to end them at any time.</span></span></label>}
          </fieldset>
          <fieldset className="space-y-4"><legend className="title mb-4 text-2xl">Delivery address</legend>
            {saved.length > 1 && <div className="flex flex-wrap gap-2">{saved.map((a) => <button key={a.id} type="button" aria-pressed={a.line1 === f.line1 && a.pin === f.pin} onClick={() => { const { id: _, ...x } = a; setF({ ...f, ...x }); }} className="border border-[#8f8a80] px-3 py-2 text-left text-sm aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-chalk"><span className="block font-semibold">{a.name}</span>{a.line1}, {a.city}</button>)}</div>}
            <Field label="Flat, building, street" autoComplete="address-line1" {...bind("line1", "address.line1")} /><Field label="Area or landmark (optional)" autoComplete="address-line2" {...bind("line2", "address.line2")} />
            <div className="grid gap-4 sm:grid-cols-3"><Field label="PIN code" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...bind("pin", "address.pin")} /><Field label="City" autoComplete="address-level2" {...bind("city", "address.city")} /><Select label="State" autoComplete="address-level1" {...bind("state", "address.state")}><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</Select></div>
          </fieldset>
          <fieldset><legend className="title mb-4 text-2xl">Payment</legend>
            <div className="border border-[#8f8a80]">
              {([["razorpay", "Razorpay, online payment", online ? "UPI, cards, net banking and the other ways Razorpay offers. You pay in Razorpay's secure window." : "Online payment isn't open yet.", !online], ...(near ? [["cod", "Cash on Delivery", "Pay when your order arrives.", false] as const] : [])] as const).map(([v, t, d, dis], i) => <label key={v} className={`flex gap-4 p-4 ${i ? "border-t border-[#8f8a80]" : ""} ${dis ? "cursor-not-allowed text-smoke" : "cursor-pointer has-[:checked]:bg-paper"}`}><input type="radio" name="method" value={v} checked={method === v} disabled={dis} onChange={() => setMethod(v)} className="mt-1 size-5 accent-black" /><span><span className="block font-semibold">{t}</span><span className="text-sm">{d}</span></span></label>)}
            </div>
            <div aria-live="polite" className="mt-3 text-sm text-smoke">
              {cod.is === "ask" && <p>Enter your full delivery address to see if Cash on Delivery is available there.</p>}
              {cod.is === "checking" && <p><Working>Checking Cash on Delivery for this address</Working></p>}
              {near && <p>Cash on Delivery is available at this address. Checked with <span translate="no">Google Maps</span>.</p>}
              {cod.says && <p className="border-l-2 border-ink pl-3 text-ink">{cod.says}</p>}
              {closed && !["ask", "checking"].includes(cod.is) && <p>Online payment isn&apos;t open yet, so orders can&apos;t be placed here. <Link href="/contact" className="link">Contact us</Link> to order.</p>}
            </div>
          </fieldset>
          {oops && <p role="alert" className="border-l-2 border-alert pl-3 font-medium text-alert">{oops}</p>}
        </form>
        <aside aria-label="Order summary" className="self-start bg-paper p-5 md:p-7 lg:sticky lg:top-24">
          <h2 className="title text-2xl">Your order</h2>
          <ul className="my-4">{lines.map((l) => { const live = q.data?.items.find((i) => i.variantId === l.variantId); return <li key={l.variantId} className="flex gap-3 py-2">{l.image && <Image src={l.image} alt="" width={60} height={80} className="bg-wall" />}<div className="flex-1"><p className="font-semibold leading-tight">{l.name}</p><p className="text-sm text-smoke">{optionText(l.color, l.size)}, quantity {l.qty}</p>{q.data && (!live || live.stock < l.qty) && <p role="alert" className="text-sm text-alert">{live?.stock ? `Only ${live.stock} left` : "Sold out"}</p>}</div><span>{rupees((live?.price ?? l.price) * l.qty)}</span></li>; })}</ul>
          <BagTotals q={q} />
          <button form="co" className="btn mt-5 w-full" disabled={busy || q.busy || !q.data || !!blocked || !lines.length || closed}>{busy ? <Working>Placing order</Working> : method === "cod" ? "Place order" : `Pay ${q.data ? rupees(q.data.total) : ""}`}</button>
          <p className="mt-3 text-sm text-smoke">{blocked ? "Fix the items marked above in your bag to continue." : <>By ordering you agree to our <Link href="/terms" className="link">terms</Link> and <Link href="/refund-policy" className="link">cancellation and refund policy</Link>. We don&apos;t take returns or exchanges for a change of mind or size.</>}</p>
        </aside>
      </div>
    </Page>
  );
}

type Cod = { is: "off" | "ask" | "checking" | "near" | "far" | "unverified"; says?: string };
/** Asks the server about the address once it is complete and nobody has typed for a moment. An answer only ever belongs to the exact address it was given for. */
function useCod(f: typeof blank, on: boolean): Cod {
  const a = address.safeParse({ line1: f.line1, line2: f.line2, city: f.city, state: f.state, pin: f.pin }), key = on && a.success ? JSON.stringify(a.data) : "";
  const [got, set] = useState<{ key: string } & Cod>({ key: "", is: "ask" });
  useEffect(() => {
    if (!key) return;
    let live = true;
    const t = setTimeout(() => send<{ cod: Cod["is"]; says?: string }>("/api/checkout/cod", { address: JSON.parse(key) }).then((r) => live && set({ key, is: r.cod, says: r.says }), (e: Error) => live && set({ key, is: "unverified", says: e.message })), 900);
    return () => { live = false; clearTimeout(t); };
  }, [key]);
  return !on ? { is: "off" } : !key ? { is: "ask" } : got.key === key ? got : { is: "checking" };
}
