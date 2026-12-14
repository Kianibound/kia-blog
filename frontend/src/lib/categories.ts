import "server-only";
import { cache } from "react";

export type Category = {
  id: string;
  name: string;
  slug: string;
  previousSlugs?: string[];
  postCount?: number;
};

export function parsePreviousSlugs(
  item: Record<string, unknown>,
): string[] | undefined {
  return Array.isArray(item.previousSlugs)
    ? item.previousSlugs.filter(
        (entry): entry is string => typeof entry === "string",
      )
    : undefined;
}

function apiOrigin(): URL | null {
  try {
    const configuredOrigin = process.env.API_BASE_URL;
    if (!configuredOrigin) return null;
    const origin = new URL(configuredOrigin);
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/") {
      return null;
    }
    return origin;
  } catch {
    return null;
  }
}

/**
 * Published-post total for one category, read from the public feed's
 * meta.total with limit=1 so the payload stays tiny. A missing or failed
 * total is omitted (never guessed as 0).
 */
async function fetchCategoryPostCount(origin: URL, slug: string): Promise<number | undefined> {
  try {
    const url = new URL("/posts", origin);
    url.searchParams.set("category", slug);
    url.searchParams.set("page", "1");
    url.searchParams.set("limit", "1");
    url.searchParams.set("sort", "newest");
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return undefined;
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return undefined;
    const meta = (payload as Record<string, unknown>).meta;
    if (typeof meta !== "object" || meta === null || Array.isArray(meta)) return undefined;
    const total = (meta as Record<string, unknown>).total;
    if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) return undefined;
    return total;
  } catch {
    return undefined;
  }
}

/**
 * Published-post count embedded by the backend as `_count.posts` on the
 * taxonomy list. Undefined when the backend predates it (deploy skew) —
 * the caller then falls back to the per-category feed-total lookup.
 */
export function parseEmbeddedPostCount(item: Record<string, unknown>): number | undefined {
  const count = item._count;
  if (typeof count !== "object" || count === null || Array.isArray(count)) return undefined;
  const posts = (count as Record<string, unknown>).posts;
  return typeof posts === "number" && Number.isSafeInteger(posts) && posts >= 0
    ? posts
    : undefined;
}

/** Read only the public taxonomy fields needed for navigation. */
// React cache(): the public layout and the page taxonomy share one read
// per request.
export const getPublicCategories = cache(
  async (): Promise<Category[] | null> => {
  try {
    const origin = apiOrigin();
    if (!origin) throw new Error("Missing API origin");
    const response = await fetch(new URL("/categories", origin), {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error("Categories unavailable");
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error("Invalid categories");
    const categories = payload.map((item: unknown) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error("Invalid category");
      const category = item as Record<string, unknown>;
      const { id, name, slug } = category;
      if (typeof id !== "string" || !id.trim() || typeof name !== "string" || !name.trim() || typeof slug !== "string") {
        throw new Error("Invalid category");
      }
      const postCount = parseEmbeddedPostCount(category);
      const previousSlugs = parsePreviousSlugs(category);
      return {
        id, name, slug,
        ...(previousSlugs ? { previousSlugs } : {}),
        ...(postCount === undefined ? {} : { postCount }),
      };
    });
    // The backend embeds the published count (_count.posts), so the old
    // per-category feed-total lookups only run for rows that arrive
    // without one (older backend during deploy skew). An empty slug
    // cannot be filtered by the feed, so that category shows no count.
    const counts = await Promise.all(
      categories.map((category) =>
        category.postCount === undefined && category.slug
          ? fetchCategoryPostCount(origin, category.slug)
          : Promise.resolve(category.postCount),
      ),
    );
    return categories.map((category, index) => {
      const postCount = counts[index];
      return postCount === undefined ? category : { ...category, postCount };
    });
  } catch {
    // The public shell and feed remain usable even when taxonomy cannot be loaded.
    return null;
  }
  },
);
