"use server";

import { getPublishedPosts } from "@/lib/posts";

export type SearchSuggestion = { title: string; slug: string };

/** Fold Arabic ي/ك and ZWNJ so Persian typing matches stored titles. */
function normalize(value: string) {
  return value
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Home search autocomplete: suggestions from existing published
 * articles only. Title matches rank before body-only matches; at
 * most 6, and nothing for queries shorter than 2 characters.
 */
export async function searchSuggestionsAction(
  rawQuery: string,
): Promise<SearchSuggestion[]> {
  const query = rawQuery.trim().slice(0, 100);
  if (query.length < 2) return [];
  try {
    // Send the normalized query (Arabic ي/ك folded to Persian ی/ک,
    // ZWNJ to space) so the backend search matches stored titles, and
    // pull the largest candidate page (backend max 50) before ranking
    // title matches first — a title hit beyond 20 body hits still wins.
    const feed = await getPublishedPosts({
      page: 1,
      limit: 50,
      sort: "newest",
      search: normalize(query),
    });
    const needle = normalize(query);
    const ranked = feed.data
      .map((post, index) => ({
        post,
        index,
        titleMatch: normalize(post.title).includes(needle) ? 0 : 1,
      }))
      .sort((a, b) => a.titleMatch - b.titleMatch || a.index - b.index);
    return ranked
      .slice(0, 6)
      .map(({ post }) => ({ title: post.title, slug: post.slug }));
  } catch {
    return [];
  }
}
