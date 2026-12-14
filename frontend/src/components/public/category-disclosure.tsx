"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { messages } from "@/i18n/messages/fa";
import type { Category } from "@/lib/categories";
import { categoryHref } from "@/lib/discovery";
import { cn, fa } from "@/lib/utils";

export function CategoryDisclosure({ categories }: { categories: Category[] | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close on navigation (selection click below closes immediately too).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        panelRef.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open ]);

  return (
    <div ref={panelRef} className="relative">
      <Button variant="ghost" size="md" className="px-3.5 text-sm text-secondary-foreground hover:bg-secondary motion-reduce:transition-none" aria-haspopup="true" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); requestAnimationFrame(() => panelRef.current?.querySelector("a")?.focus()); } }}>
        {messages.public.categories}<ChevronDown aria-hidden="true" className={cn("transition-transform duration-200 ease-out motion-reduce:transition-none", open && "rotate-180")} />
      </Button>
      <div id={panelId} hidden={!open} className={cn("nb-menu rounded-[12px] border border-border bg-popover p-1.5 text-popover-foreground shadow-overlay", "absolute top-full start-0 z-30 mt-2 w-56")}>
        {categories === null ? <p>{messages.public.categoriesUnavailable}</p> : categories.length === 0 ? <p>{messages.public.categoriesEmpty}</p> : (
          <ul className="space-y-1">
            {categories.map((category, index) => (
              <li key={category.id} className="nb-menu-item" style={{ animationDelay: `${index * 35}ms` }}>
                <Link
                  href={categoryHref(category.slug)}
                  prefetch={true}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-[8px] px-3 text-sm font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span>{fa(category.name)}</span>
                  {category.postCount !== undefined && (
                    <small className="shrink-0 text-xs text-muted-foreground">{fa(String(category.postCount))} {messages.public.categoryArticles}</small>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
