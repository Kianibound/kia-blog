import { PenLine } from "lucide-react";

/**
 * Notebook-themed loading state: ruled lines being written one after
 * another with a small pen. CSS-only animation (see .nb-loading-* in
 * globals.css), static under prefers-reduced-motion. One status text.
 */
export function NotebookLoading({
  text = "دفتر داره باز می‌شه…",
}: {
  text?: string;
}) {
  return (
    <div className="mx-auto min-h-64 max-w-xl space-y-6 py-6" aria-busy="true">
      <p role="status" className="text-center font-bold">
        {text}
      </p>
      <div
        aria-hidden="true"
        className="relative rounded-[12px] border border-border bg-[var(--nb-card)] px-6 py-7 shadow-sm"
      >
        <div className="nb-loading-lines">
          <span />
          <span />
          <span />
          <span />
        </div>
        <PenLine
          aria-hidden="true"
          className="nb-loading-pen absolute start-6 top-5 size-5 text-brand"
          strokeWidth={2}
        />
      </div>
    </div>
  );
}
