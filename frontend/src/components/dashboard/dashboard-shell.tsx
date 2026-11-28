import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { fa } from "@/lib/utils";
import { DashboardNavigation } from "./dashboard-navigation";
import type { DashboardDestination, DashboardIdentity } from "./types";

export function DashboardPageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-2">
        <h1 id="dashboard-heading" className="text-3xl leading-tight font-black wrap-anywhere">{title}</h1>
        {description && <p className="text-muted-foreground wrap-anywhere">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-4">{actions}</div>}
    </header>
  );
}

export function DashboardShell({ identity, destinations, title, description, actions, sidebarActions, children, pending = false }: {
  identity: DashboardIdentity | null;
  destinations: DashboardDestination[];
  title: string;
  description?: string;
  actions?: ReactNode;
  sidebarActions?: ReactNode;
  children: ReactNode;
  pending?: boolean;
}) {
  const displayName = identity ? identity.name?.trim() || identity.username : null;
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-7xl flex-col gap-6 px-4 pt-6 pb-4 sm:px-6 sm:pt-8 sm:pb-6">
      <a href="#dashboard-content" className="sr-only rounded-control bg-background p-4 font-semibold focus:not-sr-only focus:outline-2 focus:outline-ring">{copy.skipToContent}</a>
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-surface border border-border bg-card p-4 sm:p-6">
        <div role="group" aria-label={copy.identity} aria-busy={pending} className="flex min-h-12 min-w-0 items-center gap-4">
          {pending ? <Skeleton className="size-12 shrink-0 motion-reduce:animate-none" /> : identity?.avatarUrl ? (
            // Server-resolved avatar URL only.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={identity.avatarUrl} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full object-cover" />
          ) : displayName && <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-xl font-extrabold text-brand-foreground">{fa(Array.from(displayName)[0])}</span>}
          <div className="min-w-0 space-y-1">
            {pending ? <><Skeleton className="h-6 w-32 motion-reduce:animate-none" /><Skeleton className="h-5 w-16 motion-reduce:animate-none" /></> : <>
              <p className="leading-6 font-bold wrap-anywhere">{displayName ? fa(displayName) : copy.identityUnavailable}</p>
              {identity && (identity.role === "ADMIN" ? <Badge variant="admin">{copy.roles[identity.role]}</Badge> : <p className="text-sm leading-5 text-muted-foreground">{copy.roles[identity.role]}</p>)}
            </>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/" className="inline-flex min-h-12 items-center gap-2 rounded-control px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            {copy.returnToBlog}<ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={2} />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <div className="grid min-w-0 flex-1 content-start gap-6 lg:grid-cols-4">
        <aside className="self-start rounded-surface border border-border bg-card p-4 lg:sticky lg:top-6">
          {pending ? (
            <Skeleton className="mb-4 h-12 w-full motion-reduce:animate-none" />
          ) : (
            identity &&
            displayName && (
              <div className="mb-4 flex min-h-12 items-center gap-3">
                {identity.avatarUrl ? (
                  // Server-resolved avatar URL only.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={identity.avatarUrl} alt="" width={38} height={38} className="size-9.5 shrink-0 rounded-full object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-brand text-base font-extrabold text-brand-foreground">{fa(Array.from(displayName)[0])}</span>
                )}
                <span className="min-w-0 truncate font-bold">{fa(displayName)}</span>
              </div>
            )
          )}
          <DashboardNavigation destinations={destinations} pending={pending} />
          {identity && (identity.role === "AUTHOR" || identity.role === "ADMIN") && (
            <Link href="/dashboard/posts/new" className="mt-4 flex min-h-10.5 items-center justify-center rounded-control bg-success px-4 text-sm font-bold text-success-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              {copy.addArticle}
            </Link>
          )}
          {/* Reserve action geometry while identity is loading or unavailable. */}
          <div className="mt-4 min-h-24">{pending ? <Skeleton className="h-12 w-24 motion-reduce:animate-none" /> : sidebarActions}</div>
        </aside>
        <main id="dashboard-content" tabIndex={-1} aria-labelledby="dashboard-heading" className="min-h-96 min-w-0 space-y-6 lg:col-span-3">
          <DashboardPageHeading title={title} description={description} actions={actions} />
          {children}
        </main>
      </div>
    </div>
  );
}
