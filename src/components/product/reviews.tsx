"use client";
import { Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { send, useShop } from "@/lib/store";
import { Area, Field, Working } from "../ui/form";

export type R = { id: string; rating: number; title: string; body: string; verified: boolean; author: string; at: string };
const Stars = ({ n, size = 18 }: { n: number; size?: number }) => <span role="img" aria-label={`${n} out of 5`} className="inline-flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} strokeWidth={1.4} fill={i <= Math.round(n) ? "currentColor" : "none"} />)}</span>;
export function Reviews({ productId, slug, list, avg }: { productId: string; slug: string; list: R[]; avg: number }) {
  const me = useShop((s) => s.me), router = useRouter();
  const [open, setOpen] = useState(false), [rating, setRating] = useState(0), [s, set] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  return (
    <section id="reviews" aria-labelledby="rv" className="wrap grid scroll-mt-24 gap-12 py-24 md:grid-cols-12">
      <div className="md:col-span-4">
        <h2 id="rv" className="title text-3xl md:text-5xl">Reviews</h2>
        {list.length ? <p className="mt-5 flex items-center gap-3 text-lg"><Stars n={avg} />{avg.toFixed(1)} from {list.length}</p> : <p className="mt-5 max-w-[34ch]">No one has reviewed this yet. If you own it, tell the next person how it fits.</p>}
        {s.done ? <p role="status" className="mt-6 border-l-2 border-ink pl-3 font-medium">Thanks, your review has been submitted and is awaiting approval.</p> : me ? <button type="button" className="btn btn-line mt-6" aria-expanded={open} onClick={() => setOpen(!open)}>Write a review</button> : <div className="mt-6 flex flex-wrap gap-3"><Link href={`/reviews?product=${encodeURIComponent(slug)}`} className="btn">Write a review</Link><Link href={`/login?next=${encodeURIComponent(`/product/${slug}`)}`} className="btn btn-line">Sign in</Link></div>}
      </div>
      <div className="md:col-span-7 md:col-start-6">
        {open && !s.done && (
          <form className="mb-12 space-y-5" onSubmit={(e) => { e.preventDefault(); if (!rating) return set({ error: "Choose a rating." }); const f = new FormData(e.currentTarget); set({ busy: true }); send("/api/reviews", { productId, rating, title: f.get("title"), body: f.get("body") }).then(() => { set({ done: true }); router.refresh(); }).catch((x: Error) => set({ error: x.message })); }}>
            <fieldset><legend className="mb-1.5 text-sm font-medium">Rating</legend><div className="-ml-2 flex">{[1, 2, 3, 4, 5].map((i) => <label key={i} className="grid size-11 cursor-pointer place-items-center has-[:focus-visible]:outline-2"><input type="radio" name="rating" className="sr-only" checked={rating === i} onChange={() => setRating(i)} aria-label={`${i} out of 5`} /><Star strokeWidth={1.4} fill={i <= rating ? "currentColor" : "none"} /></label>)}</div></fieldset>
            <Field label="Headline (optional)" name="title" maxLength={100} /><Area label="How does it fit and feel?" name="body" maxLength={2000} required />
            {s.error && <p role="alert" className="text-alert">{s.error}</p>}
            <button className="btn" disabled={s.busy}>{s.busy ? <Working>Posting</Working> : "Submit for approval"}</button>
          </form>
        )}
        <ul>{list.map((r) => <li key={r.id} className="rule py-6"><Stars n={r.rating} size={16} />{r.title && <h3 className="mt-2 text-lg font-semibold">{r.title}</h3>}<p className="mt-1 max-w-[60ch] whitespace-pre-line">{r.body}</p><p className="mt-2 text-sm text-smoke">{r.author}, {r.at}{r.verified && ". Verified buyer"}</p></li>)}</ul>
      </div>
    </section>
  );
}
