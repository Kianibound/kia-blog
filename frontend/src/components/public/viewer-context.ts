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
  | { status: "unavailable" }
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
const contextListeners = new Set<() => void>();
/** Toggles made on this page win over the loaded snapshot. */
const toggleOverrides = new Map<string, boolean>();

function emitContext() {
  contextListeners.forEach((listener) => listener());
}

function ensureViewerContext(pathname: string) {
  if (contextRequested) return;
  if (contextState.status === "unavailable") {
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
        contextState = {
          status: "authenticated",
          account: result.account,
          bookmarkedIds,
        };
      } else {
        contextState = result;
        // Unavailable is not terminal: clear the latch so the next
        // mount/pathname change retries (contextAttemptPath throttles
        // retries to once per route).
        if (result.status === "unavailable") contextRequested = false;
      }
    })
    .catch(() => {
      if (epoch !== contextEpoch) return;
      contextState = { status: "unavailable" };
      contextRequested = false;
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
  document.cookie =
    "kia_viewer_hint=; Path=/; Max-Age=0; SameSite=Lax";
}

export function invalidateViewerContext(refetch = false) {
  contextEpoch += 1;
  contextState = { status: "loading" };
  contextRequested = false;
  contextAttemptPath = null;
  toggleOverrides.clear();
  emitContext();
  if (refetch && typeof window !== "undefined")
    ensureViewerContext(window.location.pathname);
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
