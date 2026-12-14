import Link from "next/link";
import { PostCard } from "./post-card";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { messages } from "@/i18n/messages/fa";
import { pagedHref } from "@/lib/discovery";
import { getPublishedPosts } from "@/lib/posts";
import { fa } from "@/lib/utils";
import type { PostsQuery } from "@/lib/posts-query";

const pageLinkClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[12px] border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

export async function DiscoveryFeed({
  query,
  base,
  empty,
}: {
  query: PostsQuery;
  base: string;
  empty: string;
}) {
  let feed;
  try {
    feed = await getPublishedPosts(query);
  } catch {
    return (
      <Card role="alert" className="min-h-64 space-y-4 p-6">
        <p>{messages.home.feedError}</p>
        <p>{messages.home.feedErrorHelp}</p>
        <Link href={base} className={pageLinkClass}>
          {messages.discovery.retry}
        </Link>
      </Card>
    );
  }

  const { data: posts, meta } = feed;
  const state = { page: meta.page, sort: query.sort, q: query.search };
  const outOfRange = posts.length === 0 && meta.page > meta.totalPages && meta.total > 0;
  if (meta.total === 0)
    return (
      <Card className="min-h-64 p-6">
        <p role="status">{empty}</p>
      </Card>
    );

  return (
    <div className="min-h-64 space-y-6">
      {query.search && meta.total > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {fa(String(meta.total))} {messages.search.foundArticles} — {messages.search.foundFor}: «{fa(query.search)}» ({messages.search.foundNote})
        </p>
      )}
      {outOfRange ? (
        <div className="space-y-4">
          <p role="status">{messages.home.pageOutOfRange}</p>
          <Link href={pagedHref(base, { ...state, page: 1 })} className={pageLinkClass}>
            {messages.home.returnToFirstPage}
          </Link>
        </div>
      ) : (
        <ul aria-label={messages.home.feedLabel} className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          {posts.map((post, index) => (
            <li key={post.id} className="min-w-0">
              <PostCard post={post} index={index} />
            </li>
          ))}
        </ul>
      )}
      {meta.total > 0 && !outOfRange && (
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} href={(page) => pagedHref(base, { ...state, page })} />
      )}
    </div>
  );
}
