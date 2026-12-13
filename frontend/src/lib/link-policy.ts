/**
 * One link policy for every frontend layer (markdown import, editor input,
 * read-side contract). Mirrors the backend rich-document validation:
 * absolute http(s) without credentials, or a safe internal /posts/<slug>
 * link. Protocol-relative //, backslashes and control characters can never
 * match either rule.
 */

export const INTERNAL_POST_LINK = /^\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/;
const LEGACY_BLOG_LINK = /^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/;

export function isInternalPostLink(value: unknown): value is string {
  return typeof value === "string" && INTERNAL_POST_LINK.test(value);
}

export function isSafeExternalLink(value: unknown): value is string {
  if (typeof value !== "string") return false;
  // Reject whitespace/control characters explicitly, including DEL.
  if (!/^https?:\/\/[^\s\u0000-\u001f\u007f]+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function isSafeLinkHref(value: unknown): value is string {
  return isInternalPostLink(value) || isSafeExternalLink(value);
}

/**
 * Normalizes a link the user supplied: legacy /blog/<slug> becomes the
 * canonical /posts/<slug> (safer than a redirect route: the stored document
 * always carries the real URL). Returns null for anything unsafe.
 */
export function normalizeLinkHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const legacy = LEGACY_BLOG_LINK.exec(trimmed);
  if (legacy) return `/posts/${legacy[1]}`;
  return isSafeLinkHref(trimmed) ? trimmed : null;
}
