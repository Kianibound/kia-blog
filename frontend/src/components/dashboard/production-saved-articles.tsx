"use client";

import { useRef, useState } from "react";
import { PostCard } from "@/components/posts/post-card";
import { ProductionBookmarkButton } from "@/components/posts/production-bookmark-button";
import { DashboardEmptyState, DashboardNotice } from "./dashboard-list-row";
import { bookmarksMessages as copy } from "@/i18n/messages/bookmarks.fa";
import type { SavedBookmark } from "@/lib/bookmarks-contract";

export function ProductionSavedArticles({
  initialBookmarks,
  csrfToken,
}: {
  initialBookmarks: SavedBookmark[];
  csrfToken: string;
}) {
  const [bookmarks, setBookmarks] = useState(initialBookmarks);
  const [removed, setRemoved] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);

  return (
    <section aria-label={copy.listLabel} className="min-h-64 space-y-4">
      {bookmarks.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {bookmarks.map((bookmark) => (
            <li key={bookmark.id} className="min-w-0">
              <PostCard
                post={bookmark.post}
                bookmark={
                  <ProductionBookmarkButton
                    postId={bookmark.postId}
                    initialSaved
                    csrfToken={csrfToken}
                    confirmRemove
                    hideNote
                    ribbon
                    size="card"
                    onChange={(saved) => {
                      if (saved) return;
                      setBookmarks((current) =>
                        current.filter((item) => item.id !== bookmark.id),
                      );
                      setRemoved(true);
                      requestAnimationFrame(() => feedback.current?.focus());
                    }}
                  />
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <DashboardEmptyState className="min-h-64 p-5">
          {copy.empty}
        </DashboardEmptyState>
      )}
      <DashboardNotice message={removed ? copy.removed : ""} feedbackRef={feedback} />
    </section>
  );
}
