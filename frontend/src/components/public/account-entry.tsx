"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { LogOut, PenLine, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/app/(public)/auth-actions";
import { dashboardMessages } from "@/i18n/messages/dashboard.fa";
import { messages } from "@/i18n/messages/fa";
import { fa } from "@/lib/utils";
import { avatarUrl } from "@/lib/cloudinary";
import { clearViewerHint, invalidateViewerContext } from "./viewer-context";
import type { PublicAccount } from "@/lib/auth/current-user";

export function AccountEntry({
  account,
  showIdentity = true,
  menuOpen,
  onMenuOpenChange,
}: {
  account: PublicAccount;
  showIdentity?: boolean;
  /** Controlled from AccountHeader so a menu opened on the hint shell
   *  stays open when the verified entry replaces it. */
  menuOpen?: boolean;
  onMenuOpenChange?: (open: boolean) => void;
}) {
  const emailPrefix = account.user.email.split("@")[0] ?? "";
  const label =
    account.user.name ?? (emailPrefix ? emailPrefix : account.user.username);
  const canWrite = account.user.role === "AUTHOR" || account.user.role === "ADMIN";
  const roleLabel =
    account.user.role === "ADMIN"
      ? messages.public.roleAdmin
      : account.user.role === "AUTHOR"
        ? messages.public.roleAuthor
        : messages.public.roleUser;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = menuOpen ?? uncontrolledOpen;
  const setOpen = useCallback(
    (value: boolean | ((current: boolean) => boolean)) => {
      const next = typeof value === "function" ? value(open) : value;
      if (menuOpen === undefined) setUncontrolledOpen(next);
      onMenuOpenChange?.(next);
    },
    [open, menuOpen, onMenuOpenChange],
  );
  const pathname = usePathname() ?? "/";
  const returnToRef = useRef<HTMLInputElement>(null);
  // Logout stays on this page: the server validates returnTo and only
  // auth-only pages (dashboard) land home instead.
  const captureReturnTo = () => {
    if (returnToRef.current)
      returnToRef.current.value =
        window.location.pathname + window.location.search;
  };
  const menuRef = useRef<HTMLDivElement>(null);
  const logoutDialogRef = useRef<HTMLDialogElement>(null);
  const logoutTitleId = useId();
  const logoutDescriptionId = useId();

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, setOpen]);

  const menuItemClass =
    "flex min-h-11 w-full items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-start hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";

  // Dashboard sidebar sign-out: confirm in a native dialog first. The
  // dialog sits inside .dashboard-scope, so it inherits the notebook
  // tokens and the scoped dialog styling from globals.css.
  if (!showIdentity) {
    const confirmCopy = dashboardMessages.logoutConfirm;
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="md"
          className="min-h-11 w-full gap-2"
          onClick={() => logoutDialogRef.current?.showModal()}
        >
          <LogOut aria-hidden="true" className="size-4.5" strokeWidth={2} />
          {messages.public.logout}
        </Button>
        <dialog
          ref={logoutDialogRef}
          aria-labelledby={logoutTitleId}
          aria-describedby={logoutDescriptionId}
          onClick={(event) => {
            if (event.target === logoutDialogRef.current)
              logoutDialogRef.current?.close();
          }}
        >
          <h2 id={logoutTitleId} className="text-xl leading-tight font-extrabold">
            {confirmCopy.title}
          </h2>
          <p id={logoutDescriptionId} className="mt-2 text-muted-foreground">
            {confirmCopy.description}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              className="min-h-11"
              autoFocus
              onClick={() => logoutDialogRef.current?.close()}
            >
              {confirmCopy.cancel}
            </Button>
            <form action={logoutAction} onSubmit={() => { clearViewerHint(); invalidateViewerContext(); }}>
              <input type="hidden" name="csrfToken" value={account.csrfToken} />
              <input ref={returnToRef} type="hidden" name="returnTo" defaultValue={pathname} />
              <Button type="submit" variant="destructive" size="md" className="min-h-11 gap-2" onClick={captureReturnTo}>
                <LogOut aria-hidden="true" className="size-4.5" strokeWidth={2} />
                {confirmCopy.confirm}
              </Button>
            </form>
          </div>
        </dialog>
      </>
    );
  }

  return (
    <div className="flex min-h-11 flex-wrap items-center justify-end gap-3">
      {canWrite && (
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
          aria-expanded={open}
          aria-label={messages.public.userMenu}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {account.user.avatarUrl ? (
            // Server-resolved avatar URL only.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl(account.user.avatarUrl)}
              alt=""
              width={38}
              height={38}
              className="size-9.5 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span aria-hidden="true" className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">{fa(Array.from(label)[0] ?? "")}</span>
          )}
        </button>
        {open && (
          <div role="menu" className="absolute end-0 top-full z-30 mt-2 w-56 nb-menu rounded-[12px] border border-border bg-popover p-1.5 shadow-overlay">
            <div className="mb-1 border-b border-border px-3 pt-1 pb-2">
              <p className="truncate text-sm font-bold">{label}</p>
              <p className="text-xs text-muted-foreground">{roleLabel}</p>
            </div>
            <Link href="/dashboard" role="menuitem" onClick={() => setOpen(false)} className={menuItemClass}>
              <LayoutDashboard aria-hidden="true" className="size-[18px]" strokeWidth={2} />
              {messages.public.myDashboard}
            </Link>
            {canWrite && (
              <Link href="/dashboard/posts/new" role="menuitem" onClick={() => setOpen(false)} className={menuItemClass}>
                <PenLine aria-hidden="true" className="size-[18px]" strokeWidth={2} />
                {messages.public.newArticle}
              </Link>
            )}
            <form action={logoutAction} onSubmit={() => { clearViewerHint(); invalidateViewerContext(); }}>
              <input type="hidden" name="csrfToken" value={account.csrfToken} />
              <input ref={returnToRef} type="hidden" name="returnTo" defaultValue={pathname} />
              <button type="submit" role="menuitem" className={menuItemClass} onClick={captureReturnTo}>
                <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={2} />
                {messages.public.logout}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
