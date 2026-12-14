"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Warmer for the dashboard router cache.
 *
 * The Faable backend hop costs ~1s per request, so a dashboard tab must
 * never wait on the network after the first load. Right after the shell
 * mounts we full-prefetch every tab (plus home and the posts filter
 * variants) in one parallel batch into Next's in-memory router cache;
 * tab switches then render from cache instantly.
 *
 * Throttling: warm on mount and once after a mutation settles only —
 * no interval, focus, or visibility re-warming (that re-fetched every
 * tab every 15s for the whole session). Server actions revalidate
 * their paths, which evicts router-cache entries; the post-mutation
 * warm refills them so the next tab switch stays instant. Mutation
 * detection listens for form submits (server actions) and clicks on
 * buttons that are not plain navigation links; the warm is debounced
 * and only runs while visible. The cache lives only in this tab's
 * memory — nothing private is persisted.
 */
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
      clearTimeout(mutationTimer);
      mutationTimer = setTimeout(warm, AFTER_MUTATION_MS);
    };
    const onClick = (event: MouseEvent) => {
      // Plain link navigation is not a mutation; button clicks may be
      // (approve/delete/block/…), so only those schedule a re-warm.
      const target = event.target as Element | null;
      if (target?.closest("a[href]")) return;
      if (target?.closest("button")) warmAfterMutation();
    };

    warm();
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", warmAfterMutation, true);
    return () => {
      clearTimeout(mutationTimer);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", warmAfterMutation, true);
    };
  }, [router, pathname, key]);

  return null;
}
