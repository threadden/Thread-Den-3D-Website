"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { STORE } from "@/lib/config";
import { Monogram, Wordmark } from "../brand/logo";
import { ContactInfo, Insta } from "./contact-info";
import { Newsletter } from "./newsletter";

const SHOP: [string, string][] = [["New Arrivals", "/shop?collection=new"], ["All Products", "/shop"], ["Oversized T-Shirts", "/shop?category=tees&collection=oversized"], ["Graphic Tees", "/shop?collection=graphic"], ["Best Sellers", "/shop?collection=best-sellers"], ["Collections", "/collections"]];
const SUPPORT: [string, string][] = [["Contact Us", "/contact"], ["FAQs", "/faqs"], ["Shipping Information", "/shipping"], ["Cancellation & Refund Policy", "/refund-policy"], ["Privacy Policy", "/privacy"], ["Terms & Conditions", "/terms"]];

export function Footer() {
  return (
    <footer className="on-dark relative z-10 overflow-hidden bg-black text-chalk">
      <div className="wrap grid gap-x-10 gap-y-14 pb-16 pt-20 md:grid-cols-12 md:pb-24 md:pt-28">
        <section aria-labelledby="list" className="md:col-span-6 lg:col-span-5">
          <h2 id="list" className="title text-2xl md:text-[1.75rem]">Get on the list</h2>
          <p className="mb-6 mt-3 max-w-[42ch] text-chalk/70">Be the first to hear about new drops and collections.</p>
          <Newsletter />
        </section>
        <p className="title max-w-[14ch] self-start text-2xl text-chalk/90 md:col-span-5 md:col-start-8 md:text-[1.75rem] lg:col-span-3 lg:col-start-10 lg:max-w-none">{STORE.line.split(". ").map((l, i) => <span key={l} className="block">{l}{i === 0 && "."}</span>)}</p>
      </div>

      <div className="wrap"><div className="grid gap-x-10 border-chalk/15 text-[0.9375rem] md:grid-cols-2 md:gap-y-14 md:border-t md:pb-24 md:pt-10 lg:grid-cols-4">
        <Column title="Shop"><Links list={SHOP} label="Shop" /></Column>
        <Column title="Help"><Links list={SUPPORT} label="Help" /></Column>
        <Column title="Contact" open><ContactInfo icons={false} className="text-chalk/65 md:-mt-1.5 [&_a:hover]:text-chalk [&_a]:py-2.5 [&_a]:transition-colors md:[&_a]:py-1.5" /></Column>
        <Column title="Follow" open><a href={STORE.instagram} target="_blank" rel="noreferrer" aria-label={`Thread Den on Instagram, ${STORE.instagramName}`} className="inline-flex items-center gap-3 py-2.5 text-chalk/65 transition-colors hover:text-chalk md:-mt-1.5 md:py-1.5"><Insta size={17} /><span className="thread">{STORE.instagramName}</span></a></Column>
      </div></div>

      {/* the logo signs the page off, at the size of a label sewn into a collar */}
      <div className="wrap flex justify-center border-chalk/15 pb-14 pt-16 md:pb-20 md:pt-6">
        <Link href="/" aria-label="Thread Den, home" className="flex flex-col items-center gap-5 opacity-90 transition-opacity duration-500 hover:opacity-100"><Monogram className="w-[4.5rem]" /><Wordmark className="w-36" /></Link>
      </div>

      <div className="wrap"><div className="flex flex-col gap-x-10 gap-y-2 border-t border-chalk/15 py-6 text-[0.8125rem] text-chalk/60 md:flex-row md:items-center">
        <p className="md:mr-auto" suppressHydrationWarning>© {new Date().getFullYear()} Thread Den. All rights reserved.</p>
        <p>Prices include all taxes</p>
        <nav aria-label="Legal" className="-my-2 flex gap-7">{[["Privacy", "/privacy"], ["Terms", "/terms"]].map(([t, h]) => <Link key={h} href={h} className="py-3 transition-colors hover:text-chalk"><span className="thread">{t}</span></Link>)}</nav>
      </div></div>
    </footer>
  );
}
const Links = ({ list, label }: { list: [string, string][]; label: string }) => <nav aria-label={label}><ul className="md:-mt-1.5">{list.map(([t, h]) => <li key={h}><Link href={h} className="inline-block py-2.5 text-chalk/65 transition-colors hover:text-chalk md:py-1.5"><span className="thread">{t}</span></Link></li>)}</ul></nav>;

/** A plain column on wide screens. On phones the heading opens and closes it. */
function Column({ title, children, open: first = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, set] = useState(first), id = useId();
  return (
    <section className={"border-t border-chalk/15 md:border-0"}>
      <h3 className="hidden pb-5 font-semibold md:block">{title}</h3>
      <h3 className="md:hidden"><button type="button" aria-expanded={open} aria-controls={id} onClick={() => set(!open)} className="flex w-full items-center justify-between py-5 text-left text-base font-semibold">{title}<Plus size={18} strokeWidth={1.4} aria-hidden="true" className={`transition-transform duration-500 ease-cloth ${open ? "rotate-45" : ""}`} /></button></h3>
      <div id={id} className={`grid transition-[grid-template-rows,visibility] duration-500 ease-cloth md:visible md:grid-rows-[1fr] ${open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"}`}><div className="min-h-0 overflow-hidden md:overflow-visible"><div className="pb-7 pt-1 md:p-0">{children}</div></div></div>
    </section>
  );
}
