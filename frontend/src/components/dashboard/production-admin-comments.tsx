import Link from "next/link";
import { redirect } from "next/navigation";
import { CommentOutOfRange, CommentPagination } from "@/components/comments/comment-pagination";
import { ProductionAdminCommentList } from "@/components/dashboard/production-admin-comment-list";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminComments } from "@/lib/dashboard/comments";

const controlClass =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

const BASE = "/dashboard/comments";

function pageHref(page: number) {
  return page === 1 ? BASE : `${BASE}?page=${page}`;
}

export function ProductionAdminCommentsLoading() {
  return (
    <section className="min-h-64 space-y-4" aria-busy="true">
      <p role="status">{copy.admin.title}…</p>
      {Array.from({ length: 4 }, (_, index) => (
        <Card key={index} className="db-row space-y-3 p-4 sm:p-5">
          <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
          <Skeleton className="h-16 w-full motion-reduce:animate-none" />
        </Card>
      ))}
    </section>
  );
}

export async function ProductionAdminComments({
  account,
  page,
  heading = true,
}: {
  account: PublicAccount;
  page: number;
  /** False on its own tab (shell heading already shows title/description);
   *  true when embedded on the admin home. */
  heading?: boolean;
}) {
  if (account.user.role !== "ADMIN")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.admin.denied}</p>
      </Card>
    );

  const result = await loadAdminComments(page);
  if (result.status === "unauthenticated")
    redirect(`/session/clear?next=${encodeURIComponent(pageHref(page))}`);
  if (result.status === "forbidden")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.admin.denied}</p>
      </Card>
    );
  if (result.status === "unavailable")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.admin.unavailable}</p>
        <Link href={pageHref(page)} className={controlClass}>
          {copy.retry}
        </Link>
      </Card>
    );

  const { data, meta } = result.page;
  if (meta.total === 0)
    return (
      <Card className="nb-sticky min-h-64 border-0 p-5">
        <p role="status">{copy.admin.empty}</p>
      </Card>
    );
  if (data.length === 0) return <CommentOutOfRange href={BASE} />;

  return (
    <section className="space-y-6" aria-label={copy.admin.title}>
      {heading && (
        <div className="space-y-2">
          <h2 className="text-lg leading-tight font-extrabold">{copy.admin.title}</h2>
          <p className="text-muted-foreground">{copy.admin.description}</p>
        </div>
      )}
      <ProductionAdminCommentList
        key={`${page}:${data.map((item) => `${item.id}:${item.version}:${item.status}`).join("|")}`}
        comments={data}
        csrfToken={account.csrfToken}
      />
      <CommentPagination meta={meta} label={copy.admin.paginationLabel} pageHref={pageHref} />
    </section>
  );
}
