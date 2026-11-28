import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductionAuthorList } from "@/components/dashboard/production-author-list";
import { authorsMessages as copy } from "@/i18n/messages/authors.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminAuthors, loadAdminUsers } from "@/lib/dashboard/authors";
import { fa } from "@/lib/utils";

const linkClassName =
  "inline-flex min-h-12 items-center rounded-control underline px-4 focus-visible:outline-2 focus-visible:outline-ring";

export function ProductionAuthorsLoading() {
  return (
    <div className="space-y-6">
      <Card className="min-h-64 space-y-6 p-6 sm:p-8" aria-busy="true">
        <h2 className="text-lg leading-tight font-extrabold">{copy.listTitle}</h2>
        <Skeleton className="h-12 w-40 motion-reduce:animate-none" />
        <p role="status">{copy.loading}</p>
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </Card>
      <Card className="min-h-64 space-y-6 p-6 sm:p-8" aria-busy="true">
        <h2 className="text-lg leading-tight font-extrabold">{copy.usersTitle}</h2>
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </Card>
    </div>
  );
}

export async function ProductionAuthors({
  account,
}: {
  account: PublicAccount;
}) {
  if (account.user.role !== "ADMIN") return <Card role="alert"><p>{copy.denied}</p></Card>;

  const [result, usersResult] = await Promise.all([
    loadAdminAuthors(account),
    loadAdminUsers(account),
  ]);
  if (result.status === "unauthenticated" || usersResult.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent("/dashboard/authors")}`,
    );
  if (result.status === "forbidden" || usersResult.status === "forbidden")
    return (
      <Card role="alert" className="min-h-64 space-y-4 p-6">
        <p>{copy.denied}</p>
      </Card>
    );
  if (result.status === "unavailable")
    return (
      <Card role="alert" className="min-h-64 space-y-4 p-6">
        <h2 className="text-lg leading-tight font-extrabold">
          {copy.listTitle}
        </h2>
        <p>{copy.listError}</p>
        <Link href="/dashboard/authors" className={linkClassName}>
          {copy.retry}
        </Link>
      </Card>
    );

  const users =
    usersResult.status === "success" ? usersResult.users : null;

  return (
    <div className="space-y-6">
      <Card id="authors" className="min-h-64 space-y-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg leading-tight font-extrabold">
            {copy.listTitle}
          </h2>
          <Link
            href="/dashboard/authors/new"
            className="inline-flex min-h-10.5 items-center justify-center rounded-control bg-brand px-6 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {copy.addAuthor}
          </Link>
        </div>
        <p>{copy.listDescription}</p>
        <ProductionAuthorList
          initialAuthors={result.authors}
          csrfToken={account.csrfToken}
        />
      </Card>
      <Card id="users" className="min-h-64 space-y-6 p-6 sm:p-8">
        <h2 className="text-lg leading-tight font-extrabold">
          {copy.usersTitle}
        </h2>
        {users === null ? (
          <p>{copy.listError}</p>
        ) : users.length ? (
          <ul className="space-y-4">
            {users.map((user) => (
              <li
                key={user.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-surface border border-border bg-card p-3.5 px-4.5 wrap-anywhere"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-bold">
                    {fa(user.name?.trim() || user.username)}
                  </p>
                  <p>
                    <bdi>{user.email}</bdi>
                  </p>
                </div>
                <Badge
                  variant={
                    user.role === "ADMIN"
                      ? "admin"
                      : user.role === "AUTHOR"
                        ? "ok"
                        : "category"
                  }
                >
                  {user.role === "ADMIN"
                    ? copy.usersRoleAdmin
                    : user.role === "AUTHOR"
                      ? copy.usersRoleAuthor
                      : copy.usersRoleUser}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p>{copy.usersEmpty}</p>
        )}
      </Card>
    </div>
  );
}
