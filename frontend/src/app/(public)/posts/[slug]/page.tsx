import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ProductionArticleComments } from "@/components/comments/production-article-comments";
import { BookmarkDashboardNote, CardBookmarkButton } from "@/components/posts/production-bookmark-button";
import { ArticleEditButton } from "@/components/posts/article-edit-button";
import { AuthorAvatar, AuthorBox } from "@/components/posts/author-box";
import { BackToTop } from "@/components/public/back-to-top";
import { RelatedArticles } from "@/components/posts/related-articles";
import { RichContent } from "@/components/posts/rich-content";
import { coverBackdropUrl, coverHeroSrcSet, coverHeroUrl } from "@/lib/cloudinary";
import { messages } from "@/i18n/messages/fa";
import { loadArticleComments } from "@/lib/comments";
import { getPublishedPost, getPublishedPosts } from "@/lib/posts";
import type { PostDetail, PostSummary, RichDocument, RichNode } from "@/lib/posts-contract";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";
import { siteOrigin } from "@/lib/site-origin";

/**
 * ISR article: the payload is public only (post, approved comments,
 * related). Bookmark ribbon, edit button and comment-form auth state
 * resolve client-side through the shared viewer context, so no
 * account/CSRF/bookmark data is baked into the cached HTML. Publish/
 * edit/delete and comment moderation revalidate the public paths, so
 * changes still appear immediately; 300s is the backstop.
 */
export const revalidate = 300;
export const dynamicParams = true;

/**
 * Prerender only the newest 100 published articles; older ones render
 * on demand (dynamicParams + ISR). Fail open if the API is unreachable
 * at build.
 */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  try {
    const first = await getPublishedPosts({ page: 1, limit: 50, sort: "newest" });
    const slugs = first.data.map((post) => ({ slug: post.slug }));
    const extraPages = Math.min(first.meta.totalPages, 2);
    if (extraPages > 1) {
      const rest = await Promise.all(
        Array.from({ length: extraPages - 1 }, (_, index) =>
          getPublishedPosts({ page: index + 2, limit: 50, sort: "newest" })
            .then((feed) => feed.data.map((post) => ({ slug: post.slug })))
            .catch(() => []),
        ),
      );
      slugs.push(...rest.flat());
    }
    return slugs;
  } catch {
    return [];
  }
}

/** Per-article SEO/social metadata: title, description, canonical, OG, Twitter. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let post = null;
  try {
    post = await getPublishedPost(slug);
  } catch {
    post = null;
  }
  if (!post) return { title: messages.metadata.title };
  const fallback = (post.contentDocument ? richText(post.contentDocument) : post.content)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  const description = post.description?.trim() || fallback || messages.metadata.description;
  const canonical = `${siteOrigin()}/posts/${encodeURIComponent(post.slug)}`;
  const images = post.coverImage
    ? [{ url: post.coverImage.src, alt: post.coverImage.alt }]
    : undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      url: canonical,
      siteName: messages.metadata.title,
      locale: "fa_IR",
      ...(post.publishedAt ? { publishedTime: post.publishedAt } : {}),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: post.title,
      description,
      ...(images ? { images: images.map((image) => image.url) } : {}),
    },
  };
}

const WORDS_PER_MINUTE = 200;

function richText(document: RichDocument | null): string {
  if (!document) return "";
  const parts: string[] = [];
  const walk = (nodes: RichNode[]): void => {
    for (const node of nodes) {
      if (node.type === "text") parts.push(node.text);
      else if ("content" in node) walk(node.content);
    }
  };
  walk(document.content);
  return parts.join(" ");
}

/** Same-category articles, excluding this one; a failed lookup hides the section. */
async function loadRelated(post: PostDetail): Promise<PostSummary[]> {
  if (post.categories.length === 0) return [];
  try {
    const feed = await getPublishedPosts({
      page: 1,
      sort: "newest",
      category: post.categories[0].slug,
    });
    return feed.data.filter((item) => item.id !== post.id).slice(0, 2);
  } catch {
    return [];
  }
}

