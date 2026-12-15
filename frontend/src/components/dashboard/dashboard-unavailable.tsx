"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";

/**
 * Dashboard unavailable state with bounded self-retry.
 *
 * Landing directly on the dashboard while the backend is still waking
 * up used to strand the reader on this card until they refreshed by
 * hand several times. The server already retries the account lookup
 * inside the request; if a section still lands here, re-request the
 * route on a short backoff so the content appears on its own. The
 * attempt counter lives in sessionStorage (per tab, per route) so a
 * remount after each refresh continues the same bounded sequence
 * instead of looping forever, and it resets after a quiet minute so
 * a later, unrelated outage gets its own retries. The manual retry
 * button stays for after the automatic attempts are exhausted.
 */
const AUTO_RETRY_DELAYS_MS = [1_500, 3_000, 6_000];
const QUIET_RESET_MS = 60_000;

export function DashboardUnavailable({
  retryHref,
  onAutoRetry,
}: {
  retryHref: string;
  /** Error-boundary reset; defaults to a router refresh. */
  onAutoRetry?: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    const storageKey = `kia-dashboard-auto-retry:${retryHref}`;
    let attempt = 0;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (
          typeof parsed === "object" &&
          parsed !== null &&
          "attempt" in parsed &&
          "at" in parsed &&
          typeof parsed.attempt === "number" &&
          typeof parsed.at === "number" &&
          Date.now() - parsed.at < QUIET_RESET_MS
        ) {
          attempt = parsed.attempt;
        }
      }
    } catch {
      // Storage unavailable: fall through with a fresh sequence; the
      // in-memory timer below still bounds this mount to one retry.
    }
    const delay = AUTO_RETRY_DELAYS_MS[attempt];
    if (delay === undefined) return;
    const timer = setTimeout(() => {
      try {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({ attempt: attempt + 1, at: Date.now() }),
        );
      } catch {
        // Best-effort bookkeeping only.
      }
      if (onAutoRetry) onAutoRetry();
      else router.refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [retryHref, router, onAutoRetry]);

  return (
    <div role="alert" className="db-card min-h-64 space-y-6">
      <p>{copy.unavailable}</p>
      <form action={retryHref} method="get">
        <Button
          type="submit"
          size="md"
          className="min-h-11 motion-reduce:transition-none"
        >
          {copy.retry}
        </Button>
      </form>
    </div>
  );
}
