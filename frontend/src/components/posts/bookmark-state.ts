"use server";

import { lookupPublicAccount } from "@/lib/auth/current-user";
import { loadSavedBookmarks } from "@/lib/dashboard/bookmarks";

/**
 * One read for every bookmark ribbon on a page (home/list/category/related
 * cards): who is viewing, their CSRF token for the toggle action, and the
 * ids of everything they have bookmarked. The client caches this promise
 * module-wide (see production-bookmark-button.tsx), so a page full of cards
 * still makes a single request. Both server reads are React cache()d, and
 * guests resolve without touching the backend bookmark list.
 */
export type BookmarkContextResult =
  | { status: "guest" }
  | { status: "unavailable" }
  | { status: "authenticated"; csrfToken: string; bookmarkedIds: string[] };

export async function loadBookmarkContextAction(): Promise<BookmarkContextResult> {
  const account = await lookupPublicAccount();
  if (account.status === "unauthenticated") return { status: "guest" };
  if (account.status !== "authenticated") return { status: "unavailable" };
  const result = await loadSavedBookmarks();
  if (result.status === "unauthenticated") return { status: "guest" };
  if (result.status !== "success") return { status: "unavailable" };
  return {
    status: "authenticated",
    csrfToken: account.account.csrfToken,
    bookmarkedIds: result.bookmarks.map((bookmark) => bookmark.postId),
  };
}
