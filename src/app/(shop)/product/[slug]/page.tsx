import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductView, type Worn } from "@/components/product/product-view";
import { Reviews } from "@/components/product/reviews";
import { Tile } from "@/components/product/tile";
import { Together } from "@/components/product/together";
import { getPairs, getProduct, getProducts, getReviews, getStock } from "@/lib/catalog";
import { siteUrl } from "@/lib/config";
import { getLookbook, LOOKS, toSpots } from "@/lib/looks";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ color?: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return { title: "Not found" };
  const img = p.colors[0].imageFront;
  return { title: p.name, description: p.description.slice(0, 155), alternates: { canonical: `/product/${p.slug}` }, openGraph: { title: p.name, description: p.story || p.description, images: img ? [{ url: img, width: 720, height: 960, alt: p.name }] : undefined } };
}
export default async function ProductPage({ params, searchParams }: P) {
  const [{ slug }, { color }] = await Promise.all([params, searchParams]);
  const all = await getProducts(), base = all.find((x) => x.slug === slug);
  if (!base) notFound();
  const [stock, reviews, pairs] = await Promise.all([getStock(base.id), getReviews(base.id), getPairs(base, all)]);
  const p = { ...base, variants: base.variants.map((v) => ({ ...v, stock: stock.find((s) => s.id === v.id)?.stock ?? 0 })) };
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  // Pictures that show this piece: people first, portrait formats only
  const book = await getLookbook(all); // the shop's own pictures once there are any, the samples before that
  const worn: Worn[] = book.own ? book.looks.filter((l) => l.h >= l.w && l.spots.some((q) => q.slug === slug)).slice(0, 2).map(({ src, alt, w, h, spots }) => ({ src, alt, w, h, spots })) : LOOKS.filter((l) => l.h >= l.w && l.spots.some((q) => q[2] === slug)).sort((a, b) => Number(!!b.real) - Number(!!a.real)).slice(0, 2).map((l) => ({ src: l.src, alt: l.alt, w: l.w, h: l.h, spots: toSpots(l.spots, all) }));
  const related = all.filter((x) => x.id !== p.id).map((x) => ({ x, n: (x.category === p.category ? 3 : 0) + x.collections.filter((c) => p.collections.includes(c)).length + x.popularity / 200 })).sort((a, b) => b.n - a.n).slice(0, 4).map((r) => r.x);
  const url = `${siteUrl()}/product/${p.slug}`, abs = (u: string) => (u.startsWith("http") ? u : siteUrl() + u);
  const ld = { "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, material: p.fabric, brand: { "@type": "Brand", name: p.brand || "Thread Den" }, image: p.colors.flatMap((c) => c.photos.map((x) => abs(x.url))), offers: { "@type": "Offer", url, priceCurrency: "INR", price: (p.price / 100).toFixed(2), availability: `https://schema.org/${p.variants.some((v) => v.stock) ? "InStock" : "OutOfStock"}` }, ...(reviews.length && { aggregateRating: { "@type": "AggregateRating", ratingValue: avg.toFixed(1), reviewCount: reviews.length } }) };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <ProductView key={p.id} p={p} start={Math.max(0, p.colors.findIndex((c) => c.name && c.name.toLowerCase() === color?.toLowerCase()))} rating={{ avg, n: reviews.length }} worn={worn} />
      {pairs.items.length > 0 && <Together items={[p, ...pairs.items].filter((x) => x.variants.some((v) => v.stock))} fromOrders={pairs.fromOrders} />}
      <Reviews productId={p.id} slug={p.slug} avg={avg} list={reviews.map((r) => ({ ...r, author: r.author.split(" ")[0], at: r.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) }))} />
      <section aria-labelledby="rel" className="wrap pb-28"><h2 id="rel" className="title text-3xl md:text-5xl">More from the rail</h2><div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-10 md:gap-x-6 lg:grid-cols-4">{related.map((x) => <Tile key={x.id} p={x} />)}</div></section>
    </>
  );
}
