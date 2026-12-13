"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { parseArticleWrite, type ArticleDeleteResult, type ArticleSaveResult } from "@/lib/article-form-contract";
import { articleFormMessages as copy, deleteArticleMessages as deleteCopy } from "@/i18n/messages/article-form.fa";
import {
  articleWriteMethod,
  articleWritePath,
  buildArticleWritePayload,
  buildStatusPayload,
  mutationErrorResult,
  type ArticleStatusPayload,
  type ArticleWritePayload,
} from "@/lib/article-write";
import { handleAuthenticatedMutation } from "@/lib/session/server";
import { fa } from "@/lib/utils";

/** Article writes run against a slow stack; give the round-trip room. */
const WRITE_TIMEOUT_MS = 30000;

async function mutationRequest(csrfToken: string): Promise<Request> {
  const requestHeaders = await headers();
  return new Request("http://session.internal/article", {
    method: "POST",
    headers: {
      origin: requestHeaders.get("origin") ?? "",
      "x-csrf-token": csrfToken,
    },
  });
}

function faNumber(value: string): string {
  return fa(Number(value).toLocaleString("en-US").replace(/,/g, "٬"));
}

/**
 * Maps the backend's specific rejection reasons to exact Persian messages.
 * The raw backend body is never shown; unknown reasons keep the generic
 * message. This is what was missing when valid source links were blamed
 * for an invisible document-size rejection.
 */
function specificWriteError(status: number, body: unknown): string {
  const raw =
    typeof body === "object" && body !== null && "message" in body
      ? (body as { message: unknown }).message
      : undefined;
  const messages = (Array.isArray(raw) ? raw : [raw]).filter(
    (item): item is string => typeof item === "string",
  );
  for (const message of messages) {
    let match = /\[document-too-large bytes=(\d+) limit=(\d+)\]/.exec(message);
    if (match)
      return `${copy.documentTooLarge} حجم متن ${faNumber(match[1])} بایت است و حد مجاز ${faNumber(match[2])} بایت است؛ بخشی از متن یا قالب‌بندی‌ها را کم کنید.`;
    match = /\[document-too-many-nodes nodes=(\d+) limit=(\d+)\]/.exec(message);
    if (match)
      return `${copy.documentTooManyNodes} تعداد بخش‌های متن ${faNumber(match[1])} است و حد مجاز ${faNumber(match[2])} است.`;
    match = /\[invalid-link[^\]]* href=([^\]]*)\]/.exec(message);
    if (match) return `${copy.invalidLinkNamed} ${match[1]}`;
    if (/\[(invalid-node|invalid-mark|duplicate-mark|invalid-marks|invalid-image|invalid-text|invalid-attrs|invalid-heading-level|empty-node|unexpected-keys|document-too-deep)/.test(message))
      return copy.invalidDocumentDetail;
    match = /^Slug "([^"]+)" is already used/.exec(message);
    if (match) return `${copy.slugConflict} (${match[1]})`;
    if (message.startsWith("The slug of a published article"))
      return copy.slugLocked;
    if (message.includes("published article requires at least one category"))
      return copy.categoryRequired;
    if (message.startsWith("coverAlt") || message.includes("cover image"))
      return copy.coverInvalid;
    if (message.startsWith("slug must") || message.startsWith("slug must be"))
      return copy.slugInvalid;
    if (message.startsWith("description must"))
      return copy.descriptionTooLong;
    if (message.startsWith("coverAlt must"))
      return copy.coverAltTooLong;
    if (message.startsWith("title must") || message.startsWith("title should"))
      return copy.titleInvalid;
  }
  if (status === 409) return copy.conflict;
  if (status === 413) return copy.documentTooLarge;
  return copy.badRequest;
}

