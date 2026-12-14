import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * THE shared dashboard list row (authors / users / comments / categories /
 * tags / my-comments / articles). One layout rule everywhere: content
 * starts at the right (RTL start), actions sit opposite it on the left
 * (RTL end), aligned with the first content line, and NEVER wrap below
 * the name/text — the content column shrinks instead. Copy-pasted row
 * markup in the individual lists is deleted in favour of this component.
 */
export function DashboardListRow({
  children,
  actions,
  className,
  actionsAlign = "start",
  as: Tag = "li",
}: {
  children: ReactNode;
  /** Action buttons, rendered opposite the content (left in RTL). */
  actions?: ReactNode;
  className?: string;
  /** "center" vertically centres the actions opposite the content
   *  (الف۱ author card: buttons centre-left, facing the name). */
  actionsAlign?: "start" | "center";
  as?: "li" | "div" | "article";
}) {
  return (
    <Tag
      className={cn(
        "db-row flex flex-nowrap items-start gap-3 p-4 wrap-anywhere sm:gap-4 sm:p-5",
        className,
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {actions ? (
        <div
          className={cn(
            "ms-auto flex max-w-[62%] shrink-0 flex-wrap items-center justify-end gap-2 sm:max-w-none",
            actionsAlign === "center" ? "self-center" : "self-start",
          )}
        >
          {actions}
        </div>
      ) : null}
    </Tag>
  );
}

/** Shared row action button: 44px target, 18px icon, 12px radius. */
export function DashboardActionButton({
  className,
  size = "md",
  ...props
}: ButtonProps) {
  return (
    <Button
      size={size}
      className={cn("min-h-11 shrink-0 px-3 sm:px-4.5", className)}
      {...props}
    />
  );
}

/** Shared row action link with the same geometry as the button. */
export function DashboardActionLink({
  href,
  className,
  children,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[12px] border border-border bg-card px-3 text-sm font-bold whitespace-nowrap hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:px-4 [&_svg]:size-[18px] [&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children}
    </Link>
  );
}

/** Shared status chip for dashboard rows. */
export function DashboardChip({
  variant = "category",
  sticky = false,
  className,
  children,
}: {
  variant?: "ok" | "warn" | "admin" | "category";
  /** Notebook sticky-note treatment used for attention states. */
  sticky?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Badge
      variant={variant}
      className={cn(sticky && "nb-sticky shadow-sm", className)}
    >
      {children}
    </Badge>
  );
}

/** Shared empty state for dashboard lists. */
export function DashboardEmptyState({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn("nb-sticky rounded-surface p-4 shadow-sm", className)}
    >
      {children}
    </p>
  );
}

/** Shared sticky-note notice line (success feedback above a list). */
export function DashboardNotice({
  message,
  feedbackRef,
}: {
  message: string;
  feedbackRef?: React.RefObject<HTMLParagraphElement | null>;
}) {
  return (
    <p
      ref={feedbackRef}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className={
        message
          ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm"
          : "min-h-6"
      }
    >
      {message}
    </p>
  );
}
