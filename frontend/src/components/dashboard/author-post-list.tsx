import Link from "next/link";
import type { ReactNode } from "react";
import { Pagination } from "@/components/ui/pagination";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { authorPostsMessages as copy, adminPostsMessages } from "@/i18n/messages/author-posts.fa";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";
import type { OwnPost, OwnPosts, OwnPostStatusFilter } from "@/lib/own-posts-contract";
import { articleFormMessages as formCopy } from "@/i18n/messages/article-form.fa";

const controlClass = "inline-flex min-h-10.5 items-center justify-center rounded-control border border-border px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

// Mockup row actions: small outline «مشاهده» and small ghost «ویرایش».
const rowViewClass = "inline-flex min-h-9 items-center justify-center rounded-control border border-border px-3.5 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
const rowEditClass = "inline-flex min-h-9 items-center justify-center rounded-control px-3.5 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

export type PostFilterCounts = { all?: number; published?: number; draft?: number };

export function AuthorPostFilters({ status, href, counts }: { status?: OwnPostStatusFilter; href: (status?: OwnPostStatusFilter) => string; counts?: PostFilterCounts }) {
  const tabs = ([
    { value: undefined, label: copy.all, count: counts?.all },
    { value: "PUBLISHED", label: copy.states.PUBLISHED, count: counts?.published },
    { value: "DRAFT", label: copy.states.DRAFT, count: counts?.draft },
  ] as const);
  return <div className="flex flex-wrap items-center gap-2">
    <span className="text-sm font-bold">{copy.filterLabel}</span>
    <nav aria-label={copy.statusFilters} className="flex min-h-10 flex-wrap gap-2">
      {tabs.map(({ value, label, count }) => <Link key={value ?? "all"} href={href(value)} aria-current={status === value ? "page" : undefined} className={`inline-flex min-h-9.5 items-center rounded-full border border-border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${status === value ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-secondary"}`}>{label}{count !== undefined ? ` (${fa(count)})` : ""}</Link>)}
    </nav>
  </div>;
}

export function AuthorPostList({ posts, href, status, formLinks, createHref, authors, renderAction }: { posts: OwnPosts; href: (page: number) => string; status?: OwnPostStatusFilter; formLinks?: { create?: string; edit: (id: string) => string }; createHref?: string; authors?: Record<string, string>; renderAction?: (post: OwnPost) => ReactNode }) {
  const messages = authors ? adminPostsMessages : copy;
  const { data, meta } = posts;
  return <section className="min-h-64 space-y-6" aria-label={messages.title}>
    {(formLinks?.create || createHref) && <Link href={formLinks?.create ?? createHref ?? "/dashboard/posts/new"} className={controlClass}>{formLinks?.create ? formCopy.create : formCopy.productionCreate}</Link>}
    {data.length > 0 && <ul aria-label={messages.title} className="space-y-4">{data.map(post => <li key={post.id}>
      <Card className="space-y-3 p-3.5 px-4.5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h2 className="min-w-0 text-lg leading-snug font-extrabold wrap-anywhere">{fa(post.title)}</h2>
          <Badge variant={post.status === "PUBLISHED" ? "ok" : "warn"}>{copy.states[post.status]}</Badge>
        </div>
        {authors && <p className="wrap-anywhere">{messages.authorLabel} {fa(authors[post.authorId])}</p>}
        <p className="text-sm text-muted-foreground">{copy.updated}: <time dateTime={post.updatedAt}>{formatPublicationDate(post.updatedAt)}</time></p>
        <div className="flex flex-wrap gap-2">
          {post.status === "PUBLISHED" && <Link href={`/posts/${encodeURIComponent(post.slug)}`} className={rowViewClass}>{copy.view}</Link>}
          {formLinks && <Link href={formLinks.edit(post.id)} className={rowEditClass}>{post.status === "DRAFT" ? copy.continueEdit : copy.edit}</Link>}
          {renderAction?.(post)}
        </div>
      </Card>
    </li>)}</ul>}
    {meta.total === 0 ? <Card className="min-h-64 p-6"><p role="status">{status ? copy.emptyStatus : messages.empty}</p></Card> : data.length === 0 ? <Card className="min-h-64 space-y-4 p-6"><p role="status">{copy.outOfRange}</p><Link href={href(1)} className={controlClass}>{copy.firstPage}</Link></Card> :
      <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} href={href} />}
  </section>;
}

export function AuthorPostsLoading({ admin = false }: { admin?: boolean }) {
  return <section className="min-h-64 space-y-4" aria-busy="true"><p role="status">{admin ? adminPostsMessages.loading : copy.loading}</p>{Array.from({ length: 10 }, (_, index) => <Card key={index} className="space-y-4 p-6"><Skeleton className="h-8 w-3/4 motion-reduce:animate-none" />{admin && <Skeleton className="h-6 w-1/2 motion-reduce:animate-none" />}<Skeleton className="h-6 w-1/2 motion-reduce:animate-none" /><Skeleton className="h-6 w-3/4 motion-reduce:animate-none" /></Card>)}</section>;
}

export function AuthorPostsUnavailable({ page, status, admin = false }: { page: number; status?: OwnPostStatusFilter; admin?: boolean }) {
  return <Card role="alert" className="min-h-64 space-y-4 p-6"><p>{admin ? adminPostsMessages.unavailable : copy.unavailable}</p><form method="get"><input type="hidden" name="page" value={page} />{status && <input type="hidden" name="status" value={status} />}<Button size="lg" type="submit" className="motion-reduce:transition-none">{copy.retry}</Button></form></Card>;
}

export function AuthorPostsDenied() {
  return <Card role="alert" className="min-h-64 space-y-4 p-6"><p>{copy.denied}</p><Link href="/dashboard" className={controlClass}>{copy.back}</Link></Card>;
}

export function AuthorPostsInvalidFilter({ href }: { href: string }) {
  return <Card role="alert" className="min-h-64 space-y-4 p-6"><p>{copy.invalidFilter}</p><Link href={href} className={controlClass}>{copy.showAll}</Link></Card>;
}
