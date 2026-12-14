import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { DiscoveryFeed } from "@/components/posts/discovery-feed";
import { FeedLoading } from "@/components/posts/feed-loading";
import { messages } from "@/i18n/messages/fa";
import {
  isSafeTaxonomySlug,
  normalizeSearchState,
  pagedHref,
  tagHref,
} from "@/lib/discovery";
import type { PostsSearchParams } from "@/lib/posts-query";
import { getPublicTags } from "@/lib/taxonomy";

// Dynamic render (searchParams): no route-level ISR to declare —
// the public reads underneath are data-cached for 300s in lib,
// and article/taxonomy actions revalidatePath("/", "layout")
// on publish/edit, so changes still appear immediately.

async function resolveName(slug: string): Promise<string | null> {
  const tags = await getPublicTags();
  return tags?.find((item) => item.slug === slug)?.name ?? null;
}

/** Former slug -> current slug, so old tag URLs keep working. */
async function resolvePreviousSlug(slug: string): Promise<string | null> {
  const tags = await getPublicTags();
  if (!tags || tags.some((item) => item.slug === slug)) return null;
  return tags.find((item) => item.previousSlugs?.includes(slug))?.slug ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isSafeTaxonomySlug(slug)) return { title: messages.discovery.tagsTitle };
  const name = await resolveName(slug);
  return {
    title: name
      ? `${name} | ${messages.discovery.tagsTitle}`
      : `${messages.discovery.tagsTitle}: ${slug}`,
    description: messages.discovery.tagsDescription,
    alternates: { canonical: tagHref(slug) },
  };
}

export default async function TagPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<PostsSearchParams>;
}) {
  const { slug } = await params;
  if (!isSafeTaxonomySlug(slug)) notFound();
  const currentSlug = await resolvePreviousSlug(slug);
  if (currentSlug) permanentRedirect(tagHref(currentSlug));
  const name = (await resolveName(slug)) ?? slug;
  const state = normalizeSearchState(await searchParams);
  const base = tagHref(slug);
  const href = pagedHref(base, state);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href="/tags"
          className="inline-flex min-h-11 items-center rounded-[12px] px-4 text-sm font-bold underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {messages.discovery.backToTags}
        </Link>
        <h1 className="text-3xl leading-tight font-black wrap-anywhere">{name}</h1>
        <p className="text-muted-foreground">{messages.discovery.tagsDescription}</p>
      </div>
      <Suspense key={href} fallback={<FeedLoading />}>
        <DiscoveryFeed
          query={{ page: state.page, sort: state.sort, tag: slug }}
          base={base}
          empty={messages.discovery.tagEmpty}
        />
      </Suspense>
    </div>
  );
}
