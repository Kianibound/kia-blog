import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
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
import { Card } from "@/components/ui/card";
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
import { lookupPublicAccount } from "@/lib/auth/current-user";
import { loadAdminComments } from "@/lib/dashboard/comments";
import { loadInventory } from "@/lib/dashboard/inventory";
import {
  canAccessDashboard,
  dashboardDestination,
  dashboardSectionMeta,
} from "@/lib/dashboard/access";
import { inventoryPage, inventoryStatus } from "@/lib/own-posts-contract";

export const metadata = { title: copy.title };
// Identity and role are request-scoped; never cache protected dashboard HTML.
export const dynamic = "force-dynamic";

const newArticleClassName =
  "inline-flex min-h-10.5 items-center gap-2 rounded-control bg-brand px-6 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

/**
 * Single-page dashboards (one page per role, no sidebar): every section a
 * role may open renders that role's whole dashboard. A section the role may
 * not open — or an unknown section — redirects to /dashboard instead of an
 * error page. The editor, author form, taxonomy and avatar screens have no
 * mockup equivalent, so they keep their own screens.
 */
const singlePageSections = new Set([
  "workspace",
  "posts",
  "comments",
  "authors",
  "my-comments",
  "bookmarks",
]);

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{
    page?: string | string[];
    status?: string | string[];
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
      <DashboardShell title={copy.title} description={copy.unavailable}>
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
  const taxonomyKind =
    section.length === 1 &&
    (section[0] === "categories" || section[0] === "tags")
      ? section[0]
      : undefined;
  const authorForm =
    section.length === 2 && section[0] === "authors" && section[1] === "new";
  const isAvatar = section.length === 1 && section[0] === "avatar";
  const isHome = section.length === 0;
  const isSinglePage =
    isHome || (section.length === 1 && singlePageSections.has(section[0]));

  // The page query belongs to one section at a time: the posts list reads it
  // on the posts/home/workspace URLs, the comments lists only on their own
  // URLs, so paginating one section never pushes another out of range.
  const postsPage =
    isHome || section[0] === "posts" || section[0] === "workspace" ? page : 1;
  const commentsPage = section[0] === "comments" ? page : 1;
  const myCommentsPage = section[0] === "my-comments" ? page : 1;

  const signOut = <AccountEntry account={account} showIdentity={false} />;
  const newArticleAction = (
    <Link href="/dashboard/posts/new" className={newArticleClassName}>
      <Plus aria-hidden="true" className="size-4" strokeWidth={2} />
      {articleFormMessages.productionCreate}
    </Link>
  );

  if (newArticle || editId) {
    return (
      <DashboardShell
        title={meta.title}
        description={meta.description}
        utilityActions={signOut}
      >
        <Suspense key={editId ?? "new"} fallback={<ArticleFormLoading />}>
          <ProductionArticleEditor account={account} articleId={editId} />
        </Suspense>
      </DashboardShell>
    );
  }

  if (authorForm) {
    return (
      <DashboardShell
        title={meta.title}
        description={meta.description}
        utilityActions={signOut}
      >
        <ProductionAuthorForm csrfToken={account.csrfToken} />
      </DashboardShell>
    );
  }

  if (taxonomyKind) {
    return (
      <DashboardShell
        title={meta.title}
        description={meta.description}
        utilityActions={signOut}
      >
        <Suspense key={taxonomyKind} fallback={<ProductionTaxonomyLoading />}>
          <ProductionTaxonomy kind={taxonomyKind} account={account} />
        </Suspense>
      </DashboardShell>
    );
  }

  if (isAvatar) {
    return (
      <DashboardShell
        title={meta.title}
        description={meta.description}
        utilityActions={signOut}
      >
        <Suspense fallback={<ProductionAvatarLoading />}>
          <ProductionAvatar account={account} />
        </Suspense>
      </DashboardShell>
    );
  }

  // Single-page stats (AUTHOR/ADMIN only; the USER dashboard has no stats
  // in the mockup). Counts are inventory meta.total values; unfiltered
  // totals also include DEPRECATED posts. A pending-comments count is not
  // available (GET /admin/comments has no status filter), so the admin
  // third card is the total comment count.
  let stats: DashboardStat[] | null = null;
  if (isSinglePage && role === "AUTHOR") {
    const [all, published, draft] = await Promise.all([
      loadInventory({ role: "AUTHOR", page: 1, authorId: account.user.id }),
      loadInventory({ role: "AUTHOR", page: 1, status: "PUBLISHED", authorId: account.user.id }),
      loadInventory({ role: "AUTHOR", page: 1, status: "DRAFT", authorId: account.user.id }),
    ]);
    const list: DashboardStat[] = [];
    if (published.status === "success")
      list.push({ label: copy.stats.authorPublished, value: published.posts.meta.total });
    if (draft.status === "success")
      list.push({ label: copy.stats.authorDraft, value: draft.posts.meta.total });
    if (all.status === "success")
      list.push({ label: copy.stats.authorAll, value: all.posts.meta.total });
    stats = list.length > 0 ? list : null;
  } else if (isSinglePage && role === "ADMIN") {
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

  if (role === "ADMIN") {
    return (
      <DashboardShell
        title={copy.adminHomeTitle}
        description={copy.adminHomeDescription}
        actions={newArticleAction}
        utilityActions={signOut}
      >
        {stats ? (
          <DashboardStats stats={stats} />
        ) : (
          <Card className="min-h-64 space-y-4 p-6 sm:p-8">
            <p>{copy.stats.unavailable}</p>
          </Card>
        )}
        <section aria-labelledby="dashboard-taxonomy-title" className="space-y-4">
          <h2 id="dashboard-taxonomy-title" className="text-lg leading-tight font-extrabold">
            {taxonomyMessages.title}
          </h2>
          <p className="text-sm text-muted-foreground">{taxonomyMessages.description}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/dashboard/categories" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-5 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              {articleFormMessages.manageCategories}
            </Link>
            <Link href="/dashboard/tags" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-5 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              {articleFormMessages.manageTags}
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
          <Suspense
            key={`${postsPage}-${status ?? "all"}`}
            fallback={<ProductionPostsLoading admin />}
          >
            <ProductionPosts
              account={account}
              page={postsPage}
              status={status}
              invalidStatus={invalidStatus}
            />
          </Suspense>
        </section>
        <Suspense key={commentsPage} fallback={<ProductionAdminCommentsLoading />}>
          <ProductionAdminComments account={account} page={commentsPage} />
        </Suspense>
        <Suspense fallback={<ProductionAuthorsLoading />}>
          <ProductionAuthors account={account} />
        </Suspense>
      </DashboardShell>
    );
  }

  if (role === "AUTHOR") {
    return (
      <DashboardShell
        title={authorPostsMessages.title}
        description={authorPostsMessages.description}
        actions={newArticleAction}
        utilityActions={signOut}
      >
        {stats ? (
          <DashboardStats stats={stats} />
        ) : (
          <Card className="min-h-64 space-y-4 p-6 sm:p-8">
            <p>{copy.stats.unavailable}</p>
          </Card>
        )}
        <Suspense
          key={`${postsPage}-${status ?? "all"}`}
          fallback={<ProductionPostsLoading />}
        >
          <ProductionPosts
            account={account}
            page={postsPage}
            status={status}
            invalidStatus={invalidStatus}
          />
        </Suspense>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={copy.userHomeTitle}
      description={copy.userHomeDescription}
      utilityActions={signOut}
    >
      <UserProfileCard user={account.user} />
      <Suspense key={myCommentsPage} fallback={<ProductionMyCommentsLoading />}>
        <ProductionMyComments account={account} page={myCommentsPage} />
      </Suspense>
      <Suspense fallback={<ProductionSavedArticlesLoading />}>
        <ProductionSavedArticlesPage account={account} />
      </Suspense>
    </DashboardShell>
  );
}
