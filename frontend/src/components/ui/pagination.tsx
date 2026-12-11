import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { fa } from "@/lib/utils";
import { messages } from "@/i18n/messages/fa";

function pageNumbers(page: number, totalPages: number): (number | "…")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);
  const window = [page - 1, page, page + 1].filter((item) => item > 1 && item < totalPages);
  const items: (number | "…")[] = [1];
  if (window[0] !== undefined && window[0] > 2) items.push("…");
  items.push(...window);
  if (window[window.length - 1] !== undefined && window[window.length - 1] < totalPages - 1) items.push("…");
  items.push(totalPages);
  return items;
}

/** Shared numbered pagination for article lists (10 per page). */
export function Pagination({
  page,
  totalPages,
  total,
  href,
}: {
  page: number;
  totalPages: number;
  total: number;
  href: (page: number) => string;
}) {
  const linkClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[12px] border border-border bg-[var(--nb-card)] px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
  return (
    <nav aria-label={messages.home.pagination} className="space-y-4">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {page > 1 && (
          <Link href={href(page - 1)} className={linkClass}>
            <ArrowRight aria-hidden="true" className="size-[18px]" strokeWidth={2} />
            {messages.home.previousPage}
          </Link>
        )}
        {pageNumbers(page, totalPages).map((item, index) =>
          item === "…" ? (
            <span key={`gap-${index}`} aria-hidden="true" className="inline-flex min-h-11 items-center px-2 text-sm text-muted-foreground">
              …
            </span>
          ) : (
            <Link
              key={item}
              href={href(item)}
              aria-label={`${messages.home.page} ${fa(String(item))}`}
              aria-current={item === page ? "page" : undefined}
              className={
                item === page
                  ? "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[12px] bg-brand px-3 text-sm font-bold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                  : linkClass
              }
            >
              {fa(String(item))}
            </Link>
          ),
        )}
        {page < totalPages && (
          <Link href={href(page + 1)} className={linkClass}>
            {messages.home.nextPage}
            <ArrowLeft aria-hidden="true" className="size-[18px]" strokeWidth={2} />
          </Link>
        )}
      </div>
      <p className="text-center text-sm text-muted-foreground">
        هر صفحه {fa(10)} مقاله — صفحه‌ی {fa(String(page))} از {fa(String(totalPages))} ({fa(String(total))} مقاله)
      </p>
    </nav>
  );
}
