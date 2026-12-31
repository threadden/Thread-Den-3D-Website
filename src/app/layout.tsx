import type { Metadata, Viewport } from "next";
import "./globals.css";
import { siteUrl } from "@/lib/config";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Thread Den | Wear your story", template: "%s | Thread Den" },
  description: "Oversized T-shirts, hoodies and sweatshirts with original one-ink prints. Turn every garment around in 3D before you buy.",
  openGraph: { type: "website", siteName: "Thread Den", locale: "en_IN", images: [{ url: "/media/og.jpg", width: 1200, height: 630, alt: "Thread Den garments on a rail in window light" }] },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#e3e0d9", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN" suppressHydrationWarning><body>{children}</body></html>;
}
