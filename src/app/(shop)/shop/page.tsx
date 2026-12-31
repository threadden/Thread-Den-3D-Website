import type { Metadata } from "next";
import { Browser } from "@/components/product/browser";
import { getProducts } from "@/lib/catalog";
import { CATEGORIES, COLLECTIONS } from "@/lib/config";
type P = { searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ searchParams }: P): Promise<Metadata> {
  const s = await searchParams, n = COLLECTIONS.find((c) => c.id === s.collection)?.name ?? CATEGORIES.find((c) => c.id === s.category)?.name;
  const canon = s.collection ? `/shop?collection=${s.collection}` : s.category ? `/shop?category=${s.category}` : "/shop";
  return { title: n ?? "Shop everything", description: `${n ?? "Every piece"} from Thread Den: oversized shapes, heavy cotton and original one-ink prints.`, alternates: { canonical: canon }, robots: s.q ? { index: false } : undefined };
}
export default async function Shop({ searchParams }: P) { return <Browser all={await getProducts()} params={await searchParams} />; }
