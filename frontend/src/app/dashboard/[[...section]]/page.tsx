import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { AccountEntry } from "@/components/public/account-entry";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DashboardUnavailable } from "@/components/dashboard/dashboard-states";
import {
  ProductionPosts,
  ProductionPostsLoading,
} from "@/components/dashboard/production-posts";
import { ArticleFormLoading } from "@/components/dashboard/article-form";
import { ProductionArticleEditor } from "@/components/dashboard/production-article-editor";
import { ProductionAuthorForm } from "@/components/dashboard/production-author-form";
import {
  ProductionAuthors,
  ProductionAuthorsLoading,
} from "@/components/dashboard/production-authors";
import {
  ProductionTaxonomy,
  ProductionTaxonomyLoading,
} from "@/components/dashboard/production-taxonomy";
import {
  ProductionAdminUsers,
  ProductionAdminUsersLoading,
} from "@/components/dashboard/production-admin-users";
import type { AdminUserRole } from "@/lib/admin-authors-contract";
import {
  ProductionMyComments,
  ProductionMyCommentsLoading,
} from "@/components/dashboard/production-own-comments";
import {
  ProductionAdminComments,
  ProductionAdminCommentsLoading,
} from "@/components/dashboard/production-admin-comments";
import {
  ProductionSavedArticlesPage,
  ProductionSavedArticlesLoading,
} from "@/components/dashboard/production-saved-articles-page";
import {
  ProductionAvatar,
  ProductionAvatarLoading,
} from "@/components/dashboard/production-avatar";
import {
  DashboardStats,
  UserProfileCard,
  type DashboardStat,
} from "@/components/dashboard/dashboard-stats";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import {
  adminPostsMessages,
  authorPostsMessages,
} from "@/i18n/messages/author-posts.fa";
import { articleFormMessages } from "@/i18n/messages/article-form.fa";
import { taxonomyMessages } from "@/i18n/messages/taxonomy.fa";
import { lookupPublicAccount, type PublicAccount } from "@/lib/auth/current-user";
import { Skeleton } from "@/components/ui/skeleton";
import { loadSavedBookmarks } from "@/lib/dashboard/bookmarks";
import { loadAdminComments } from "@/lib/dashboard/comments";
import { loadInventory } from "@/lib/dashboard/inventory";
import {
  canAccessDashboard,
  dashboardDestination,
  dashboardSectionMeta,
  toDashboardIdentity,
} from "@/lib/dashboard/access";
import { inventoryPage, inventoryStatus } from "@/lib/own-posts-contract";

export const metadata = { title: copy.title };
// Identity and role are request-scoped; never cache protected dashboard HTML.
export const dynamic = "force-dynamic";
// Dashboard-only router-cache lifetime: prefetched tabs stay reusable for
// 60s (DashboardPrefetch warms on mount and after mutations), so tab
// switches render from cache instead of paying the ~1s backend hop.
// Server actions still revalidate their paths after mutations.
export const unstable_dynamicStaleTime = 60;

const newArticleClassName =
  "inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-6 text-sm font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Overview stats stream in their own Suspense boundary so the shell and
 * the sections below start fetching in the same parallel batch instead
 * of waiting for the stats backend hop first.
 */
async function DashboardStatsBlock({ account }: { account: PublicAccount }) {
  // Overview stats (AUTHOR/ADMIN only; the USER dashboard has no stats
  // in the mockup). Counts are inventory meta.total values; unfiltered
  // totals also include DEPRECATED posts. A pending-comments count is
  // not available (GET /admin/comments has no status filter), so the
  // admin third card is the total comment count and admin keeps three
  // stats rather than faking a fourth.
  const role = account.user.role;
  let stats: DashboardStat[] | null = null;
  if (role === "AUTHOR") {
    const [all, published, draft, bookmarks] = await Promise.all([
      loadInventory({ role: "AUTHOR", page: 1, authorId: account.user.id }),
      loadInventory({ role: "AUTHOR", page: 1, status: "PUBLISHED", authorId: account.user.id }),
      loadInventory({ role: "AUTHOR", page: 1, status: "DRAFT", authorId: account.user.id }),
      loadSavedBookmarks(),
    ]);
    const list: DashboardStat[] = [];
    if (all.status === "success")
      list.push({ label: copy.stats.authorAll, value: all.posts.meta.total });
    if (published.status === "success")
      list.push({ label: copy.stats.authorPublished, value: published.posts.meta.total });
    if (draft.status === "success")
      list.push({ label: copy.stats.authorDraft, value: draft.posts.meta.total });
    if (bookmarks.status === "success")
      list.push({ label: copy.stats.authorBookmarks, value: bookmarks.bookmarks.length });
    stats = list.length > 0 ? list : null;
  } else if (role === "ADMIN") {
    const [all, published, comments] = await Promise.all([
      loadInventory({ role: "ADMIN", page: 1, authorId: account.user.id }),
      loadInventory({ role: "ADMIN", page: 1, status: "PUBLISHED", authorId: account.user.id }),
      loadAdminComments(1),
    ]);
    const list: DashboardStat[] = [];
    if (all.status === "success")
      list.push({ label: copy.stats.adminAll, value: all.posts.meta.total });
    if (published.status === "success")
      list.push({ label: copy.stats.adminPublished, value: published.posts.meta.total });
    if (comments.status === "success")
      list.push({ label: copy.stats.adminComments, value: comments.page.meta.total });
    stats = list.length > 0 ? list : null;
}
return stats ? (
  <DashboardStats stats={stats} />
) : (
  <div className="db-card min-h-64 space-y-4">
    <p>{copy.stats.unavailable}</p>
  </div>
);
}

