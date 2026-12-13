import { isSafeCloudinaryUrl } from "./posts-contract.ts";
import { editorMessages } from "../i18n/messages/editor.fa.ts";

export type UploadedImage = {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
};

export type MediaUploadErrorKind =
  | "aborted"
  | "empty"
  | "invalid"
  | "too-large"
  | "unauthenticated"
  | "unavailable"
  | "unsupported";

export class MediaUploadError extends Error {
  readonly kind: MediaUploadErrorKind;

  constructor(kind: MediaUploadErrorKind) {
    super(kind);
    this.name = "MediaUploadError";
    this.kind = kind;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const EXTENSION = /\.(?:jpe?g|png|webp)$/i;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Some browsers/OSes hand over an empty File.type (notably .webp on
 * Windows); the extension is accepted then. The backend byte-sniff remains
 * the real security check, so a renamed non-image is still rejected there.
 */
export function validateImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): MediaUploadErrorKind | null {
  const typeOk =
    MIME.has(file.type) ||
    (!file.type && typeof file.name === "string" && EXTENSION.test(file.name));
  if (!typeOk) return "invalid";
  if (!file.size) return "empty";
  if (file.size >= MAX_IMAGE_BYTES) return "too-large";
  return null;
}

const UPLOAD_ATTEMPT_DELAYS_MS = [400, 1200];

async function attemptUpload(
  file: File,
  options: {
    csrfToken: string;
    fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    signal?: AbortSignal;
  },
): Promise<UploadedImage> {
  const body = new FormData();
  body.append("file", file);
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  let response: Response;
  try {
    response = await fetchImpl("/api/media/images", {
      method: "POST",
      headers: { "x-csrf-token": options.csrfToken },
      body,
      signal: options.signal,
    });
  } catch {
    if (options.signal?.aborted) throw new MediaUploadError("aborted");
    throw new MediaUploadError("unavailable");
  }

  if (!response.ok) {
    // The proxy returns only a safe machine code; map it to the exact
    // Persian message. The raw backend body is never shown.
    const code = await response
      .json()
      .then((body: unknown) =>
        typeof body === "object" && body !== null && "code" in body
          ? String((body as { code: unknown }).code)
          : "",
      )
      .catch(() => "");
    if (code === "invalid-type") throw new MediaUploadError("invalid");
    if (code === "empty-file") throw new MediaUploadError("empty");
    if (code === "too-large") throw new MediaUploadError("too-large");
    if (code === "cloudinary-failed") throw new MediaUploadError("unavailable");
    if (response.status === 401) throw new MediaUploadError("unauthenticated");
    if (response.status === 413) throw new MediaUploadError("too-large");
    if (response.status === 422) throw new MediaUploadError("invalid");
    throw new MediaUploadError("unavailable");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new MediaUploadError("unsupported");
  }
  if (typeof payload !== "object" || payload === null) throw new MediaUploadError("unsupported");
  const value = payload as Record<string, unknown>;
  if (
    typeof value.id !== "string" ||
    !UUID.test(value.id) ||
    !isSafeCloudinaryUrl(value.url) ||
    !(value.width === null || (typeof value.width === "number" && Number.isInteger(value.width) && value.width > 0)) ||
    !(value.height === null || (typeof value.height === "number" && Number.isInteger(value.height) && value.height > 0))
  )
    throw new MediaUploadError("unsupported");
  return { id: value.id, url: value.url, width: value.width, height: value.height };
}

export async function uploadImageFile(
  file: File,
  options: {
    csrfToken: string;
    fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    signal?: AbortSignal;
  },
): Promise<UploadedImage> {
  const invalid = validateImageFile(file);
  if (invalid) throw new MediaUploadError(invalid);
  if (options.signal?.aborted) throw new MediaUploadError("aborted");

  // Transient upload failures (network, 5xx) retry with backoff; validation,
  // auth and user-abort errors never retry.
  let lastError: MediaUploadError | null = null;
  for (let attempt = 0; attempt <= UPLOAD_ATTEMPT_DELAYS_MS.length; attempt++) {
    if (options.signal?.aborted) throw new MediaUploadError("aborted");
    try {
      return await attemptUpload(file, options);
    } catch (error) {
      if (!(error instanceof MediaUploadError) || error.kind !== "unavailable") throw error;
      lastError = error;
      if (attempt === UPLOAD_ATTEMPT_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, UPLOAD_ATTEMPT_DELAYS_MS[attempt]));
    }
  }
  throw lastError ?? new MediaUploadError("unavailable");
}

export function mediaUploadMessage(kind: MediaUploadErrorKind): string {
  switch (kind) {
    case "aborted":
      return editorMessages.uploadCancelled;
    case "empty":
      return editorMessages.uploadEmpty;
    case "invalid":
      return editorMessages.uploadInvalid;
    case "too-large":
      return editorMessages.uploadTooLarge;
    case "unauthenticated":
      return editorMessages.uploadUnauthenticated;
    case "unavailable":
      return editorMessages.uploadUnavailable;
    case "unsupported":
      return editorMessages.uploadUnsupported;
  }
}
