"use client";

import Link from "next/link";
import { Eye } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { publicationMessages as copy } from "@/i18n/messages/publication.fa";
import { dashboardMessages as dashboardCopy } from "@/i18n/messages/dashboard.fa";
import { authorPostsMessages } from "@/i18n/messages/author-posts.fa";
import { formatPublicationDate } from "@/lib/publication-date";
import { publicationFailureMessage } from "@/lib/article-write";
import type { ArticleRecord, ArticleSaveResult } from "@/lib/article-form-contract";

export type PublicationAction = (id: string, status: "DRAFT" | "PUBLISHED") => Promise<ArticleSaveResult>;

export function PublicationControls({ article, action, busy, dirty, blocked, onPending, onSaved, onUncertain, readingHref, saveControl, deleteControl, production = false }: {
  article?: ArticleRecord; action?: PublicationAction; busy: boolean; dirty: boolean; blocked: boolean;
  onPending: (value: boolean) => void; onSaved: (post: ArticleRecord) => void; onUncertain: () => void;
  readingHref?: (slug: string) => string;
  saveControl: ReactNode;
  deleteControl?: ReactNode;
  production?: boolean;
}) {
  const messages = production
    ? {
        ...copy,
        title: copy.productionTitle,
        saveFirst: copy.productionSaveFirst,
        read: copy.productionRead,
        category: copy.productionCategory,
        confirmPublish: copy.productionConfirmPublish,
        confirmUnpublish: copy.productionConfirmUnpublish,
        publishHelp: copy.productionPublishHelp,
        unpublishHelp: copy.productionUnpublishHelp,
        published: copy.productionPublished,
        drafted: copy.productionDrafted,
        failed: copy.productionFailed,
        uncertain: copy.productionUncertain,
      }
    : copy;
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<"idle" | "pending" | "published" | "drafted" | "failed" | "uncertain">("idle");
  const [failureMessage, setFailureMessage] = useState("");
  const pending = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const publishing = !article || article.status !== "PUBLISHED";
  const target = publishing ? "PUBLISHED" : "DRAFT";
  const categoryMissing = publishing && article && article.categories.length === 0;
  const disabled = busy || blocked || dirty || categoryMissing || !action || !article;

  function cancel() { setConfirming(false); requestAnimationFrame(() => trigger.current?.focus()); }
  async function confirm() {
    if (disabled || pending.current || !article || !action) return;
    pending.current = true;
    setFeedback("pending");
    setFailureMessage("");
    onPending(true);
    try {
      const result = await action(article.id, target);
      if (result.state === "saved") {
        onSaved(result.post);
        setFeedback(publishing ? "published" : "drafted");
        setConfirming(false);
        toast(publishing ? messages.published : production ? dashboardCopy.publicationToasts.drafted : messages.drafted);
        requestAnimationFrame(() => trigger.current?.focus());
      }
      else if (result.state === "error") { setFailureMessage(publicationFailureMessage(result, messages.failed)); setFeedback("failed"); }
      else { setFeedback("uncertain"); onUncertain(); setConfirming(false); }
    } catch { setFeedback("uncertain"); onUncertain(); setConfirming(false); }
    finally { pending.current = false; onPending(false); }
  }

  return <>
    <div role="group" aria-label={copy.actions} className="sticky bottom-0 z-10 -mx-6 mt-6 flex flex-wrap gap-2 border-t border-border bg-card px-6 pt-4 pb-2 sm:-mx-8 sm:gap-4 sm:px-8">
      {deleteControl}
      <span aria-hidden="true" className="hidden flex-1 sm:block" />
      {saveControl}
      <Button size="md" className="min-h-11 w-full sm:w-auto" disabled={Boolean(disabled)} aria-haspopup="dialog" aria-expanded={confirming} onClick={event => { trigger.current = event.currentTarget; setFeedback("idle"); setConfirming(true); }}>{publishing ? copy.publish : copy.unpublish}</Button>
    </div>
    <section aria-label={messages.title} className="min-h-48 space-y-4 rounded-field border border-border bg-muted p-5 sm:p-6" aria-busy={feedback === "pending"}>
    <h2 className="text-lg font-extrabold leading-tight">{messages.title}</h2>
    {article && <p>{authorPostsMessages.states[article.status]}{article.publishedAt && <> · <time dateTime={article.publishedAt}>{formatPublicationDate(article.publishedAt)}</time></>}</p>}
    <p>{action ? (production ? copy.productionHelp : copy.preview) : copy.unavailable}</p>
    {!article ? <p>{messages.saveFirst}</p> : <>
      {dirty && <p>{copy.dirty}</p>}
      {categoryMissing && <p>{messages.category}</p>}
    </>}
    <Dialog open={confirming} onOpenChange={open => { if (!open && feedback !== "pending") cancel(); }} title={messages.confirmTitle} description={publishing ? messages.publishHelp : messages.unpublishHelp} dismissible={feedback !== "pending"}
      footer={<><Button data-autofocus="" size="md" variant={publishing ? "default" : "destructive"} style={publishing ? undefined : { backgroundColor: "var(--ribbon)" }} loading={feedback === "pending"} disabled={Boolean(disabled)} onClick={confirm}>{publishing ? messages.confirmPublish : messages.confirmUnpublish}</Button><Button size="md" variant="outline" disabled={feedback === "pending"} onClick={cancel}>{copy.cancel}</Button></>}>
      {feedback === "failed" && <p role="alert">{failureMessage || messages.failed}</p>}
      {feedback === "pending" && <p role="status">{copy.pending}</p>}
    </Dialog>
    {!confirming && (feedback === "failed" || feedback === "uncertain") && <p role="alert">{feedback === "failed" ? failureMessage || messages.failed : messages.uncertain}</p>}
    {!confirming && (feedback === "published" || feedback === "drafted") && <p role="status">{messages[feedback]}</p>}
    {article?.status === "PUBLISHED" && readingHref && <Link prefetch={false} href={readingHref(article.slug)} className="inline-flex min-h-11 items-center gap-2 rounded-control px-4 text-sm font-bold underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"><Eye aria-hidden="true" className="size-[18px]" strokeWidth={2} />{messages.read}</Link>}
  </section></>;
}
