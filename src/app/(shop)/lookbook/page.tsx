import type { Metadata } from "next";
import Link from "next/link";
import { Lookbook } from "@/components/lookbook/lookbook";
import { OwnLookbook } from "@/components/lookbook/own-lookbook";
import { getProducts } from "@/lib/catalog";
import { getLookbook } from "@/lib/looks";
export const metadata: Metadata = { title: "Lookbook", description: "How we wear it. Tap any piece in a picture to shop it.", alternates: { canonical: "/lookbook" }, openGraph: { images: ["/media/og.jpg"] } };
export const dynamic = "force-dynamic";
export default async function Page() {
  const { own, complete, looks } = await getLookbook(await getProducts());
  if (!looks.length) return <div className="on-dark flex min-h-svh flex-col justify-end bg-ink text-chalk"><div className="wrap pb-20 pt-40"><h1 className="display text-[15.5vw] md:text-[13vw]">Lookbook</h1><p className="mt-8 max-w-[40ch] text-lg">The next pictures are being taken. Until then, everything is in the shop.</p><Link href="/shop" className="btn mt-8">Go to the shop</Link></div></div>;
  return !own && complete ? <Lookbook looks={looks} /> : <OwnLookbook looks={looks} />;
}
