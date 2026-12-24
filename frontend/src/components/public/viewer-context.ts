"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { loadViewerContextAction } from "@/components/posts/bookmark-state";
import type { PublicAccount } from "@/lib/auth/current-user";

/**
 * Shared viewer context: one request per page for the header account
 * entry, every bookmark ribbon, the article edit button and the comment
 * form. Public HTML is static/ISR and carries no private data; this
 * island state resolves after paint (reserved slots prevent layout
 * shift and any login/register flash for signed-in readers).
 *
 * Login/logout land through server-action redirects, which Next performs
 * as client-side navigations — module state survives them. The context
 * therefore invalidates explicitly: the logout submit clears it before
 * navigating, and the login/logout landing markers (?loggedIn=1 /
 * ?loggedOut=1, handled in login-toast.tsx) clear + refetch it.
 */
export type ViewerContextState =
  | { status: "loading" }
  | { status: "guest" }
  /** exhausted: self-retries gave up; header may fall back to guest. */
  | { status: "unavailable"; exhausted?: boolean }
  | {
      status: "authenticated";
      account: PublicAccount;
      /** null = bookmark list unverifiable; ribbons show the guest link. */
      bookmarkedIds: ReadonlySet<string> | null;
    };

let contextState: ViewerContextState = { status: "loading" };
let contextRequested = false;
/** Pathname of the last context attempt; a failed attempt is retried on
 *  the next mount or route change instead of sticking forever. */
let contextAttemptPath: string | null = null;
let contextAttemptAt = 0;
/** Bumped on invalidation so an in-flight pre-login/logout response can
 *  never overwrite the fresh state. */
let contextEpoch = 0;
/**
 * Explicit-logout latch: once the reader signs out in this tab, the
 * guest state is terminal until a login flow invalidates the context
 * (modal login, ?loggedIn landing). Without it, a viewer load that
 * started before logout — or the reconcile refetch after it, or a
 * focus refetch — could resolve against the still-valid old session
 * and resurrect the avatar seconds after the buttons appeared, then
 * flip back on the next resolve: the reported flicker. The hint
 * cookie has the same race (a stale load's Set-Cookie can land after
 * the client-side clear), so the header also ignores the hint while
 * latched, via the guest state winning in AccountHeader.
 */
let loggedOutLatch = false;
/** Self-retry after a transient failure (cold backend on site entry):
 *  the header must heal without the reader refreshing. Backoff is
 *  bounded so a genuinely down backend is not hammered. */
let unavailableRetries = 0;
let unavailableRetryTimer: ReturnType<typeof setTimeout> | null = null;
const UNAVAILABLE_RETRY_DELAYS_MS = [1_000, 2_500, 5_000, 10_000, 20_000];
const contextListeners = new Set<() => void>();
/** Toggles made on this page win over the loaded snapshot. */
const toggleOverrides = new Map<string, boolean>();

function emitContext() {
  contextListeners.forEach((listener) => listener());
}

function scheduleUnavailableRetry(
  pathname: string,
  epoch: number,
): boolean {
  if (typeof window === "undefined") return false;
  if (unavailableRetryTimer !== null) return true;
  const delay = UNAVAILABLE_RETRY_DELAYS_MS[unavailableRetries];
  if (delay === undefined) return false;
  unavailableRetries += 1;
  unavailableRetryTimer = setTimeout(() => {
    unavailableRetryTimer = null;
    if (epoch !== contextEpoch) return;
    if (contextState.status !== "unavailable") return;
    ensureViewerContext(pathname, true);
  }, delay);
  return true;
}

function ensureViewerContext(pathname: string, force = false) {
  if (loggedOutLatch) return;
  if (contextRequested) return;
  if (!force && contextState.status === "unavailable") {
    // A previous attempt failed: retry on the next route change, or on
    // a later mount after a short cooldown, so a transient failure
    // never hides the account/ribbons for the whole session (and a down
    // backend is not hammered by every mount).
    const retryable =
      contextAttemptPath !== pathname || Date.now() - contextAttemptAt > 15_000;
    if (!retryable) return;
  }
  contextRequested = true;
  contextAttemptPath = pathname;
  contextAttemptAt = Date.now();
  const epoch = contextEpoch;
  loadViewerContextAction()
    .then((result) => {
      if (epoch !== contextEpoch) return;
      if (result.status === "authenticated") {
        let bookmarkedIds: ReadonlySet<string> | null = null;
        if (result.bookmarkedIds !== null) {
          const ids = new Set(result.bookmarkedIds);
          toggleOverrides.forEach((saved, postId) => {
            if (saved) ids.add(postId);
            else ids.delete(postId);
          });
          bookmarkedIds = ids;
        }
        unavailableRetries = 0;
        contextState = {
          status: "authenticated",
          account: result.account,
          bookmarkedIds,
        };
      } else {
        contextState = result;
        if (result.status === "guest") unavailableRetries = 0;
        // Unavailable is not terminal: clear the latch and retry on
        // a backoff timer (cold backend warming up) instead of
        // waiting for a refresh or route change.
        if (result.status === "unavailable") {
          contextRequested = false;
          if (!scheduleUnavailableRetry(pathname, epoch))
            contextState = { status: "unavailable", exhausted: true };
        }
      }
    })
    .catch(() => {
      if (epoch !== contextEpoch) return;
      contextRequested = false;
      contextState = scheduleUnavailableRetry(pathname, epoch)
        ? { status: "unavailable" }
        : { status: "unavailable", exhausted: true };
    })
    .finally(() => {
      if (epoch === contextEpoch) emitContext();
    });
}

