import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { DashboardShell } from "./dashboard-shell";

export function DashboardLoading() {
  return (
    <DashboardShell pending title={copy.title} description={copy.description} actions={<Skeleton className="h-11 w-40 rounded-lg motion-reduce:animate-none" />}>
      <div className="db-stats grid grid-cols-2 gap-4 lg:grid-cols-3" aria-hidden="true">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-lg motion-reduce:animate-none" />
        ))}
      </div>
      <div className="db-card min-h-64 space-y-6" aria-busy="true">
        <p role="status">{copy.loading}</p>
        <div aria-hidden="true" className="space-y-4">
          <Skeleton className="h-8 w-1/2 motion-reduce:animate-none" />
          <Skeleton className="h-6 w-full motion-reduce:animate-none" />
          <Skeleton className="h-6 w-3/4 motion-reduce:animate-none" />
        </div>
      </div>
    </DashboardShell>
  );
}

export function DashboardUnavailable({ retryHref }: { retryHref: string }) {
  return (
    <div role="alert" className="db-card min-h-64 space-y-6">
      <p>{copy.unavailable}</p>
      <form action={retryHref} method="get">
        <Button type="submit" size="md" className="min-h-11 motion-reduce:transition-none">{copy.retry}</Button>
      </form>
    </div>
  );
}
