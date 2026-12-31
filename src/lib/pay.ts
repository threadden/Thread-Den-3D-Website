"use client";
import { send } from "./store";
type Rzp = { key: string; orderId: string; amount: number };
type Resp = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
declare global { interface Window { Razorpay?: new (o: object) => { open: () => void; on: (e: string, f: () => void) => void } } }
let script: Promise<void> | null = null;
const load = () => (script ??= new Promise((ok, no) => { if (window.Razorpay) return ok(); const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = () => ok(); s.onerror = () => { script = null; no(new Error("The payment window couldn't load. Check your connection and try again.")); }; document.head.append(s); }));

/** Opens Razorpay's own window (UPI, cards, net banking). Card details never touch this site. Resolves only after our server has verified the payment. */
export async function pay(r: Rzp, who: { name: string; email: string; phone: string }, number: string): Promise<"paid" | "closed"> {
  await load();
  return new Promise((ok, no) => {
    const w = new window.Razorpay!({
      key: r.key, order_id: r.orderId, amount: r.amount, currency: "INR", name: "Thread Den", description: `Order ${number}`, prefill: { name: who.name, email: who.email, contact: "+91" + who.phone }, theme: { color: "#000000" },
      handler: (x: Resp) => send("/api/payments/verify", x).then(() => ok("paid"), no),
      modal: { ondismiss: () => ok("closed"), confirm_close: true },
    });
    w.open();
  });
}