export default async function ArticleDetail({ params, bookmark }: { params: Promise<{ slug: string }>; bookmark?: React.ReactNode }) {
  const { slug } = await params;
  // A fetch failure throws to the route error boundary: returning an
  // error card here would ISR-cache it for 300s as if it were the
  // article. A missing/unpublished slug still resolves to notFound().
  const post = await getPublishedPost(slug);
  // Resolve availability before rendering: no streamed success shell before a 404.
  if (!post) notFound();
  // Public reads only, in parallel; both are data-cached, so ISR
  // regeneration never waits on more than the backend hop it replaces.
  const [comments, related] = await Promise.all([
    loadArticleComments(post.id),
    loadRelated(post),
  ]);

  // Reading time from the loaded article text only; list cards have no
  // content, so they cannot show it.
  const words = (post.contentDocument ? richText(post.contentDocument) : post.content)
    .split(/\s+/)
    .filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));

  return (
    <>
    <article className="mx-auto max-w-3xl" aria-labelledby="article-title">
      <Link href="/" className="nb-back-button focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"><ArrowRight aria-hidden="true" className="size-5" strokeWidth={2.25} />{messages.article.backToFeed}</Link>
      <div className="mt-6 space-y-6">
        {post.coverImage && (
          // Covers are normalized server-side; only image URLs from the API payload are used.
          // Whole image contained on a soft blurred backdrop, never centre-cropped.
          <div
            className="relative w-full overflow-hidden rounded-[12px] border border-border bg-secondary"
            style={{
              aspectRatio:
                post.coverImage.width && post.coverImage.height
                  ? `${post.coverImage.width} / ${post.coverImage.height}`
                  : "16 / 9",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverBackdropUrl(post.coverImage.src)}
              alt=""
              aria-hidden="true"
              width={post.coverImage.width ?? 640}
              height={post.coverImage.height ?? 360}
              className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-md"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverHeroUrl(post.coverImage.src)}
              srcSet={coverHeroSrcSet(post.coverImage.src)}
              sizes="(max-width: 768px) 100vw, 768px"
              alt={post.coverImage.alt}
              width={post.coverImage.width ?? 640}
              height={post.coverImage.height ?? 360}
              className="relative h-full w-full object-contain"
            />
          </div>
        )}
        <header className="space-y-4">
          {/* Category badges (right) and the bookmark ribbon (physical
              left) share one reserved row above the title. The row is
              stretched to the notebook sheet's left edge
              (.nb-article-ribbon-row) so the saved ribbon wraps the
              sheet itself and covers nothing — not the badges, title,
              cover, or the edit button down in the meta row. */}
          <div className="nb-article-ribbon-row flex min-h-16 items-center gap-3">
            {post.categories.length > 0 ? (
              <ul aria-label={messages.home.categoriesLabel} className="-my-2.5 flex min-w-0 flex-1 flex-wrap gap-2 px-1 py-2.5">
                {post.categories.map((category) => <li key={category.id} className="max-w-full wrap-anywhere"><Badge variant="category" className="nb-category nb-sticky shadow-sm">{fa(category.name)}</Badge></li>)}
              </ul>
            ) : (
              <div className="min-w-0 flex-1" />
            )}
            <div className="shrink-0">
              {bookmark ?? (
                <CardBookmarkButton postId={post.id} slug={post.slug} size="article" />
              )}
            </div>
          </div>
          <h1 id="article-title" className="text-3xl leading-[1.7] font-black wrap-anywhere">{fa(post.title)}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-border pb-5.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <AuthorAvatar
                authorName={post.authorName}
                authorAvatarUrl={post.authorAvatarUrl}
                className="size-8 text-sm"
              />
              <span className="font-bold text-secondary-foreground wrap-anywhere">{fa(post.authorName)}</span>
            </span>
            {post.publishedAt !== null && <><span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground" /><time dateTime={post.publishedAt}>{formatPublicationDate(post.publishedAt)}</time></>}
            <span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground" />
            <p>{fa(String(readingMinutes))} دقیقه مطالعه</p>
            <ArticleEditButton postId={post.id} authorUsername={post.authorUsername} />
          </div>
        </header>
        <section aria-label={messages.article.content} className="pt-2">
          {post.contentDocument ? (
            <div className="wrap-anywhere">
              <RichContent document={post.contentDocument} media={post.contentMedia} />
            </div>
          ) : (
            <div className="text-base leading-9 whitespace-pre-wrap wrap-anywhere" style={{ unicodeBidi: "plaintext" }}>
              {post.content}
            </div>
          )}
        </section>
        <BookmarkDashboardNote />
        <AuthorBox authorName={post.authorName} authorUsername={post.authorUsername} authorAvatarUrl={post.authorAvatarUrl} />
        {post.tags.length > 0 && (
          <ul aria-label={messages.article.tags} className="flex flex-wrap gap-2">
            {post.tags.map((tag) => <li key={tag.id} className="max-w-full wrap-anywhere"><span className="nb-sticky inline-flex min-h-8 items-center rounded-full px-3 py-0.5 text-xs font-bold whitespace-nowrap shadow-sm">{fa(tag.name)}</span></li>)}
          </ul>
        )}
      </div>
    </article>
    <ProductionArticleComments
      postId={post.id}
      slug={post.slug}
      comments={comments}
    />
    <RelatedArticles posts={related} />
    <BackToTop />
    </>
  );
}
