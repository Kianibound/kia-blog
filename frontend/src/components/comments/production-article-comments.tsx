"use client";

import Link from "next/link";
import { ProductionCommentForm } from "@/components/comments/production-comment-form";
import { ArticleCommentsList } from "@/components/comments/article-comments-list";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type { AccountLookup } from "@/lib/auth/current-user";
import type { ArticleCommentsResult } from "@/lib/comments";
import { fa } from "@/lib/utils";

// Client component only so a signed-out reader tapping "sign in" gets the
// toast; comments and account are still loaded server-side in the page.
export function ProductionArticleComments({
  postId,
  slug,
  comments,
  account,
}: {
  postId: string;
  slug: string;
  comments: ArticleCommentsResult;
  account: AccountLookup;
}) {
  const signIn = `/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(slug)}`)}`;
  const count = comments.status === "success" ? comments.comments.length : null;
  return (
    <section aria-labelledby="article-comments-title" className="mx-auto mt-11 max-w-3xl space-y-6 border-t border-border pt-6.5">
      <div className="space-y-2">
        <h2 id="article-comments-title" className="text-xl leading-tight font-extrabold">
          {copy.article.title}
          {count !== null ? ` (${fa(String(count))})` : ""}
        </h2>
        {count !== null && count > 5 && (
          <p className="text-sm text-muted-foreground">{copy.article.scrollHint}</p>
        )}
      </div>

      {comments.status === "success" ? (
        comments.comments.length ? (
          <ArticleCommentsList comments={comments.comments} />
        ) : (
          <Card className="min-h-32 p-6">
            <p role="status">{copy.article.empty}</p>
          </Card>
        )
      ) : (
        <Card role="alert" className="min-h-32 p-6">
          <p>{copy.article.unavailable}</p>
        </Card>
      )}

      {account.status === "authenticated" ? (
        <ProductionCommentForm postId={postId} csrfToken={account.account.csrfToken} />
      ) : account.status === "unauthenticated" ? (
        <Card className="space-y-4 p-6">
          <p>{copy.article.signInPrompt}</p>
          <Link
            href={signIn}
            onClick={() => toast(copy.article.signInToast)}
            className="inline-flex min-h-12 items-center justify-center rounded-control bg-brand px-6 font-semibold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {copy.article.signIn}
          </Link>
        </Card>
      ) : (
        <Card role="alert" className="p-6">
          <p>{copy.article.formUnavailable}</p>
        </Card>
      )}
    </section>
  );
}
