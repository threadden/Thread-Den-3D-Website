import type { Metadata } from "next";
import { Door } from "@/components/product/door";
import { getProducts } from "@/lib/catalog";
export const metadata: Metadata = { title: "Collections", description: "New arrivals, best sellers, oversized shapes, graphic tees and limited editions from Thread Den.", alternates: { canonical: "/collections" } };
export const dynamic = "force-dynamic";
export default async function Collections() {
  const all = await getProducts(), n = (id: string) => all.filter((p) => p.collections.includes(id)).length, half = "aspect-[4/5]";
  return (
    <div className="pb-28 pt-28 md:pb-40 md:pt-36">
      <div className="wrap"><h1 className="title text-5xl md:text-7xl">Collections</h1></div>
      <div className="wrap mt-12 grid gap-x-6 gap-y-16 md:mt-16 md:grid-cols-2 md:gap-y-28">
        <Door c="new" n={n("new")} img="/media/editorial/fall.webp" cell="" shape={half} side="left" />
        <Door c="oversized" n={n("oversized")} img="/media/editorial/trio.webp" cell="" shape={half} side="right" />
        <Door c="graphic" n={n("graphic")} img="/media/editorial/rail.webp" cell="" shape={half} side="left" />
        <Door c="best-sellers" n={n("best-sellers")} img="/media/editorial/night.webp" cell="" shape={half} side="right" />
        <Door c="limited" n={n("limited")} img="/media/editorial/monsoon.webp" cell="" shape={half} side="left" />
        <Door c="trending" n={n("trending")} img="/media/editorial/tote.webp" cell="" shape={half} side="right" />
      </div>
    </div>
  );
}
