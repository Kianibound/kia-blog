import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy.
 *
 * script-src keeps 'unsafe-inline': Next.js injects inline bootstrap/flight
 * scripts and the root layout has a constant theme-preflight inline script.
 * A nonce-based policy would require per-request middleware + dynamic
 * rendering on every page (killing static/ISR public pages), so inline
 * scripts are allowed but no external script origin is. Article content is
 * rendered as React elements (never raw HTML), so this does not open an
 * article-content XSS path. 'unsafe-eval' is development-only (HMR).
 *
 * The browser never calls the Nest API directly (all data flows through
 * server components/actions/route handlers), so connect-src is 'self' only.
 * Images are self-hosted or Cloudinary; Vazirmatn is self-hosted by
 * next/font at build time.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // HSTS only in production: pinning localhost to HTTPS would break dev.
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

// Authenticated/auth surfaces must never be stored by shared or browser
// caches (back-button after logout, CDN mix-ups).
const noStoreHeaders = [
  { key: "Cache-Control", value: "private, no-store" },
];

// One-time token pages: never cached, and the token in the query
// string must not leak through a Referer header.
const tokenPageHeaders = [
  ...noStoreHeaders,
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  experimental: {
    // Client router cache: revisiting a page/dashboard tab within 60s is
    // instant instead of a fresh server round-trip. Server actions still
    // revalidate their paths, so edits show up immediately after saving.
    staleTimes: { dynamic: 60, static: 300 },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/dashboard/:path*", headers: noStoreHeaders },
      { source: "/login", headers: noStoreHeaders },
      { source: "/register", headers: noStoreHeaders },
      { source: "/forgot-password", headers: tokenPageHeaders },
      { source: "/reset-password", headers: tokenPageHeaders },
      { source: "/verify-email", headers: tokenPageHeaders },
      { source: "/api/:path*", headers: noStoreHeaders },
      { source: "/auth/:path*", headers: noStoreHeaders },
      { source: "/session/:path*", headers: noStoreHeaders },
    ];
  },
};

export default nextConfig;
