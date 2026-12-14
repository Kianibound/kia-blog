import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { DiscoveryFeed } from "@/components/posts/discovery-feed";
import { messages } from "@/i18n/messages/fa";
import {
  categoryHref,
  isSafeTaxonomySlug,
  normalizeSearchState,
} from "@/lib/discovery";
import type { PostsSearchParams } from "@/lib/posts-query";
import { getPublicCategories } from "@/lib/categories";

// Dynamic render (searchParams): no route-level ISR to declare —
// the public reads underneath are data-cached for 300s in lib,
// and article/taxonomy actions revalidatePath("/", "layout")
// on publish/edit, so changes still appear immediately.

async function resolveName(slug: string): Promise<string | null> {
  const categories = await getPublicCategories();
  return categories?.find((item) => item.slug === slug)?.name ?? null;
}

/** Former slug -> current slug, so old category URLs keep working. */
async function resolvePreviousSlug(slug: string): Promise<string | null> {
  const categories = await getPublicCategories();
  if (!categories || categories.some((item) => item.slug === slug))
    return null;
  return (
    categories.find((item) => item.previousSlugs?.includes(slug))?.slug ??
    null
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isSafeTaxonomySlug(slug))
    return { title: messages.discovery.categoriesTitle };
  const name = await resolveName(slug);
  return {
    title: name
      ? `${name} | ${messages.discovery.categoriesTitle}`
      : `${messages.discovery.categoriesTitle}: ${slug}`,
    description: messages.discovery.categoriesDescription,
    alternates: { canonical: categoryHref(slug) },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<PostsSearchParams>;
}) {
  const { slug } = await params;
  if (!isSafeTaxonomySlug(slug)) notFound();
  const currentSlug = await resolvePreviousSlug(slug);
  if (currentSlug) permanentRedirect(categoryHref(currentSlug));
  const name = (await resolveName(slug)) ?? slug;
  const state = normalizeSearchState(await searchParams);
  const base = categoryHref(slug);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href="/categories"
          className="inline-flex min-h-11 items-center rounded-[12px] px-4 text-sm font-bold underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {messages.discovery.backToCategories}
        </Link>
        <h1 className="text-3xl leading-tight font-black wrap-anywhere">{name}</h1>
        <p className="text-muted-foreground">{messages.discovery.categoriesDescription}</p>
      </div>
      {/* No inner Suspense: the route loading.tsx is the one and only
          loading state for this page. */}
      <DiscoveryFeed
        query={{ page: state.page, sort: state.sort, category: slug }}
        base={base}
        empty={messages.discovery.categoryEmpty}
      />
    </div>
  );
}
