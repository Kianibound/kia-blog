"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { messages } from "@/i18n/messages/fa";
import { toast } from "@/components/ui/toast";
import { postsHref, type PostsQuery } from "@/lib/posts-query";
import type { EditorTaxonomy } from "@/lib/taxonomy";
import { fa } from "@/lib/utils";

/**
 * Active category/tag filters as their own chips, each with its own clear
 * action. Selecting a category never activates search mode: the search
 * clear button only appears when a search query exists (see SearchForm).
 */
export function ActiveFilters({
  query,
  taxonomy,
}: {
  query: PostsQuery;
  taxonomy: EditorTaxonomy | null;
}) {
  if (!query.category && !query.tag) return null;

  const categoryName =
    taxonomy?.categories.find((item) => item.slug === query.category)?.name ??
    query.category;
  const tagName =
    taxonomy?.tags.find((item) => item.slug === query.tag)?.name ?? query.tag;

  const chipClass =
    "inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-3.5 py-1.5 text-sm font-extrabold text-accent-foreground hover:bg-accent/80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

  return (
    <div className="space-y-2">
      {query.category && (
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">{messages.search.categorySelected}</span>
          <Link
            href={postsHref({ ...query, category: undefined, page: 1 })}
            aria-label={messages.search.removeCategory}
            className={chipClass}
            onClick={() => toast("فیلتر دسته برداشته شد.")}
          >
            {fa(categoryName ?? "")}
            <X aria-hidden="true" className="size-4" strokeWidth={2} />
          </Link>
          <span className="text-sm text-muted-foreground">{messages.search.categoryNote}</span>
        </p>
      )}
      {query.tag && (
        <ul aria-label={messages.search.form} className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href={postsHref({ ...query, tag: undefined, page: 1 })}
              aria-label={messages.search.removeTag}
              className={chipClass}
            >
              {fa(tagName ?? "")}
              <X aria-hidden="true" className="size-4" strokeWidth={2} />
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}
