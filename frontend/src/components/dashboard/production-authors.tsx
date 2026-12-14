import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductionAuthorCreateDialog } from "@/components/dashboard/production-author-form";
import { ProductionAuthorList } from "@/components/dashboard/production-author-list";
import { authorsMessages as copy } from "@/i18n/messages/authors.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminAuthors } from "@/lib/dashboard/authors";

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

  const result = await loadAdminAuthors(account);
  if (result.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent("/dashboard/authors")}`,
    );
  if (result.status === "forbidden")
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
    </div>
  );
}
