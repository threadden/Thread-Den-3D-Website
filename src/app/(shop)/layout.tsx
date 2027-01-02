import { Footer } from "@/components/shell/footer";
import { Header } from "@/components/shell/header";
import { RouteLine } from "@/components/shell/route-line";
import { Panels } from "@/components/shell/panels";
import { Suspense } from "react";
import { SmoothScroll } from "@/components/ui/motion";
import { getCategories } from "@/lib/catalog";
import { CATEGORIES } from "@/lib/config";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  let categories: { slug: string; name: string }[];
  try {
    categories = (await getCategories()).map((c) => ({ slug: c.slug, name: c.name }));
  } catch {
    categories = CATEGORIES.map((c) => ({ slug: c.id, name: c.name }));
  }
  return (
    <>
      <a href="#main" className="btn fixed left-3 top-3 z-[70] -translate-y-24 focus:translate-y-0">Skip to content</a>
      <SmoothScroll /><Suspense><RouteLine /></Suspense><Header /><Panels categories={categories} />
      <main id="main" tabIndex={-1} className="min-h-svh outline-none">{children}</main>
      <Footer />
    </>
  );
}
