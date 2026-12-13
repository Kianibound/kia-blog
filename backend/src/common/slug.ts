import { createHash } from 'node:crypto';
import slugify from 'slugify';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Deterministic slug base from the Latin words of the source only.
 * slugify transliterates Persian/Arabic script into broken Finglish
 * (e.g. «سیستم دیزاین چیست» -> "systm-dyzayn-chyst"), which must never
 * become a public URL. Non-ASCII runs are dropped before slugifying, so
 * Latin words in a mixed title still work ("NestJS چیست" -> "nestjs")
 * and a Persian-only title/name falls back to a stable hash of the
 * source text: the same input always yields the same clean slug
 * (e.g. "post-1a2b3c4d"). Authors are guided in the form to write a
 * proper English slug instead of relying on the fallback.
 */
export function slugBase(source: string, fallbackPrefix: string): string {
  const latinOnly = source.replace(/[^\x00-\x7F]+/g, ' ');
  const slug = slugify(latinOnly, { lower: true, strict: true, trim: true });
  if (slug) return slug;
  const hash = createHash('sha256').update(source.trim()).digest('hex');
  return `${fallbackPrefix}-${hash.slice(0, 8)}`;
}
