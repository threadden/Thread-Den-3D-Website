import type { NextConfig } from "next";

const immutable = [{ key: "Cache-Control", value: "public, max-age=31536000, stale-while-revalidate=86400" }];

const safeOrigin = (raw?: string) => { try { return raw ? new URL(raw).origin : ""; } catch { return ""; } };
const safeHost = (raw?: string) => { try { return raw ? new URL(raw).hostname : ""; } catch { return ""; } };
const fileOrigins = [safeOrigin(process.env.SUPABASE_URL), safeOrigin(process.env.S3_PUBLIC_URL)].filter(Boolean);
const files = fileOrigins.length ? " " + fileOrigins.join(" ") : "", dev = process.env.NODE_ENV === "development";
const rawPreviewAncestors = dev ? (process.env.CSP_HEADER_VALUE?.trim().replace(/;+$/, "") ?? "") : "";
const previewFrameAncestors = /^frame-ancestors\s+[^;\r\n]+$/i.test(rawPreviewAncestors) ? rawPreviewAncestors : "";
const devOrigins = dev
  ? Array.from(
      new Set(
        [
          safeHost(process.env.APP_URL),
          ...(process.env.NG_ALLOWED_HOSTS?.split(",").map((h) => h.trim()) ?? []),
          ...previewFrameAncestors
            .split(/\s+/)
            .filter((tok) => /^https?:\/\//i.test(tok))
            .map((tok) => safeHost(tok)),
        ].filter(Boolean),
      ),
    )
  : [];
/** Only this site and Razorpay may run scripts. Bank pages open inside Razorpay's window, so frames may be any https site.
 * In development inside Google AI Studio preview, honor the platform's CSP_HEADER_VALUE frame-ancestors allowlist; production stays strictly 'self'. */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://checkout.razorpay.com${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://*.razorpay.com${files}`,
  "font-src 'self' data:",
  `connect-src 'self' blob: data: https://*.razorpay.com${files}${dev ? " ws:" : ""}`,
  "frame-src https:",
  "worker-src 'self' blob:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self' https://*.razorpay.com",
  previewFrameAncestors || "frame-ancestors 'self'",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  ...(devOrigins.length ? { allowedDevOrigins: devOrigins } : {}),
  serverExternalPackages: ["@electric-sql/pglite", "pg", "sharp", "nodemailer", "pdfkit", "@gltf-transform/core", "@gltf-transform/extensions", "@gltf-transform/functions", "meshoptimizer"],
  images: {
    formats: ["image/webp"],
    qualities: [75, 85],
    remotePatterns: [safeHost(process.env.SUPABASE_URL), safeHost(process.env.S3_PUBLIC_URL)]
      .filter(Boolean)
      .map((hostname) => ({ protocol: "https" as const, hostname })),
  },
  outputFileTracingIncludes: { "/**": ["./src/assets/fonts/*.ttf"] }, // for the invoice PDFs
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  async redirects() { return [{ source: "/returns", destination: "/refund-policy", permanent: true }, { source: "/shipping-returns", destination: "/shipping", permanent: true }]; },
  async headers() {
    return [
      { source: "/models/:path*", headers: immutable },
      { source: "/textures/:path*", headers: immutable },
      { source: "/prints/:path*", headers: immutable },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          ...(previewFrameAncestors ? [] : [{ key: "X-Frame-Options", value: "SAMEORIGIN" }]),
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default config;
