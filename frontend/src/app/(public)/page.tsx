import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PublishedFeed } from "@/components/posts/published-feed";
import { ActiveFilters } from "@/components/posts/active-filters";
import { FeedLoading } from "@/components/posts/feed-loading";
import { messages } from "@/i18n/messages/fa";
import { redirect } from "next/navigation";
import { SearchForm } from "@/components/posts/search-form";
import { HeroPenTitle } from "@/components/public/hero-pen-title";
import { normalizePostsQuery, postsHref, type PostsQuery, type PostsSearchParams } from "@/lib/posts-query";
import { categoryHref, pagedHref, tagHref } from "@/lib/discovery";
import { getEditorTaxonomy } from "@/lib/taxonomy";
import { getPublicCategories } from "@/lib/categories";
import { fa } from "@/lib/utils";

// Dynamic render (searchParams): no route-level ISR to declare —
// the public reads underneath are data-cached for 300s in lib,
// and article/taxonomy actions revalidatePath("/", "layout")
// on publish/edit, so changes still appear immediately.

/** Filtered home URLs point at the canonical discovery routes. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<PostsSearchParams>;
}): Promise<Metadata> {
  const query = normalizePostsQuery(await searchParams);
  const canonical = query.search
    ? pagedHref("/search", { page: 1, sort: query.sort, q: query.search })
    : query.category
      ? categoryHref(query.category)
      : query.tag
        ? tagHref(query.tag)
        : "/";
  return { alternates: { canonical } };
}

/**
 * Taxonomy streams in behind Suspense so it never blocks the feed: the
 * hero categories and filter names resolve in parallel with the posts
 * instead of serialising a backend hop in front of them. The reads are
 * React-cached, so readers share one read per request.
 */
async function HeroCategories() {
  const categories = await getPublicCategories();
  if (!categories || categories.length === 0) return null;
  return (
    <nav aria-label={messages.public.categories} className="md:pt-2">
      <ul className="nb-hero-categories grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-1 md:gap-y-3.5">
        {categories.map((category, index) => (
          <li key={category.id}>
            <Link
              href={categoryHref(category.slug)}
              prefetch={true}
              className="nb-hero-category focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <span className="text-sm font-bold">{fa(category.name)}</span>
              {category.postCount !== undefined && (
                <small className="shrink-0 text-xs opacity-75">
                  {fa(String(category.postCount))} {messages.public.categoryArticles}
                </small>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function HomeActiveFilters({ query }: { query: PostsQuery }) {
  if (!query.category && !query.tag) return null;
  const taxonomy = await getEditorTaxonomy();
  return <ActiveFilters query={query} taxonomy={taxonomy} />;
}

export default async function Home({ searchParams }: { searchParams: Promise<PostsSearchParams> }) {
  const params = await searchParams;
  const query = normalizePostsQuery(params);
  const href = postsHref(query);
  const original = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => original.append(key, item));
    else if (value !== undefined) original.set(key, value);
  }
  if ((original.size ? `/?${original}` : "/") !== href) redirect(href);

  return (
    <div className="space-y-6 sm:space-y-8">
      <section aria-labelledby="welcome-heading" className="pt-10 pb-4 sm:pt-14 sm:pb-6">
        <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-6">
          <div className="mx-auto w-full max-w-2xl space-y-3 text-center">
            <HeroPenTitle
              line1={messages.home.heroTitleLine1}
              line2={messages.home.heroTitleLine2}
              keyword={messages.home.heroKeyword}
            />
            <p className="mx-auto max-w-xl text-muted-foreground">{messages.home.description}</p>
          </div>
          <Suspense fallback={<div aria-hidden="true" className="min-h-24 md:min-h-40" />}>
            <HeroCategories />
          </Suspense>
        </div>
      </section>
      <section id="published-posts" aria-label={messages.home.feedLabel} tabIndex={-1} className="scroll-mt-6 space-y-6">
        <SearchForm query={query} />
        <Suspense fallback={null}>
          <HomeActiveFilters query={query} />
        </Suspense>
        <Suspense key={href} fallback={<FeedLoading />}>
          <PublishedFeed query={query} />
        </Suspense>
      </section>
    </div>
  );
}
