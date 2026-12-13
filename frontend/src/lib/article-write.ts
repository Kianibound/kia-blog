import type { EditorDocument } from "@/components/editor/types";
import type { ArticleTaxonomy } from "./article-form-contract";
import type { ContentMedia } from "./posts-contract.ts";
import { CsrfError } from "./session/errors.ts";

export type ArticleWritePayload = {
  title: string;
  slug?: string;
  description?: string | null;
  content?: string;
  contentDocument?: EditorDocument;
  categoryIds: string[];
  tagIds: string[];
  coverMediaId?: string | null;
  coverAlt?: string;
};

export class UnsupportedArticleImageError extends Error {
  constructor() {
    super("Unsupported article image");
    this.name = "UnsupportedArticleImageError";
  }
}

const MEDIA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Must match backend RICH_DOCUMENT_LIMITS in rich-document.ts. */
export const DOCUMENT_LIMITS = { bytes: 262_144, nodes: 8_000 } as const;

/**
 * Exact document size the way the backend measures it: serialized UTF-8
 * bytes, and nodes plus marks. Used for the pre-send check so an over-cap
 * article fails in the form with real numbers, not after a server round-trip.
 */
export function measureDocument(document: unknown): { bytes: number; nodes: number } {
  const bytes = new TextEncoder().encode(JSON.stringify(document) ?? "").length;
  let nodes = 0;
  const stack: unknown[] = [document];
  while (stack.length) {
    const current = stack.pop();
    if (Array.isArray(current)) stack.push(...current);
    else if (isRecord(current)) {
      if (typeof current.type === "string") nodes++;
      if (Array.isArray(current.marks)) nodes += current.marks.length;
      stack.push(...Object.values(current));
    }
  }
  return { bytes, nodes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonicalDocument(value: unknown): EditorDocument {
  if (!isRecord(value) || value.type !== "doc" || !Array.isArray(value.content))
    throw new Error("Invalid article document");
  return walk(value) as EditorDocument;
}

function canonicalMarks(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((mark) => {
    if (!isRecord(mark) || mark.type !== "link" || !isRecord(mark.attrs))
      return mark;
    // TipTap adds target/rel/class defaults to every link (~80 bytes each);
    // the stored document keeps only href and a string title. Rendering
    // decides target/rel from the href itself.
    return {
      type: "link",
      attrs: {
        href: mark.attrs.href,
        ...(typeof mark.attrs.title === "string" && mark.attrs.title
          ? { title: mark.attrs.title }
          : {}),
      },
    };
  });
}

function walk(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if (value.type === "text" || value.type === "hardBreak") {
    return {
      ...value,
      ...(value.marks !== undefined ? { marks: canonicalMarks(value.marks) } : {}),
    };
  }
  if (value.type === "image") {
    const attrs = value.attrs;
    if (
      !isRecord(attrs) ||
      typeof attrs.mediaId !== "string" ||
      !MEDIA_ID.test(attrs.mediaId) ||
      typeof attrs.alt !== "string" ||
      !attrs.alt.trim()
    )
      throw new UnsupportedArticleImageError();
    return {
      type: "image",
      attrs: {
        mediaId: attrs.mediaId,
        alt: attrs.alt,
        ...(typeof attrs.title === "string" ? { title: attrs.title } : {}),
      },
    };
  }
  if (value.type === "heading") {
    const attrs = isRecord(value.attrs) ? value.attrs : {};
    const level = attrs.level;
    if (level !== undefined && level !== 2 && level !== 3 && level !== 4)
      throw new Error("Invalid article document");
    return {
      ...value,
      attrs: { ...attrs, level: level === undefined ? 2 : level },
      ...(Array.isArray(value.content)
        ? { content: value.content.map((child) => walk(child)) }
        : {}),
    };
  }
  return {
    ...value,
    ...(Array.isArray(value.content)
      ? { content: value.content.map((child) => walk(child)) }
      : {}),
  };
}

export type ArticleStatusPayload = { status: "DRAFT" | "PUBLISHED" };

function doc(value: unknown): value is EditorDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { type?: unknown }).type === "doc" &&
    Array.isArray((value as { content?: unknown }).content)
  );
}

