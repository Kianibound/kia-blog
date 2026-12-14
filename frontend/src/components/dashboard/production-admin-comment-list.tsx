"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Reply, RotateCcw, Trash2 } from "lucide-react";
import {
  approveCommentAction,
  deleteCommentAction,
  replyCommentAction,
} from "@/app/dashboard/comment-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { commentErrorMessage, commentsMessages as copy } from "@/i18n/messages/comments.fa";
import { dashboardMessages as dashboardCopy } from "@/i18n/messages/dashboard.fa";
import type { AdminComment } from "@/lib/comments-contract";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";

type RowFailure = { id: string; message: string; stale: boolean };

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

export function ProductionAdminCommentList({
  comments: initialComments,
  csrfToken,
}: {
  comments: AdminComment[];
  csrfToken: string;
}) {
  const router = useRouter();
  const [comments, setComments] = useState(initialComments);
  const [notice, setNotice] = useState("");
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<RowFailure | null>(null);
  const [removing, setRemoving] = useState<AdminComment | null>(null);
  const [removeState, setRemoveState] = useState<"idle" | "pending" | "failed" | "uncertain">("idle");
  const [removeFailure, setRemoveFailure] = useState("");
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyPending, setReplyPending] = useState(false);
  const [replyFailure, setReplyFailure] = useState("");
  // Uncertain reply: may already exist server-side; never resubmittable.
  const [replyUncertainId, setReplyUncertainId] = useState<string | null>(null);
  const pending = useRef(false);

  const busy = approvingId !== null || removeState === "pending" || replyPending;

  // Approval never retries a stale version: the reviewer reloads and decides again.
  async function approve(comment: AdminComment) {
    if (pending.current) return;
    pending.current = true;
    setApprovingId(comment.id);
    setFailure(null);
    setNotice("");
    try {
      const result = await approveCommentAction(comment.id, comment.version, csrfToken);
      if (result.state === "success" && result.value) {
        const approved = result.value;
        setComments((current) => current.map((item) => (item.id === approved.id ? approved : item)));
        setNotice(copy.admin.approvedNotice);
        toast(dashboardCopy.commentToasts.approved);
      } else if (result.state === "failure") {
        setFailure({
          id: comment.id,
          message: result.reason === "conflict" ? copy.admin.stale : commentErrorMessage(result.reason),
          stale: result.reason === "conflict",
        });
      } else if (result.state === "csrf") {
        setFailure({ id: comment.id, message: copy.csrf, stale: false });
      } else {
        setFailure({ id: comment.id, message: copy.uncertain, stale: true });
      }
    } catch {
      setFailure({ id: comment.id, message: copy.uncertain, stale: true });
    } finally {
      setApprovingId(null);
      pending.current = false;
    }
  }

  // An ADMIN reply is born APPROVED on Nest, so it joins the list at once.
  async function submitReply(comment: AdminComment) {
    if (pending.current || !replyDraft.trim()) return;
    if (replyUncertainId === comment.id) return;
    pending.current = true;
    setReplyPending(true);
    setReplyFailure("");
    setNotice("");
    try {
      const result = await replyCommentAction(comment.id, replyDraft, csrfToken);
      if (result.state === "success" && result.value) {
        const reply = result.value;
        setComments((current) => [reply, ...current]);
        setReplyingId(null);
        setReplyDraft("");
        setNotice(copy.admin.repliedNotice);
        toast(copy.admin.repliedToast);
        router.refresh();
      } else if (result.state === "failure") {
        setReplyFailure(commentErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setReplyFailure(copy.csrf);
      } else {
        setReplyUncertainId(comment.id);
        setReplyFailure(copy.admin.replyUncertain);
      }
    } catch {
      setReplyUncertainId(comment.id);
      setReplyFailure(copy.admin.replyUncertain);
    } finally {
      setReplyPending(false);
      pending.current = false;
    }
  }

  async function remove() {
    if (!removing || pending.current || removeState === "uncertain") return;
    const target = removing;
    pending.current = true;
    setRemoveState("pending");
    setRemoveFailure("");
    try {
      const result = await deleteCommentAction(target.id, csrfToken);
      if (result.state === "success") {
        // Nest cascades replies; mirror that locally at once.
        setComments((current) =>
          current.filter(
            (item) => item.id !== target.id && item.parentId !== target.id,
          ),
        );
        setRemoving(null);
        router.refresh();
        setRemoveState("idle");
        setNotice(copy.admin.removed);
        toast(dashboardCopy.commentToasts.removed);
      } else if (result.state === "failure") {
        setRemoveState("failed");
        setRemoveFailure(commentErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setRemoveState("failed");
        setRemoveFailure(copy.csrf);
      } else {
        setRemoveState("uncertain");
      }
    } catch {
      setRemoveState("uncertain");
    } finally {
      pending.current = false;
    }
  }

  return (
    <div className="space-y-4">
      <p
        role="status"
        aria-live="polite"
        className={notice ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm" : "min-h-6"}
      >
        {notice}
      </p>
      <ul className="space-y-3">
        {comments.map((comment) => (
          <li key={comment.id} className="db-row space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-bold wrap-anywhere">{fa(comment.authorName)}</p>
              <span className="flex flex-wrap items-center gap-2">
                {comment.parentId && (
                  <Badge variant="category" className="nb-sticky shadow-sm">
                    {copy.admin.replyBadge}
                  </Badge>
                )}
                <Badge
                  variant={comment.status === "PENDING" ? "warn" : "ok"}
                  className={comment.status === "PENDING" ? "nb-sticky shadow-sm" : undefined}
                >
                  {comment.status === "PENDING" ? copy.admin.pending : copy.admin.approved}
                </Badge>
              </span>
            </div>
            <time dateTime={comment.createdAt} className="block text-sm text-muted-foreground">
              {formatPublicationDate(comment.createdAt)}
            </time>
            {/* Text first (start/right in RTL), actions on the end/left in
                one line aligned with the first text line; on mobile the
                buttons wrap below the text. */}
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <p className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere">{fa(comment.content)}</p>
              <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
                <Button
                  size="md"
                  variant="brand"
                  disabled={
                    busy ||
                    comment.status === "APPROVED" ||
                    (failure?.id === comment.id && failure.stale)
                  }
                  onClick={() => void approve(comment)}
                >
                  <Check aria-hidden="true" strokeWidth={2} />
                  {approvingId === comment.id ? copy.admin.approving : copy.admin.approve}
                </Button>
                {!comment.parentId && (
                  <Button
                    size="md"
                    variant="outline"
                    disabled={busy || comment.status === "PENDING"}
                    aria-expanded={replyingId === comment.id}
                    aria-describedby={
                      comment.status === "PENDING"
                        ? `reply-hint-${comment.id}`
                        : undefined
                    }
                    onClick={() => {
                      setReplyingId(replyingId === comment.id ? null : comment.id);
                      setReplyDraft("");
                      setReplyFailure("");
                    }}
                  >
                    <Reply aria-hidden="true" strokeWidth={2} />
                    {copy.admin.reply}
                  </Button>
                )}
                <Button
                  size="md"
                  variant="destructive"
                  disabled={busy}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setRemoving(comment);
                    setRemoveState("idle");
                    setRemoveFailure("");
                  }}
                >
                  <Trash2 aria-hidden="true" strokeWidth={2} />
                  {copy.admin.remove}
                </Button>
              </div>
            </div>
            {!comment.parentId && comment.status === "PENDING" && (
              <p id={`reply-hint-${comment.id}`} className="text-sm text-muted-foreground">
                {copy.admin.replyApproveFirst}
              </p>
            )}
            {replyingId === comment.id && (
              <div className="space-y-3">
                <label className="block space-y-2">
                  <span className="text-sm font-bold">{copy.admin.replyLabel}</span>
                  <Textarea
                    autoFocus
                    value={replyDraft}
                    placeholder={copy.admin.replyPlaceholder}
                    disabled={replyPending}
                    onChange={(event) => setReplyDraft(event.target.value)}
                  />
                </label>
                {replyFailure && (
                  <div role="alert" className="space-y-3">
                    <p className="text-sm text-destructive">{replyFailure}</p>
                    {replyUncertainId === comment.id && (
                      <Button size="md" variant="outline" onClick={() => router.refresh()}>
                        <RotateCcw aria-hidden="true" strokeWidth={2} />
                        {copy.admin.reload}
                      </Button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="md"
                    variant="brand"
                    loading={replyPending}
                    disabled={
                      replyPending ||
                      !replyDraft.trim() ||
                      replyUncertainId === comment.id
                    }
                    onClick={() => void submitReply(comment)}
                  >
                    {replyPending ? copy.admin.replying : copy.admin.replySubmit}
                  </Button>
                  <Button
                    size="md"
                    variant="outline"
                    disabled={replyPending}
                    onClick={() => {
                      setReplyingId(null);
                      setReplyDraft("");
                      setReplyFailure("");
                    }}
                  >
                    {copy.admin.cancel}
                  </Button>
                </div>
              </div>
            )}
            {failure?.id === comment.id && (
              <div role="alert" className="space-y-3">
                <p className="text-sm text-destructive">{failure.message}</p>
                {failure.stale && (
                  <Button size="md" variant="outline" onClick={() => router.refresh()}>
                    <RotateCcw aria-hidden="true" strokeWidth={2} />
                    {copy.admin.reload}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={Boolean(removing)}
        title={copy.admin.removeTitle}
        description={copy.admin.removeDescription}
        dismissible={removeState !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setRemoving(null);
        }}
        footer={
          <>
            <Button data-autofocus="" size="md" variant="outline" disabled={removeState === "pending"} onClick={() => setRemoving(null)}>
              {copy.admin.cancel}
            </Button>
            <Button size="md" variant="destructive" className={ribbonClass} loading={removeState === "pending"} disabled={removeState === "pending" || removeState === "uncertain"} onClick={() => void remove()}>
              {copy.admin.confirmRemove}
            </Button>
          </>
        }
      >
        {removeState === "pending" && <p role="status">{copy.admin.removing}</p>}
        {removeState === "failed" && <p role="alert" className="text-sm text-destructive">{removeFailure}</p>}
        {removeState === "uncertain" && <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>}
      </Dialog>
    </div>
  );
}
