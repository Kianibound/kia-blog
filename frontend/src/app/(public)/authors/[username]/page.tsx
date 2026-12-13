import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DiscoveryFeed } from "@/components/posts/discovery-feed";
import { AuthorAvatar } from "@/components/posts/author-box";
import { getPublishedPosts } from "@/lib/posts";
import { fa } from "@/lib/utils";
import { FeedLoading } from "@/components/posts/feed-loading";
import { messages } from "@/i18n/messages/fa";
import {
  authorHref,
  isSafeAuthorUsername,
  normalizeSearchState,
  pagedHref,
} from "@/lib/discovery";
import type { PostsSearchParams } from "@/lib/posts-query";

// ISR: public data is cached (lib fetches revalidate 300s) and article/
// taxonomy actions revalidatePath("/", "layout") on publish/edit, so
// changes still appear immediately. Search/filter params render
// dynamically on top of the cached data.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  if (!isSafeAuthorUsername(username))
    return { title: messages.discovery.authorTitle };
  return {
    title: `${messages.discovery.authorPrefix} ${username}`,
    description: messages.discovery.authorDescription,
    alternates: { canonical: authorHref(username) },
  };
}

/**
 * Author identity from their published posts (the feed projection carries
 * the public name + avatar). No posts / failed read: username heading with
 * the initial-letter avatar, never empty space.
 */
async function AuthorHeading({ username }: { username: string }) {
  let authorName = username;
  let authorAvatarUrl: string | null = null;
  try {
    const feed = await getPublishedPosts({
      page: 1,
      sort: "newest",
      author: username,
    });
    const first = feed.data[0];
    if (first) {
      authorName = first.authorName;
      authorAvatarUrl = first.authorAvatarUrl;
    }
  } catch {
    // Heading falls back to the username below.
  }
  return (
    <div className="flex items-center gap-4">
      <AuthorAvatar
        authorName={authorName}
        authorAvatarUrl={authorAvatarUrl}
        className="size-16 text-2xl"
      />
      <div className="min-w-0 space-y-1">
        <h1 className="text-3xl leading-tight font-black wrap-anywhere">
          {messages.discovery.authorPrefix} {fa(authorName)}
        </h1>
        <p className="text-muted-foreground">{messages.discovery.authorDescription}</p>
      </div>
    </div>
  );
}

export default async function AuthorPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<PostsSearchParams>;
}) {
  const { username } = await params;
  if (!isSafeAuthorUsername(username)) notFound();
  const state = normalizeSearchState(await searchParams);
  const base = authorHref(username);
  const href = pagedHref(base, state);

  return (
    <div className="space-y-8">
      <Suspense
        fallback={
          <div className="flex items-center gap-4" aria-hidden="true">
            <span className="size-16 shrink-0 rounded-full bg-secondary" />
            <div className="space-y-2">
              <span className="block h-9 w-48 rounded bg-secondary" />
              <span className="block h-5 w-64 max-w-full rounded bg-secondary" />
            </div>
          </div>
        }
      >
        <AuthorHeading username={username} />
      </Suspense>
      <Suspense key={href} fallback={<FeedLoading />}>
        <DiscoveryFeed
          query={{ page: state.page, sort: state.sort, author: username }}
          base={base}
          empty={messages.discovery.authorEmpty}
        />
      </Suspense>
    </div>
  );
}
