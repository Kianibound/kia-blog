"use server";

import { getPublishedPosts } from "@/lib/posts";
import { normalizeSearchText } from "@/lib/search-normalize";

export type SearchSuggestion = { title: string; slug: string };

/**
 * Titles of the newest published articles, prefetched by the search
 * box so autocomplete can answer instantly on the client. The read
 * underneath is data-cached (300s in lib/posts), so this is cheap.
 */
export async function searchTitlesAction(): Promise<SearchSuggestion[]> {
  try {
    const feed = await getPublishedPosts({ page: 1, limit: 50, sort: "newest" });
    return feed.data.map((post) => ({ title: post.title, slug: post.slug }));
  } catch {
    return [];
  }
}

/**
 * Home search autocomplete fallback for matches beyond the prefetched
 * newest titles: suggestions from existing published articles only.
 * Title matches rank before body-only matches; at most 6, and nothing
 * for queries shorter than 2 characters.
 */
export async function searchSuggestionsAction(
  rawQuery: string,
): Promise<SearchSuggestion[]> {
  const query = rawQuery.trim().slice(0, 100);
  if (query.length < 2) return [];
  try {
    const feed = await getPublishedPosts({
      page: 1,
      limit: 50,
      sort: "newest",
      search: normalizeSearchText(query),
    });
    const needle = normalizeSearchText(query);
    const ranked = feed.data
      .map((post, index) => ({
        post,
        index,
        titleMatch: normalizeSearchText(post.title).includes(needle) ? 0 : 1,
      }))
      .sort((a, b) => a.titleMatch - b.titleMatch || a.index - b.index);
    return ranked
      .slice(0, 6)
      .map(({ post }) => ({ title: post.title, slug: post.slug }));
  } catch {
    return [];
  }
}
