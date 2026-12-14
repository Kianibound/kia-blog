"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  FileText,
  LoaderCircle,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  PenLine,
  Tags,
  UserCog,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages as copy } from "@/i18n/messages/dashboard.fa";
import { cn } from "@/lib/utils";
import type { DashboardDestination } from "./types";

const destinationIcons: Record<string, LucideIcon> = {
  "/dashboard": LayoutDashboard,
  "/dashboard/posts": FileText,
  "/dashboard/posts/new": PenLine,
  "/dashboard/comments": MessageSquare,
  "/dashboard/authors": Users,
  "/dashboard/users": UserCog,
  "/dashboard/categories": Tags,
  "/dashboard/bookmarks": Bookmark,
  "/dashboard/my-comments": MessageCircle,
  "/dashboard/avatar": UserRound,
};

/**
 * Which index tab owns a path. Nested screens light their parent tab
 * (article editor -> posts, author form -> authors, tags -> taxonomy),
 * while the new-article tab never lights the posts tab.
 */
function isActiveTab(href: string, path: string): boolean {
  if (href === "/dashboard")
    return path === "/dashboard" || path === "/dashboard/workspace";
  if (href === "/dashboard/posts")
    return path === href || /^\/dashboard\/posts\/[^/]+\/edit$/.test(path);
  if (href === "/dashboard/categories")
    return path === href || path === "/dashboard/tags";
  return path === href || path.startsWith(`${href}/`);
}

/**
 * Instant feedback while the next dashboard section streams in: a small
 * spinner replaces nothing (fixed 18px slot, always reserved) so the tab
 * never changes size. Tabs full-prefetch (prefetch={true}) into the
 * in-memory router cache so switches never wait on the backend hop;
 * DashboardPrefetch keeps those entries revalidated in the background.
 */
function TabPending() {
  const { pending } = useLinkStatus();
  return (
    <span aria-hidden="true" className="ms-auto inline-flex size-[18px] shrink-0 items-center justify-center">
      {pending && <LoaderCircle className="size-[18px] animate-spin motion-reduce:animate-none" strokeWidth={2} />}
    </span>
  );
}

export function DashboardNavigation({
  destinations,
  currentPath,
  pending = false,
}: {
  destinations: DashboardDestination[];
  currentPath?: string;
  pending?: boolean;
}) {
  const pathname = usePathname();
  const path = currentPath ?? pathname ?? "/dashboard";

  if (pending) {
    return (
      <nav aria-label={copy.navigation} aria-busy="true" className="db-nav">
        <ul aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <li key={index} className="min-w-28 flex-1 sm:flex-none">
              <Skeleton className="h-11 w-full rounded-lg motion-reduce:animate-none" />
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  if (!destinations.length) {
    return (
      <nav aria-label={copy.navigation} className="db-nav">
        <p className="text-sm text-muted-foreground">
          {copy.navigationUnavailable}
        </p>
      </nav>
    );
  }

  return (
    <nav aria-label={copy.navigation} className="db-nav">
      <ul>
        {destinations.map(({ href, label }) => {
          const Icon = destinationIcons[href] ?? LayoutDashboard;
          const active = isActiveTab(href, path);
          return (
            <li key={href}>
              <Link
                href={href}
                prefetch={true}
                aria-current={
                  path === href ? "page" : active ? "true" : undefined
                }
                className={cn("db-tab", active && "db-tab-active")}
              >
                <Icon
                  aria-hidden="true"
                  className="size-4.5"
                  strokeWidth={2}
                />
                <span className="wrap-anywhere">{label}</span>
                <TabPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
