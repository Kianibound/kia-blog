import { BookOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { messages } from "@/i18n/messages/fa";
import type { PostSummary } from "@/lib/posts-contract";
import { coverCardUrl } from "@/lib/cloudinary";
import { cn, fa } from "@/lib/utils";
import { formatPublicationDate } from "@/lib/publication-date";
import Link from "next/link";
import { CardBookmarkButton } from "./production-bookmark-button";

/**
 * Horizontal notebook card: fixed image frame with the whole image contained
 * on a soft blurred backdrop (never centre-cropped), one uniform height
 * regardless of image, title or categories — including no-image cards.
 */
export function PostCard({
  post,
  href = `/posts/${encodeURIComponent(post.slug)}`,
  bookmark,
  featured = false,
  index = 0,
  initialBookmarked,
  hideBookmark = false,
}: {
  post: PostSummary;
  href?: string;
  /** Custom ribbon for the reserved slot (saved-articles confirm-remove).
   *  Defaults to the shared-state card ribbon; never nested in the title link. */
  bookmark?: React.ReactNode;
  featured?: boolean;
  index?: number;
  /** Paint the ribbon saved/unsaved before the shared bookmark state loads. */
  initialBookmarked?: boolean;
  hideBookmark?: boolean;
}) {
  const categories = post.categories.length > 0 && (
    <ul
      aria-label={messages.home.categoriesLabel}
      className="flex max-h-7 min-w-0 flex-1 flex-wrap gap-1.5 overflow-hidden"
    >
      {post.categories.map((category) => (
        <li key={category.id} className="max-w-full wrap-anywhere">
          <Badge variant="category" className="nb-category nb-sticky -rotate-1 shadow-sm">
            {fa(category.name)}
          </Badge>
        </li>
      ))}
    </ul>
  );
  const meta = (
    <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-muted-foreground">
      <p className="min-w-0 font-bold text-secondary-foreground wrap-anywhere">
        {fa(post.authorName)}
      </p>
      {post.publishedAt !== null && (
        <>
          <span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground" />
          <time dateTime={post.publishedAt}>
            {formatPublicationDate(post.publishedAt)}
          </time>
        </>
      )}
    </div>
  );

  const cover = (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden bg-secondary",
        featured
          ? "h-52 w-full sm:h-auto sm:min-h-64 sm:w-1/2"
          : "h-full w-28 min-[420px]:w-36 sm:w-44",
      )}
    >
      {post.coverImage ? (
        <>
          {/* Blurred backdrop derived from the image itself; the real image
              sits contained on top, whole and uncropped. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverCardUrl(post.coverImage.src)}
            alt=""
            aria-hidden="true"
            width={800}
            height={450}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-md"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverCardUrl(post.coverImage.src)}
            alt={post.coverImage.alt}
            width={800}
            height={450}
            loading={featured ? "eager" : "lazy"}
            fetchPriority={featured ? "high" : "auto"}
            decoding="async"
            className="relative h-full w-full object-contain"
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="nb-sticky flex h-full w-full items-center justify-center"
        >
          <BookOpen className="size-8 opacity-70" strokeWidth={1.75} />
        </div>
      )}
    </div>
  );

  const ribbon = bookmark ?? (!hideBookmark && (
    <CardBookmarkButton
      postId={post.id}
      slug={post.slug}
      size={featured ? "featured" : "card"}
      initialBookmarked={initialBookmarked}
    />
  ));
  const body = (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-2", featured ? "px-6 pb-6 pt-3 sm:px-7 sm:pb-7 sm:pt-4" : "px-4 pb-4 pt-2 sm:px-5 sm:pb-5 sm:pt-2.5")}>
      <div className="flex min-h-11 items-center gap-3">
        {categories || <div className="min-w-0 flex-1" />}
        {ribbon && (
          <div className={cn("shrink-0", featured ? "-ml-6 sm:-ml-7" : "-ml-4 sm:-ml-5")}>
            {ribbon}
          </div>
        )}
      </div>
      {featured ? (
        <h2
          id={`post-${post.id}`}
          className="text-2xl leading-snug font-extrabold wrap-anywhere"
        >
          <Link
            href={href}
            className="nb-title-link inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {fa(post.title)}
          </Link>
        </h2>
      ) : (
        <h3
          id={`post-${post.id}`}
          className="line-clamp-2 text-base leading-snug font-extrabold wrap-anywhere sm:text-lg"
        >
          <Link
            href={href}
            className="nb-title-link inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {fa(post.title)}
          </Link>
        </h3>
      )}
      {meta}
    </div>
  );

  return (
    <article aria-labelledby={`post-${post.id}`} className="h-full">
      <Card
        style={{ animationDelay: `${Math.min(index, 9) * 50}ms` }}
        className={cn(
          "nb-card relative flex overflow-hidden bg-[var(--nb-card)]",
          featured ? "flex-col sm:flex-row" : "h-40 flex-row sm:h-44",
        )}
      >
        {cover}
        {body}
      </Card>
    </article>
  );
}
