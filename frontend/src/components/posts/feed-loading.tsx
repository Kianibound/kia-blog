import { NotebookLoading } from "./notebook-loading";

/**
 * Feed loading aligned with the route-level (public)/loading.tsx
 * notebook state: navigation shows ONE continuous loading sequence
 * (route shell -> inner Suspense fallback look identical), while the
 * inner keyed Suspense still gives pagination/search-param changes a
 * visible loading state. One status text only.
 */
export function FeedLoading({ text }: { text?: string } = {}) {
  return <NotebookLoading text={text} />;
}
