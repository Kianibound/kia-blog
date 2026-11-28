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
 * Filter-tab counts reuse the same inventory meta.total values as the
 * dashboard stats: the current filter's total is already loaded, the other
 * two are fetched in parallel (at most three calls, never a duplicate).
 */
async function loadFilterCounts(
  role: "AUTHOR" | "ADMIN",
  authorId: string,
  status: OwnPostStatusFilter | undefined,
  currentTotal: number,
): Promise<PostFilterCounts> {
  const counts: PostFilterCounts =
    status === undefined
      ? { all: currentTotal }
      : status === "PUBLISHED"
        ? { published: currentTotal }
        : { draft: currentTotal };
  const [all, published, draft] = await Promise.all([
    counts.all === undefined
      ? loadInventoryTotal(role, authorId, undefined)
      : Promise.resolve(counts.all),
    counts.published === undefined
      ? loadInventoryTotal(role, authorId, "PUBLISHED")
      : Promise.resolve(counts.published),
    counts.draft === undefined
      ? loadInventoryTotal(role, authorId, "DRAFT")
      : Promise.resolve(counts.draft),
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

  const result = await loadInventory({
    role,
    page,
    status,
    authorId: account.user.id,
  });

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
    const counts = await loadFilterCounts(role, account.user.id, status, result.posts.meta.total);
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

  const counts = await loadFilterCounts(role, account.user.id, status, result.posts.meta.total);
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
