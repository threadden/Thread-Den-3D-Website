import type { Metadata } from "next";
import { Browser } from "@/components/product/browser";
import { getCategories, getProducts } from "@/lib/catalog";
import { COLLECTIONS } from "@/lib/config";
type P = { searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ searchParams }: P): Promise<Metadata> {
  const [s, categories] = await Promise.all([searchParams, getCategories()]);
  const n = COLLECTIONS.find((c) => c.id === s.collection)?.name ?? categories.find((c) => c.slug === s.category)?.name;
  const canon = s.collection ? `/shop?collection=${s.collection}` : s.category ? `/shop?category=${s.category}` : "/shop";
  return { title: n ?? "Shop everything", description: `${n ?? "Every piece"} from Thread Den: original clothing and one-ink prints.`, alternates: { canonical: canon }, robots: s.q ? { index: false } : undefined };
}
export default async function Shop({ searchParams }: P) {
  const [all, categories, params] = await Promise.all([getProducts(), getCategories(), searchParams]);
  return <Browser all={all} categories={categories.map((c) => ({ slug: c.slug, name: c.name }))} params={params} />;
}
