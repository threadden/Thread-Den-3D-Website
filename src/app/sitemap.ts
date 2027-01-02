import type { MetadataRoute } from "next";
import { getCategories, getProducts } from "@/lib/catalog";
import { COLLECTIONS, siteUrl } from "@/lib/config";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const u = siteUrl();
  const [categories, products] = await Promise.all([getCategories(), getProducts()]);
  return [...["", "/shop", "/lookbook", "/about", "/collections", "/reviews", "/contact", "/faqs", "/shipping", "/refund-policy", "/privacy", "/terms"].map((p) => ({ url: u + (p || "/") })), ...categories.map((c) => ({ url: `${u}/shop?category=${c.slug}` })), ...COLLECTIONS.map((c) => ({ url: `${u}/shop?collection=${c.id}` })), ...products.map((p) => ({ url: `${u}/product/${p.slug}`, lastModified: p.createdAt, images: p.colors.flatMap((c) => (c.imageFront ? [c.imageFront.startsWith("http") ? c.imageFront : u + c.imageFront] : [])) }))];
}
