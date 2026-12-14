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
import {
  searchSuggestionsAction,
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

  function handleChange(value: string) {
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    const ticket = ++sequence.current;
    // Stale suggestions never stay open/highlighted for new input.
    closeSuggestions();
    if (value.trim().length < 2) {
      setSuggestions([]);
      closeSuggestions();
      return;
    }
    debounce.current = window.setTimeout(() => {
      void searchSuggestionsAction(value)
        .then((results) => {
          // Sequence guard: a slow earlier response never overwrites
          // suggestions for the current input.
          if (sequence.current !== ticket) return;
          setSuggestions(results);
          setActive(-1);
          setOpen(results.length > 0);
        })
        .catch(() => {
          if (sequence.current !== ticket) return;
          setSuggestions([]);
          closeSuggestions();
        });
    }, 250);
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

  return (
    <Form ref={formRef} action="/" prefetch={false} role="search" aria-label={messages.search.form} className="grid gap-4 sm:grid-cols-3">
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
