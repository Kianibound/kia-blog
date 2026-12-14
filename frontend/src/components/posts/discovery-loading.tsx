import { NotebookLoading } from "./notebook-loading";

/**
 * Taxonomy index (categories/tags) loading: the generic notebook
 * state with a single status — no stacked feed skeleton or duplicate
 * «در حال دریافت مقاله‌ها» copy.
 */
export function DiscoveryLoading() {
  return <NotebookLoading />;
}
