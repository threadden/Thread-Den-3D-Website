"use client";
import { score } from "@/lib/search";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, COLLECTIONS, STORE, rupees, optionText } from "@/lib/config";
import { count, useShop } from "@/lib/store";
import { CloseButton, Sheet } from "../ui/sheet";
import { Qty } from "../ui/form";
import { BagTotals, useQuote } from "./quote";

export function Panels({ categories = CATEGORIES.map((c) => ({ slug: c.id, name: c.name })) }: { categories?: { slug: string; name: string }[] }) {
  const { panel, open, sync } = useShop();
  const path = usePathname();
  useEffect(() => { void Promise.resolve(useShop.persist.rehydrate()).then(() => sync()); }, []); // eslint-disable-line
  useEffect(() => { open(null); if (useShop.persist.hasHydrated()) void sync(); }, [path]); // eslint-disable-line
  const close = () => open(null);
  return (
    <>
      <Sheet open={panel === "bag"} onClose={close} label="Your bag"><Bag close={close} /></Sheet>
      <Sheet open={panel === "menu"} onClose={close} label="Menu" from="left"><MenuPanel categories={categories} close={close} /></Sheet>
      <Sheet open={panel === "search"} onClose={close} label="Search" from="top"><SearchPanel close={close} /></Sheet>
    </>
  );
}