async function readWriteResponse(response: Response): Promise<ArticleSaveResult> {
  if (response.status >= 500)
    return {
      state: "uncertain",
      message: `خطای سرور (وضعیت ${fa(response.status)}). ورودی‌ها حفظ شده‌اند؛ پیش از تلاش دوباره، فهرست مقاله‌ها را بررسی کنید.`,
    };
  if (response.status === 403)
    return { state: "error", message: copy.forbidden };
  if (response.status === 404)
    return { state: "error", message: copy.notFound };
  if (response.status === 400 || response.status === 409 || response.status === 413) {
    const body: unknown = await response.json().catch(() => null);
    return {
      state: "error",
      message: specificWriteError(response.status, body),
    };
  }
  if (!response.ok) return { state: "error" };
  try {
    const post = parseArticleWrite(await response.json());
    // Public reads are fetch-cached (60s); drop the public cache now so a
    // publish/edit/unpublish shows immediately instead of within a minute.
    revalidatePath("/", "layout");
    return { state: "saved", post };
  } catch {
    return {
      state: "uncertain",
      message: `پاسخ ذخیره خوانده نشد (وضعیت ${fa(response.status)}). ورودی‌ها حفظ شده‌اند؛ پیش از تلاش دوباره، فهرست مقاله‌ها را بررسی کنید.`,
    };
  }
}

export async function saveArticleAction(
  id: string | undefined,
  input: ArticleWritePayload,
  csrfToken: string,
): Promise<ArticleSaveResult> {
  try {
    const payload = buildArticleWritePayload({
      title: input.title,
      slug: input.slug,
      description: input.description,
      ...(input.contentDocument !== undefined
        ? { document: input.contentDocument }
        : { content: input.content }),
      categoryIds: input.categoryIds,
      tagIds: input.tagIds,
      ...(input.coverMediaId !== undefined
        ? { coverMediaId: input.coverMediaId }
        : {}),
      ...(input.coverAlt !== undefined ? { coverAlt: input.coverAlt } : {}),
    });
    const request = await mutationRequest(csrfToken);
    let writeResponse: Response | null = null;
    await handleAuthenticatedMutation(request, async ({ mutate }) => {
      writeResponse = await mutate(articleWritePath(id), {
        method: articleWriteMethod(id),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
      });
      return writeResponse;
    });
    return writeResponse
      ? readWriteResponse(writeResponse)
      : { state: "uncertain" };
  } catch (error) {
    return mutationErrorResult(error, copy.productionCsrfError, copy.timeout);
  }
}

export async function updateArticleStatusAction(
  id: string,
  status: ArticleStatusPayload["status"],
  csrfToken: string,
): Promise<ArticleSaveResult> {
  if (status !== "DRAFT" && status !== "PUBLISHED") return { state: "error" };
  try {
    const request = await mutationRequest(csrfToken);
    let writeResponse: Response | null = null;
    await handleAuthenticatedMutation(request, async ({ mutate }) => {
      writeResponse = await mutate(articleWritePath(id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildStatusPayload(status)),
        signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
      });
      return writeResponse;
    });
    return writeResponse
      ? readWriteResponse(writeResponse)
      : { state: "uncertain" };
  } catch (error) {
    return mutationErrorResult(error, copy.productionCsrfError, copy.timeout);
  }
}

/** ADMIN-only permanent deletion. The backend rejects non-ADMIN roles with 403. */
export async function deleteArticleAction(
  id: string,
  csrfToken: string,
): Promise<ArticleDeleteResult> {
  try {
    const request = await mutationRequest(csrfToken);
    let deleteResponse: Response | null = null;
    await handleAuthenticatedMutation(request, async ({ mutate }) => {
      deleteResponse = await mutate(articleWritePath(id), {
        method: "DELETE",
        signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
      });
      return deleteResponse;
    });
    return deleteResponse
      ? readDeleteResponse(deleteResponse)
      : { state: "uncertain" };
  } catch (error) {
    return mutationErrorResult(error, copy.productionCsrfError, copy.timeout);
  }
}

function readDeleteResponse(response: Response): ArticleDeleteResult {
  if (response.status >= 500) return { state: "uncertain" };
  if (response.status === 403)
    return { state: "error", message: deleteCopy.forbidden };
  if (response.status === 404)
    return { state: "error", message: copy.notFound };
  if (!response.ok) return { state: "error" };
  revalidatePath("/", "layout");
  return { state: "deleted" };
}
