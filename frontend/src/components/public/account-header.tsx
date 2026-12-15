"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { LayoutDashboard, PenLine } from "lucide-react";
import { AccountEntry } from "./account-entry";
import { SiteHeader } from "./site-header";
import { useViewerContext } from "./viewer-context";
import { readViewerHintCookie, type ViewerHint } from "@/lib/viewer-hint";
import { avatarUrl } from "@/lib/cloudinary";
import { messages } from "@/i18n/messages/fa";
import { fa } from "@/lib/utils";
import type { Category } from "@/lib/categories";

/**
 * Instant account shell from the non-sensitive hint cookie: signed-in
 * readers see their avatar (and the write button) on first paint instead
 * of an empty reserved slot. The hint is display-only — the viewer
 * context resolves the real session right after and reconciles; a stale
 * hint is replaced by the verified state and cleared server-side.
 *
 * The avatar is a real menu button here too, exactly like the verified
 * AccountEntry: it used to be a plain link to /dashboard, so a click
 * that landed before verification finished (slow/cold backend) went
 * straight to the dashboard instead of opening the dropdown, and the
 * reader had to click several times to ever see the menu. The hint
 * menu carries only what the hint knows (dashboard, new article);
 * name/role/logout appear when the verified entry replaces it, and
 * the open state is shared so an already-open menu stays open.
 */
function HintShell({
  hint,
  menuOpen,
  onMenuOpenChange,
}: {
  hint: ViewerHint;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointer(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node))
        onMenuOpenChange(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onMenuOpenChange(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen, onMenuOpenChange]);

  const menuItemClass =
    "flex min-h-11 w-full items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-start hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <div className="flex min-h-11 flex-wrap items-center justify-end gap-3">
      {hint.canWrite && (
        <Link
          href="/dashboard/posts/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-control bg-brand px-4 text-sm font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <PenLine aria-hidden="true" className="size-[18px]" strokeWidth={2} />
          {messages.public.newArticle}
        </Link>
      )}
      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={messages.public.userMenu}
          onClick={() => onMenuOpenChange(!menuOpen)}
          className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {hint.avatarUrl ? (
            // Hint avatar URL only; replaced by the verified account entry.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl(hint.avatarUrl)}
              alt=""
              width={38}
              height={38}
              className="size-9.5 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground"
            >
              {fa(hint.initial)}
            </span>
          )}
        </button>
        {menuOpen && (
          <div
            role="menu"
            className="absolute end-0 top-full z-30 mt-2 w-56 nb-menu rounded-[12px] border border-border bg-popover p-1.5 shadow-overlay"
          >
            <Link
              href="/dashboard"
              role="menuitem"
              onClick={() => onMenuOpenChange(false)}
              className={menuItemClass}
            >
              <LayoutDashboard
                aria-hidden="true"
                className="size-[18px]"
                strokeWidth={2}
              />
              {messages.public.myDashboard}
            </Link>
            {hint.canWrite && (
              <Link
                href="/dashboard/posts/new"
                role="menuitem"
                onClick={() => onMenuOpenChange(false)}
                className={menuItemClass}
              >
                <PenLine
                  aria-hidden="true"
                  className="size-[18px]"
                  strokeWidth={2}
                />
                {messages.public.newArticle}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Static header shell + client account island. Public pages stay
 * static/ISR with no private data in the HTML; the hint cookie paints
 * the account corner instantly and the shared viewer context then
 * resolves (and corrects) it in one request shared with the ribbons.
 */
export function AccountHeader({
  categories,
}: {
  categories: Category[] | null;
}) {
  const viewer = useViewerContext();
  // Shared between the hint shell and the verified entry so the menu
  // never closes (or navigates) just because verification landed.
  const [menuOpen, setMenuOpen] = useState(false);
  // A stale hint menu must not reopen by itself after a later login:
  // close it as soon as the session verifies as guest.
  const [prevViewerStatus, setPrevViewerStatus] = useState(viewer.status);
  if (viewer.status !== prevViewerStatus) {
    setPrevViewerStatus(viewer.status);
    if (viewer.status === "guest") setMenuOpen(false);
  }
  // The hint cookie is rewritten when the session changes in place
  // (modal login, logout); re-read it whenever the viewer state moves
  // so the shell never paints the previous session's corner.
  const hint = useMemo<ViewerHint | null>(
    () => readViewerHintCookie(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cookie is the external source; viewer.status is the change signal
    [viewer.status],
  );
  if (viewer.status === "loading" || viewer.status === "unavailable") {
    if (hint?.auth) {
      // Signed-in shell from the hint. This also covers a cold
      // backend ("unavailable" while the context retries on its
      // own): a signed-in reader must never be shown login/register
      // buttons just because verification is slow.
      return (
        <SiteHeader
          categories={categories}
          mobileAccount={{ canWrite: hint.canWrite }}
          accountEntry={
            <HintShell
              hint={hint}
              menuOpen={menuOpen}
              onMenuOpenChange={setMenuOpen}
            />
          }
        />
      );
    }
    if (viewer.status === "unavailable" && viewer.exhausted) {
      // Retries gave up (backend down): fall back to the guest entry
      // rather than an empty slot forever. A signed-in hint above
      // still wins, so this never shows login to a known account.
      return <SiteHeader categories={categories} mobileAccount={null} />;
    }
    // Not verified yet: reserve the slot instead of guessing guest.
    // A stale guest hint must not flash login/register at a reader
    // whose session is about to verify.
    return (
      <SiteHeader
        categories={categories}
        mobileAccount="unknown"
        accountEntry={
          <div aria-hidden="true" className="min-h-11 w-28 sm:w-40" />
        }
      />
    );
  }
  if (viewer.status !== "authenticated") {
    // Verified guest: the header's default login/register entry.
    return <SiteHeader categories={categories} mobileAccount={null} />;
  }
  const { account } = viewer;
  return (
    <SiteHeader
      categories={categories}
      mobileAccount={{
        canWrite:
          account.user.role === "AUTHOR" || account.user.role === "ADMIN",
      }}
      accountEntry={
        <AccountEntry
          account={account}
          menuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
        />
      }
    />
  );
}
