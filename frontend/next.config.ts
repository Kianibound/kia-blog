import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Client router cache: revisiting a page/dashboard tab within 60s is
    // instant instead of a fresh server round-trip. Server actions still
    // revalidate their paths, so edits show up immediately after saving.
    staleTimes: { dynamic: 60, static: 300 },
  },
};

export default nextConfig;
