import { hmac, safeEqual } from "./crypto";

const base = () => process.env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1"; // override is for automated tests
export const razorpayReady = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

async function call<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const r = await fetch(base() + path, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (r.status === 401) throw new Error("Razorpay refused the API keys. Run npm run razorpay:check");
  if (!r.ok) throw new Error(`Razorpay ${path} returned ${r.status}: ${((await r.json().catch(() => null)) as { error?: { description?: string } } | null)?.error?.description ?? "no details"}`);
  return r.json() as Promise<T>;
}
/** Reads one order, only to see whether the keys are accepted. */
export const testKeys = () => call<{ count: number }>("/orders?count=1");
export type RzpPayment = { id: string; order_id: string; status: string; amount: number; currency: string; amount_refunded?: number };
export type RzpRefund = { id: string; payment_id: string; amount: number; currency: string; status: string; acquirer_data?: { arn?: string | null; rrn?: string | null; utr?: string | null } | null };
export const createRazorpayOrder = (amount: number, receipt: string) => call<{ id: string }>("/orders", { method: "POST", body: { amount, currency: "INR", receipt } });
export const fetchPayment = (id: string) => call<RzpPayment>(`/payments/${encodeURIComponent(id)}`);
export const orderPayments = (id: string) => call<{ items: RzpPayment[] }>(`/orders/${encodeURIComponent(id)}/payments`);
export const capturePayment = (id: string, amount: number) => call<RzpPayment>(`/payments/${encodeURIComponent(id)}/capture`, { method: "POST", body: { amount, currency: "INR" } });
export const checkoutSignatureOk = (orderId: string, paymentId: string, signature: string) => Boolean(process.env.RAZORPAY_KEY_SECRET) && safeEqual(hmac(`${orderId}|${paymentId}`, process.env.RAZORPAY_KEY_SECRET!), signature);
export const webhookSignatureOk = (raw: string, signature: string) => Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) && safeEqual(hmac(raw, process.env.RAZORPAY_WEBHOOK_SECRET!), signature);
