/** Pure contract helpers for the live Nest category and tag endpoints. */

export type TaxonomyKind = "categories" | "tags";

export type TaxonomyRecord = {
  id: string;
  name: string;
  slug: string;
  previousSlugs?: string[];
};

export type TaxonomyFailureReason =
  | "duplicate"
  | "in-use"
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "unavailable"
  | "protocol";

export type TaxonomyMutationOutcome =
  | { state: "success"; item?: TaxonomyRecord }
  | { state: "failure"; reason: TaxonomyFailureReason }
  | { state: "csrf" }
  | { state: "uncertain" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isTaxonomyKind(value: unknown): value is TaxonomyKind {
  return value === "categories" || value === "tags";
}

/** Nest allows an empty generated slug for names without Latin characters. */
export function parseTaxonomyRecord(value: unknown): TaxonomyRecord | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.slug !== "string"
  )
    return null;
  const previousSlugs = Array.isArray(value.previousSlugs)
    ? value.previousSlugs.filter(
        (entry): entry is string => typeof entry === "string",
      )
    : undefined;
  return {
    id: value.id,
    name: value.name,
    slug: value.slug,
    ...(previousSlugs ? { previousSlugs } : {}),
  };
}

export function parseTaxonomyList(value: unknown): TaxonomyRecord[] | null {
  if (!Array.isArray(value)) return null;
  const items: TaxonomyRecord[] = [];
  for (const entry of value) {
    const item = parseTaxonomyRecord(entry);
    if (!item) return null;
    items.push(item);
  }
  return items;
}

/** Nest trims surrounding whitespace and rejects a blank name. */
export function taxonomyNameError(name: unknown): "required" | null {
  if (typeof name !== "string" || !name.trim()) return "required";
  return null;
}

export function taxonomyPath(kind: TaxonomyKind): string {
  return kind === "categories" ? "/categories" : "/tags";
}

/** POST status mapping; 409 is a duplicate name or generated-slug collision. */
export function createTaxonomyFailure(status: number): TaxonomyFailureReason {
  if (status === 409) return "duplicate";
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status >= 500) return "unavailable";
  return "protocol";
}

/** DELETE status mapping; 409 means referenced by a post or a retryable race. */
export function deleteTaxonomyFailure(status: number): TaxonomyFailureReason {
  if (status === 409) return "in-use";
  if (status === 404) return "not-found";
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status >= 500) return "unavailable";
  return "protocol";
}

/** PATCH (rename) status mapping; 409 is a duplicate name/slug. */
export function updateTaxonomyFailure(status: number): TaxonomyFailureReason {
  return createTaxonomyFailure(status);
}

export const TAXONOMY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Optional English slug: blank means auto-generate on the backend. */
export function taxonomySlugError(slug: unknown): "invalid" | null {
  if (slug === undefined || slug === null) return null;
  if (typeof slug !== "string") return "invalid";
  const trimmed = slug.trim();
  if (!trimmed) return null;
  return trimmed.length <= 80 && TAXONOMY_SLUG_PATTERN.test(trimmed)
    ? null
    : "invalid";
}

/**
 * Legacy Finglish slugs (bk-and, dl-nwshth, ...) predate the clean slug
 * generator: they contain a vowel-less consonant cluster or a known
 * transliteration fragment. They stay valid URLs but are never displayed
 * under the name in the dashboard.
 */
export function isLegacyFinglishSlug(slug: string): boolean {
  if (!slug) return false;
  if (/^(category|tag|post)-[0-9a-f]{8}$/.test(slug)) return false;
  return slug
    .split("-")
    .some(
      (part) =>
        part.length >= 2 &&
        !/[aeiou]/.test(part) &&
        /[bcdfghjklmnpqrstvwxz]{2,}/.test(part),
    );
}
