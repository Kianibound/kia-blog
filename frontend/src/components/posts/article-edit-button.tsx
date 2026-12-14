"use client";

import Link from "next/link";
import { useViewerContext } from "@/components/public/viewer-context";

/**
 * «ویرایش مقاله» for the article's author (or an admin), resolved from
 * the shared viewer context so the article HTML itself stays ISR with
 * no private data. Authorship is matched on the unique authorUsername
 * only — display names are not unique and must never grant the button.
 */
export function ArticleEditButton({
  postId,
  authorUsername,
}: {
  postId: string;
  authorUsername: string;
}) {
  const viewer = useViewerContext();
  if (viewer.status !== "authenticated") return null;
  const { user } = viewer.account;
  const canEdit =
    user.role === "ADMIN" ||
    (user.role === "AUTHOR" && user.username === authorUsername);
  if (!canEdit) return null;
  return (
    <Link
      href={`/dashboard/posts/${encodeURIComponent(postId)}/edit`}
      className="ms-auto inline-flex min-h-11 items-center rounded-[12px] border border-border bg-[var(--nb-card)] px-4 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      ویرایش مقاله
    </Link>
  );
}