/**
 * Per-section dashboard screens inside the notebook shell: the home /
 * workspace URL keeps each role's overview composition, and every
 * sidebar destination renders only its own section. A section the role
 * may not open — or an unknown section — redirects to /dashboard
 * instead of an error page. The editor, author form and taxonomy
 * screens keep their own screens under their parent tab.
 */
export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{
    page?: string | string[];
    status?: string | string[];
    role?: string | string[];
  }>;
}) {
  const { section = [] } = await params;
  const query = await searchParams;
  const page = inventoryPage(query.page);
  const lookup = await lookupPublicAccount();
  if (lookup.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent(dashboardDestination(section))}`,
    );
  if (lookup.status === "unavailable")
    return (
      <DashboardShell
        title={copy.title}
        description={copy.unavailable}
        currentPath={dashboardDestination(section)}
      >
        <DashboardUnavailable retryHref={dashboardDestination(section)} />
      </DashboardShell>
    );

  const account = lookup.account;
  const role = account.user.role;
  if (!canAccessDashboard(role, section)) redirect("/dashboard");
  const meta = dashboardSectionMeta(role, section);
  if (!meta) redirect("/dashboard");

  const parsedStatus = inventoryStatus(query.status);
  const status = parsedStatus ?? undefined;
  const invalidStatus = parsedStatus === null;
  const newArticle =
    section.length === 2 && section[0] === "posts" && section[1] === "new";
  const editId =
    section.length === 3 &&
    section[0] === "posts" &&
    section[2] === "edit"
      ? section[1]
      : undefined;
  const taxonomyKind: "categories" | "tags" | undefined =
    section.length === 1 && section[0] === "categories"
      ? "categories"
      : section.length === 1 && section[0] === "tags"
        ? "tags"
        : undefined;
  const authorForm =
    section.length === 2 && section[0] === "authors" && section[1] === "new";
  const sectionName = section.length === 1 ? section[0] : undefined;
  const isHome = section.length === 0 || sectionName === "workspace";

  // The page query belongs to one section at a time: the posts list reads
  // it on the posts/home/workspace URLs, the comments lists only on
  // their own URLs, so paginating one section never pushes another out
  // of range.
  const postsPage = isHome || sectionName === "posts" ? page : 1;
  const commentsPage = sectionName === "comments" ? page : 1;
  const usersPage = sectionName === "users" ? page : 1;
  const usersRole: AdminUserRole | undefined =
    query.role === "ADMIN" || query.role === "AUTHOR" || query.role === "USER"
      ? query.role
      : undefined;
  const myCommentsPage = sectionName === "my-comments" ? page : 1;

  const signOut = <AccountEntry account={account} showIdentity={false} />;
  const identity = toDashboardIdentity(account.user);
  const currentPath = dashboardDestination(section);
  const shell = ({
    title,
    description,
    actions,
    children,
  }: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
  }) => (
    <DashboardShell
      title={title}
      description={description}
      actions={actions}
      identity={identity}
      currentPath={currentPath}
      utilityActions={signOut}
    >
      {children}
    </DashboardShell>
  );
  const newArticleAction = (
    <Link href="/dashboard/posts/new" prefetch={true} className={newArticleClassName}>
      <Plus aria-hidden="true" className="size-4.5" strokeWidth={2} />
      {articleFormMessages.productionCreate}
    </Link>
  );
  const postsList = (admin: boolean) => (
    <Suspense
      key={`${postsPage}-${status ?? "all"}`}
      fallback={<ProductionPostsLoading admin={admin} />}
    >
      <ProductionPosts
        account={account}
        page={postsPage}
        status={status}
        invalidStatus={invalidStatus}
      />
    </Suspense>
  );

  if (newArticle || editId) {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense key={editId ?? "new"} fallback={<ArticleFormLoading />}>
          <ProductionArticleEditor account={account} articleId={editId} />
        </Suspense>
      ),
    });
  }

  if (authorForm) {
    return shell({
      title: meta.title,
      description: meta.description,
      children: <ProductionAuthorForm csrfToken={account.csrfToken} />,
    });
  }

  if (taxonomyKind) {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense key={taxonomyKind} fallback={<ProductionTaxonomyLoading />}>
          <ProductionTaxonomy kind={taxonomyKind} account={account} heading={false} />
        </Suspense>
      ),
    });
  }

  if (sectionName === "avatar") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense fallback={<ProductionAvatarLoading />}>
          <ProductionAvatar account={account} heading={false} />
        </Suspense>
      ),
    });
  }

  if (sectionName === "posts") {
    return shell({
      title: role === "ADMIN" ? copy.nav.adminPosts : copy.nav.authorPosts,
      description:
        role === "ADMIN"
          ? adminPostsMessages.description
          : authorPostsMessages.description,
      actions: newArticleAction,
      children: postsList(role === "ADMIN"),
    });
  }

  if (sectionName === "comments") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense key={commentsPage} fallback={<ProductionAdminCommentsLoading />}>
          <ProductionAdminComments account={account} page={commentsPage} heading={false} />
        </Suspense>
      ),
    });
  }

  if (sectionName === "authors") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense fallback={<ProductionAuthorsLoading />}>
          <ProductionAuthors account={account} heading={false} />
        </Suspense>
      ),
    });
  }

  if (sectionName === "users") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense
          key={`${usersPage}-${usersRole ?? "all"}`}
          fallback={<ProductionAdminUsersLoading />}
        >
          <ProductionAdminUsers
            account={account}
            page={usersPage}
            role={usersRole}
          />
        </Suspense>
      ),
    });
  }

  if (sectionName === "bookmarks") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense fallback={<ProductionSavedArticlesLoading />}>
          <ProductionSavedArticlesPage account={account} heading={false} />
        </Suspense>
      ),
    });
  }

  if (sectionName === "my-comments") {
    return shell({
      title: meta.title,
      description: meta.description,
      children: (
        <Suspense key={myCommentsPage} fallback={<ProductionMyCommentsLoading />}>
          <ProductionMyComments account={account} page={myCommentsPage} heading={false} />
        </Suspense>
      ),
    });
  }

  const statsBlock = (
    <Suspense
      fallback={
        <div className="db-stats grid grid-cols-2 gap-4 lg:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-lg motion-reduce:animate-none" />
          ))}
        </div>
      }
    >
      <DashboardStatsBlock account={account} />
    </Suspense>
  );

  if (role === "ADMIN") {
    return shell({
      title: copy.nav.overview,
      description: copy.adminHomeDescription,
      actions: newArticleAction,
      children: (
        <>
          {statsBlock}
          <section aria-labelledby="dashboard-taxonomy-title" className="space-y-4">
            <h2 id="dashboard-taxonomy-title" className="text-lg leading-tight font-extrabold">
              {taxonomyMessages.title}
            </h2>
            <p className="text-sm text-muted-foreground">{taxonomyMessages.description}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Link href="/dashboard/categories" prefetch={true} className="db-row font-bold">
                <span className="flex min-h-6 items-center justify-between gap-3">
                  {articleFormMessages.manageCategories}
                  <ArrowLeft aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={2} />
                </span>
              </Link>
              <Link href="/dashboard/tags" prefetch={true} className="db-row font-bold">
                <span className="flex min-h-6 items-center justify-between gap-3">
                  {articleFormMessages.manageTags}
                  <ArrowLeft aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={2} />
                </span>
              </Link>
            </div>
          </section>
          <section aria-labelledby="dashboard-posts-title" className="space-y-6">
            <h2
              id="dashboard-posts-title"
              className="text-lg leading-tight font-extrabold"
            >
              {adminPostsMessages.title}
            </h2>
            {postsList(true)}
          </section>
          <Suspense key={commentsPage} fallback={<ProductionAdminCommentsLoading />}>
            <ProductionAdminComments account={account} page={commentsPage} />
          </Suspense>
          <Suspense fallback={<ProductionAuthorsLoading />}>
            <ProductionAuthors account={account} />
          </Suspense>
        </>
      ),
    });
  }

  if (role === "AUTHOR") {
    return shell({
      title: copy.nav.overview,
      description: copy.workspaces.AUTHOR.description,
      actions: newArticleAction,
      children: (
        <>
          {statsBlock}
          {postsList(false)}
        </>
      ),
    });
  }

  return shell({
    title: copy.userHomeTitle,
    description: copy.userHomeDescription,
    children: (
      <>
        <UserProfileCard user={account.user} />
        <Suspense key={myCommentsPage} fallback={<ProductionMyCommentsLoading />}>
          <ProductionMyComments account={account} page={myCommentsPage} />
        </Suspense>
        <Suspense fallback={<ProductionSavedArticlesLoading />}>
          <ProductionSavedArticlesPage account={account} />
        </Suspense>
      </>
    ),
  });
}
