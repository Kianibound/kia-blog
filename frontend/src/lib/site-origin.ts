import "server-only";

/** Public site origin for canonical/OG/sitemap URLs (APP_ORIGIN in prod). */
export function siteOrigin(): string {
  const configured = process.env.APP_ORIGIN?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
        return url.origin;
    } catch {
      // Fall through to the known production origin.
    }
  }
  return "https://kia-blog-chi.vercel.app";
}
