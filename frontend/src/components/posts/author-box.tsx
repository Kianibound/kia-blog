import Link from "next/link";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import { cn, fa } from "@/lib/utils";
import { avatarUrl } from "@/lib/cloudinary";

/**
 * Public author avatar: the profile photo when one exists, otherwise a
 * clean initial-letter circle — never empty space. The URL is validated
 * in the posts contract (Cloudinary only) before it reaches here.
 */
export function AuthorAvatar({
  authorName,
  authorAvatarUrl,
  className = "size-14 text-xl",
}: {
  authorName: string;
  authorAvatarUrl: string | null;
  className?: string;
}) {
  if (authorAvatarUrl) {
    return (
      // Server-validated Cloudinary avatar URL; next/image cannot
      // optimize remote user content.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl(authorAvatarUrl)}
        alt=""
        width={56}
        height={56}
        className={cn(
          "shrink-0 rounded-full border border-border object-cover",
          className,
        )}
      />
    );
  }
  const initial = fa(Array.from(authorName.trim())[0] ?? "ن");
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-brand font-extrabold text-brand-foreground",
        className,
      )}
    >
      {initial}
    </span>
  );
}

/**
 * Author box under the article prose: «نویسنده: <name>» with the profile
 * photo (or initial fallback) on a notebook sticky note. The name links
 * to the public author page. No bio exists on the backend, so none is
 * rendered.
 */
export function AuthorBox({
  authorName,
  authorUsername,
  authorAvatarUrl,
}: {
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
}) {
  return (
    <section
      aria-label={copy.articleDetail.authorLabel}
      className="nb-sticky nb-sticky-note flex items-center gap-4 rounded-[12px] p-6"
    >
      <AuthorAvatar authorName={authorName} authorAvatarUrl={authorAvatarUrl} />
      <p className="min-w-0 text-lg leading-snug font-extrabold wrap-anywhere">
        نویسنده:{" "}
        <Link
          href={`/authors/${encodeURIComponent(authorUsername)}`}
          className="nb-title-link inline-flex min-h-11 items-center rounded-md underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {fa(authorName)}
        </Link>
      </p>
    </section>
  );
}
