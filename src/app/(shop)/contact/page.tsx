import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/components/shell/contact-form";
import { ContactInfo, Insta } from "@/components/shell/contact-info";
import { Page } from "@/components/shell/page";
import { STORE } from "@/lib/config";
export const metadata: Metadata = { title: "Contact us", description: "Call, email or visit Thread Den in Chennai.", alternates: { canonical: "/contact" } };
const h = "mb-2 text-xl font-semibold";
export default function P() {
  return (
    <Page wide title="Contact us" lead="Sizing, an order, a collaboration. Call, or write to us.">
      <div className="grid gap-16 md:grid-cols-[1fr_23rem] md:gap-24">
        <div className="max-w-xl"><ContactForm /></div>
        <div className="space-y-10">
          <section><h2 className={h}>Thread Den</h2><ContactInfo /><a href={STORE.instagram} target="_blank" rel="noreferrer" className="flex items-center gap-3.5 py-2.5"><span className="opacity-60"><Insta size={17} /></span><span className="thread">{STORE.instagramName}</span><span className="sr-only"> on Instagram</span></a></section>
          <section className="rule pt-6"><h2 className={h}>Quick answers</h2><ul>{[["Track an order", "/track"], ["FAQs", "/faqs"], ["Shipping information", "/shipping"], ["Cancellation and refund policy", "/refund-policy"]].map(([t, u]) => <li key={u}><Link href={u} className="inline-block py-2"><span className="thread">{t}</span></Link></li>)}</ul></section>
        </div>
      </div>
    </Page>
  );
}
