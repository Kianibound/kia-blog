"use server";

import {
  parseOwnComment,
  validateCommentText,
  type CommentMutationOutcome,
  type OwnComment,
} from "@/lib/comments-contract";
import { revalidatePath } from "next/cache";
import { runCommentMutation } from "@/lib/comment-mutations";

/** Public article comment submission; Nest stores it as PENDING. */
export async function submitArticleCommentAction(
  postId: string,
  content: string,
  csrfToken: string,
): Promise<CommentMutationOutcome<OwnComment>> {
  if (typeof postId !== "string" || !postId.trim() || validateCommentText(content))
    return { state: "failure", reason: "validation" };
  const outcome = await runCommentMutation<OwnComment>({
    csrfToken,
    method: "POST",
    path: `/posts/${encodeURIComponent(postId)}/comments`,
    body: { content: content.trim() },
    parse: parseOwnComment,
  });
  if (outcome.state === "success") {
    // The new PENDING comment must appear in «کامنت‌های من» at once:
    // purge the dashboard paths so a prefetched/cached dashboard
    // never serves the list without it.
    revalidatePath("/dashboard/my-comments");
    revalidatePath("/dashboard/comments");
    revalidatePath("/dashboard");
  }
  return outcome;
}
