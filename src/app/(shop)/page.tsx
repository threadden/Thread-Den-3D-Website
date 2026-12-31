import Image from "next/image";
import Link from "next/link";
import { Intro } from "@/components/home/intro";
import { Showcase } from "@/components/home/showcase";
import { Stage, type StageItem } from "@/components/home/stage";
import { Story } from "@/components/home/story";
import { Look, ShopTheLook } from "@/components/product/look";
import { Magnetic, Reveal, Stretch } from "@/components/ui/motion";
import { getProducts } from "@/lib/catalog";
import { siteUrl, STORE } from "@/lib/config";
import { getLookbook } from "@/lib/looks";
import { added, bestSellers, inCollection, newest, toShow, trending } from "@/lib/showcase";

export const dynamic = "force-dynamic";

export default async function Home() {
  const all = await getProducts();
  const featured = all.filter((p) => p.featured), rest = all.filter((p) => !p.featured).sort((a, b) => b.popularity - a.popularity);
  // Mix garment types along the rail so neighbours never match
  // the hero has to be something that can turn; if nothing can, the stage shows photos
  const turns = (p: (typeof all)[number]) => p.colors[0].view !== "photos";
  const h = all.find((p) => p.slug === "unbroken-kolam-tee" && turns(p)) ?? all.find((p) => p.colors[0].view === "garment") ?? all.find(turns) ?? all[0];
  const pool = [...featured, ...rest].filter((p) => p !== h), picked: typeof all = h ? [h] : []; // the hero piece is the first on the rail
  while (picked.length < Math.min(14, all.length)) { const last = picked.at(-1); const n = pool.findIndex((p) => p.kind !== last?.kind || p.colors[0].hex !== last?.colors[0].hex); picked.push(...pool.splice(Math.max(0, n), 1)); }
  // Start each piece on a colour that stands out from the one before it
  const light = (h: string) => [1, 3, 5].reduce((s, k, n) => s + parseInt(h.slice(k, k + 2), 16) * [0.3, 0.59, 0.11][n], 0);
  let prev = "";
  const items: StageItem[] = picked.map((p, i) => {
    const turn = i % p.colors.length; // i = 0 keeps the hero's own colour
    // start on different colourways
    const best = !prev ? 0 : p.colors.map((c, n) => ({ n, d: Math.abs(light(c.hex) - light(prev)) + (c.hex === prev ? -200 : 0) - ((n - turn + p.colors.length) % p.colors.length) * 18 })).sort((a, b) => b.d - a.d)[0].n;
    prev = p.colors[best].hex;
    const colors = [...p.colors.slice(best), ...p.colors.slice(0, best)];
    return { id: p.id, slug: p.slug, name: p.name, price: p.price, compareAt: p.compareAt, story: p.story, image: colors[0].imageFront, spec: { kind: p.kind, printFront: p.printFront, printBack: p.printBack }, flat: p.colors.some((c) => c.view !== "garment"), colors: colors.map(({ name, hex, ink, imageFront, imageBack }) => ({ name, hex, ink, photo: imageFront, photoBack: imageBack })) };
  });
  const hero = h && turns(h) ? { kind: h.kind, hex: h.colors[0].hex, ink: h.colors[0].ink, printFront: h.printFront, printBack: h.printBack, modelUrl: h.colors[0].modelUrl, yaw: h.colors[0].yaw } : null;
  // the shop's own lookbook comes first: its opening look is the campaign, the next two hang below. The samples only stand in before that.
  const book = await getLookbook(all), sample = (id: string) => (book.own ? undefined : book.looks.find((l) => l.id === id));
  const campaign = book.own ? book.looks[0] : sample("kolam"), models = book.own ? book.looks.slice(1, 3) : [sample("hoodie"), sample("crew")].filter((l) => !!l);

  const latest = newest(all), fresh = latest.map((p) => toShow(p, added(p.createdAt)));
  const sold = (await bestSellers(all)).map((p, i) => toShow(p, `No. ${i + 1}`));
  // before the first sale: featured pieces first. A small shop reuses its new arrivals, one step along, so the two sides don't show the same piece.
  const picks = [...[...featured, ...rest].filter((p) => !latest.includes(p)), ...latest.slice(1), ...latest.slice(0, 1)].slice(0, 5).map((p) => toShow(p, "Our pick"));

  // the tick boxes and the category from the product form decide, never the name
  const tees = inCollection(all, "graphic", (p) => p.category === "tees").map((p) => toShow(p, added(p.createdAt)));
  const big = inCollection(all, "oversized", (p) => p.category !== "accessories").map((p) => toShow(p, added(p.createdAt)));
  const hot = await trending(all);

  const size = (id: string) => all.filter((p) => p.collections.includes(id)).length;

  return (
    <>
      <Intro hero={hero} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: STORE.name, url: siteUrl(), slogan: STORE.tagline, email: STORE.email, telephone: "+91" + STORE.phone, address: { "@type": "PostalAddress", streetAddress: "No : 18/B4, EAR Builders & Promoters, Rasathinagar, Nallambakkam", addressLocality: "Chennai", postalCode: "600127", addressRegion: "Tamil Nadu", addressCountry: "IN" }, sameAs: [STORE.instagram] }) }} />
      {h && <Stage items={items} hero={hero} heroAlt={h.colors[0].photos.find((x) => x.url === (h.colors[0].imageBack ?? h.colors[0].imageFront))?.alt ?? h.name} heroImage={h.colors[0].imageBack ?? h.colors[0].imageFront ?? ""} />}

      <section aria-label="Collections" className="over relative z-10 pb-24 pt-20 md:pb-40 md:pt-40">
        <div className="wrap grid gap-x-6 gap-y-20 md:grid-cols-12">
          {fresh.length > 0 && <Showcase title="New arrivals" line="Fresh off the hanger." action="View product" more={{ href: "/shop?sort=newest", text: "See the newest" }} items={fresh} cell="md:col-span-7" shape="aspect-[4/5] max-h-[74svh] w-full md:aspect-[7/8]" side="left" />}
          {/* the name is only used when real, paid orders back it up */}
          {(sold.length > 0 ? sold : picks).length > 0 && <Showcase title={sold.length ? "Best sellers" : "Our picks"} line={sold.length ? "What people buy most." : "Pieces we would wear first."} action="Shop now" more={{ href: "/shop", text: "Shop everything" }} items={sold.length ? sold : picks} cell="md:col-span-5 md:pt-[14vw]" shape="aspect-[4/5] max-h-[74svh] w-full" side="right" />}
        </div>

        {tees.length > 0 && <div className="on-dark mt-24 bg-ink py-16 text-chalk md:mt-48 md:py-24"><div className="wrap"><Showcase wide title="Graphic tees" line="T-shirts with something to say." action="View product" more={{ href: "/shop?category=tees&collection=graphic", text: "See all graphic tees" }} items={tees} shape="aspect-[4/5] max-h-[66svh] w-full" side="left" /></div></div>}

        <div className="wrap mt-24 grid gap-x-6 gap-y-20 md:mt-44 md:grid-cols-12">
          {/* "trending" has to be earned by real orders and wishlists; until then the name says what it is */}
          {hot.items.length > 0 && <Showcase title={hot.real ? "Trending now" : "Worth a look"} line={hot.real ? "Bought and saved most this month." : "New pieces, and ones shoppers noticed."} action="View product" more={{ href: "/shop", text: "Shop everything" }} items={hot.items} cell="md:col-span-5 md:pt-[14vw]" shape="aspect-[4/5] max-h-[74svh] w-full" side="left" />}
          {big.length > 0 && <Showcase title="Oversized" line="Boxy bodies, dropped shoulders." action="View product" more={{ href: "/shop?collection=oversized", text: "See all oversized" }} items={big} cell="md:col-span-7" shape="aspect-[4/5] max-h-[74svh] w-full md:aspect-[7/8]" side="right" />}
        </div>

        {/* limited pieces get a room of their own, in the colour of the weather that made them */}
        <Link href="/shop?collection=limited" className="group mt-24 grid items-stretch bg-[#56656f] text-[#f3f1ec] md:mt-48 md:grid-cols-[minmax(0,1fr)_44vw]">
          <span className="wrap order-2 flex flex-col justify-between gap-16 py-12 md:order-1 md:py-16"><span className="max-w-[30ch] md:text-lg">The monsoon hoodie, the running stitch tee and the kolam tote. When a size goes, it stays gone.</span><span className="block"><Stretch as="h2" className="text-[16vw] md:text-[6.6vw]">Limited<br />edition</Stretch><span className="link mt-5 inline-block md:text-lg">See {size("limited")} pieces</span></span></span>
          <Reveal className="order-1 aspect-[4/5] md:order-2" side="right" drift={7}><Image src="/media/editorial/monsoon.webp" alt="" fill sizes="(min-width:768px) 44vw, 100vw" quality={85} className="object-cover" /></Reveal>
        </Link>
      </section>

      {(campaign || models.length > 0) && <section aria-label="Campaign" className="relative z-10 bg-paper">
        {campaign && <Reveal className="relative h-[82svh] md:h-svh" drift={0}>
          <Look src={campaign.src} w={campaign.w} h={campaign.h} alt={campaign.alt} spots={campaign.spots} className="on-dark h-full w-full text-chalk" position="50% 50%">
            <div className="wrap pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent pb-10 pt-32 md:pb-14">
              <Stretch className={`text-[8.6vw] ${campaign.title.length > 20 ? "md:text-[5vw]" : "md:text-[8vw]"}`}>{book.own ? campaign.title : "One line, no ends"}</Stretch>
              <div className="pointer-events-auto mt-5 flex flex-wrap items-center gap-x-8 gap-y-4">{campaign.spots.length > 0 && <Magnetic><ShopTheLook spots={campaign.spots} /></Magnetic>}<p className="max-w-[44ch]">{book.own ? campaign.line : "A sikku kolam is one unbroken curve around a field of dots. Ours has sixty-one, and a cotton back to live on."}</p>{book.own && <Link href="/lookbook" className="link py-2 font-medium">See the lookbook</Link>}</div>
            </div>
          </Look>
        </Reveal>}
        {models.length > 0 && <div className="wrap grid gap-6 py-24 md:grid-cols-12 md:py-40">
          {models.map((m, i) => (
            <figure key={m.id} className={i ? "md:col-span-4 md:col-start-9 md:pt-[14vw]" : "md:col-span-7"}>
              <Reveal side={i ? "right" : "left"} className="aspect-[4/5]"><Look src={m.src} w={m.w} h={m.h} alt={m.alt} spots={m.spots} className="h-full w-full" sizes="(min-width:768px) 56vw, 100vw" /></Reveal>
              <figcaption className="mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1"><span><span className="title block text-2xl md:text-3xl">{m.title}</span>{m.line}</span>{m.spots.length > 0 && <ShopTheLook spots={m.spots} className="link shrink-0 py-2 font-medium" />}</figcaption>
            </figure>
          ))}
        </div>}
      </section>}

      <Story />

      {/* the sign-up form itself is the first thing in the footer, right below */}
      <section aria-label="New arrivals" className="wrap grid items-end gap-10 py-28 md:grid-cols-2 md:py-44">
        <Stretch className="text-[13vw] md:text-[6.6vw]">First to<br />the rail</Stretch>
        <div className="flex flex-wrap gap-3 md:justify-end"><Link href="/shop?collection=new" className="btn">See new arrivals</Link><Link href="/collections" className="btn btn-line">All collections</Link></div>
      </section>
    </>
  );
}
