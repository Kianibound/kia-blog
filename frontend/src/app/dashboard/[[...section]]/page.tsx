import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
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
import { lookupPublicAccount } from "@/lib/auth/current-user";
import { loadAdminComments } from "@/lib/dashboard/comments";
import { loadInventory } from "@/lib/dashboard/inventory";
import {
  canAccessDashboard,
  dashboardDestinations,
  dashboardDestination,
  dashboardSectionMeta,
  toDashboardIdentity,
} from "@/lib/dashboard/access";
import { inventoryPage, inventoryStatus } from "@/lib/own-posts-contract";

export const metadata = { title: copy.title };
// Identity and role are request-scoped; never cache protected dashboard HTML.
export const dynamic = "force-dynamic";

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
  const lookup = await lookupPublicAccount();  if (lookup.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent(dashboardDestination(section))}`,
    );
  if (lookup.status === "unavailable")
    return (
      <DashboardShell
        identity={null}
        destinations={[]}
        title={copy.title}
        description={copy.unavailable}
      >
        <DashboardUnavailable retryHref={dashboardDestination(section)} />
      </DashboardShell>
    );

  const account = lookup.account;
  if (!canAccessDashboard(account.user.role, section)) notFound();
  const meta = dashboardSectionMeta(account.user.role, section);
  if (!meta) notFound();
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
  const isHome = section.length === 0;
  const isPostsSection = section.length === 1 && section[0] === "posts";
  const isUserHome = isHome && account.user.role === "USER";
  const shellTitle = isUserHome
    ? copy.userHomeTitle
    : isPostsSection
      ? account.user.role === "ADMIN"
        ? adminPostsMessages.title
        : authorPostsMessages.title
      : meta.title;
  const shellDescription = isUserHome
    ? copy.userHomeDescription
    : isPostsSection
      ? account.user.role === "ADMIN"
        ? adminPostsMessages.description
        : authorPostsMessages.description
      : meta.description;

  // Dashboard-home stats (AUTHOR/ADMIN only; USER home has no stats in the
  // mockup). Counts are inventory meta.total values; unfiltered totals also
  // include DEPRECATED posts. A pending-comments count is not available
  // (GET /admin/comments has no status filter), so the admin third card is
  // the total comment count.
  let homeStats: DashboardStat[] | null = null;
  let homeStatsUnavailable = false;
  if (isHome && !isUserHome) {
    if (account.user.role === "AUTHOR") {
      const [all, published, draft] = await Promise.all([
        loadInventory({ role: "AUTHOR", page: 1, authorId: account.user.id }),
        loadInventory({ role: "AUTHOR", page: 1, status: "PUBLISHED", authorId: account.user.id }),
        loadInventory({ role: "AUTHOR", page: 1, status: "DRAFT", authorId: account.user.id }),
      ]);
      const stats: DashboardStat[] = [];
      if (published.status === "success")
        stats.push({ label: copy.stats.authorPublished, value: published.posts.meta.total });
      if (draft.status === "success")
        stats.push({ label: copy.stats.authorDraft, value: draft.posts.meta.total });
      if (all.status === "success")
        stats.push({ label: copy.stats.authorAll, value: all.posts.meta.total });
      homeStats = stats.length > 0 ? stats : null;
      homeStatsUnavailable = stats.length === 0;
    } else if (account.user.role === "ADMIN") {
      const [all, published, comments] = await Promise.all([
        loadInventory({ role: "ADMIN", page: 1, authorId: account.user.id }),
        loadInventory({ role: "ADMIN", page: 1, status: "PUBLISHED", authorId: account.user.id }),
        loadAdminComments(1),
      ]);
      const stats: DashboardStat[] = [];
      if (all.status === "success")
        stats.push({ label: copy.stats.adminAll, value: all.posts.meta.total });
      if (published.status === "success")
        stats.push({ label: copy.stats.adminPublished, value: published.posts.meta.total });
      if (comments.status === "success")
        stats.push({ label: copy.stats.adminComments, value: comments.page.meta.total });
      homeStats = stats.length > 0 ? stats : null;
      homeStatsUnavailable = stats.length === 0;
    }
  }

  return (
    <DashboardShell
      identity={toDashboardIdentity(account.user)}
      destinations={dashboardDestinations(account.user.role)}
      sidebarActions={<AccountEntry account={account} showIdentity={false} />}
      title={shellTitle}
      description={shellDescription}
      actions={
        isPostsSection ? (
          <Link
            href="/dashboard/posts/new"
            className="inline-flex min-h-10.5 items-center rounded-control bg-brand px-6 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {articleFormMessages.productionCreate}
          </Link>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-10.5 items-center rounded-control bg-brand px-6 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {copy.browse}
          </Link>
        )
      }
    >
      {newArticle || editId ? (
        <Suspense
          key={editId ?? "new"}
          fallback={<ArticleFormLoading />}
        >
          <ProductionArticleEditor account={account} articleId={editId} />
        </Suspense>
      ) : section.length === 1 && section[0] === "posts" ? (
        <Suspense
          key={`${page}-${status ?? "all"}`}
          fallback={
            <ProductionPostsLoading
              admin={account.user.role === "ADMIN"}
            />
          }
        >
          <ProductionPosts
            account={account}
            page={page}
            status={status}
            invalidStatus={invalidStatus}
          />
        </Suspense>
      ) : section.length === 1 && section[0] === "avatar" ? (
        <Suspense fallback={<ProductionAvatarLoading />}>
          <ProductionAvatar account={account} />
        </Suspense>
      ) : section.length === 1 && section[0] === "bookmarks" ? (
        <Suspense fallback={<ProductionSavedArticlesLoading />}>
          <ProductionSavedArticlesPage account={account} />
        </Suspense>
      ) : section.length === 1 && section[0] === "my-comments" ? (
        <Suspense key={page} fallback={<ProductionMyCommentsLoading />}>
          <ProductionMyComments account={account} page={page} />
        </Suspense>
      ) : section.length === 1 && section[0] === "comments" ? (
        <Suspense key={page} fallback={<ProductionAdminCommentsLoading />}>
          <ProductionAdminComments account={account} page={page} />
        </Suspense>
      ) : taxonomyKind ? (
        <Suspense
          key={taxonomyKind}
          fallback={<ProductionTaxonomyLoading />}
        >
          <ProductionTaxonomy kind={taxonomyKind} account={account} />
        </Suspense>
      ) : section.length === 1 && section[0] === "authors" ? (
        <Suspense fallback={<ProductionAuthorsLoading />}>
          <ProductionAuthors account={account} />
        </Suspense>
      ) : section.length === 2 &&
        section[0] === "authors" &&
        section[1] === "new" ? (
        <ProductionAuthorForm csrfToken={account.csrfToken} />
      ) : section.length === 0 && account.user.role === "USER" ? (
        <>
          <UserProfileCard user={account.user} />
          <Suspense fallback={<ProductionSavedArticlesLoading />}>
            <ProductionSavedArticlesPage account={account} />
          </Suspense>
          <Suspense key={page} fallback={<ProductionMyCommentsLoading />}>
            <ProductionMyComments account={account} page={1} />
          </Suspense>
        </>
      ) : section.length === 0 ? (
        homeStats ? (
          <DashboardStats stats={homeStats} />
        ) : (
          <Card className="min-h-64 space-y-4 p-6 sm:p-8">
            <h2 className="text-lg leading-tight font-extrabold">{meta.title}</h2>
            <p className="text-muted-foreground">{meta.description}</p>
            {homeStatsUnavailable && <p>{copy.stats.unavailable}</p>}
          </Card>
        )
      ) : (
        <Card className="min-h-64 space-y-4 p-6 sm:p-8">
          <h2 className="text-lg leading-tight font-extrabold">{meta.title}</h2>
          <p className="text-muted-foreground">{meta.description}</p>
          <p>{copy.placeholder}</p>
        </Card>
      )}
    </DashboardShell>
  );
}
