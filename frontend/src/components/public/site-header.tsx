import Link from "next/link";
import { messages } from "@/i18n/messages/fa";
import { SiteNavigation, type MobileAccount } from "./site-navigation";
import type { Category } from "@/lib/categories";

export function SiteHeader({
  accountEntry,
  categories,
  mobileAccount,
}: {
  accountEntry?: React.ReactNode;
  categories: Category[] | null;
  mobileAccount: MobileAccount | null;
}) {
  const [brandFirst, brandSecond] = messages.metadata.title.split(" ");
  return (
    <>
      <a
        href="#main-content"
        className="sr-only rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:outline-2 focus:outline-offset-4 focus:outline-ring"
      >
        {messages.public.skipToContent}
      </a>
      <header className="border-b border-border bg-[var(--nb-sheet)]">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center px-4 sm:px-6">
          <SiteNavigation categories={categories} mobileAccount={mobileAccount} accountEntry={accountEntry ?? (
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/login" className="hidden min-h-11 items-center rounded-[12px] px-4 font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring md:inline-flex">{messages.public.login}</Link>
              <Link href="/register" className="inline-flex min-h-11 items-center rounded-[12px] bg-brand px-4 font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{messages.public.register}</Link>
            </div>
          )}>
            <Link href="/" className="inline-flex min-h-11 items-center rounded-[12px] px-1 text-xl font-black focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
              {brandFirst}
              {brandSecond && <span className="text-brand">{brandSecond}</span>}
            </Link>
          </SiteNavigation>
        </div>
      </header>
    </>
  );
}