/**
 * Drop the resolved viewer (login/logout). With `refetch`, immediately
 * re-resolve for the new session; without it, the next mount/route
 * change resolves (used on logout submit, before the redirect lands —
 * refetching then would just re-read the still-valid session).
 */
/** Drop the display-only hint so the shell never paints a stale account. */
export function clearViewerHint() {
  if (typeof document === "undefined") return;
  // The server writes the hint with Secure in production; a deletion
  // without Secure cannot overwrite a Secure cookie, so match it.
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  document.cookie = `kia_viewer_hint=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export function invalidateViewerContext(refetch = false) {
  loggedOutLatch = false;
  contextEpoch += 1;
  unavailableRetries = 0;
  if (unavailableRetryTimer !== null) {
    clearTimeout(unavailableRetryTimer);
    unavailableRetryTimer = null;
  }
  contextState = { status: "loading" };
  contextRequested = false;
  contextAttemptPath = null;
  toggleOverrides.clear();
  emitContext();
  if (refetch && typeof window !== "undefined")
    ensureViewerContext(window.location.pathname);
}

/**
 * Optimistic logout: the header swaps to the guest login/register
 * entry in the same frame as the click instead of dropping to the
 * reserved empty "loading" slot for the whole backend round-trip
 * (the old submit invalidated to loading, cleared the hint, then
 * waited on the server action + redirect + router.refresh, so the
 * corner sat blank for seconds and the page visibly refreshed).
 * The real logout runs in the background; refreshViewerContextInPlace
 * then reconciles with the server without a loading flash — a failed
 * logout simply brings the verified account back.
 */
export function optimisticLogoutViewerContext() {
  loggedOutLatch = true;
  contextEpoch += 1;
  unavailableRetries = 0;
  if (unavailableRetryTimer !== null) {
    clearTimeout(unavailableRetryTimer);
    unavailableRetryTimer = null;
  }
  contextState = { status: "guest" };
  contextRequested = false;
  contextAttemptPath = null;
  toggleOverrides.clear();
  emitContext();
}

/**
 * Re-resolve the viewer without dropping the current state to
 * "loading" first, so reconciling after an optimistic change never
 * blanks the header or flashes the wrong entry.
 */
export function refreshViewerContextInPlace() {
  if (typeof window === "undefined") return;
  // Restoring after a failed logout is the one path allowed past
  // the latch; a successful logout never calls this.
  loggedOutLatch = false;
  contextEpoch += 1;
  contextRequested = false;
  ensureViewerContext(window.location.pathname, true);
}

/** Keep every ribbon of the same article on the page in sync after a toggle. */
export function noteBookmarkToggled(postId: string, saved: boolean) {
  toggleOverrides.set(postId, saved);
  if (
    contextState.status === "authenticated" &&
    contextState.bookmarkedIds !== null
  ) {
    const ids = new Set(contextState.bookmarkedIds);
    if (saved) ids.add(postId);
    else ids.delete(postId);
    contextState = { ...contextState, bookmarkedIds: ids };
  }
  emitContext();
}

/** A toggle made this session wins over the loaded snapshot. */
export function bookmarkOverride(postId: string): boolean | undefined {
  return toggleOverrides.get(postId);
}

/** Refetch on focus/visibility return, throttled to once per 60s, so
 *  a session changed in another tab (login/logout/bookmarks) is picked
 *  up without hammering the backend on every tab switch. */
let lastFocusRefetchAt = 0;
function refetchOnFocus(pathname: string) {
  if (document.visibilityState !== "visible") return;
  const now = Date.now();
  if (now - lastFocusRefetchAt < 60_000) return;
  if (contextRequested && contextState.status === "loading") return;
  lastFocusRefetchAt = now;
  contextEpoch += 1;
  contextRequested = false;
  ensureViewerContext(pathname);
}

export function useViewerContext(): ViewerContextState {
  const pathname = usePathname() ?? "";
  const state = useSyncExternalStore(
    (listener) => {
      contextListeners.add(listener);
      return () => {
        contextListeners.delete(listener);
      };
    },
    () => contextState,
    () => contextState,
  );
  useEffect(() => ensureViewerContext(pathname), [pathname]);
  useEffect(() => {
    const onFocus = () => refetchOnFocus(pathname);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [pathname]);
  return state;
}
