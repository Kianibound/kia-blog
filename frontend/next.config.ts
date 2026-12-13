import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Client router cache: revisiting a page/dashboard tab within 30s is
    // instant instead of a fresh server round-trip. Server actions still
    // revalidate their paths, so edits show up immediately after saving.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
