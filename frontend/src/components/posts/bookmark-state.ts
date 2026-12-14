"use server";

import {
  lookupPublicAccount,
  type PublicAccount,
} from "@/lib/auth/current-user";
import { loadSavedBookmarks } from "@/lib/dashboard/bookmarks";
import {
  hintForUser,
  writeViewerHintCookie,
} from "@/lib/viewer-hint-server";

/**
 * The one private read behind every public page, fetched by a client
 * island after the static/ISR HTML paints: who is viewing (header account
 * entry, mobile canWrite, article edit button, comment form), their CSRF
 * token for mutations, and the ids of everything they have bookmarked
 * (every ribbon on the page). Keeping this out of the server-rendered
 * layout/article is what lets public routes be static/ISR instead of
 * per-request dynamic. The client caches the result module-wide (see
 * components/public/viewer-context.ts), so a page full of cards plus the
 * header still makes a single request. Account and bookmark reads run in
 * parallel; guests resolve without a backend hop (no session cookie).
 *
 * `bookmarkedIds: null` means the account resolved but the bookmark list
 * could not be verified — the header still shows the account, ribbons
 * fall back to the guest login link (never a guessed saved state).
 */
export type ViewerContextResult =
  | { status: "guest" }
  | { status: "unavailable" }
  | {
      status: "authenticated";
      account: PublicAccount;
      bookmarkedIds: string[] | null;
    };

export async function loadViewerContextAction(): Promise<ViewerContextResult> {
  const [account, bookmarks] = await Promise.all([
    lookupPublicAccount(),
    loadSavedBookmarks(),
  ]);
  if (account.status === "unauthenticated") {
    await writeViewerHintCookie(null);
    return { status: "guest" };
  }
  if (account.status !== "authenticated") return { status: "unavailable" };
  await writeViewerHintCookie(hintForUser(account.account.user));
  return {
    status: "authenticated",
    account: account.account,
    bookmarkedIds:
      bookmarks.status === "success"
        ? bookmarks.bookmarks.map((bookmark) => bookmark.postId)
        : null,
  };
}
