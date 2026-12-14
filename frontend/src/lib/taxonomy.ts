import "server-only";
import { cache } from "react";
import {
  getPublicCategories,
  parseEmbeddedPostCount,
  parsePreviousSlugs,
  type Category,
} from "./categories";
import { loadApiBaseUrl } from "./session/config";

export type EditorTaxonomy = {
  categories: Category[];
  tags: Category[];
};

/**
 * Tags only — split from getEditorTaxonomy so tag pages never pay for the
 * categories read (and vice versa). Deduplicated per request.
 */
export const getPublicTags = cache(async (): Promise<Category[] | null> => {
  try {
    const response = await fetch(new URL("/tags", loadApiBaseUrl()), {
      headers: { Accept: "application/json" },
      // Public taxonomy changes rarely; never block a page on this hop.
      // (The dashboard editor uses its own no-store read in
      // lib/dashboard/taxonomy.ts, so editing always sees fresh tags.)
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) return null;
    return payload.map((item: unknown) => {
      if (typeof item !== "object" || item === null || Array.isArray(item))
        throw new Error("Invalid tag");
      const tag = item as Record<string, unknown>;
      const { id, name, slug } = tag;
      if (
        typeof id !== "string" ||
        !id.trim() ||
        typeof name !== "string" ||
        !name.trim() ||
        typeof slug !== "string"
      )
        throw new Error("Invalid tag");
      const postCount = parseEmbeddedPostCount(tag);
      const previousSlugs = parsePreviousSlugs(tag);
      return {
        id, name, slug,
        ...(previousSlugs ? { previousSlugs } : {}),
        ...(postCount === undefined ? {} : { postCount }),
      };
    });
  } catch {
    return null;
  }
});

/** Deduplicated per request (metadata + page share one read). */
export const getEditorTaxonomy = cache(
  async (): Promise<EditorTaxonomy | null> => {
    const [categories, tags] = await Promise.all([
      getPublicCategories(),
      getPublicTags(),
    ]);
    if (!categories || !tags) return null;
    return { categories, tags };
  },
);
