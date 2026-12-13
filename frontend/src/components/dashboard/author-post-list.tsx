import Link from "next/link";
import type { ReactNode } from "react";
import { Eye, PenLine } from "lucide-react";
import { Pagination } from "@/components/ui/pagination";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { authorPostsMessages as copy, adminPostsMessages } from "@/i18n/messages/author-posts.fa";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";
import type { OwnPost, OwnPosts, OwnPostStatusFilter } from "@/lib/own-posts-contract";
import { articleFormMessages as formCopy } from "@/i18n/messages/article-form.fa";

const controlClass = "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-card px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
const createClass = "inline-flex min-h-11 items-center justify-center rounded-control bg-brand px-5 text-sm font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

// Mockup row actions: small outline «مشاهده» and small ghost «ویرایش», both
// with a 44px target and an 18px lucide icon.
const rowViewClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-border bg-card px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
const rowEditClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 text-sm font-bold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";

export type PostFilterCounts = { all?: number; published?: number; draft?: number };

export function AuthorPostFilters({ status, href, counts }: { status?: OwnPostStatusFilter; href: (status?: OwnPostStatusFilter) => string; counts?: PostFilterCounts }) {
  const tabs = ([
    { value: undefined, label: copy.all, count: counts?.all },
    { value: "PUBLISHED", label: copy.states.PUBLISHED, count: counts?.published },
    { value: "DRAFT", label: copy.states.DRAFT, count: counts?.draft },
  ] as const);
  return <div className="flex flex-wrap items-center gap-2">
    <span className="text-sm font-bold">{copy.filterLabel}</span>
    <nav aria-label={copy.statusFilters} className="flex flex-wrap gap-2">
      {tabs.map(({ value, label, count }) => <Link key={value ?? "all"} href={href(value)} aria-current={status === value ? "page" : undefined} className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${status === value ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-secondary"}`}>{label}{count !== undefined && <span className="nb-sticky inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold">{fa(count)}</span>}</Link>)}
    </nav>
  </div>;
}

export function AuthorPostList({ posts, href, status, formLinks, createHref, authors, renderAction }: { posts: OwnPosts; href: (page: number) => string; status?: OwnPostStatusFilter; formLinks?: { create?: string; edit: (id: string) => string }; createHref?: string; authors?: Record<string, string>; renderAction?: (post: OwnPost) => ReactNode }) {
  const messages = authors ? adminPostsMessages : copy;
  const { data, meta } = posts;
  return <section className="min-h-64 space-y-5" aria-label={messages.title}>
    {(formLinks?.create || createHref) && <Link href={formLinks?.create ?? createHref ?? "/dashboard/posts/new"} className={createClass}>{formLinks?.create ? formCopy.create : formCopy.productionCreate}</Link>}
    {data.length > 0 && <ul aria-label={messages.title} className="space-y-3">{data.map(post => <li key={post.id}>
      <article className="db-row grid gap-3 rounded-surface border border-border bg-card p-4 text-card-foreground sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4 sm:px-5">
        <div className="min-w-0 space-y-1">
          <h2 className="min-w-0 text-base leading-snug font-extrabold wrap-anywhere sm:text-lg">{fa(post.title)}</h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {authors && <span className="wrap-anywhere">{messages.authorLabel} {fa(authors[post.authorId])}</span>}
            <span>{copy.updated}: <time dateTime={post.updatedAt}>{formatPublicationDate(post.updatedAt)}</time></span>
          </p>
        </div>
        <Badge variant={post.status === "PUBLISHED" ? "ok" : "warn"} className="justify-self-start px-3 py-1 text-sm sm:justify-self-center">{copy.states[post.status]}</Badge>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {post.status === "PUBLISHED" && <Link href={`/posts/${encodeURIComponent(post.slug)}`} className={rowViewClass}><Eye aria-hidden="true" className="size-[18px]" strokeWidth={2} />{copy.view}</Link>}
          {formLinks && <Link href={formLinks.edit(post.id)} className={rowEditClass}><PenLine aria-hidden="true" className="size-[18px]" strokeWidth={2} />{post.status === "DRAFT" ? copy.continueEdit : copy.edit}</Link>}
          {renderAction?.(post)}
        </div>
      </article>
    </li>)}</ul>}
    {!authors && !renderAction && data.length > 0 && <p className="text-sm text-muted-foreground">{copy.adminOnlyDelete}</p>}
    {meta.total === 0 ? <div className="nb-sticky min-h-64 rounded-surface border border-border p-6 sm:p-8"><p role="status">{status ? copy.emptyStatus : messages.empty}</p></div> : data.length === 0 ? <div className="nb-sticky min-h-64 space-y-4 rounded-surface border border-border p-6 sm:p-8"><p role="status">{copy.outOfRange}</p><Link href={href(1)} className={controlClass}>{copy.firstPage}</Link></div> :
      <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} href={href} />}
  </section>;
}

export function AuthorPostsLoading({ admin = false }: { admin?: boolean }) {
  return <section className="min-h-64 space-y-3" aria-busy="true"><p role="status">{admin ? adminPostsMessages.loading : copy.loading}</p>{Array.from({ length: 10 }, (_, index) => <div key={index} aria-hidden="true" className="db-row grid gap-3 rounded-surface border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4 sm:px-5"><div className="space-y-2"><Skeleton className="h-6 w-3/4 motion-reduce:animate-none" /><Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />{admin && <Skeleton className="h-4 w-1/3 motion-reduce:animate-none" />}</div><Skeleton className="h-7 w-20 rounded-full motion-reduce:animate-none" /><div className="flex gap-2"><Skeleton className="h-11 w-24 motion-reduce:animate-none" /><Skeleton className="h-11 w-24 motion-reduce:animate-none" /></div></div>)}</section>;
}

export function AuthorPostsUnavailable({ page, status, admin = false }: { page: number; status?: OwnPostStatusFilter; admin?: boolean }) {
  return <div role="alert" className="nb-sticky min-h-64 space-y-4 rounded-surface border border-border p-6 sm:p-8"><p>{admin ? adminPostsMessages.unavailable : copy.unavailable}</p><form method="get"><input type="hidden" name="page" value={page} />{status && <input type="hidden" name="status" value={status} />}<Button size="lg" type="submit" className="motion-reduce:transition-none">{copy.retry}</Button></form></div>;
}

export function AuthorPostsDenied() {
  return <div role="alert" className="nb-sticky min-h-64 space-y-4 rounded-surface border border-border p-6 sm:p-8"><p>{copy.denied}</p><Link href="/dashboard" className={controlClass}>{copy.back}</Link></div>;
}

export function AuthorPostsInvalidFilter({ href }: { href: string }) {
  return <div role="alert" className="nb-sticky min-h-64 space-y-4 rounded-surface border border-border p-6 sm:p-8"><p>{copy.invalidFilter}</p><Link href={href} className={controlClass}>{copy.showAll}</Link></div>;
}
