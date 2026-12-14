"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type { PublicComment, PublicReply } from "@/lib/comments-contract";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";

const PAGE_SIZE = 5;

function CommentAvatar({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full border-[3px] border-[var(--nb-sheet)] bg-brand font-black text-brand-foreground shadow-[0_0_0_1.5px_var(--border)] ${small ? "size-9 text-sm" : "size-11 text-base"}`}
    >
      {fa(name.trim().slice(0, 1) || "؟")}
    </span>
  );
}

function CommentMeta({ reply, small = false }: { reply: PublicReply; small?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CommentAvatar name={reply.authorName} small={small} />
      <div className="min-w-0">
        <p className="leading-snug font-black wrap-anywhere">{fa(reply.authorName)}</p>
        <time dateTime={reply.createdAt} className="nb-comment-muted text-[13px]">
          {formatPublicationDate(reply.createdAt)}
        </time>
      </div>
    </div>
  );
}

/**
 * Shows the first 5 comments, then 5 more each time the reader scrolls to
 * the end of the list (with a manual button as fallback).
 */
export function ArticleCommentsList({ comments }: { comments: PublicComment[] }) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const shown = comments.slice(0, visible);
  const hasMore = visible < comments.length;

  useEffect(() => {
    if (!hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((current) => Math.min(current + PAGE_SIZE, comments.length));
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, comments.length]);

  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-muted-foreground">
        {copy.article.showing} {fa(String(shown.length))} {copy.article.of}{" "}
        {fa(String(comments.length))} {copy.article.commentsCount}
      </p>
      <ul aria-label={copy.article.title} className="space-y-6">
        {shown.map((comment) => (
          <li key={comment.id} className="nb-comment-note">
            <span aria-hidden="true" className="nb-tape-strip" />
            <span aria-hidden="true" className="nb-pin" />
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <CommentMeta reply={comment} />
                <span className="nb-sticker-label ms-auto">{copy.status.approved}</span>
              </div>
              <p className="whitespace-pre-wrap wrap-anywhere">{fa(comment.content)}</p>
            </div>
            {comment.replies.length > 0 && (
              <ul
                aria-label={copy.article.replies}
                className="mt-4 ms-2 space-y-4 rounded-[12px] border-s-4 border-brand bg-[color-mix(in_srgb,var(--nb-sheet)_55%,transparent)] p-4 sm:ms-6"
              >
                {comment.replies.map((reply) => (
                  <li key={reply.id} className="space-y-2">
                    <CommentMeta reply={reply} small />
                    <p className="whitespace-pre-wrap wrap-anywhere">{fa(reply.content)}</p>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {hasMore && (
        <>
          <div ref={sentinelRef} aria-hidden="true" className="min-h-4" />
          <Button
            type="button"
            variant="outline"
            size="md"
            className="motion-reduce:transition-none"
            onClick={() => setVisible((current) => Math.min(current + PAGE_SIZE, comments.length))}
          >
            {copy.article.showMore}
          </Button>
        </>
      )}
    </div>
  );
}
