"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import { setBookmarkAction } from "@/app/bookmark-actions";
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
// Icon-only ribbon (article top): state-aware tooltip + accessible name.
const saveTip = "ذخیره در بوکمارک‌ها";
const unsaveTip = "حذف از بوکمارک‌ها";
const removedToast = "از بوکمارک‌ها برداشته شد.";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

type State = "idle" | "pending" | "success" | "failed" | "uncertain";

export function ProductionBookmarkButton({
  postId,
  initialSaved,
  csrfToken,
  onChange,
  confirmRemove = false,
  hideNote = false,
  ribbon = false,
}: {
  postId: string;
  initialSaved: boolean;
  csrfToken: string;
  onChange?: (saved: boolean) => void;
  /** When saved, ask «حذف بوکمارک» in a modal before unsaving (dashboard cards). */
  confirmRemove?: boolean;
  /** Hide the dashboard note beside the button (meta row / saved cards). */
  hideNote?: boolean;
  /** Icon-only notebook ribbon tab with tooltip (article top). */
  ribbon?: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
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

  function handleClick() {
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
            className="nb-bookmark-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={saved ? unsaveTip : saveTip}
            aria-pressed={saved}
            aria-haspopup={confirmRemove && saved ? "dialog" : undefined}
            disabled={blocked}
            onClick={handleClick}
          >
            <span
              aria-hidden="true"
              className={`nb-bookmark-ribbon${saved ? " nb-bookmark-ribbon-saved" : ""}`}
            />
            <span aria-hidden="true" className={`nb-bookmark-tab${saved ? " nb-bookmark-tab-saved" : ""}${busy ? " motion-safe:animate-pulse" : ""}`} />
            <Bookmark
              aria-hidden="true"
              className={`nb-bookmark-glyph${saved ? " nb-bookmark-glyph-saved" : ""}`}
              fill={saved ? "currentColor" : "none"}
              strokeWidth={2}
            />
            <span aria-hidden="true" className="nb-bookmark-tip">
              {saved ? unsaveTip : saveTip}
            </span>
          </button>
        ) : (
          <Button
            size="md"
            variant="outline"
            className={saved ? "nb-bookmark-saved motion-reduce:transition-none" : "text-muted-foreground hover:text-[var(--ribbon)] motion-reduce:transition-none"}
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
              className={ribbonClass}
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

/** Guest variant: same icon-only ribbon button, but a link to login that
 * returns to this article afterwards (next param preserved end to end). */
export function ProductionBookmarkGuestLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="nb-bookmark-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      aria-label={saveTip}
      onClick={() => toast("برای ذخیره‌ی مقاله اول وارد شو.")}
    >
      <span aria-hidden="true" className="nb-bookmark-tab" />
      <Bookmark aria-hidden="true" className="nb-bookmark-glyph" fill="none" strokeWidth={2} />
      <span aria-hidden="true" className="nb-bookmark-tip">{saveTip}</span>
    </Link>
  );
}
