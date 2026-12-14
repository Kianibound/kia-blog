"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { messages } from "@/i18n/messages/fa";
import { cn, fa } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "./theme-toggle";
import { CategoryDisclosure } from "./category-disclosure";
import type { Category } from "@/lib/categories";
import { categoryHref } from "@/lib/discovery";

/** What the mobile menu needs to know about the signed-in account.
 *  "unknown" = session still resolving: show neither login nor
 *  dashboard links, so a signed-in reader never sees a wrong state. */
export type MobileAccount = { canWrite: boolean } | "unknown";

const destinations = [
  { href: "/", label: messages.public.home },
  { href: "/about", label: messages.public.about },
  { href: "/contact", label: messages.public.contact },
];

export function SiteNavigation({ children, categories, accountEntry, mobileAccount }: { children: ReactNode; categories: Category[] | null; accountEntry: ReactNode; mobileAccount: MobileAccount | null }) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const linksId = useId();
  const triggerId = useId();

  const desktopLinkClass = (href: string) => cn(
    "inline-flex min-h-11 items-center rounded-[12px] px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
    pathname === href
      ? "font-bold text-foreground"
      : "text-secondary-foreground hover:bg-secondary",
  );
  const mobileLinkClass = (href: string) => cn(
    "flex min-h-11 items-center rounded-[12px] px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
    pathname === href
      ? "font-bold text-foreground"
      : "text-foreground hover:bg-secondary",
  );

  function closeMenu() {
    setExpanded(false);
    document.getElementById(triggerId)?.focus();
  }

  useEffect(() => {
    if (!expanded) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    function handleDesktopChange() {
      if (desktop.matches) setExpanded(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setExpanded(false);
        document.getElementById(triggerId)?.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    desktop.addEventListener("change", handleDesktopChange);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      desktop.removeEventListener("change", handleDesktopChange);
    };
  }, [expanded, triggerId]);

  return (
    <nav
      aria-label={messages.public.navigation}
      className="flex w-full flex-wrap items-center gap-x-2"
      onClick={(event) => {
        if (expanded && event.target instanceof Element && event.target.closest("a")) closeMenu();
      }}
    >
      <Button
        id={triggerId}
        variant="outline"
        size="icon"
        className="shrink-0 motion-reduce:transition-none md:hidden"
        aria-expanded={expanded}
        aria-controls={linksId}
        aria-label={expanded ? messages.public.closeMenu : messages.public.openMenu}
        onClick={() => setExpanded(!expanded)}
      >
        <Menu aria-hidden="true" />
      </Button>
      <div className="shrink-0">{children}</div>
      <ul className="ms-2 hidden items-center gap-1 md:flex">
        <li>
          <Link
            href={destinations[0].href}
            prefetch={true}
            aria-current={pathname === destinations[0].href ? "page" : undefined}
            className={desktopLinkClass(destinations[0].href)}
          >
            {destinations[0].label}
          </Link>
        </li>
        <li><CategoryDisclosure categories={categories} /></li>
        {destinations.slice(1).map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={true}
              aria-current={pathname === href ? "page" : undefined}
              className={desktopLinkClass(href)}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="ms-auto flex shrink-0 items-center gap-2">
        <ThemeToggle />
        {accountEntry}
      </div>
      <ul
        id={linksId}
        className={cn(
          "basis-full flex-col gap-1 border-t border-border py-4 md:hidden",
          expanded ? "flex" : "hidden",
        )}
      >
        <li>
          <Link
            href={destinations[0].href}
            prefetch={true}
            aria-current={pathname === destinations[0].href ? "page" : undefined}
            className={mobileLinkClass(destinations[0].href)}
          >
            {destinations[0].label}
          </Link>
        </li>
        <li>
          <p className="px-2 pt-2 pb-1 text-xs font-bold text-muted-foreground">{messages.public.categories}</p>
          {categories === null ? <p className="px-2 text-sm text-muted-foreground">{messages.public.categoriesUnavailable}</p> : categories.length === 0 ? <p className="px-2 text-sm text-muted-foreground">{messages.public.categoriesEmpty}</p> : (
            <div className="flex flex-wrap gap-1.5 px-2 pb-2">
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={categoryHref(category.slug)}
                  prefetch={true}
                  className="nb-sticky inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-bold shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  {fa(category.name)}
                </Link>
              ))}
            </div>
          )}
        </li>
        {destinations.slice(1).map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={true}
              aria-current={pathname === href ? "page" : undefined}
              className={mobileLinkClass(href)}
            >
              {label}
            </Link>
          </li>
        ))}
        {mobileAccount === "unknown" ? (
          <li aria-hidden="true" className="min-h-11" />
        ) : mobileAccount === null ? (
          <li>
            <Link href="/login" className={mobileLinkClass("/login")}>
              {messages.public.login}
            </Link>
          </li>
        ) : (
          <>
            <li>
              <Link href="/dashboard" className={mobileLinkClass("/dashboard")}>
                {messages.public.myDashboard}
              </Link>
            </li>
            {mobileAccount.canWrite && (
              <li>
                <Link href="/dashboard/posts/new" className={mobileLinkClass("/dashboard/posts/new")}>
                  {messages.public.newArticle}
                </Link>
              </li>
            )}
          </>
        )}
      </ul>
    </nav>
  );
}
