"use client";

import { AccountEntry } from "./account-entry";
import { SiteHeader } from "./site-header";
import { useViewerContext } from "./viewer-context";
import type { Category } from "@/lib/categories";

/**
 * Static header shell + client account island. The server renders this
 * with the loading state (reserved account corner, no login/register
 * flash for signed-in readers, zero layout shift), so public pages stay
 * static/ISR with no private data in the HTML; the shared viewer
 * context then resolves the account corner and the mobile menu's
 * canWrite in one request shared with the bookmark ribbons.
 */
export function AccountHeader({
  categories,
}: {
  categories: Category[] | null;
}) {
  const viewer = useViewerContext();
  if (viewer.status === "loading") {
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
