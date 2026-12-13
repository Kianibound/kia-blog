import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductionTaxonomyManager } from "@/components/dashboard/production-taxonomy-manager";
import { taxonomyMessages as copy } from "@/i18n/messages/taxonomy.fa";
import type { PublicAccount } from "@/lib/auth/current-user";
import { loadAdminTaxonomy, type AdminTaxonomyResult } from "@/lib/dashboard/taxonomy";
import type { TaxonomyKind } from "@/lib/taxonomy-contract";

const tabs: { kind: TaxonomyKind; label: string }[] = [
  { kind: "categories", label: copy.categories },
  { kind: "tags", label: copy.tags },
];

function tabClassName(active: boolean) {
  return active
    ? "inline-flex min-h-11 items-center rounded-control bg-brand px-4 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    : "inline-flex min-h-11 items-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";
}

export function ProductionTaxonomyLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p role="status">{copy.loading}</p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {tabs.map((tab) => (
          <Card key={tab.kind} className="db-row min-h-64 space-y-4 p-4 sm:p-5">
            <Skeleton className="h-6 w-32 motion-reduce:animate-none" />
            <Skeleton className="h-11 w-full motion-reduce:animate-none" />
            <Skeleton className="h-11 w-full motion-reduce:animate-none" />
          </Card>
        ))}
      </div>
    </div>
  );
}

function TaxonomyColumn({
  kind,
  result,
  csrfToken,
}: {
  kind: TaxonomyKind;
  result: AdminTaxonomyResult;
  csrfToken: string;
}) {
  if (result.status !== "success")
    return (
      <Card role="alert" className="nb-sticky min-h-64 space-y-4 border-0 p-5">
        <h3 className="text-base leading-tight font-extrabold">
          {kind === "categories" ? copy.categories : copy.tags}
        </h3>
        <p>{result.status === "forbidden" ? copy.errors.forbidden : copy.loadError}</p>
        {result.status === "unavailable" && (
          <Link
            href={`/dashboard/${kind}`}
            className="inline-flex min-h-11 items-center rounded-control underline px-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {copy.retry}
          </Link>
        )}
      </Card>
    );

  return (
    <ProductionTaxonomyManager
      key={`${kind}:${result.items.map((item) => item.id).join("|")}`}
      kind={kind}
      initialItems={result.items}
      csrfToken={csrfToken}
    />
  );
}

export async function ProductionTaxonomy({
  kind,
  account,
  heading = true,
}: {
  kind: TaxonomyKind;
  account: PublicAccount;
  /** False on its own tab (shell heading already shows title/description). */
  heading?: boolean;
}) {
  if (account.user.role !== "ADMIN")
    return (
      <Card role="alert" className="nb-sticky min-h-64 border-0 p-5">
        <p>{copy.errors.forbidden}</p>
      </Card>
    );

  // Combined screen: both managers side by side; the route kind only
  // decides which tab is marked current.
  const [categories, tags] = await Promise.all([
    loadAdminTaxonomy("categories", account),
    loadAdminTaxonomy("tags", account),
  ]);
  if (categories.status === "forbidden" && tags.status === "forbidden")
    return (
      <Card role="alert" className="nb-sticky min-h-64 border-0 p-5">
        <p>{copy.errors.forbidden}</p>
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
      <nav aria-label={copy.navigation} className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.kind}
            href={`/dashboard/${tab.kind}`}
            aria-current={tab.kind === kind ? "page" : undefined}
            className={tabClassName(tab.kind === kind)}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TaxonomyColumn kind="categories" result={categories} csrfToken={account.csrfToken} />
        <TaxonomyColumn kind="tags" result={tags} csrfToken={account.csrfToken} />
      </div>
    </div>
  );
}
