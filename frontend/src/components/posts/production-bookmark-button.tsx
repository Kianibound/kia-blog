"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { setBookmarkAction } from "@/app/bookmark-actions";
import { loadBookmarkContextAction } from "./bookmark-state";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  bookmarkErrorMessage,
  bookmarksMessages as copy,
} from "@/i18n/messages/bookmarks.fa";

// Bookmark button copy lives here, not in bookmarks.fa.ts: that file is
// owned by the saved-articles dashboard flow and is out of scope for the
// article-detail restyle. Texts are the mockup's exact wording.
const saveLabel = "ذخیره (بوکمارک)";
const savedLabel = "ذخیره‌شده در بوکمارک‌ها ✓";
const dashboardNote = "بوکمارک‌ها توی داشبورد کاربر عادی دیده می‌شن.";
const savedToast = "به بوکمارک‌هات اضافه شد؛ توی داشبوردت می‌بینیش.";
// Icon-only ribbon: state-aware tooltip + accessible name.
const saveTip = "ذخیره در بوکمارک‌ها";
const unsaveTip = "حذف از بوکمارک‌ها";
const guestToast = "برای ذخیره‌ی مقاله اول وارد شو.";
const removedToast = "از بوکمارک‌ها برداشته شد.";

type State = "idle" | "pending" | "success" | "failed" | "uncertain";

/** Ribbon widths: article header slot, featured card, regular card. */
export type BookmarkRibbonSize = "article" | "featured" | "card";

/* ------------------------------------------------------------------ */
/* Shared bookmark context: one request per page, however many cards. */
/* ------------------------------------------------------------------ */

type BookmarkContextState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "unavailable" }
  | { status: "authenticated"; csrfToken: string; ids: ReadonlySet<string> };

let contextState: BookmarkContextState = { status: "loading" };
let contextRequested = false;
const contextListeners = new Set<() => void>();
/** Toggles made on this page win over the loaded snapshot. */
const toggleOverrides = new Map<string, boolean>();

function emitContext() {
  contextListeners.forEach((listener) => listener());
}

function ensureBookmarkContext() {
  if (contextRequested) return;
  contextRequested = true;
  loadBookmarkContextAction()
    .then((result) => {
      if (result.status === "authenticated") {
        const ids = new Set(result.bookmarkedIds);
        toggleOverrides.forEach((saved, postId) => {
          if (saved) ids.add(postId);
          else ids.delete(postId);
        });
        contextState = { status: "authenticated", csrfToken: result.csrfToken, ids };
      } else {
        contextState = result;
      }
    })
    .catch(() => {
      contextState = { status: "unavailable" };
    })
    .finally(emitContext);
}

/** Keep every ribbon of the same article on the page in sync after a toggle. */
function noteBookmarkToggled(postId: string, saved: boolean) {
  toggleOverrides.set(postId, saved);
  if (contextState.status === "authenticated") {
    const ids = new Set(contextState.ids);
    if (saved) ids.add(postId);
    else ids.delete(postId);
    contextState = { ...contextState, ids };
  }
  emitContext();
}

function useBookmarkContext(): BookmarkContextState {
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
  useEffect(ensureBookmarkContext, []);
  return state;
}

/* ------------------------------------------------------------- */
/* Ribbon visual: horizontal emerald strip, fold at the paper     */
/* edge (physical left), stitched edges, notch tail, icon head.   */
/* ------------------------------------------------------------- */

function RibbonVisual({
  saved,
  busy = false,
  size,
}: {
  saved: boolean;
  busy?: boolean;
  size: BookmarkRibbonSize;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`nb-bookmark-strip${saved ? " nb-bookmark-strip-saved" : ""}${busy ? " motion-safe:animate-pulse" : ""}`}
      >
        <span aria-hidden="true" className="nb-bookmark-fold" />
        <Bookmark
          aria-hidden="true"
          className="nb-bookmark-glyph"
          fill={saved ? "currentColor" : "none"}
          strokeWidth={2}
        />
      </span>
      <span
        aria-hidden="true"
        className={`nb-bookmark-tip${size === "article" ? "" : " nb-bookmark-tip-below"}`}
      >
        {saved ? unsaveTip : saveTip}
      </span>
    </>
  );
}

