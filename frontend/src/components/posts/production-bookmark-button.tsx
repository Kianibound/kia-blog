"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bookmark } from "lucide-react";
import { setBookmarkAction } from "@/app/bookmark-actions";
import {
  bookmarkOverride,
  invalidateViewerContext,
  noteBookmarkToggled,
  useViewerContext,
} from "@/components/public/viewer-context";
import { loadViewerContextAction } from "./bookmark-state";
import {
  BookmarkAuthModal,
  PENDING_BOOKMARK_KEY,
} from "./bookmark-auth-modal";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  bookmarkErrorMessage,
  bookmarksMessages as copy,
} from "@/i18n/messages/bookmarks.fa";
import {
  BookmarkRibbonVisual,
  useBookmarkRibbonPhase,
  type BookmarkRibbonSize,
} from "./bookmark-ribbon";

export type { BookmarkRibbonSize };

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
const removedToast = "از بوکمارک‌ها برداشته شد.";

type State = "idle" | "pending" | "success" | "failed" | "uncertain";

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
  const ribbonPhase = useBookmarkRibbonPhase(saved);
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
            className={`nb-bookmark-btn nb-bookmark-btn-${size} focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed`}
            aria-label={saved ? unsaveTip : saveTip}
            aria-pressed={saved}
            aria-haspopup={confirmRemove && saved ? "dialog" : undefined}
            disabled={blocked}
            onClick={handleClick}
          >
            <BookmarkRibbonVisual saved={saved} phase={ribbonPhase} busy={busy} size={size} saveTip={saveTip} unsaveTip={unsaveTip} />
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

/** Guest variant: same ribbon; clicking opens the in-place auth
 *  modal instead of leaving for the login page. After sign-in the
 *  modal closes and this bookmark completes automatically. */
export function ProductionBookmarkGuestButton({
  postId,
  size = "article",
}: {
  postId: string;
  size?: BookmarkRibbonSize;
}) {
  const [open, setOpen] = useState(false);
  const completing = useRef(false);

  const completeBookmark = useCallback(async () => {
    if (completing.current) return;
    completing.current = true;
    setOpen(false);
    invalidateViewerContext(true);
    try {
      const viewer = await loadViewerContextAction();
      if (viewer.status !== "authenticated") {
        toast("وارد شدی، ولی ذخیره‌ی مقاله کامل نشد؛ دوباره روی بوکمارک بزن.");
        return;
      }
      const result = await setBookmarkAction(
        postId,
        true,
        viewer.account.csrfToken,
      );
      if (result.state === "success") {
        noteBookmarkToggled(postId, true);
        toast(savedToast);
      } else {
        toast("وارد شدی، ولی ذخیره‌ی مقاله کامل نشد؛ دوباره روی بوکمارک بزن.");
      }
    } catch {
      toast("وارد شدی، ولی ذخیره‌ی مقاله کامل نشد؛ دوباره روی بوکمارک بزن.");
    } finally {
      completing.current = false;
    }
  }, [postId]);

  return (
    <>
      <button
        type="button"
        className={`nb-bookmark-btn nb-bookmark-btn-${size} focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring`}
        aria-label={saveTip}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <BookmarkRibbonVisual saved={false} phase="none" size={size} saveTip={saveTip} unsaveTip={unsaveTip} />
      </button>
      <BookmarkAuthModal
        open={open}
        postId={postId}
        onOpenChange={setOpen}
        onAuthenticated={() => void completeBookmark()}
      />
    </>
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
  void slug;
  const pendingHandled = useRef(false);
  const authenticatedCsrf =
    context.status === "authenticated" ? context.account.csrfToken : null;
  const alreadySaved =
    context.status === "authenticated" &&
    context.bookmarkedIds !== null &&
    context.bookmarkedIds.has(postId);
  // OAuth return: a bookmark parked before leaving for the provider
  // completes itself once the viewer is back signed in.
  useEffect(() => {
    if (!authenticatedCsrf || pendingHandled.current) return;
    let parked: { postId?: string; at?: number } | null = null;
    try {
      const raw = window.sessionStorage.getItem(PENDING_BOOKMARK_KEY);
      parked = raw ? (JSON.parse(raw) as { postId?: string; at?: number }) : null;
    } catch {
      parked = null;
    }
    if (!parked || parked.postId !== postId) return;
    if (parked.at && Date.now() - parked.at > 15 * 60 * 1000) {
      window.sessionStorage.removeItem(PENDING_BOOKMARK_KEY);
      return;
    }
    pendingHandled.current = true;
    window.sessionStorage.removeItem(PENDING_BOOKMARK_KEY);
    if (alreadySaved) return;
    void setBookmarkAction(postId, true, authenticatedCsrf).then(
      (result) => {
        if (result.state === "success") {
          noteBookmarkToggled(postId, true);
          toast(savedToast);
        }
      },
    );
  }, [authenticatedCsrf, alreadySaved, postId]);

  if (
    context.status === "guest" ||
    context.status === "unavailable" ||
    (context.status === "authenticated" && context.bookmarkedIds === null)
  ) {
    return <ProductionBookmarkGuestButton postId={postId} size={size} />;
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
        <BookmarkRibbonVisual saved={false} phase="none" size={size} saveTip={saveTip} unsaveTip={unsaveTip} />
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
