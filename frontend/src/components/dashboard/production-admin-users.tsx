import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CommentOutOfRange,
  CommentPagination,
} from "@/components/comments/comment-pagination";
import { ProductionAdminUserList } from "@/components/dashboard/production-admin-user-list";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usersMessages as copy } from "@/i18n/messages/users.fa";
import type { AdminUserRole } from "@/lib/admin-authors-contract";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminUsers } from "@/lib/dashboard/users";

const controlClass =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

const BASE = "/dashboard/users";

const FILTERS: { role?: AdminUserRole; label: string }[] = [
  { label: copy.filters.all },
  { role: "ADMIN", label: copy.filters.ADMIN },
  { role: "AUTHOR", label: copy.filters.AUTHOR },
  { role: "USER", label: copy.filters.USER },
];

function usersHref(page: number, role?: AdminUserRole) {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${BASE}?${query}` : BASE;
}

export function ProductionAdminUsersLoading() {
  return (
    <section className="min-h-64 space-y-4" aria-busy="true">
      <p role="status">{copy.loading}</p>
      {Array.from({ length: 4 }, (_, index) => (
        <Card key={index} className="db-row space-y-3 p-4 sm:p-5">
          <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
          <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />
        </Card>
      ))}
    </section>
  );
}

export async function ProductionAdminUsers({
  account,
  page,
  role,
}: {
  account: PublicAccount;
  page: number;
  role?: AdminUserRole;
}) {
  if (account.user.role !== "ADMIN")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.denied}</p>
      </Card>
    );

  const result = await loadAdminUsers(account, page, role);
  if (result.status === "unauthenticated")
    redirect(`/session/clear?next=${encodeURIComponent(usersHref(page, role))}`);
  if (result.status === "forbidden")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.denied}</p>
      </Card>
    );

  const filters = (
    <nav aria-label={copy.filterLabel} className="flex flex-wrap gap-2">
      {FILTERS.map((filter) => (
        <Link
          key={filter.role ?? "all"}
          href={usersHref(1, filter.role)}
          prefetch={true}
          aria-current={role === filter.role ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${
            role === filter.role
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-card hover:bg-secondary"
          }`}
        >
          {filter.label}
        </Link>
      ))}
    </nav>
  );

  if (result.status === "unavailable")
    return (
      <section className="space-y-6" aria-label={copy.title}>
        {filters}
        <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
          <p>{copy.listError}</p>
          <Link href={usersHref(page, role)} className={controlClass}>
            {copy.retry}
          </Link>
        </Card>
      </section>
    );

  const { data, meta } = result.page;
  if (meta.total > 0 && data.length === 0)
    return (
      <section className="space-y-6" aria-label={copy.title}>
        {filters}
        <CommentOutOfRange href={usersHref(1, role)} />
      </section>
    );

  return (
    <section className="space-y-6" aria-label={copy.title}>
      {filters}
      <ProductionAdminUserList
        key={`${page}:${role ?? "all"}:${data
          .map((user) => `${user.id}:${user.disabledAt ?? ""}`)
          .join("|")}`}
        initialUsers={data}
        currentUserId={account.user.id}
        csrfToken={account.csrfToken}
      />
      {meta.totalPages > 1 && (
        <CommentPagination
          meta={meta}
          label={copy.paginationLabel}
          pageHref={(target) => usersHref(target, role)}
        />
      )}
    </section>
  );
}
