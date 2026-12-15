import { redirect } from "next/navigation";
import {
  AuthorPostFilters,
  AuthorPostList,
  AuthorPostsDenied,
  AuthorPostsInvalidFilter,
  AuthorPostsLoading,
  AuthorPostsUnavailable,
  type PostFilterCounts,
} from "@/components/dashboard/author-post-list";
import { AdminArticleList } from "@/components/dashboard/admin-article-list";
import { PublishDraftButton } from "@/components/dashboard/publish-draft-button";
import { loadInventory } from "@/lib/dashboard/inventory";
import {
  inventoryHref,
  type OwnPostStatusFilter,
  type OwnPosts,
} from "@/lib/own-posts-contract";
import type { PublicAccount } from "@/lib/auth/current-user";

async function loadInventoryTotal(
  role: "AUTHOR" | "ADMIN",
  authorId: string,
  status?: OwnPostStatusFilter,
): Promise<number | null> {
  const result = await loadInventory({ role, page: 1, status, authorId });
  return result.status === "success" ? result.posts.meta.total : null;
}

/**
 * Filter-tab counts are the inventory meta.total values. All three start
 * in parallel with the list itself (one backend batch, not two sequential
 * hops); React cache() dedupes the total that overlaps the list request.
 */
async function loadFilterCounts(
  role: "AUTHOR" | "ADMIN",
  authorId: string,
): Promise<PostFilterCounts> {
  const [all, published, draft] = await Promise.all([
    loadInventoryTotal(role, authorId, undefined),
    loadInventoryTotal(role, authorId, "PUBLISHED"),
    loadInventoryTotal(role, authorId, "DRAFT"),
  ]);
  return {
    all: all ?? undefined,
    published: published ?? undefined,
    draft: draft ?? undefined,
  };
}

export async function ProductionPosts({
  account,
  page,
  status,
  invalidStatus = false,
}: {
  account: PublicAccount;
  page: number;
  status?: OwnPostStatusFilter;
  invalidStatus?: boolean;
}) {
  const role = account.user.role;
  if (role !== "AUTHOR" && role !== "ADMIN") return null;
  if (invalidStatus)
    return <AuthorPostsInvalidFilter href={inventoryHref(role, 1)} />;

  const [result, counts] = await Promise.all([
    loadInventory({ role, page, status, authorId: account.user.id }),
    loadFilterCounts(role, account.user.id),
  ]);

  if (result.status === "unauthenticated")
    redirect(`/session/clear?next=${encodeURIComponent(inventoryHref(role, page, status))}`);
  if (result.status === "forbidden") return <AuthorPostsDenied />;
  if (result.status === "unavailable")
    return (
      <AuthorPostsUnavailable
        page={page}
        status={status}
        admin={role === "ADMIN"}
      />
    );

  if (result.role === "ADMIN") {
    const posts: OwnPosts = {
      data: result.posts.data.map((post) => ({ ...post, content: "" })),
      meta: result.posts.meta,
    };
    const authors = Object.fromEntries(
      result.posts.data.map((post) => [
        post.authorId,
        post.author.name?.trim() || post.author.username,
      ]),
    );
    return (
      <div className="space-y-6">
        <AuthorPostFilters
          status={status}
          href={(nextStatus) => inventoryHref("ADMIN", 1, nextStatus)}
          counts={counts}
        />
        <AdminArticleList
          posts={posts}
          authors={authors}
          csrfToken={account.csrfToken}
          status={status}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AuthorPostFilters
        status={status}
        href={(nextStatus) => inventoryHref("AUTHOR", 1, nextStatus)}
        counts={counts}
      />
      <AuthorPostList
        posts={result.posts}
        status={status}
        formLinks={{ edit: (id) => `/dashboard/posts/${encodeURIComponent(id)}/edit` }}
        renderAction={(post) =>
          post.status === "DRAFT" ? (
            <PublishDraftButton
              postId={post.id}
              postTitle={post.title}
              csrfToken={account.csrfToken}
            />
          ) : null
        }
        href={(nextPage) => inventoryHref("AUTHOR", nextPage, status)}
      />
    </div>
  );
}

export function ProductionPostsLoading({
  admin = false,
}: {
  admin?: boolean;
}) {
  return <AuthorPostsLoading admin={admin} />;
}
