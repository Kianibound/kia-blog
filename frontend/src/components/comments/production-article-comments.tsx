"use client";

import Link from "next/link";
import { ProductionCommentForm } from "@/components/comments/production-comment-form";
import { ArticleCommentsList } from "@/components/comments/article-comments-list";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type { ArticleCommentsResult } from "@/lib/comments";
import { useViewerContext } from "@/components/public/viewer-context";
import { fa } from "@/lib/utils";

// Approved comments arrive in the ISR payload; only the form's auth
// state resolves client-side through the shared viewer context, so no
// account/CSRF data is baked into the static article HTML.
export function ProductionArticleComments({
  postId,
  slug,
  comments,
}: {
  postId: string;
  slug: string;
  comments: ArticleCommentsResult;
}) {
  const viewer = useViewerContext();
  const signIn = `/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(slug)}`)}`;
  const count = comments.status === "success" ? comments.comments.length : null;
  return (
    <section aria-labelledby="article-comments-title" className="mx-auto mt-11 max-w-3xl space-y-6 border-t border-border pt-6.5">
      <div className="space-y-2">
        <h2 id="article-comments-title" className="nb-underline nb-underline-done w-fit text-xl leading-[1.7] font-extrabold">
          {copy.article.title}
          {count !== null ? ` (${fa(String(count))})` : ""}
        </h2>
        {count !== null && count > 5 && (
          <p className="text-sm text-muted-foreground">{copy.article.scrollHint}</p>
        )}
      </div>

      {/* ب۳: the torn blue comment sheet sits ABOVE the comment list. */}
      {viewer.status === "loading" ? (
        // Reserved slot while the viewer resolves: no sign-in flash for
        // signed-in readers, no layout shift when the form lands.
        <Card aria-busy="true" className="nb-comment-form min-h-32" />
      ) : viewer.status === "authenticated" ? (
        <ProductionCommentForm postId={postId} csrfToken={viewer.account.csrfToken} />
      ) : viewer.status === "guest" ? (
        <Card className="nb-comment-form space-y-4">
          <p>{copy.article.signInPrompt}</p>
          <Link
            href={signIn}
            onClick={() => toast(copy.article.signInToast)}
            className="inline-flex min-h-11 items-center justify-center rounded-[12px] bg-brand px-6 font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {copy.article.signIn}
          </Link>
        </Card>
      ) : (
        <Card role="alert" className="nb-comment-form">
          <p>{copy.article.formUnavailable}</p>
        </Card>
      )}

      {comments.status === "success" ? (
        comments.comments.length ? (
          <ArticleCommentsList comments={comments.comments} />
        ) : (
          <Card className="nb-sticky min-h-32 border-0 p-6">
            <p role="status">{copy.article.empty}</p>
          </Card>
        )
      ) : (
        <Card role="alert" className="nb-sticky min-h-32 border-0 p-6">
          <p>{copy.article.unavailable}</p>
        </Card>
      )}
    </section>
  );
}
