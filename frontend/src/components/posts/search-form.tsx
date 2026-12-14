"use client";

import Form from "next/form";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { messages } from "@/i18n/messages/fa";
import { toast } from "@/components/ui/toast";
import { fa } from "@/lib/utils";
import { postsHref, type PostsQuery } from "@/lib/posts-query";
import { SortDropdown, type SortValue } from "./sort-dropdown";
import { normalizeSearchText } from "@/lib/search-normalize";
import {
  searchSuggestionsAction,
  searchTitlesAction,
  type SearchSuggestion,
} from "./search-suggestions";

export function SearchForm({ query }: { query: PostsQuery }) {
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [sort, setSort] = useState<SortValue>(query.sort);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const debounce = useRef<number | null>(null);
  const sequence = useRef(0);
  // Prefetched newest titles: autocomplete answers from these
  // instantly; the server search only fills in older matches.
  const titles = useRef<SearchSuggestion[] | null>(null);
  const titlesLoading = useRef(false);
  const resultCache = useRef(new Map<string, SearchSuggestion[]>());

  function prefetchTitles() {
    if (titles.current !== null || titlesLoading.current) return;
    titlesLoading.current = true;
    void searchTitlesAction()
      .then((loaded) => {
        titles.current = loaded;
      })
      .catch(() => {
        titles.current = [];
      })
      .finally(() => {
        titlesLoading.current = false;
      });
  }

  // Warm the title cache when the browser is idle, so the first
  // keystroke already has local suggestions.
  useEffect(() => {
    const idle = window.requestIdleCallback?.(() => prefetchTitles(), {
      timeout: 2000,
    });
    const fallback =
      idle === undefined
        ? window.setTimeout(prefetchTitles, 1200)
        : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (fallback !== undefined) window.clearTimeout(fallback);
    };
  }, []);

  useEffect(() => {
    const form = formRef.current;
    // Keep one form mounted; synchronize uncontrolled fields with the URL after navigation.
    const restore = () => {
      const search = form?.elements.namedItem("search");
      if (search instanceof HTMLInputElement) search.value = query.search ?? "";
      setSort(query.sort);
      setOpen(false);
      setActive(-1);
    };
    restore();
    window.addEventListener("popstate", restore);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("pageshow", restore);
    };
  }, [query.search, query.sort, query.page, query.category, query.tag]);

  useEffect(
    () => () => {
      if (debounce.current !== null) window.clearTimeout(debounce.current);
      sequence.current += 1;
    },
    [],
  );

  function closeSuggestions() {
    setOpen(false);
    setActive(-1);
  }

  function localSuggestions(value: string): SearchSuggestion[] {
    if (!titles.current) return [];
    const needle = normalizeSearchText(value);
    return titles.current
      .filter((item) => normalizeSearchText(item.title).includes(needle))
      .slice(0, 6);
  }

  function showSuggestions(results: SearchSuggestion[]) {
    setSuggestions(results);
    setActive(-1);
    setOpen(results.length > 0);
  }

  function handleChange(value: string) {
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    const ticket = ++sequence.current;
    if (value.trim().length < 2) {
      setSuggestions([]);
      closeSuggestions();
      return;
    }
    const cacheKey = normalizeSearchText(value);
    const cached = resultCache.current.get(cacheKey);
    if (cached) {
      showSuggestions(cached);
      return;
    }
    // Instant local answer from the prefetched titles; no waiting
    // for a server round-trip on every keystroke.
    const local = localSuggestions(value);
    if (local.length > 0) showSuggestions(local);
    else closeSuggestions();
    // Short debounce, then the server search fills in matches older
    // than the prefetched titles. The sequence guard drops stale
    // responses (the abort for server actions: ignore, never render).
    debounce.current = window.setTimeout(() => {
      void searchSuggestionsAction(value)
        .then((results) => {
          if (sequence.current !== ticket) return;
          const merged = [...local];
          for (const item of results) {
            if (!merged.some((seen) => seen.slug === item.slug))
              merged.push(item);
          }
          const final = merged.slice(0, 6);
          resultCache.current.set(cacheKey, final);
          showSuggestions(final);
        })
        .catch(() => {
          if (sequence.current !== ticket) return;
          if (local.length === 0) {
            setSuggestions([]);
            closeSuggestions();
          }
        });
    }, 120);
  }

  function goToArticle(suggestion: SearchSuggestion) {
    closeSuggestions();
    router.push(`/posts/${encodeURIComponent(suggestion.slug)}`);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive(
        (current) =>
          (current - 1 + suggestions.length) % suggestions.length,
      );
    } else if (event.key === "Enter" && open && active >= 0) {
      // Enter on a highlighted suggestion opens it; Enter with no
      // selection submits the search form as before.
      event.preventDefault();
      goToArticle(suggestions[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeSuggestions();
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    // Client-side search: never a full page refresh. Navigate with
    // the router (results stay on this page) and bring the results
    // into view, since they sit below the hero/search box.
    event.preventDefault();
    closeSuggestions();
    const data = new FormData(event.currentTarget);
    const value = String(data.get("search") ?? "").trim();
    const href = postsHref({
      ...query,
      search: value || undefined,
      sort,
      page: 1,
    });
    router.push(href, { scroll: false });
    const scrollToResults = () =>
      document
        .getElementById("published-posts")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    requestAnimationFrame(scrollToResults);
    window.setTimeout(scrollToResults, 350);
  }

  return (
    <Form ref={formRef} action="/" prefetch={false} onSubmit={handleSubmit} role="search" aria-label={messages.search.form} className="grid gap-4 sm:grid-cols-3">
      <Field label={messages.search.label} htmlFor="article-search" className="min-w-0 sm:col-span-2">
        <div
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              closeSuggestions();
            }
          }}
        >
          <Input
            id="article-search"
            type="search"
            name="search"
            defaultValue={query.search ?? ""}
            placeholder={messages.search.placeholder}
            fieldSize="lg"
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              open && active >= 0 ? `${listId}-${active}` : undefined
            }
            startAddon={<Search aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={2} />}
            className="motion-reduce:transition-none"
            onChange={(event) => handleChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={(event) => {
              prefetchTitles();
              if (suggestions.length > 0 && event.target.value.trim().length >= 2)
                setOpen(true);
            }}
          />
          {open && suggestions.length > 0 && (
            <ul
              id={listId}
              role="listbox"
              aria-label={messages.search.label}
              className="nb-menu absolute inset-x-0 top-full z-40 mt-2 space-y-1 rounded-[12px] border border-border bg-popover p-1.5 text-popover-foreground shadow-overlay"
            >
              {suggestions.map((suggestion, index) => (
                <li
                  key={suggestion.slug}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={`flex min-h-11 cursor-pointer items-center rounded-[8px] px-3 text-sm font-medium wrap-anywhere ${
                    index === active ? "bg-secondary" : "hover:bg-secondary"
                  }`}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    goToArticle(suggestion);
                  }}
                >
                  {fa(suggestion.title)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Field>
      <Field label={messages.search.sort} htmlFor="article-sort">
        <SortDropdown id="article-sort" value={sort} onChange={setSort} />
      </Field>
      {query.category && <input type="hidden" name="category" value={query.category} />}
      {query.tag && <input type="hidden" name="tag" value={query.tag} />}
      <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
        <Button type="submit" size="md" className="motion-reduce:transition-none">{messages.search.submit}</Button>
        {query.search && (
          <Link href={postsHref({ ...query, search: undefined, page: 1 })} onClick={() => toast("جستجو پاک شد.")} className="inline-flex min-h-11 items-center rounded-[12px] border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{messages.search.clear}</Link>
        )}
      </div>
    </Form>
  );
}
