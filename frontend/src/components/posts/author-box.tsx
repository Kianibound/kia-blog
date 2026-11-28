import Link from "next/link";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import { fa } from "@/lib/utils";

/**
 * Author box under the article prose. The detail payload carries only the
 * author name (no bio field exists on the backend), so no bio is rendered.
 * The name links to the public author page. The initial-letter avatar
 * follows the pattern used in the dashboard shell.
 */
export function AuthorBox({
  authorName,
  authorUsername,
}: {
  authorName: string;
  authorUsername: string;
}) {
  const initial = fa(Array.from(authorName.trim())[0] ?? "");
  return (
    <section
      aria-label={copy.articleDetail.authorLabel}
      className="flex items-start gap-4 rounded-surface border border-border bg-card p-6"
    >
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-xl font-extrabold text-brand-foreground"
      >
        {initial}
      </span>
      <div className="min-w-0">
        <p className="text-lg leading-snug font-extrabold wrap-anywhere">
          <Link
            href={`/authors/${encodeURIComponent(authorUsername)}`}
            className="rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {fa(authorName)}
          </Link>
        </p>
      </div>
    </section>
  );
}
