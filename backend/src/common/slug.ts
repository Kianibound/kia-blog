import { createHash } from 'node:crypto';
import slugify from 'slugify';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Deterministic slug base. Persian-only titles/names slugify to "" with
 * strict mode, which used to produce an empty slug (and a duplicate-slug
 * conflict for the second Persian category/tag). Fall back to a stable
 * hash of the source text so the same input always yields the same slug.
 */
export function slugBase(source: string, fallbackPrefix: string): string {
  const slug = slugify(source, { lower: true, strict: true, trim: true });
  if (slug) return slug;
  const hash = createHash('sha256').update(source.trim()).digest('hex');
  return `${fallbackPrefix}-${hash.slice(0, 8)}`;
}