/** Create/update requests are canonical and never mix legacy content. */
export function buildArticleWritePayload(input: {
  title: string;
  slug?: string;
  description?: string | null;
  document?: unknown;
  content?: string;
  categoryIds: string[];
  tagIds: string[];
  coverMediaId?: string | null;
  coverAlt?: string;
}): ArticleWritePayload {
  if (!input.title.trim()) throw new Error("Invalid article title");
  const hasDocument = input.document !== undefined;
  const hasContent = input.content !== undefined;
  if (hasDocument === hasContent)
    throw new Error("Supply exactly one content source");
  if (hasContent && !input.content?.trim())
    throw new Error("Invalid article content");
  if (new Set(input.categoryIds).size !== input.categoryIds.length) throw new Error("Duplicate category");
  if (new Set(input.tagIds).size !== input.tagIds.length) throw new Error("Duplicate tag");
  if (input.coverMediaId !== undefined && input.coverMediaId !== null) {
    if (
      !MEDIA_ID.test(input.coverMediaId) ||
      !input.coverAlt?.trim() ||
      input.coverAlt.length > 500
    )
      throw new Error("Invalid cover image");
  }
  const slug = input.slug?.trim();
  if (slug !== undefined && slug !== "" && !SLUG_PATTERN.test(slug))
    throw new Error("Invalid slug");
  if (
    input.description !== undefined &&
    input.description !== null &&
    input.description.length > 320
  )
    throw new Error("Invalid description");
  return {
    title: input.title.trim(),
    ...(slug ? { slug } : {}),
    ...(input.description !== undefined
      ? {
          description: input.description?.trim()
            ? input.description.trim()
            : null,
        }
      : {}),
    ...(hasDocument
      ? { contentDocument: canonicalDocument(input.document) }
      : { content: input.content }),
    categoryIds: input.categoryIds,
    tagIds: input.tagIds,
    ...(input.coverMediaId !== undefined
      ? { coverMediaId: input.coverMediaId }
      : {}),
    ...(input.coverMediaId !== undefined &&
    input.coverMediaId !== null &&
    input.coverAlt !== undefined
      ? { coverAlt: input.coverAlt }
      : {}),
  };
}

export function articleWritePath(id?: string): string {
  return id ? `/posts/${encodeURIComponent(id)}` : "/posts";
}

export function articleWriteMethod(id?: string): "POST" | "PATCH" {
  return id ? "PATCH" : "POST";
}

export function buildStatusPayload(status: "DRAFT" | "PUBLISHED"): ArticleStatusPayload {
  return { status };
}

export function taxonomyIds(items: ArticleTaxonomy[]): string[] {
  return items.map((item) => item.id);
}

/** CSRF rejection is definite; a cut-short request is a timeout; other thrown write errors remain uncertain. */
export function mutationErrorResult(
  error: unknown,
  csrfMessage: string,
  timeoutMessage?: string,
): { state: "error"; message: string } | { state: "uncertain" } {
  if (error instanceof CsrfError)
    return { state: "error", message: csrfMessage };
  if (
    timeoutMessage &&
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  )
    return { state: "error", message: timeoutMessage };
  return { state: "uncertain" };
}

/** Only definite server-provided messages override generic publication copy. */
export function publicationFailureMessage(
  result: { state: "saved" | "error" | "uncertain"; message?: string },
  fallback: string,
): string {
  return result.state === "error" && result.message ? result.message : fallback;
}

export function articleDocument(record: {
  content?: string;
  contentDocument?: EditorDocument | null;
}): EditorDocument {
  const document = record.contentDocument;
  if (doc(document)) return document;
  return {
    type: "doc",
    content: (record.content ?? "").split("\n").map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

/** True when the document holds non-empty text or an image node. */
export function hasArticleContent(document: EditorDocument | null | undefined): boolean {
  if (!document || !Array.isArray(document.content)) return false;
  const visit = (node: EditorDocument): boolean => {
    if (node.type === "text")
      return typeof node.text === "string" && node.text.trim().length > 0;
    if (node.type === "image") return true;
    return Array.isArray(node.content) && node.content.some(visit);
  };
  return document.content.some(visit);
}

/** Hydrate editor-only src values from trusted server-resolved contentMedia. */
export function prepareArticleDocument(record: {
  content?: string;
  contentDocument?: EditorDocument | null;
  contentMedia?: ContentMedia[];
}): EditorDocument {
  const source = articleDocument(record);
  if (!record.contentDocument) return source;
  const media = new Map((record.contentMedia ?? []).map((item) => [item.id, item]));
  const visit = (value: unknown): unknown => {
    if (!isRecord(value)) return value;
    if (value.type === "image") {
      const attrs = value.attrs;
      if (
        !isRecord(attrs) ||
        typeof attrs.mediaId !== "string" ||
        !MEDIA_ID.test(attrs.mediaId) ||
        typeof attrs.alt !== "string" ||
        !attrs.alt.trim()
      )
        throw new UnsupportedArticleImageError();
      const resolved = media.get(attrs.mediaId);
      if (!resolved) throw new UnsupportedArticleImageError();
      return {
        type: "image",
        attrs: {
          mediaId: attrs.mediaId,
          alt: attrs.alt,
          src: resolved.url,
          ...(typeof attrs.title === "string" ? { title: attrs.title } : {}),
        },
      };
    }
    return {
      ...value,
      ...(Array.isArray(value.content)
        ? { content: value.content.map((child) => visit(child)) }
        : {}),
    };
  };
  return visit(source) as EditorDocument;
}
