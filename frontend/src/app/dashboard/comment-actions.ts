"use server";

import {
  approveVersionIsValid,
  parseAdminComment,
  parseOwnComment,
  validateCommentText,
  type AdminComment,
  type CommentMutationOutcome,
  type OwnComment,
} from "@/lib/comments-contract";
import { revalidatePath } from "next/cache";
import { runCommentMutation } from "@/lib/comment-mutations";

/**
 * Approved comments live in the article ISR payload. The moderation
 * actions know only the comment id (no slug), so purge the article
 * route pattern; pages regenerate on next visit with fresh comments.
 */
function revalidateArticles<T extends { state: string }>(outcome: T): T {
  if (outcome.state === "success") {
    revalidatePath("/posts/[slug]", "page");
    revalidatePath("/dashboard/comments");
    revalidatePath("/dashboard/my-comments");
    revalidatePath("/dashboard");
  }
  return outcome;
}

function isCommentId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Owner edit: Nest returns the comment as PENDING with a new version. */
export async function updateOwnCommentAction(
  id: string,
  content: string,
  csrfToken: string,
): Promise<CommentMutationOutcome<OwnComment>> {
  if (!isCommentId(id) || validateCommentText(content))
    return { state: "failure", reason: "validation" };
  return revalidateArticles(await runCommentMutation<OwnComment>({
    csrfToken,
    method: "PATCH",
    path: `/comments/${encodeURIComponent(id)}`,
    body: { content: content.trim() },
    parse: (payload) => {
      const comment = parseOwnComment(payload);
      return comment && comment.id === id ? comment : null;
    },
  }));
}

/** Owner or ADMIN delete; Nest cascades the comment's replies. */
export async function deleteCommentAction(
  id: string,
  csrfToken: string,
): Promise<CommentMutationOutcome> {
  if (!isCommentId(id)) return { state: "failure", reason: "validation" };
  return revalidateArticles(await runCommentMutation({
    csrfToken,
    method: "DELETE",
    path: `/comments/${encodeURIComponent(id)}`,
  }));
}

/** Version-conditional approval; a stale version is a 409 and changes nothing. */
export async function approveCommentAction(
  id: string,
  version: number,
  csrfToken: string,
): Promise<CommentMutationOutcome<AdminComment>> {
  if (!isCommentId(id) || !approveVersionIsValid(version))
    return { state: "failure", reason: "validation" };
  return revalidateArticles(await runCommentMutation<AdminComment>({
    csrfToken,
    method: "PATCH",
    path: `/admin/comments/${encodeURIComponent(id)}/approve`,
    body: { version },
    // Success only for the exact comment, now APPROVED.
    parse: (payload) => {
      const comment = parseAdminComment(payload);
      return comment && comment.id === id && comment.status === "APPROVED"
        ? comment
        : null;
    },
  }));
}

/**
 * ADMIN reply from the moderation list. Nest creates an ADMIN reply as
 * APPROVED, so it is published immediately; the returned row is the
 * admin-comment projection the list renders.
 */
export async function replyCommentAction(
  id: string,
  content: string,
  csrfToken: string,
): Promise<CommentMutationOutcome<AdminComment>> {
  if (!isCommentId(id) || validateCommentText(content))
    return { state: "failure", reason: "validation" };
  return revalidateArticles(await runCommentMutation<AdminComment>({
    csrfToken,
    method: "POST",
    path: `/comments/${encodeURIComponent(id)}/replies`,
    body: { content: content.trim() },
    // Success only for an APPROVED reply attached to this parent; a
    // PENDING or mis-parented row is uncertain, never "published".
    parse: (payload) => {
      const comment = parseAdminComment(payload);
      return comment &&
        comment.status === "APPROVED" &&
        comment.parentId === id
        ? comment
        : null;
    },
  }));
}
