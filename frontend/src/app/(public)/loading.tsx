import { NotebookLoading } from "@/components/posts/notebook-loading";

/**
 * Instant navigation shell for every public route without its own
 * loading boundary (home, tags, search, authors, about, contact).
 * Generic notebook state — never article-feed copy — so non-feed
 * pages don't claim articles are loading. Feed sections keep their
 * own skeleton with a single status; category and article pages
 * have dedicated loading.tsx boundaries.
 */
export default function PublicLoading() {
  return <NotebookLoading />;
}
