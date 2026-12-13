"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Stale-while-revalidate warmer for the dashboard.
 *
 * The Faable backend hop costs ~1s per request, so a dashboard tab must
 * never wait on the network after the first load. Right after the shell
 * mounts we full-prefetch every tab (plus home and the posts filter
 * variants) in one parallel batch into Next's in-memory router cache;
 * tab switches then render from cache instantly. A short interval (and
 * focus / post-mutation timers) re-prefetches in the background: fresh
 * cache entries are a no-op, stale ones are revalidated before the user
 * clicks. The cache lives only in this tab's memory for this session —
 * nothing private is persisted, and leaving/logging out drops it.
 */
const REVALIDATE_MS = 15_000;
const AFTER_MUTATION_MS = 2_500;

export function DashboardPrefetch({ hrefs }: { hrefs: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const key = hrefs.join("\n");

  useEffect(() => {
    const targets = key ? key.split("\n") : [];
    let mutationTimer: ReturnType<typeof setTimeout> | undefined;

    const warm = () => {
      if (document.visibilityState !== "visible") return;
      const current = `${window.location.pathname}${window.location.search}`;
      for (const href of targets) {
        if (href === current) continue;
        router.prefetch(href, { kind: "full" });
      }
    };
    const warmAfterMutation = () => {
      // Server actions revalidate their paths, which evicts router-cache
      // entries; re-warm once the mutation has settled so the next tab
      // switch is instant again instead of paying the backend hop.
      clearTimeout(mutationTimer);
      mutationTimer = setTimeout(warm, AFTER_MUTATION_MS);
    };

    warm();
    const interval = setInterval(warm, REVALIDATE_MS);
    window.addEventListener("focus", warm);
    document.addEventListener("visibilitychange", warm);
    document.addEventListener("click", warmAfterMutation, true);
    document.addEventListener("submit", warmAfterMutation, true);
    return () => {
      clearInterval(interval);
      clearTimeout(mutationTimer);
      window.removeEventListener("focus", warm);
      document.removeEventListener("visibilitychange", warm);
      document.removeEventListener("click", warmAfterMutation, true);
      document.removeEventListener("submit", warmAfterMutation, true);
    };
  }, [router, pathname, key]);

  return null;
}
