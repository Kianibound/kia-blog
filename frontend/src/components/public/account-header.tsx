"use client";

import Link from "next/link";
import { useState } from "react";
import { PenLine } from "lucide-react";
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
 */
function HintShell({ hint }: { hint: ViewerHint }) {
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
      <Link
        href="/dashboard"
        aria-label={messages.public.myDashboard}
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
      </Link>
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
  const [hint] = useState<ViewerHint | null>(() => readViewerHintCookie());
  if (viewer.status === "loading") {
    if (hint?.auth) {
      return (
        <SiteHeader
          categories={categories}
          mobileAccount={{ canWrite: hint.canWrite }}
          accountEntry={<HintShell hint={hint} />}
        />
      );
    }
    if (hint && !hint.auth) {
      // Known guest: login/register immediately, no empty slot.
      return <SiteHeader categories={categories} mobileAccount={null} />;
    }
    return (
      <SiteHeader
        categories={categories}
        mobileAccount={null}
        accountEntry={
          <div aria-hidden="true" className="min-h-11 w-28 sm:w-40" />
        }
      />
    );
  }
  if (viewer.status !== "authenticated") {
    // Guest (or a temporarily unverifiable session, as before): the
    // header's default login/register entry.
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
      accountEntry={<AccountEntry account={account} />}
    />
  );
}
