import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Help } from "@/components/shell/help";
import { Page } from "@/components/shell/page";
import { STORE, rupees } from "@/lib/config";
export const metadata: Metadata = { title: "FAQs", description: "Sizing, payment, delivery and problems with an order at Thread Den.", alternates: { canonical: "/faqs" } };
const l = "link";
const GROUPS: [string, [string, ReactNode][]][] = [
  ["Sizing and care", [
    ["How do your clothes fit?", <>Most of our T-shirts are cut oversized, with a boxy body and dropped shoulders. Every product page has a size guide with garment measurements in centimetres. Compare them with something you already own.</>],
    ["What does the 3D view show?", <>A model of the garment you can turn and zoom. Some models are made from our photos by AI. Those say so, and they are a close likeness, not a scan: the photos show the exact piece. On phones, tap View in 3D. Pieces without a model, and devices that can&apos;t show one, get photos.</>],
    ["How should I wash them?", <>Care instructions for each piece are on its product page, under Fit and fabric.</>],
  ]],
  ["Orders and payment", [
    ["How can I pay?", <>Online through Razorpay, by UPI, card, net banking and whatever else its window offers you. Cash on delivery is possible only close to us: enter your address at checkout, and it appears if we can offer it.</>],
    ["Do I need an account?", <>No. You can check out as a guest and follow the order with its number and your email. An account keeps your addresses, orders and wishlist together.</>],
    ["Can I cancel?", <>Yes, from your order page until the parcel is packed.</>],
    ["My payment went through but the order says it is waiting.", <>Give it a few minutes, because banks sometimes confirm late. Unpaid orders are cancelled after {STORE.holdMinutes} minutes. If money left your account and nothing changes, <Link className={l} href="/contact">write to us</Link> with your order number.</>],
  ]],
  ["Delivery and problems", [
    ["What does delivery cost?", <>Nothing on orders of {rupees(STORE.freeShippingFrom)} and above, otherwise {rupees(STORE.shippingFee)}. More on the <Link className={l} href="/shipping">shipping page</Link>.</>],
    ["Where is my order?", <><Link className={l} href="/track">Track it here</Link> with your order number and email.</>],
    ["Can I return or exchange something?", <>Not for a change of mind or a size that doesn&apos;t suit you. We are a small shop and can&apos;t offer that. Please check the size guide on the product page, or <Link className={l} href="/contact">ask us</Link> before you order.</>],
    ["What if it arrives damaged, faulty or wrong?", <>Then we put it right. Open your order and choose Report a problem, or email us. How it works is in our <Link className={l} href="/refund-policy">cancellation and refund policy</Link>.</>],
  ]],
];
export default function P() {
  return (
    <Page title="FAQs">
      {GROUPS.map(([t, qs]) => (
        <section key={t} className="mb-14"><h2 className="mb-4 text-2xl font-semibold">{t}</h2>
          {qs.map(([q, a]) => <details key={q} className="rule group last:border-b"><summary className="flex list-none items-center justify-between gap-6 py-4 text-lg font-medium [&::-webkit-details-marker]:hidden">{q}<span aria-hidden="true" className="text-2xl font-light leading-none transition-transform duration-300 group-open:rotate-45">+</span></summary><p className="max-w-[62ch] pb-6 pr-8">{a}</p></details>)}
        </section>
      ))}
      <Help />
    </Page>
  );
}