function Bag({ close }: { close: () => void }) {
  const { lines, setQty, remove, code } = useShop();
  const q = useQuote(lines, code);
  const left = STORE.freeShippingFrom - ((q.data?.subtotal ?? lines.reduce((s, l) => s + l.price * l.qty, 0)) - (q.data?.discount ?? 0));
  return (
    <>
      <div className="wrap flex items-center justify-between pt-3">
        <h2 className="title text-2xl">Your bag{lines.length > 0 && ` (${count(lines)})`}</h2><CloseButton onClick={close} />
      </div>
      {lines.length === 0 ? (
        <div className="wrap flex flex-1 flex-col justify-center gap-6 pb-24">
          <EmptyHanger />
          <p className="title text-3xl">Nothing on the hanger yet.</p>
          <p className="max-w-[36ch] text-smoke">Pick something from the rail and it will wait here for you, even if you leave and come back.</p>
          <Link href="/shop" className="btn self-start" onClick={close}>Shop everything</Link>
        </div>
      ) : (
        <>
          <div className="wrap mt-3 text-sm">
            <p>{left > 0 ? <>Add {rupees(left)} more for free shipping.</> : "Shipping is free on this order."}</p>
            <div className="mt-2 h-0.5 bg-line"><div className="stitch transition-[width] duration-700 ease-cloth" style={{ width: `${Math.min(100, Math.max(4, 100 - (left / STORE.freeShippingFrom) * 100))}%` }} /></div>
          </div>
          <ul className="wrap mt-4 flex-1">
            {lines.map((l) => {
              const live = q.data?.items.find((i) => i.variantId === l.variantId);
              const gone = q.data && !live, short = live && live.stock < l.qty;
              return (
                <li key={l.variantId} className="rule flex gap-4 py-4 first:border-0">
                  <Link href={`/product/${l.slug}`} onClick={close} className="relative h-32 w-24 shrink-0 bg-wall">{l.image && <Image src={l.image} alt="" fill sizes="96px" className="object-cover" />}</Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3"><Link href={`/product/${l.slug}`} onClick={close} className="font-semibold leading-tight">{l.name}</Link><span className="shrink-0">{rupees((live?.price ?? l.price) * l.qty)}</span></div>
                    <p className="mt-1 text-sm text-smoke">{optionText(l.color, l.size)}</p>
                    {(gone || short) && <p role="alert" className="mt-1 text-sm font-medium text-alert">{gone ? "No longer available. Remove it to check out." : live!.stock === 0 ? "Sold out. Remove it to check out." : `Only ${live!.stock} left.`}</p>}
                    <div className="mt-auto flex items-center justify-between pt-3"><Qty value={l.qty} max={Math.max(1, Math.min(STORE.maxQty, live?.stock ?? STORE.maxQty))} onChange={(n) => setQty(l.variantId, n)} label={l.name} /><button type="button" className="link py-2 text-sm" onClick={() => remove(l.variantId)}>Remove<span className="sr-only"> {l.name}</span></button></div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="wrap rule sticky bottom-0 bg-paper pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            <BagTotals q={q} />
            <Link href="/checkout" className="btn mt-4 w-full" onClick={close}>Check out</Link>
          </div>
        </>
      )}
    </>
  );
}
export const EmptyHanger = () => <svg viewBox="0 0 120 62" className="w-36" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M60 22v-6c0-4 7-4 7-9a7 7 0 0 0-14 0M60 22 8 50c-5 3-3 8 2 8h100c5 0 7-5 2-8z" /></svg>;

function MenuPanel({ categories, close }: { categories: { slug: string; name: string }[]; close: () => void }) {
  const me = useShop((s) => s.me);
  const big = [["Shop everything", "/shop"], ["Lookbook", "/lookbook"], ["About", "/about"], ["Contact", "/contact"]];
  return (
    <>
      <div className="wrap flex items-center justify-end pt-2"><CloseButton onClick={close} label="Close menu" /></div>
      <nav aria-label="Menu" className="wrap flex flex-1 flex-col pb-10">
        {big.map(([t, h]) => <Link key={h} href={h} onClick={close} className="title py-1.5 text-[2.4rem]">{t}</Link>)}
        <div className="mt-8 grid grid-cols-2 gap-x-6">
          <div><p className="pb-1 text-sm text-smoke">Categories</p>{categories.map((c) => <Link key={c.slug} href={`/shop?category=${c.slug}`} onClick={close} className="block py-2 font-medium">{c.name}</Link>)}</div>
          <div><p className="pb-1 text-sm text-smoke">Collections</p>{COLLECTIONS.map((c) => <Link key={c.id} href={`/shop?collection=${c.id}`} onClick={close} className="block py-2 font-medium">{c.name}</Link>)}</div>
        </div>
        <div className="rule mt-8 flex flex-wrap gap-x-6 pt-4 font-medium">
          <Link href={me ? "/account" : "/login"} onClick={close} className="py-2">{me ? "Account" : "Sign in"}</Link><Link href="/wishlist" onClick={close} className="py-2">Wishlist</Link><Link href="/track" onClick={close} className="py-2">Track an order</Link>
          {me?.role === "admin" && <Link href="/admin" onClick={close} className="py-2">Admin</Link>}
        </div>
      </nav>
    </>
  );
}

type Hit = { id: string; slug: string; name: string; category: string; price: number; image: string | null; words: string };
function SearchPanel({ close }: { close: () => void }) {
  const [all, setAll] = useState<Hit[]>([]), [t, setT] = useState("");
  const router = useRouter();
  useEffect(() => { fetch("/api/search").then((r) => r.json()).then((x) => Array.isArray(x) && setAll(x)).catch(() => {}); }, []);
  const hits = useMemo(() => { return t.trim() ? all.map((p) => ({ p, s: score(t, p.words, p.name) })).filter((x) => x.s).sort((a, b) => b.s - a.s).map((x) => x.p) : all.slice(0, 5); }, [t, all]);
  return (
    <div className="wrap pb-10 pt-3">
      <form role="search" className="flex items-center gap-4 border-b border-ink" onSubmit={(e) => { e.preventDefault(); close(); router.push(`/shop?q=${encodeURIComponent(t)}`); }}>
        <label htmlFor="q" className="sr-only">Search products</label>
        <input id="q" data-autofocus type="search" value={t} onChange={(e) => setT(e.target.value)} placeholder="Kolam, hoodie, moss…" autoComplete="off" className="title min-w-0 flex-1 bg-transparent py-4 text-3xl outline-none placeholder:text-[#8f8a80] md:text-5xl" />
        <CloseButton onClick={close} label="Close search" />
      </form>
      <p className="mt-5 text-sm text-smoke" aria-live="polite">{t ? (hits.length ? `${hits.length} ${hits.length === 1 ? "match" : "matches"}` : `Nothing matches "${t}". Try a colour, or a type of garment.`) : "Try one of these"}</p>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-5">
        {hits.slice(0, 10).map((p) => <li key={p.id}><Link href={`/product/${p.slug}`} onClick={close} className="group block"><span className="relative block aspect-[3/4] bg-wall">{p.image && <Image src={p.image} alt="" fill sizes="(min-width:768px) 19vw, 45vw" className="object-cover transition-transform duration-700 ease-cloth group-hover:scale-[1.04]" />}</span><span className="mt-2 block font-semibold leading-tight">{p.name}</span><span className="text-sm">{rupees(p.price)}</span></Link></li>)}
      </ul>
    </div>
  );
}
