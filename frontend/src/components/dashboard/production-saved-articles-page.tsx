import { redirect } from "next/navigation";
import { ProductionSavedArticles } from "@/components/dashboard/production-saved-articles";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { bookmarksMessages as copy } from "@/i18n/messages/bookmarks.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadSavedBookmarks } from "@/lib/dashboard/bookmarks";

export function ProductionSavedArticlesLoading() {
  return (
    <section className="min-h-64 space-y-4" aria-busy="true">
      <p role="status">{copy.loading}</p>
      {Array.from({ length: 4 }, (_, index) => (
        <Card key={index} className="db-row space-y-3 p-4 sm:p-5">
          <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-16 w-full motion-reduce:animate-none" />
        </Card>
      ))}
    </section>
  );
}

export async function ProductionSavedArticlesPage({
  account,
  heading = true,
}: {
  account: PublicAccount;
  /** False on the bookmarks tab, where the shell heading already shows
   *  the same title/description; true when embedded on the user home. */
  heading?: boolean;
}) {
  // All roles: bookmarks are user-scoped on the backend.
  const result = await loadSavedBookmarks();
  if (result.status === "unauthenticated")
    redirect(
      `/session/clear?next=${encodeURIComponent("/dashboard/bookmarks")}`,
    );
  if (result.status === "unavailable")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <p>{copy.unavailable}</p>
        <form action="/dashboard/bookmarks" method="get">
          <Button size="md" type="submit" className="motion-reduce:transition-none">
            {copy.retry}
          </Button>
        </form>
      </Card>
    );

  return (
    <div className="space-y-6">
      {heading && (
        <div className="space-y-2">
          <h2 className="text-lg leading-tight font-extrabold">{copy.title}</h2>
          <p className="text-muted-foreground">{copy.description}</p>
        </div>
      )}
      <ProductionSavedArticles
        key={result.bookmarks.map((bookmark) => bookmark.id).join("|")}
        initialBookmarks={result.bookmarks}
        csrfToken={account.csrfToken}
      />
    </div>
  );
}
