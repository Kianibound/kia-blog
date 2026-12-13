import type { MetadataRoute } from "next";
import { getPublishedPosts } from "@/lib/posts";
import { siteOrigin } from "@/lib/site-origin";

export const dynamic = "force-dynamic";

/** Home page plus every published article (paged at the API's max limit). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const entries: MetadataRoute.Sitemap = [
    { url: `${origin}/`, changeFrequency: "daily", priority: 1 },
  ];
  try {
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages && page <= 100) {
      const feed = await getPublishedPosts({ page, limit: 50, sort: "newest" });
      totalPages = feed.meta.totalPages;
      for (const post of feed.data) {
        entries.push({
          url: `${origin}/posts/${encodeURIComponent(post.slug)}`,
          ...(post.publishedAt ? { lastModified: post.publishedAt } : {}),
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
      page++;
    }
  } catch {
    // A backend outage must not break the sitemap route; home stays listed.
  }
  return entries;
}
