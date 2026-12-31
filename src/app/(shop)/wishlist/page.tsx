import type { Metadata } from "next";
import { getProducts } from "@/lib/catalog";
import { WishlistView } from "@/components/product/wishlist-view";
export const metadata: Metadata = { title: "Wishlist", robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function Page() { return <WishlistView all={await getProducts()} />; }
