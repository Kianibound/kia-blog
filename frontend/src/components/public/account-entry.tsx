"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut, PenLine, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/app/(public)/auth-actions";
import { messages } from "@/i18n/messages/fa";
import { fa } from "@/lib/utils";
import type { PublicAccount } from "@/lib/auth/current-user";

export function AccountEntry({ account, showIdentity = true }: { account: PublicAccount; showIdentity?: boolean }) {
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
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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
  }, [open ]);

  const menuItemClass =
    "flex min-h-11 w-full items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-start hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";

  // The dashboard has no navigation; it only needs the sign-out action.
  if (!showIdentity) {
    return (
      <form action={logoutAction}>
        <input type="hidden" name="csrfToken" value={account.csrfToken} />
        <Button type="submit" variant="outline" size="md">
          {messages.public.logout}
        </Button>
      </form>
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
              src={account.user.avatarUrl}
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
            <form action={logoutAction}>
              <input type="hidden" name="csrfToken" value={account.csrfToken} />
              <button type="submit" role="menuitem" className={menuItemClass}>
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
