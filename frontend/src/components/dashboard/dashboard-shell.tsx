import { avatarUrl } from "@/lib/cloudinary";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { dashboardDestinations } from "@/lib/dashboard/access";
import { fa } from "@/lib/utils";
import { DashboardNavigation } from "./dashboard-navigation";
import { DashboardPrefetch } from "./dashboard-prefetch";
import type { DashboardIdentity } from "./types";

export function DashboardPageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-4">
        <h1 id="dashboard-heading" className="text-3xl leading-tight font-black wrap-anywhere">
          <span className="db-title inline-block">{title}</span>
        </h1>
        {description && <p className="text-muted-foreground wrap-anywhere">{description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {actions}
        <Link
          href="/"
          prefetch={true}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-5 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowUpRight aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={2} />
          {copy.returnToSite}
        </Link>
      </div>
    </header>
  );
}

function SidebarIdentity({ identity, pending }: { identity?: DashboardIdentity; pending: boolean }) {
  if (pending) {
    return (
      <div aria-hidden="true" className="flex items-center gap-3">
        <Skeleton className="size-11 shrink-0 rounded-full motion-reduce:animate-none" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-24 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-16 motion-reduce:animate-none" />
        </div>
      </div>
    );
  }
  if (!identity) {
    return (
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="size-11 shrink-0 rounded-full bg-secondary" />
        <p className="min-w-0 font-bold wrap-anywhere">{copy.identityUnavailable}</p>
      </div>
    );
  }
  const displayName = identity.name?.trim() || identity.username;
  return (
    <div aria-label={copy.identity} className="flex items-center gap-3">
      {identity.avatarUrl ? (
        // User-uploaded avatar URL; next/image cannot optimize remote user content.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl(identity.avatarUrl)}
          alt=""
          width={44}
          height={44}
          className="size-11 shrink-0 rounded-full border border-border object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-extrabold text-brand-foreground"
        >
          {fa(Array.from(displayName)[0] ?? "")}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate leading-snug font-bold">{fa(displayName)}</p>
        <p className="text-sm leading-snug text-muted-foreground">{copy.roles[identity.role]}</p>
      </div>
    </div>
  );
}

/**
 * Notebook dashboard shell: dotted page, one sheet frame with an
 * index-tab sidebar (identity, role navigation, theme /
 * sign-out footer; return-to-site sits in the top bar) and a ruled main column. On narrow screens the
 * sidebar collapses to wrapping tab chips above the main column
 * (see .db-* rules in globals.css). Presentation only: the caller
 * resolves identity, role and access before rendering.
 */
export function DashboardShell({ title, description, actions, utilityActions, identity, currentPath, children, pending = false }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  utilityActions?: ReactNode;
  identity?: DashboardIdentity;
  currentPath?: string;
  children: ReactNode;
  pending?: boolean;
}) {
  const destinations = identity ? dashboardDestinations(identity.role) : [];
  const destinationHrefs = destinations.map(({ href }) => href);
  // Warm every tab plus home (instant «بازگشت به سایت»), the posts
  // filter variants and the tags screen behind the taxonomy tab.
  const prefetchHrefs = [
    ...new Set([
      "/",
      "/dashboard",
      ...destinationHrefs,
      ...(destinationHrefs.includes("/dashboard/posts")
        ? ["/dashboard/posts?status=PUBLISHED", "/dashboard/posts?status=DRAFT"]
        : []),
      ...(destinationHrefs.includes("/dashboard/categories")
        ? ["/dashboard/tags"]
        : []),
    ]),
  ];
  return (
    <div className="notebook-scope dashboard-scope">
      <DashboardPrefetch hrefs={prefetchHrefs} />
      <a href="#dashboard-content" className="sr-only rounded-lg bg-background p-4 font-semibold focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:outline-2 focus:outline-ring">{copy.skipToContent}</a>
      <div className="db-frame">
        <aside className="db-sidebar">
          <div className="db-sidebar-inner">
            <SidebarIdentity identity={identity} pending={pending} />
            <DashboardNavigation
              destinations={destinations}
              currentPath={currentPath}
              pending={pending}
            />
            <div className="db-sidebar-footer">
              <div className="flex items-center gap-2">
                <ThemeToggle />
                {pending ? (
                  <Skeleton className="h-11 min-w-0 flex-1 rounded-lg motion-reduce:animate-none" />
                ) : utilityActions ? (
                  <div className="min-w-0 flex-1">{utilityActions}</div>
                ) : null}
              </div>
            </div>
          </div>
        </aside>
        <main id="dashboard-content" tabIndex={-1} aria-labelledby="dashboard-heading" className="db-main flex min-h-96 flex-col gap-6">
          <DashboardPageHeading title={title} description={description} actions={actions} />
          {children}
        </main>
      </div>
    </div>
  );
}
