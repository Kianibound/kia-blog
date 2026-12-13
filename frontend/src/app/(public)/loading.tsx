import { DiscoveryLoading } from "@/components/posts/discovery-loading";

/**
 * Instant navigation shell for every public route without its own
 * loading boundary (home, categories, tags, search, authors, about,
 * contact). Link prefetch fetches this shell ahead of the click, so
 * navigation paints immediately while the page streams in; the header
 * and footer from the layout stay put. Article pages keep their own
 * loading.tsx.
 */
export default function PublicLoading() {
  return <DiscoveryLoading />;
}
