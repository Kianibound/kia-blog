import Link from "next/link";
import { PostCard } from "./post-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { messages } from "@/i18n/messages/fa";
import { getPublishedPosts } from "@/lib/posts";
import { fa } from "@/lib/utils";
import { postsHref, postsQueryParams, type PostsQuery } from "@/lib/posts-query";

export async function PublishedFeed({ query }: { query: PostsQuery }) {
  let feed;
  try {
    feed = await getPublishedPosts(query);
  } catch {
    // All read failures share safe copy; upstream details never enter the page.
    return (
      <Card role="alert" className="min-h-64 space-y-4 p-6">
        <p>{messages.home.feedError}</p>
        <p>{messages.home.feedErrorHelp}</p>
        {/* A native GET bypasses the client router cache for a fresh server read. */}
        <form action="/" method="get">
          {[...postsQueryParams(query)].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <Button type="submit" size="lg" className="motion-reduce:transition-none">{messages.home.retry}</Button>
        </form>
      </Card>
    );
  }

  const { data: posts, meta } = feed;
  const outOfRange = posts.length === 0 && meta.page > meta.totalPages && meta.total > 0;
  const hasCriteria = Boolean(query.search || query.category || query.tag);
  const pageLinkClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[12px] border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
  const [featured, ...rest] = hasCriteria || meta.page > 1 ? [] : posts;
  const gridPosts = featured ? rest : posts;

  return (
    <div className="min-h-64 space-y-6">
      {query.search && meta.total > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {fa(String(meta.total))} {messages.search.foundArticles} — {messages.search.foundFor}: «{fa(query.search)}» ({messages.search.foundNote})
        </p>
      )}
      {featured && (
        <PostCard post={featured} featured />
      )}
      <ul aria-label={messages.home.feedLabel} className="grid gap-4 sm:grid-cols-2 sm:gap-5">
        {gridPosts.map((post, index) => (
          <li key={post.id} className="min-w-0"><PostCard post={post} index={index} /></li>
        ))}
      </ul>
      {meta.total === 0 && (
        <div className="space-y-4">
          <p role="status">{hasCriteria ? messages.search.noResults : messages.home.emptyBlog}</p>
          {hasCriteria && <Link href={postsHref({ page: 1, sort: query.sort })} className={pageLinkClass}>{messages.search.clear}</Link>}
        </div>
      )}
      {outOfRange && (
        <div className="space-y-4">
          <p role="status">{messages.home.pageOutOfRange}</p>
          <Link href={postsHref({ ...query, page: 1 })} className={pageLinkClass}>{messages.home.returnToFirstPage}</Link>
        </div>
      )}
      {meta.total > 0 && !outOfRange && (
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} href={(page) => postsHref({ ...query, page })} />
      )}
    </div>
  );
}
