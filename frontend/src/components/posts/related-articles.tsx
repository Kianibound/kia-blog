import { PostCard } from "@/components/posts/post-card";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type { PostSummary } from "@/lib/posts-contract";

/** Same-category articles below the comments; renders nothing when empty. */
export function RelatedArticles({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) return null;
  return (
    <section aria-labelledby="related-articles-title" className="mx-auto mt-11 max-w-3xl space-y-6">
      <h2 id="related-articles-title" className="text-xl leading-tight font-extrabold">
        {copy.articleDetail.relatedTitle}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {posts.map((post, index) => (
          <PostCard key={post.id} post={post} index={index} />
        ))}
      </div>
    </section>
  );
}
