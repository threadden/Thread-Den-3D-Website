import { Footer } from "@/components/shell/footer";
import { Header } from "@/components/shell/header";
import { RouteLine } from "@/components/shell/route-line";
import { Panels } from "@/components/shell/panels";
import { Suspense } from "react";
import { SmoothScroll } from "@/components/ui/motion";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="btn fixed left-3 top-3 z-[70] -translate-y-24 focus:translate-y-0">Skip to content</a>
      <SmoothScroll /><Suspense><RouteLine /></Suspense><Header /><Panels />
      <main id="main" tabIndex={-1} className="min-h-svh outline-none">{children}</main>
      <Footer />
    </>
  );
}
