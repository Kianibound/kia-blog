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
      className="nb-sticky nb-sticky-note flex items-start gap-4 rounded-[12px] p-6"
    >
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-extrabold text-brand-foreground"
      >
        {initial}
      </span>
      <div className="min-w-0">
        <p className="text-lg leading-snug font-extrabold wrap-anywhere">
          <Link
            href={`/authors/${encodeURIComponent(authorUsername)}`}
            className="nb-title-link inline-flex min-h-11 items-center rounded-md underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {fa(authorName)}
          </Link>
        </p>
      </div>
    </section>
  );
}
