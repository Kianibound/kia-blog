import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { messages } from "@/i18n/messages/fa";
import type { PostSummary } from "@/lib/posts-contract";
import { fa } from "@/lib/utils";
import { formatPublicationDate } from "@/lib/publication-date";
import Link from "next/link";

export function PostCard({ post, href = `/posts/${encodeURIComponent(post.slug)}`, bookmark, featured = false }: { post: PostSummary; href?: string; bookmark?: React.ReactNode; featured?: boolean }) {
  const categories = post.categories.length > 0 && (
    <ul aria-label={messages.home.categoriesLabel} className="flex flex-wrap gap-2">
      {post.categories.map((category) => (
        <li key={category.id} className="max-w-full wrap-anywhere">
          <Badge variant="category">{fa(category.name)}</Badge>
        </li>
      ))}
    </ul>
  );
  const meta = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 pt-1.5 text-sm text-muted-foreground">
      <p className="min-w-0 font-bold text-secondary-foreground wrap-anywhere">{fa(post.authorName)}</p>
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
  // Fixture image bytes use the existing same-origin proxy.
  const cover = post.coverImage && (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={post.coverImage.src}
      alt={post.coverImage.alt}
      width={post.coverImage.width ?? 640}
      height={post.coverImage.height ?? 360}
      loading="lazy"
      className="aspect-video w-full object-cover sm:aspect-4/3"
    />
  );

  if (featured) {
    return (
      <article aria-labelledby={`post-${post.id}`}>
        <Card className="relative grid overflow-hidden transition-colors hover:border-muted sm:grid-cols-2">
          {bookmark && <div className="absolute end-4 top-4 z-10">{bookmark}</div>}
          {cover}
          <div className="flex flex-col justify-center gap-3 p-7">
            {categories}
            <h2 id={`post-${post.id}`} className="text-2xl leading-snug font-extrabold wrap-anywhere">
              <Link href={href} className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                {fa(post.title)}
              </Link>
            </h2>
            <div className="mt-auto">{meta}</div>
          </div>
        </Card>
      </article>
    );
  }

  return (
    <article aria-labelledby={`post-${post.id}`} className="h-full">
      <Card className="relative flex h-full flex-col transition-colors hover:border-muted">
        {bookmark && <div className="absolute end-4 top-4 z-10">{bookmark}</div>}
        {/* Fixture image bytes use the existing same-origin proxy. */}
        {post.coverImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.coverImage.src}
            alt={post.coverImage.alt}
            width={post.coverImage.width ?? 640}
            height={post.coverImage.height ?? 360}
            loading="lazy"
            className={`${post.coverImage.width && post.coverImage.height ? "" : "aspect-video"} w-full rounded-t-surface object-cover`}
            style={
              post.coverImage.width && post.coverImage.height
                ? { aspectRatio: `${post.coverImage.width} / ${post.coverImage.height}` }
                : undefined
            }
          />
        )}
        <CardHeader className={bookmark ? "pe-20" : undefined}>
          {categories}
          <h3 id={`post-${post.id}`} className="text-lg leading-snug font-extrabold wrap-anywhere">
            <Link href={href} className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              {fa(post.title)}
            </Link>
          </h3>
        </CardHeader>
        <CardContent className="mt-auto">
          {meta}
        </CardContent>
      </Card>
    </article>
  );
}
