"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Small public warmer: full-prefetch the static shell destinations once
 * the page is idle, so header/footer navigation renders from the router
 * cache instead of waiting on a round trip. Static/ISR targets only —
 * article cards keep Next's default prefetch behaviour.
 */
// No "/" target: home carries searchParams variants and is the most
// common landing page (already loaded); warming it wastes a fetch.
const TARGETS = ["/about", "/contact", "/categories"];

export function PublicPrefetch() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const warm = () => {
      if (document.visibilityState !== "visible") return;
      // Respect data-saver / very slow connections.
      const connection = (
        navigator as Navigator & {
          connection?: { saveData?: boolean; effectiveType?: string };
        }
      ).connection;
      if (connection?.saveData) return;
      if (connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g")
        return;
      for (const href of TARGETS) {
        if (href === pathname) continue;
        router.prefetch(href, { kind: "full" });
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(warm, { timeout: 3000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(warm, 1500);
    return () => clearTimeout(timer);
  }, [router, pathname]);

  return null;
}
