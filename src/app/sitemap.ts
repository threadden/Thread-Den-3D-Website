import type { MetadataRoute } from "next";
import { getProducts } from "@/lib/catalog";
import { CATEGORIES, COLLECTIONS, siteUrl } from "@/lib/config";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const u = siteUrl();
  return [...["", "/shop", "/lookbook", "/about", "/collections", "/reviews", "/contact", "/faqs", "/shipping", "/refund-policy", "/privacy", "/terms"].map((p) => ({ url: u + (p || "/") })), ...CATEGORIES.map((c) => ({ url: `${u}/shop?category=${c.id}` })), ...COLLECTIONS.map((c) => ({ url: `${u}/shop?collection=${c.id}` })), ...(await getProducts()).map((p) => ({ url: `${u}/product/${p.slug}`, lastModified: p.createdAt, images: p.colors.flatMap((c) => (c.imageFront ? [c.imageFront.startsWith("http") ? c.imageFront : u + c.imageFront] : [])) }))];
}
