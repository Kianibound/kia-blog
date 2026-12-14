"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FlaskConical, Reply, RotateCcw, Trash2, X } from "lucide-react";
import {
  approveCommentAction,
  deleteCommentAction,
  rejectCommentAction,
  replyCommentAction,
  seedSampleCommentsAction,
} from "@/app/dashboard/comment-actions";
import { Button } from "@/components/ui/button";
import {
  DashboardActionButton,
  DashboardChip,
  DashboardEmptyState,
  DashboardListRow,
  DashboardNotice,
} from "./dashboard-list-row";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { commentErrorMessage, commentsMessages as copy } from "@/i18n/messages/comments.fa";
import { CommentStatusChip } from "./comment-status-chip";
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
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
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

  const busy = approvingId !== null || rejectingId !== null || seeding || removeState === "pending" || replyPending;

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

  // Rejection mirrors approval: version-conditional, never retried stale.
  async function reject(comment: AdminComment) {
    if (pending.current) return;
    pending.current = true;
    setRejectingId(comment.id);
    setFailure(null);
    setNotice("");
    try {
      const result = await rejectCommentAction(comment.id, comment.version, csrfToken);
      if (result.state === "success" && result.value) {
        const rejected = result.value;
        setComments((current) => current.map((item) => (item.id === rejected.id ? rejected : item)));
        setNotice(copy.admin.rejectedNotice);
        toast(copy.admin.rejectedNotice);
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
      setRejectingId(null);
      pending.current = false;
    }
  }

  // Admin-only test seed: labelled PENDING samples on the latest article.
  async function seedSamples() {
    if (pending.current) return;
    pending.current = true;
    setSeeding(true);
    setFailure(null);
    setNotice("");
    try {
      const result = await seedSampleCommentsAction(csrfToken);
      if (result.state === "success" && result.value) {
        const created = result.value;
        setComments((current) => [...created, ...current]);
        setNotice(copy.admin.sampleSeeded);
        toast(copy.admin.sampleSeeded);
        router.refresh();
      } else if (result.state === "failure") {
        setNotice("");
        toast(commentErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        toast(copy.csrf);
      } else {
        toast(copy.uncertain);
        router.refresh();
      }
    } catch {
      toast(copy.uncertain);
      router.refresh();
    } finally {
      setSeeding(false);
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
        // Soft delete: rows stay with their deleted status. The
        // admin deleting another user's comment reads «حذف شده توسط
        // ادمین»; replies mirror the same deletion.
        const deletedAt = new Date().toISOString();
        setComments((current) =>
          current.map((item) =>
            item.id === target.id || item.parentId === target.id
              ? { ...item, deletedAt, deletedBy: "ADMIN" as const }
              : item,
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{copy.admin.sampleSeedHint}</p>
        <DashboardActionButton
          variant="outline"
          disabled={busy}
          loading={seeding}
          onClick={() => void seedSamples()}
        >
          <FlaskConical aria-hidden="true" strokeWidth={2} />
          {seeding ? copy.admin.sampleSeeding : copy.admin.sampleSeed}
        </DashboardActionButton>
      </div>
      <DashboardNotice message={notice} />
      {comments.length === 0 ? (
        <DashboardEmptyState>{copy.admin.empty}</DashboardEmptyState>
      ) : (
      <ul className="space-y-3">
        {comments.map((comment) => (
          <DashboardListRow
            key={comment.id}
            actions={
              <>
                <DashboardActionButton
                  variant="brand"
                  disabled={
                    busy ||
                    comment.deletedAt !== null ||
                    comment.status !== "PENDING" ||
                    (failure?.id === comment.id && failure.stale)
                  }
                  onClick={() => void approve(comment)}
                >
                  <Check aria-hidden="true" strokeWidth={2} />
                  {approvingId === comment.id ? copy.admin.approving : copy.admin.approve}
                </DashboardActionButton>
                <DashboardActionButton
                  variant="warning-outline"
                  disabled={
                    busy ||
                    comment.deletedAt !== null ||
                    comment.status !== "PENDING" ||
                    (failure?.id === comment.id && failure.stale)
                  }
                  onClick={() => void reject(comment)}
                >
                  <X aria-hidden="true" strokeWidth={2} />
                  {rejectingId === comment.id ? copy.admin.rejecting : copy.admin.reject}
                </DashboardActionButton>
                {!comment.parentId && (
                  <DashboardActionButton
                    variant="outline"
                    disabled={busy || comment.deletedAt !== null || comment.status !== "APPROVED"}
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
                  </DashboardActionButton>
                )}
                <DashboardActionButton
                  variant="destructive"
                  disabled={busy || comment.deletedAt !== null}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setRemoving(comment);
                    setRemoveState("idle");
                    setRemoveFailure("");
                  }}
                >
                  <Trash2 aria-hidden="true" strokeWidth={2} />
                  {copy.admin.remove}
                </DashboardActionButton>
              </>
            }
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold wrap-anywhere">{fa(comment.authorName)}</p>
                {comment.parentId && (
                  <DashboardChip variant="category" sticky>
                    {copy.admin.replyBadge}
                  </DashboardChip>
                )}
                <CommentStatusChip
                  status={comment.status}
                  deletedAt={comment.deletedAt}
                  deletedBy={comment.deletedBy}
                />
              </div>
              <time dateTime={comment.createdAt} className="block text-sm text-muted-foreground">
                {formatPublicationDate(comment.createdAt)}
              </time>
              <p className="whitespace-pre-wrap wrap-anywhere">{fa(comment.content)}</p>
              {!comment.parentId && comment.deletedAt === null && comment.status === "PENDING" && (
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
            </div>
          </DashboardListRow>
        ))}
      </ul>
      )}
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
