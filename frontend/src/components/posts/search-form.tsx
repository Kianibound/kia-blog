"use client";

import Form from "next/form";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { messages } from "@/i18n/messages/fa";
import { toast } from "@/components/ui/toast";
import { postsHref, type PostsQuery } from "@/lib/posts-query";

export function SearchForm({ query }: { query: PostsQuery }) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    // Keep one form mounted; synchronize uncontrolled fields with the URL after navigation.
    const restore = () => {
      const search = form?.elements.namedItem("search");
      const sort = form?.elements.namedItem("sort");
      if (search instanceof HTMLInputElement) search.value = query.search ?? "";
      if (sort instanceof HTMLSelectElement) sort.value = query.sort;
    };
    restore();
    window.addEventListener("popstate", restore);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("pageshow", restore);
    };
  }, [query.search, query.sort, query.page, query.category, query.tag]);
  return (
    <Form ref={formRef} action="/" prefetch={false} role="search" aria-label={messages.search.form} className="grid gap-4 sm:grid-cols-3">
      <Field label={messages.search.label} htmlFor="article-search" className="min-w-0 sm:col-span-2">
        <Input id="article-search" type="search" name="search" defaultValue={query.search ?? ""} placeholder={messages.search.placeholder} fieldSize="lg" startAddon={<Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" strokeWidth={2} />} className="motion-reduce:transition-none" />
      </Field>
      <Field label={messages.search.sort} htmlFor="article-sort">
        <select id="article-sort" name="sort" defaultValue={query.sort} className="h-12.5 w-full rounded-field border border-input bg-field px-3 text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          <option value="newest">{messages.search.newest}</option>
          <option value="oldest">{messages.search.oldest}</option>
        </select>
      </Field>
      {query.category && <input type="hidden" name="category" value={query.category} />}
      {query.tag && <input type="hidden" name="tag" value={query.tag} />}
      <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
        <Button type="submit" size="md" className="motion-reduce:transition-none">{messages.search.submit}</Button>
        {query.search && (
          <Link href={postsHref({ ...query, search: undefined, page: 1 })} onClick={() => toast("جستجو پاک شد.")} className="inline-flex min-h-10.5 items-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{messages.search.clear}</Link>
        )}
      </div>
    </Form>
  );
}
