"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ArticleForm } from "@/components/dashboard/article-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { editorMessages as editorCopy } from "@/i18n/messages/editor.fa";
import { articleFormMessages as copy } from "@/i18n/messages/article-form.fa";
import type {
  ArticleDeleteResult,
  ArticleInput,
  ArticleRecord,
  ArticleSaveResult,
  ArticleTaxonomy,
} from "@/lib/article-form-contract";
import {
  buildArticleWritePayload,
  DOCUMENT_LIMITS,
  hasArticleContent,
  measureDocument,
  prepareArticleDocument,
  UnsupportedArticleImageError,
} from "@/lib/article-write";
import { fa } from "@/lib/utils";
import { uploadImageFile } from "@/lib/media-upload";
import type { EditorDocument } from "@/components/editor/types";
import {
  deleteArticleAction,
  saveArticleAction,
  updateArticleStatusAction,
} from "@/app/dashboard/article-actions";

const RichEditor = dynamic(
  () =>
    import("@/components/editor/rich-editor").then(
      (module) => module.RichEditor,
    ),
  {
    ssr: false,
    loading: () => (
      <div role="status" className="min-h-96 space-y-4">
        <p>{editorCopy.loading}</p>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 19 }, (_, index) => (
            <Skeleton key={index} className="size-11 motion-reduce:animate-none" />
          ))}
        </div>
        <Skeleton className="h-64 w-full motion-reduce:animate-none" />
      </div>
    ),
  },
);

const lastSavedDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const lastSavedTime = new Intl.DateTimeFormat("fa-IR", {
  timeZone: "Asia/Tehran",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function ProductionArticleForm({
  article,
  categories,
  tags,
  csrfToken,
  canDelete = false,
  isAdmin = false,
}: {
  article?: ArticleRecord;
  categories: ArticleTaxonomy[];
  tags: ArticleTaxonomy[];
  csrfToken: string;
  canDelete?: boolean;
  isAdmin?: boolean;
}) {
  const document = useRef<EditorDocument | null>(null);
  const documentChanged = useRef(false);
  const persistedCoverId = useRef<string | null>(article?.coverImage?.id ?? null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(article?.updatedAt ?? null);
  const legacyContent =
    article && !article.contentDocument ? article.content : undefined;
  if (document.current === null) {
    try {
      document.current = prepareArticleDocument(article ?? {});
    } catch (error) {
      if (!(error instanceof UnsupportedArticleImageError)) throw error;
      return (
        <Card role="alert" className="min-h-64 space-y-4 p-6 sm:p-8">
          <p>{copy.productionUnsupportedImage}</p>
          <Link
            href="/dashboard/posts"
            className="inline-flex min-h-11 items-center rounded-control px-4 underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {copy.back}
          </Link>
        </Card>
      );
    }
  }

  async function save(
    id: string | undefined,
    input: ArticleInput,
  ): Promise<ArticleSaveResult> {
    try {
      const useLegacy = legacyContent !== undefined && !documentChanged.current;
      const cover = input.coverImage;
      let coverMediaId: string | null | undefined;
      let coverAlt: string | undefined;
      if (cover) {
        if (!cover.id) throw new Error("Invalid cover reference");
        coverMediaId = cover.id;
        coverAlt = cover.alt;
      } else if (persistedCoverId.current) {
        coverMediaId = null;
      }
      if (cover && cover.alt.length > 500)
        return { state: "error", message: copy.coverAltTooLong };
      const payload = buildArticleWritePayload({
        title: input.title,
        slug: input.slug,
        description: input.description,
        ...(useLegacy
          ? { content: legacyContent }
          : { document: document.current }),
        categoryIds: input.categoryIds,
        tagIds: input.tagIds,
        ...(coverMediaId !== undefined ? { coverMediaId } : {}),
        ...(coverAlt !== undefined ? { coverAlt } : {}),
      });
      // Pre-send check with the exact numbers the backend enforces, so an
      // over-cap article fails here instead of after a server round-trip.
      if (payload.contentDocument) {
        const measured = measureDocument(payload.contentDocument);
        if (measured.bytes > DOCUMENT_LIMITS.bytes)
          return {
            state: "error",
            message: `${copy.documentTooLarge} حجم متن ${fa(measured.bytes.toLocaleString("en-US").replace(/,/g, "٬"))} بایت است و حد مجاز ${fa(DOCUMENT_LIMITS.bytes.toLocaleString("en-US").replace(/,/g, "٬"))} بایت است؛ بخشی از متن یا قالب‌بندی‌ها را کم کنید.`,
          };
        if (measured.nodes > DOCUMENT_LIMITS.nodes)
          return {
            state: "error",
            message: `${copy.documentTooManyNodes} تعداد بخش‌های متن ${fa(measured.nodes.toLocaleString("en-US").replace(/,/g, "٬"))} است و حد مجاز ${fa(DOCUMENT_LIMITS.nodes.toLocaleString("en-US").replace(/,/g, "٬"))} است.`,
          };
      }
      const result = await saveArticleAction(id, payload, csrfToken);
      if (result.state === "saved") {
        setLastSavedAt(result.post.updatedAt);
        if (cover?.id) persistedCoverId.current = cover.id;
        else if (coverMediaId === null) persistedCoverId.current = null;
      }
      return result;
    } catch (error) {
      return {
        state: "error",
        message:
          error instanceof UnsupportedArticleImageError
            ? copy.productionUnsupportedImage
            : undefined,
      };
    }
  }

  const initialDocument = document.current;
  const isDraft = !article || article.status === "DRAFT";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-bold hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <ChevronRight aria-hidden="true" className="size-[18px]" strokeWidth={2} />
          {copy.backToDashboard}
        </Link>
        {isDraft ? (
          <Badge variant="warn">{copy.draft}</Badge>
        ) : (
          article?.status === "PUBLISHED" && <Badge variant="ok">{copy.published}</Badge>
        )}
        {lastSavedAt && (
          <span className="text-sm text-muted-foreground">
            {copy.lastSaved}: {lastSavedDate.format(new Date(lastSavedAt))}، ساعت {lastSavedTime.format(new Date(lastSavedAt))}
          </span>
        )}
      </div>
      <ArticleForm
      article={article}
      categories={categories}
      tags={tags}
      saveAction={save}
      contentEmpty={() => !hasArticleContent(document.current)}
      uploadImage={(file, signal) =>
        uploadImageFile(file, { csrfToken, signal })
      }
      publicationAction={(id, status) =>
        updateArticleStatusAction(id, status, csrfToken)
      }
      deleteAction={canDelete ? (id: string): Promise<ArticleDeleteResult> => deleteArticleAction(id, csrfToken) : undefined}
      readingHref={(slug) => `/posts/${encodeURIComponent(slug)}`}
      helpText={copy.productionHelp}
      saveText={copy.productionSave}
      savedText={copy.productionSaved}
      errorText={copy.productionError}
      uncertainText={copy.productionUncertain}
      production
      isAdmin={isAdmin}
      renderContent={(field) => (
        <RichEditor
          {...field}
          initialDocument={initialDocument}
          uploadImage={(file, signal) =>
            uploadImageFile(file, { csrfToken, signal })
          }
          onChange={(value) => {
            documentChanged.current = true;
            document.current = value.document;
            field.onChange(value.plainText);
          }}
        />
      )}
      />
    </div>
  );
}
