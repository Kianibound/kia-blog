import { displayName } from "@/lib/display-name";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductionAuthorCreateDialog } from "@/components/dashboard/production-author-form";
import { ProductionAuthorList } from "@/components/dashboard/production-author-list";
import { authorsMessages as copy } from "@/i18n/messages/authors.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminAuthors, loadAdminUsers } from "@/lib/dashboard/authors";
import { fa } from "@/lib/utils";

const linkClassName =
  "inline-flex min-h-11 items-center rounded-control underline px-4 focus-visible:outline-2 focus-visible:outline-ring";

export function ProductionAuthorsLoading() {
  return (
    <div className="space-y-8">
      <section className="min-h-64 space-y-4" aria-busy="true">
        <h2 className="text-lg leading-tight font-extrabold">{copy.listTitle}</h2>
        <p role="status">{copy.loading}</p>
        {Array.from({ length: 3 }, (_, index) => (
          <Card key={index} className="db-row space-y-3 p-4 sm:p-5">
            <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
            <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />
          </Card>
        ))}
      </section>
      <section className="min-h-64 space-y-4" aria-busy="true">
        <h2 className="text-lg leading-tight font-extrabold">{copy.usersTitle}</h2>
        <Card className="db-row space-y-3 p-4 sm:p-5">
          <Skeleton className="h-6 w-1/3 motion-reduce:animate-none" />
          <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />
        </Card>
      </section>
    </div>
  );
}

export async function ProductionAuthors({
  account,
  heading = true,
}: {
  account: PublicAccount;
  /** False on its own tab (shell heading already shows title/description);
   *  true when embedded on the admin home. */
  heading?: boolean;
}) {
  if (account.user.role !== "ADMIN")
    return (
      <Card role="alert" className="nb-sticky min-h-64 border-0 p-5">
        <p>{copy.denied}</p>
      </Card>
    );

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
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.denied}</p>
      </Card>
    );
  if (result.status === "unavailable")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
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
    <div className="space-y-8">
      <section id="authors" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {heading ? (
            <div className="space-y-2">
              <h2 className="text-lg leading-tight font-extrabold">
                {copy.listTitle}
              </h2>
              <p className="text-muted-foreground">{copy.listDescription}</p>
            </div>
          ) : (
            <span />
          )}
          <ProductionAuthorCreateDialog csrfToken={account.csrfToken} />
        </div>
        <ProductionAuthorList
          key={result.authors.map((author) => `${author.id}:${author.disabledAt ?? ""}`).join("|")}
          initialAuthors={result.authors}
          csrfToken={account.csrfToken}
        />
      </section>
      <section id="users" className="space-y-4">
        <h2 className="text-lg leading-tight font-extrabold">
          {copy.usersTitle}
        </h2>
        {users === null ? (
          <p className="nb-sticky rounded-surface p-4 shadow-sm">{copy.listError}</p>
        ) : users.length ? (
          <ul className="space-y-3">
            {users.map((user) => {
              const shownName = displayName(user.name, user.email, user.username);
              return (
                <li
                  key={user.id}
                  className="db-row flex flex-wrap items-center justify-between gap-4 p-4 wrap-anywhere sm:p-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="nb-sticky flex size-11 shrink-0 items-center justify-center rounded-full text-base font-extrabold shadow-sm"
                    >
                      {fa(shownName.slice(0, 1))}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold">{fa(shownName)}</p>
                      <p className="text-sm text-muted-foreground">
                        <bdi dir="ltr">{user.email}</bdi>
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      user.role === "ADMIN"
                        ? "admin"
                        : user.role === "AUTHOR"
                          ? "ok"
                          : "category"
                    }
                    className={user.role === "USER" ? "nb-sticky shadow-sm" : undefined}
                  >
                    {user.role === "ADMIN"
                      ? copy.usersRoleAdmin
                      : user.role === "AUTHOR"
                        ? copy.usersRoleAuthor
                        : copy.usersRoleUser}
                  </Badge>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="nb-sticky rounded-surface p-4 shadow-sm">{copy.usersEmpty}</p>
        )}
      </section>
    </div>
  );
}
