import { BookOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { messages } from "@/i18n/messages/fa";
import type { PostSummary } from "@/lib/posts-contract";
import { coverBackdropUrl, coverCardSrcSet, coverCardUrl } from "@/lib/cloudinary";
import { cn, fa } from "@/lib/utils";
import { formatPublicationDate } from "@/lib/publication-date";
import Link from "next/link";
import { CardBookmarkButton } from "./production-bookmark-button";

/**
 * Notebook card: a wide cover frame on top (featured: beside the
 * text) with the whole image contained on a soft blurred backdrop —
 * never cropped, stretched or zoomed — so the picture fills most of
 * its frame instead of floating in an empty half. Uniform heights
 * in a grid row regardless of image, title or categories.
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
      className="-my-2.5 flex max-h-12 min-w-0 flex-1 flex-wrap gap-1.5 overflow-hidden px-1 py-2.5"
    >
      {post.categories.map((category) => (
        <li key={category.id} className="max-w-full wrap-anywhere">
          <Badge variant="category" className="nb-category nb-sticky max-w-full overflow-hidden text-ellipsis shadow-sm">
            {fa(category.name)}
          </Badge>
        </li>
      ))}
    </ul>
  );
  const meta = (
    <div className="mt-auto flex min-w-0 flex-nowrap items-center gap-x-2 pt-1 text-sm text-muted-foreground">
      <p className="min-w-0 truncate font-bold text-secondary-foreground">
        {fa(post.authorName)}
      </p>
      {post.publishedAt !== null && (
        <>
          <span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground" />
          <time dateTime={post.publishedAt} className="shrink-0 whitespace-nowrap">
            {formatPublicationDate(post.publishedAt)}
          </time>
        </>
      )}
    </div>
  );

  // The cover (image or no-image placeholder) is its own link to the
  // article — not a stretched link, so the bookmark and title links
  // stay independent. The image alt is empty inside it: the link's
  // aria-label already names the article.
  const cover = (
    <Link
      href={href}
      tabIndex={-1}
      aria-hidden="true"
      className={cn(
        "relative shrink-0 overflow-hidden bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        featured
          ? "aspect-[16/10] w-full rounded-ss-[13px] rounded-se-[13px] sm:aspect-auto sm:min-h-80 sm:w-1/2 sm:rounded-se-none sm:rounded-es-[13px]"
          : "aspect-[16/10] w-full rounded-ss-[13px] rounded-se-[13px]",
      )}
    >
      {post.coverImage ? (
        <>
          {/* Blurred backdrop derived from the image itself; the real image
              sits contained on top, whole and uncropped. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverBackdropUrl(post.coverImage.src)}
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
            srcSet={coverCardSrcSet(post.coverImage.src)}
            sizes={
              featured
                ? "(min-width: 640px) 50vw, 100vw"
                : "(min-width: 640px) 50vw, 100vw"
            }
            alt=""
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
    </Link>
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
    <div className={cn("flex min-w-0 flex-1 flex-col gap-2", featured ? "px-6 pb-6 pt-3 sm:px-7 sm:pb-7 sm:pt-4" : "px-5 pb-5 pt-2")}>
      <div className="flex min-h-13 items-center gap-3">
        {categories || <div className="min-w-0 flex-1" />}
        {ribbon && (
          <div className={cn("shrink-0", featured ? "-ml-6 sm:-ml-7" : "-ml-5")}>
            {ribbon}
          </div>
        )}
      </div>
      {featured ? (
        <h2
          id={`post-${post.id}`}
          className="text-3xl leading-snug font-extrabold wrap-anywhere sm:text-4xl"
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
          className="line-clamp-2 text-lg leading-snug font-extrabold wrap-anywhere sm:text-xl"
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
          "nb-card relative flex h-full bg-[var(--nb-card)]",
          featured ? "flex-col sm:flex-row" : "flex-col",
        )}
      >
        {cover}
        {body}
      </Card>
    </article>
  );
}
