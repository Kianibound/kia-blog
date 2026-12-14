"use client";

import Link from "next/link";
import { Eye } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { publicationMessages as copy } from "@/i18n/messages/publication.fa";
import { dashboardMessages as dashboardCopy } from "@/i18n/messages/dashboard.fa";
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

  const hints = !article
    ? [messages.saveFirst]
    : [
        ...(dirty ? [copy.dirty] : []),
        ...(categoryMissing ? [messages.category] : []),
      ];

  return <>
    {/* Sticky action bar: hints sit on the same row at the inline-start
        (right in RTL); save/publish stay at the opposite end. */}
    <div role="group" aria-label={copy.actions} className="sticky bottom-0 z-10 -mx-6 mt-6 flex flex-wrap items-center gap-2 border-t border-border bg-card px-4 pt-3 pb-2 sm:-mx-8 sm:gap-4 sm:px-8 sm:pt-4">
      {/* Hint slot is always reserved (one line minimum, flex-1 on
          desktop) so appearing/disappearing hints never shift the
          buttons horizontally; on mobile it is one compact line. */}
      <div
        id="publication-hint"
        aria-hidden={hints.length === 0}
        className="min-h-5 min-w-0 basis-full space-y-1 sm:min-h-6 sm:basis-auto sm:flex-1"
      >
        {hints.map((hint) => (
          <p key={hint} className="text-xs leading-5 text-muted-foreground sm:text-sm sm:leading-6">{hint}</p>
        ))}
      </div>
      {deleteControl}
      {saveControl}
      <Button size="md" className="min-h-11 flex-1 sm:flex-none" disabled={Boolean(disabled)} aria-haspopup="dialog" aria-expanded={confirming} aria-describedby={hints.length > 0 ? "publication-hint" : undefined} onClick={event => { trigger.current = event.currentTarget; setFeedback("idle"); setConfirming(true); }}>{publishing ? copy.publish : copy.unpublish}</Button>
    </div>
    {article?.status === "PUBLISHED" && readingHref && <p><Link prefetch={false} href={readingHref(article.slug)} className="inline-flex min-h-11 items-center gap-2 rounded-control px-4 text-sm font-bold underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"><Eye aria-hidden="true" className="size-[18px]" strokeWidth={2} />{messages.read}</Link></p>}
    <Dialog open={confirming} onOpenChange={open => { if (!open && feedback !== "pending") cancel(); }} title={messages.confirmTitle} description={publishing ? messages.publishHelp : messages.unpublishHelp} dismissible={feedback !== "pending"}
      footer={<><Button data-autofocus="" size="md" variant={publishing ? "default" : "destructive"} style={publishing ? undefined : { backgroundColor: "var(--ribbon)" }} loading={feedback === "pending"} disabled={Boolean(disabled)} onClick={confirm}>{publishing ? messages.confirmPublish : messages.confirmUnpublish}</Button><Button size="md" variant="outline" disabled={feedback === "pending"} onClick={cancel}>{copy.cancel}</Button></>}>
      {feedback === "failed" && <p role="alert">{failureMessage || messages.failed}</p>}
      {feedback === "pending" && <p role="status">{copy.pending}</p>}
    </Dialog>
    {!confirming && (feedback === "failed" || feedback === "uncertain") && <p role="alert">{feedback === "failed" ? failureMessage || messages.failed : messages.uncertain}</p>}
    {!confirming && (feedback === "published" || feedback === "drafted") && <p role="status">{messages[feedback]}</p>}
  </>;
}
