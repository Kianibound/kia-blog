"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import {
  deleteCommentAction,
  updateOwnCommentAction,
} from "@/app/dashboard/comment-actions";
import { Button } from "@/components/ui/button";
import {
  DashboardActionButton,
  DashboardListRow,
  DashboardNotice,
} from "./dashboard-list-row";
import { CommentStatusChip } from "./comment-status-chip";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { commentErrorMessage, commentsMessages as copy } from "@/i18n/messages/comments.fa";
import { dashboardMessages as dashboardCopy } from "@/i18n/messages/dashboard.fa";
import {
  validateCommentText,
  type OwnComment,
} from "@/lib/comments-contract";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";

type EditState = "idle" | "saving" | "failed" | "uncertain";
type RemoveState = "idle" | "pending" | "failed" | "uncertain";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

export function ProductionOwnCommentList({
  comments: initialComments,
  csrfToken,
}: {
  comments: OwnComment[];
  csrfToken: string;
}) {
  const [comments, setComments] = useState(initialComments);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<OwnComment | null>(null);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState("");
  const [editState, setEditState] = useState<EditState>("idle");
  const [editFailure, setEditFailure] = useState("");
  const [removing, setRemoving] = useState<OwnComment | null>(null);
  const [removeState, setRemoveState] = useState<RemoveState>("idle");
  const [removeFailure, setRemoveFailure] = useState("");
  const pending = useRef(false);
  const router = useRouter();

  const busy = editState === "saving" || removeState === "pending";

  function startEdit(comment: OwnComment) {
    setEditing(comment);
    setDraft(comment.content);
    setDraftError("");
    setEditState("idle");
    setEditFailure("");
    setNotice("");
  }

  function stopEdit() {
    setEditing(null);
    setEditState("idle");
    setEditFailure("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || pending.current || editState === "uncertain") return;
    const id = editing.id;
    const invalid = validateCommentText(draft);
    setDraftError(invalid ? copy.required : "");
    if (invalid) {
      event.currentTarget.querySelector("textarea")?.focus();
      return;
    }
    pending.current = true;
    setEditState("saving");
    setEditFailure("");
    try {
      const result = await updateOwnCommentAction(id, draft.trim(), csrfToken);
      if (result.state === "success" && result.value) {
        const updated = result.value;
        setComments((current) => current.map((item) => (item.id === id ? updated : item)));
        setEditing(null);
        setEditState("idle");
        setNotice(copy.own.updated);
      } else if (result.state === "failure") {
        setEditState("failed");
        setEditFailure(commentErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setEditState("failed");
        setEditFailure(copy.csrf);
      } else {
        setEditState("uncertain");
      }
    } catch {
      setEditState("uncertain");
    } finally {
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
        // Soft delete: the row stays in the list with its
        // «حذف شده توسط نویسنده کامنت» status; replies mirror it.
        const deletedAt = new Date().toISOString();
        setComments((current) =>
          current.map((item) =>
            item.id === target.id || item.parentId === target.id
              ? { ...item, deletedAt, deletedBy: "AUTHOR" as const }
              : item,
          ),
        );
        setRemoving(null);
        router.refresh();
        setRemoveState("idle");
        setNotice(copy.own.removed);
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
      <DashboardNotice message={notice} />
      <ul className="space-y-3">
        {comments.map((comment) => (
          <DashboardListRow
            key={comment.id}
            actions={
              comment.deletedAt ? undefined : (
              <>
                <DashboardActionButton
                  variant="outline"
                  disabled={busy}
                  aria-haspopup="dialog"
                  onClick={() => startEdit(comment)}
                >
                  <Pencil aria-hidden="true" strokeWidth={2} />
                  {copy.own.edit}
                </DashboardActionButton>
                <DashboardActionButton
                  variant="destructive-outline"
                  disabled={busy}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setRemoving(comment);
                    setRemoveState("idle");
                    setRemoveFailure("");
                  }}
                >
                  <Trash2 aria-hidden="true" strokeWidth={2} />
                  {copy.own.remove}
                </DashboardActionButton>
              </>
              )
            }
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <time dateTime={comment.createdAt} className="text-sm text-muted-foreground">
                  {formatPublicationDate(comment.createdAt)}
                </time>
                <CommentStatusChip
                  status={comment.status}
                  deletedAt={comment.deletedAt}
                  deletedBy={comment.deletedBy}
                />
              </div>
              <p className="whitespace-pre-wrap wrap-anywhere">{fa(comment.content)}</p>
            </div>
          </DashboardListRow>
        ))}
      </ul>

      <Dialog
        open={Boolean(editing)}
        title={copy.own.editTitle}
        dismissible={editState !== "saving"}
        onOpenChange={(open) => {
          if (!open && !pending.current) stopEdit();
        }}
      >
        <form noValidate className="space-y-4" aria-busy={editState === "saving"} onSubmit={(event) => void save(event)}>
          <Field label={copy.article.label} htmlFor="own-comment-text">
            <Textarea
              id="own-comment-text"
              value={draft}
              disabled={editState === "saving" || editState === "uncertain"}
              aria-invalid={Boolean(draftError)}
              aria-describedby="own-comment-edit-notice own-comment-error"
              onChange={(event) => {
                setDraft(event.target.value);
                setDraftError("");
                if (editState === "failed") setEditState("idle");
              }}
            />
          </Field>
          <p id="own-comment-edit-notice" className="nb-sticky rounded-surface p-4 text-sm font-bold shadow-sm">
            {copy.own.editNotice}
          </p>
          <p id="own-comment-error" className="min-h-6 text-sm text-destructive">{draftError}</p>
          {editState === "failed" && (
            <p role="alert" className="text-sm text-destructive">{editFailure}</p>
          )}
          {editState === "uncertain" && (
            <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button size="md" variant="outline" type="button" disabled={editState === "saving"} onClick={stopEdit}>
              {copy.own.cancel}
            </Button>
            <Button size="md" type="submit" disabled={editState === "saving" || editState === "uncertain"} className="motion-reduce:transition-none">
              {editState === "saving" ? copy.own.saving : copy.own.save}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(removing)}
        title={copy.own.removeTitle}
        description={copy.own.removeDescription}
        dismissible={removeState !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setRemoving(null);
        }}
        footer={
          <>
            <Button data-autofocus="" size="md" variant="outline" disabled={removeState === "pending"} onClick={() => setRemoving(null)}>
              {copy.own.cancel}
            </Button>
            <Button size="md" variant="destructive" className={ribbonClass} loading={removeState === "pending"} disabled={removeState === "pending" || removeState === "uncertain"} onClick={() => void remove()}>
              {copy.own.confirmRemove}
            </Button>
          </>
        }
      >
        {removeState === "pending" && <p role="status">{copy.own.removing}</p>}
        {removeState === "failed" && <p role="alert" className="text-sm text-destructive">{removeFailure}</p>}
        {removeState === "uncertain" && <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>}
      </Dialog>
    </div>
  );
}
