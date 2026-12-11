import type { Metadata } from "next";
import { Suspense } from "react";
import { PublishedFeed } from "@/components/posts/published-feed";
import { ActiveFilters } from "@/components/posts/active-filters";
import { FeedLoading } from "@/components/posts/feed-loading";
import { messages } from "@/i18n/messages/fa";
import { redirect } from "next/navigation";
import { SearchForm } from "@/components/posts/search-form";
import { HeroPenTitle } from "@/components/public/hero-pen-title";
import { normalizePostsQuery, postsHref, type PostsSearchParams } from "@/lib/posts-query";
import { categoryHref, pagedHref, tagHref } from "@/lib/discovery";
import { getEditorTaxonomy } from "@/lib/taxonomy";

// Keep environment validation and public reads at request time, not during builds.
export const dynamic = "force-dynamic";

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
  const taxonomy = await getEditorTaxonomy();

  return (
    <div className="space-y-6 sm:space-y-8">
      <section aria-labelledby="welcome-heading" className="pt-2 sm:pt-4">
        <div className="max-w-xl space-y-2.5">
          <HeroPenTitle
            line1={messages.home.heroTitleLine1}
            line2={messages.home.heroTitleLine2}
          />
          <p className="text-muted-foreground">{messages.home.description}</p>
        </div>
      </section>
      <section id="published-posts" aria-label={messages.home.feedLabel} tabIndex={-1} className="scroll-mt-6 space-y-6">
        <SearchForm query={query} />
        <ActiveFilters query={query} taxonomy={taxonomy} />
        <Suspense key={href} fallback={<FeedLoading />}>
          <PublishedFeed query={query} />
        </Suspense>
      </section>
    </div>
  );
}
