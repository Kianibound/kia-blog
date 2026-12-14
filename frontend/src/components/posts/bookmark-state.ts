"use server";

import {
  lookupPublicAccount,
  type PublicAccount,
} from "@/lib/auth/current-user";
import { loadSavedBookmarks } from "@/lib/dashboard/bookmarks";
import { cookies } from "next/headers";
import {
  encodeViewerHint,
  VIEWER_HINT_COOKIE,
} from "@/lib/viewer-hint";

/** Refresh/clear the display-only navbar hint (never trusted for auth). */
async function writeViewerHint(
  hint: Parameters<typeof encodeViewerHint>[0] | null,
) {
  try {
    const jar = await cookies();
    if (!hint) {
      jar.set(VIEWER_HINT_COOKIE, encodeViewerHint({
        auth: false, canWrite: false, avatarUrl: null, initial: "",
      }), {
        path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30,
        secure: process.env.NODE_ENV === "production",
      });
      return;
    }
    jar.set(VIEWER_HINT_COOKIE, encodeViewerHint(hint), {
      path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === "production",
    });
  } catch {
    // Hint is best-effort paint speed only.
  }
}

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
    await writeViewerHint(null);
    return { status: "guest" };
  }
  if (account.status !== "authenticated") return { status: "unavailable" };
  const label =
    account.account.user.name ??
    account.account.user.email.split("@")[0] ??
    account.account.user.username;
  await writeViewerHint({
    auth: true,
    canWrite:
      account.account.user.role === "AUTHOR" ||
      account.account.user.role === "ADMIN",
    avatarUrl: account.account.user.avatarUrl,
    initial: Array.from(label)[0] ?? "",
  });
  return {
    status: "authenticated",
    account: account.account,
    bookmarkedIds:
      bookmarks.status === "success"
        ? bookmarks.bookmarks.map((bookmark) => bookmark.postId)
        : null,
  };
}
