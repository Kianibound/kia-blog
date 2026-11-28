import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ThemeToggle } from "@/components/public/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";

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

/**
 * Single-column dashboard shell: the mockup dashboards are one page per
 * role, so there is no sidebar navigation and no identity card. The utility
 * bar keeps only the chrome the dashboard needs because it renders outside
 * the public layout: return to the blog, the theme toggle, and the caller's
 * utility actions (sign-out).
 */
export function DashboardShell({ title, description, actions, utilityActions, children, pending = false }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  utilityActions?: ReactNode;
  children: ReactNode;
  pending?: boolean;
}) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 pt-6 pb-4 sm:px-6 sm:pt-8 sm:pb-6">
      <a href="#dashboard-content" className="sr-only rounded-control bg-background p-4 font-semibold focus:not-sr-only focus:outline-2 focus:outline-ring">{copy.skipToContent}</a>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/" className="inline-flex min-h-12 items-center gap-2 rounded-control px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          {copy.returnToBlog}<ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={2} />
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          {pending ? <Skeleton className="h-12 w-24 motion-reduce:animate-none" /> : utilityActions}
          <ThemeToggle />
        </div>
      </div>
      <main id="dashboard-content" tabIndex={-1} aria-labelledby="dashboard-heading" className="min-h-96 min-w-0 space-y-6">
        <DashboardPageHeading title={title} description={description} actions={actions} />
        {children}
      </main>
    </div>
  );
}
