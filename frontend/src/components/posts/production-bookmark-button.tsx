"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { setBookmarkAction } from "@/app/bookmark-actions";
import {
  bookmarkOverride,
  noteBookmarkToggled,
  useViewerContext,
} from "@/components/public/viewer-context";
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
      {/* Clip window: the emerald ribbon slides in from the paper/card
          edge and reaches the icon; inactive it is fully out of view,
          so only the icon shows. Initial-saved renders already in
          place (no entrance animation on page load). */}
      <span aria-hidden="true" className="nb-bookmark-clip">
        <span
          aria-hidden="true"
          className={`nb-bookmark-strip${saved ? " nb-bookmark-strip-saved" : ""}`}
        >
          <span aria-hidden="true" className="nb-bookmark-fold" />
        </span>
      </span>
      <Bookmark
        aria-hidden="true"
        className={`nb-bookmark-glyph${saved ? " nb-bookmark-glyph-saved" : ""}${busy ? " motion-safe:animate-pulse" : ""}`}
        fill={saved ? "currentColor" : "none"}
        strokeWidth={2}
      />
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
    const previous = saved;
    const next = !saved;
    // Optimistic: the ribbon flips instantly; the server call only
    // confirms it. Any failure rolls back to the previous state.
    setSaved(next);
    noteBookmarkToggled(postId, next);
    try {
      const result = await setBookmarkAction(postId, next, csrfToken);
      if (result.state === "success") {
        setState("success");
        setConfirmOpen(false);
        toast(next ? savedToast : removedToast);
        onChange?.(next);
      } else if (result.state === "failure") {
        setSaved(previous);
        noteBookmarkToggled(postId, previous);
        setState("failed");
        setFailure(bookmarkErrorMessage(result.reason));
        toast(bookmarkErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setSaved(previous);
        noteBookmarkToggled(postId, previous);
        setState("failed");
        setFailure(copy.csrf);
        toast(copy.csrf);
      } else {
        setSaved(previous);
        noteBookmarkToggled(postId, previous);
        setState("uncertain");
        toast(copy.uncertain);
      }
    } catch {
      setSaved(previous);
      noteBookmarkToggled(postId, previous);
      setState("uncertain");
      toast(copy.uncertain);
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
 * Ribbon (article header, home/list/category/related cards): resolves the
 * viewer's bookmark state through the shared one-request viewer context.
 * Guests — and an unverifiable/unavailable state — get the icon-only
 * login link returning to this article; the bookmark affordance never
 * disappears. Loading is icon-only too. `initialBookmarked` is accepted
 * for callers that know the state server-side; the context still
 * supplies the CSRF token.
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
  const context = useViewerContext();
  void initialBookmarked;

  if (
    context.status === "guest" ||
    context.status === "unavailable" ||
    (context.status === "authenticated" && context.bookmarkedIds === null)
  ) {
    return (
      <ProductionBookmarkGuestLink
        href={`/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(slug)}`)}`}
        size={size}
      />
    );
  }
  if (context.status === "loading") {
    // Reserve the slot with the icon only; no layout shift when the
    // real state lands, and nothing tappable until it is known.
    return (
      <button
        type="button"
        disabled
        aria-busy="true"
        aria-label={saveTip}
        className={`nb-bookmark-btn nb-bookmark-btn-${size} cursor-wait`}
      >
        <RibbonVisual saved={false} size={size} />
      </button>
    );
  }
  const saved =
    bookmarkOverride(postId) ?? context.bookmarkedIds!.has(postId);
  return (
    <ProductionBookmarkButton
      postId={postId}
      initialSaved={saved}
      csrfToken={context.account.csrfToken}
      hideNote
      ribbon
      size={size}
    />
  );
}

/**
 * Article-page note under the prose, shown only when the viewer's
 * bookmark state is verified (signed in and the list loaded) — the same
 * condition the server-rendered page used before the ISR split.
 */
export function BookmarkDashboardNote() {
  const context = useViewerContext();
  if (context.status !== "authenticated" || context.bookmarkedIds === null)
    return null;
  return <p className="text-sm text-muted-foreground">{dashboardNote}</p>;
}
