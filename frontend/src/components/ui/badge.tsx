import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "ok" | "warn" | "admin" | "category";

const variants: Record<BadgeVariant, string> = {
  ok: "bg-accent text-accent-foreground",
  warn: "bg-warning text-warning-foreground",
  admin: "bg-foreground text-background",
  category: "bg-secondary text-secondary-foreground",
};

export function Badge({
  variant = "category",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