export function ProductionBookmarkButton({
  postId,
  initialSaved,
  csrfToken,
  onChange,
  confirmRemove = false,
  hideNote = false,
  ribbon = false,
  size = "article",
}: {
  postId: string;
  initialSaved: boolean;
  csrfToken: string;
  onChange?: (saved: boolean) => void;
  /** When saved, ask «حذف بوکمارک» in a modal before unsaving (dashboard cards). */
  confirmRemove?: boolean;
  /** Hide the dashboard note beside the button (meta row / saved cards). */
  hideNote?: boolean;
  /** Icon-only horizontal notebook ribbon with tooltip. */
  ribbon?: boolean;
  /** Ribbon slot width: article header, featured card or regular card. */
  size?: BookmarkRibbonSize;
}) {
  const [saved, setSaved] = useState(initialSaved);
  // A sibling ribbon for the same article may toggle first; follow the prop.
  const [prevInitialSaved, setPrevInitialSaved] = useState(initialSaved);
  if (prevInitialSaved !== initialSaved) {
    setPrevInitialSaved(initialSaved);
    setSaved(initialSaved);
  }
  const [state, setState] = useState<State>("idle");
  const [failure, setFailure] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const locked = useRef(false);
  const busy = state === "pending";
  const blocked = busy || state === "uncertain";
  const message =
    busy
      ? copy.saving
      : state === "success"
        ? saved
          ? copy.saved
          : copy.removed
        : "";

  async function toggle() {
    if (locked.current || blocked) return;
    locked.current = true;
    setState("pending");
    setFailure("");
    const next = !saved;
    try {
      const result = await setBookmarkAction(postId, next, csrfToken);
      if (result.state === "success") {
        setSaved(next);
        setState("success");
        setConfirmOpen(false);
        toast(next ? savedToast : removedToast);
        noteBookmarkToggled(postId, next);
        onChange?.(next);
      } else if (result.state === "failure") {
        setState("failed");
        setFailure(bookmarkErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setState("failed");
        setFailure(copy.csrf);
      } else {
        setState("uncertain");
      }
    } catch {
      setState("uncertain");
    } finally {
      locked.current = false;
    }
  }

  function handleClick(event: React.MouseEvent) {
    // Cards: never let a bookmark click reach any surrounding link handler.
    event.stopPropagation();
    if (confirmRemove && saved) {
      setFailure("");
      if (state === "failed") setState("idle");
      setConfirmOpen(true);
      return;
    }
    void toggle();
  }

  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={busy}>
      <div className="relative">
        {ribbon ? (
          <button
            type="button"
            className={`nb-bookmark-btn nb-bookmark-btn-${size} focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60`}
            aria-label={saved ? unsaveTip : saveTip}
            aria-pressed={saved}
            aria-haspopup={confirmRemove && saved ? "dialog" : undefined}
            disabled={blocked}
            onClick={handleClick}
          >
            <RibbonVisual saved={saved} busy={busy} size={size} />
          </button>
        ) : (
          <Button
            size="md"
            variant="outline"
            className={saved ? "nb-bookmark-saved motion-reduce:transition-none" : "text-muted-foreground hover:text-[var(--bookmark)] motion-reduce:transition-none"}
            aria-label={saved ? copy.unsave : copy.save}
            aria-pressed={saved}
            aria-haspopup={confirmRemove && saved ? "dialog" : undefined}
            disabled={blocked}
            onClick={handleClick}
          >
            <span key={String(saved)} className="nb-ribbon inline-flex"><Bookmark aria-hidden="true" fill={saved ? "currentColor" : "none"} /></span>
            {saved ? savedLabel : saveLabel}
          </Button>
        )}
        <p
          role={
            state === "failed" || state === "uncertain"
              ? "alert"
              : message
                ? "status"
                : undefined
          }
          aria-live="polite"
          aria-atomic="true"
          className={
            (state === "failed" || state === "uncertain") && !confirmOpen
              ? "absolute end-0 top-full z-10 mt-2 w-56 rounded-surface border border-border bg-card p-3 text-sm shadow"
              : "sr-only"
          }
        >
          {state === "uncertain" ? copy.uncertain : failure || message}
        </p>
      </div>
      {!hideNote && <p className="text-sm text-muted-foreground">{dashboardNote}</p>}
      <Dialog
        open={confirmOpen}
        title={copy.removeTitle}
        description={copy.removeDescription}
        dismissible={!busy}
        onOpenChange={(open) => {
          if (!open && !locked.current) setConfirmOpen(false);
        }}
        footer={
          <>
            <Button
              data-autofocus=""
              size="md"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmOpen(false)}
            >
              {copy.cancel}
            </Button>
            <Button
              size="md"
              variant="destructive"
              loading={busy}
              disabled={blocked}
              onClick={() => void toggle()}
            >
              {copy.removeConfirm}
            </Button>
          </>
        }
      >
        {busy && <p role="status">{copy.saving}</p>}
        {state === "failed" && (
          <p role="alert" className="text-sm text-destructive">{failure}</p>
        )}
        {state === "uncertain" && (
          <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
        )}
      </Dialog>
    </div>
  );
}

/** Guest variant: same ribbon, but a link to login that returns afterwards
 *  (next param preserved end to end). */
export function ProductionBookmarkGuestLink({
  href,
  size = "article",
}: {
  href: string;
  size?: BookmarkRibbonSize;
}) {
  return (
    <Link
      href={href}
      className={`nb-bookmark-btn nb-bookmark-btn-${size} focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring`}
      aria-label={saveTip}
      onClick={(event) => {
        event.stopPropagation();
        toast(guestToast);
      }}
    >
      <RibbonVisual saved={false} size={size} />
    </Link>
  );
}

/**
 * Card ribbon (home/list/category/related): resolves the viewer's bookmark
 * state through the shared one-request context above. Guests get the login
 * link returning to this article; an unverifiable state hides the ribbon
 * rather than showing a wrong one. `initialBookmarked` (when a caller
 * already knows it server-side) paints the right state before the context
 * lands; the context still supplies the CSRF token for toggling.
 */
export function CardBookmarkButton({
  postId,
  slug,
  size = "card",
  initialBookmarked,
}: {
  postId: string;
  slug: string;
  size?: BookmarkRibbonSize;
  initialBookmarked?: boolean;
}) {
  const context = useBookmarkContext();

  if (context.status === "unavailable") return null;
  if (context.status === "guest") {
    return (
      <ProductionBookmarkGuestLink
        href={`/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(slug)}`)}`}
        size={size}
      />
    );
  }
  if (context.status === "loading") {
    // Reserve the slot with the quiet unsaved ribbon; no layout shift when
    // the real state lands, and nothing tappable until it is known.
    return (
      <button
        type="button"
        disabled
        aria-busy="true"
        aria-label={saveTip}
        className={`nb-bookmark-btn nb-bookmark-btn-${size} cursor-wait`}
      >
        <RibbonVisual saved={initialBookmarked ?? false} size={size} />
      </button>
    );
  }
  const saved = toggleOverrides.get(postId) ?? context.ids.has(postId);
  return (
    <ProductionBookmarkButton
      postId={postId}
      initialSaved={saved}
      csrfToken={context.csrfToken}
      hideNote
      ribbon
      size={size}
    />
  );
}
