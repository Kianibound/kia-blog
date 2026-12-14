"use client";

import { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";

/** Ribbon widths: article header slot, featured card, regular card. */
export type BookmarkRibbonSize = "article" | "featured" | "card";

/**
 * Ribbon lifecycle (mockup methods ۱+۲ combined):
 * - "none":     not saved — NO ribbon exists at all, only the icon.
 * - "entering": the click just saved it; the ribbon is added and slides
 *               in elastically from the physical-left paper edge while
 *               its darker fold flips in behind that edge (wrap-around).
 * - "settled":  saved and at rest (also the initial state when the
 *               article was already bookmarked on load — no replay).
 * - "exiting":  un-bookmarked; the ribbon slides back out to the left
 *               and is then removed from the DOM entirely.
 */
export type BookmarkRibbonPhase = "none" | "entering" | "settled" | "exiting";

const ENTER_MS = 620;
const EXIT_MS = 340;

/**
 * Tracks the ribbon phase for a saved flag. The initial value never
 * animates: already-bookmarked renders settled, unsaved renders no
 * ribbon. Only a flip after mount (the user's click, optimistic —
 * including a rollback flip) plays the enter/exit animation.
 */
export function useBookmarkRibbonPhase(saved: boolean): BookmarkRibbonPhase {
  const [phase, setPhase] = useState<BookmarkRibbonPhase>(
    saved ? "settled" : "none",
  );
  const [prevSaved, setPrevSaved] = useState(saved);
  if (prevSaved !== saved) {
    // Render-time adjustment (same pattern as the saved-state sync in
    // ProductionBookmarkButton): the entering/exiting class is on the
    // ribbon in the very first frame after the click, no flash.
    setPrevSaved(saved);
    setPhase(saved ? "entering" : "exiting");
  }

  useEffect(() => {
    if (phase !== "entering" && phase !== "exiting") return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timer = window.setTimeout(
      () => setPhase(phase === "entering" ? "settled" : "none"),
      reduced ? 0 : phase === "entering" ? ENTER_MS : EXIT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [phase]);

  return phase;
}

/* ------------------------------------------------------------- */
/* Ribbon visual: horizontal emerald strip wrapping the paper     */
/* edge (physical left) with a skewed darker fold behind it,     */
/* stitched edges, notch tail, and the bookmark icon as its head. */
/* Before the click there is no ribbon element at all — only the  */
/* icon; after the click the ribbon is added behind that same     */
/* icon, which stays in place and turns white/filled as the       */
/* ribbon head reaches it.                                        */
/* ------------------------------------------------------------- */

export function BookmarkRibbonVisual({
  saved,
  phase,
  busy = false,
  size,
  saveTip,
  unsaveTip,
}: {
  saved: boolean;
  phase: BookmarkRibbonPhase;
  busy?: boolean;
  size: BookmarkRibbonSize;
  saveTip: string;
  unsaveTip: string;
}) {
  return (
    <>
      {phase !== "none" && (
        <span aria-hidden="true" className={`nb-bookmark-clip nb-bookmark-clip-${size}`}>
          <span
            aria-hidden="true"
            className={`nb-bookmark-fold nb-bookmark-fold-${size} nb-bookmark-fold-${phase}`}
          />
          <span
            aria-hidden="true"
            className={`nb-bookmark-strip nb-bookmark-strip-${size} nb-bookmark-strip-${phase}`}
          />
        </span>
      )}
      <Bookmark
        aria-hidden="true"
        className={`nb-bookmark-glyph nb-bookmark-glyph-${size}${saved ? " nb-bookmark-glyph-saved" : ""}${busy ? " motion-safe:animate-pulse" : ""}`}
        fill={saved ? "currentColor" : "none"}
        strokeWidth={2.4}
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
