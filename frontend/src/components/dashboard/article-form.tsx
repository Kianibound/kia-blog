"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CoverImageField } from "./cover-image-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { articleFormMessages as copy } from "@/i18n/messages/article-form.fa";
import { fa } from "@/lib/utils";
import { PublicationControls, type PublicationAction } from "./publication-controls";
import { DeleteArticleButton } from "./delete-article-button";
import type { ArticleDeleteResult, ArticleInput, ArticleRecord, ArticleSaveResult, ArticleTaxonomy } from "@/lib/article-form-contract";

type Props = {
  article?: ArticleRecord;
  categories: ArticleTaxonomy[];
  tags: ArticleTaxonomy[];
  saveAction?: (id: string | undefined, input: ArticleInput) => Promise<ArticleSaveResult>;
  renderContent?: (field: { id: string; label: string; editable: boolean; error?: string; onChange: (text: string) => void }) => ReactNode;
  publicationAction?: PublicationAction;
  /** ADMIN-only permanent deletion; absent for authors and new articles. */
  deleteAction?: (id: string) => Promise<ArticleDeleteResult>;
  readingHref?: (slug: string) => string;
  contentBlocked?: boolean;
  /** Production editor: emptiness measured on the document, not plain text. */
  contentEmpty?: () => boolean;
  uploadImage?: (file: File, signal: AbortSignal) => Promise<string | { id: string; url: string; width?: number | null; height?: number | null }>;
  backLabel?: string;
  helpText?: string;
  /** Save button label; the test host keeps `copy.save`, production passes `copy.productionSave`. */
  saveText?: string;
  savedText?: string;
  errorText?: string;
  uncertainText?: string;
  production?: boolean;
  /** ADMIN sees direct links to category/tag management in empty states. */
  isAdmin?: boolean;
};

export function ArticleFormLoading() {
  return <Card className="min-h-64 space-y-6 p-6 sm:p-8" aria-busy="true">
    <p role="status">{copy.loading}</p>
    <Skeleton className="h-12 w-full motion-reduce:animate-none" />
    <Skeleton className="h-64 w-full motion-reduce:animate-none" />
    <Skeleton className="h-12 w-1/2 motion-reduce:animate-none" />
    <Skeleton className="h-12 w-1/2 motion-reduce:animate-none" />
  </Card>;
}

function TaxonomyChoices({ label, choices, original, selected, onChange, emptyGuidance, manageHref, manageLabel }: { label: string; choices: ArticleTaxonomy[]; original: ArticleTaxonomy[]; selected: ArticleTaxonomy[]; onChange: (value: ArticleTaxonomy[]) => void; emptyGuidance?: string; manageHref?: string; manageLabel?: string }) {
  const recovered = original.filter(item => !choices.some(choice => choice.id === item.id));
  return <fieldset className="space-y-2">
    <legend className="text-sm font-bold">{label}</legend>
    {recovered.length > 0 && <p className="text-sm">{copy.recovered}</p>}
    {choices.length + recovered.length === 0 && <div className="space-y-2 rounded-control border border-dashed border-border bg-muted p-5">
      <p className="text-sm">{emptyGuidance ?? copy.noChoices}</p>
      {manageHref && manageLabel && <Link href={manageHref} className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-bold underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{manageLabel}</Link>}
    </div>}
    <div className="flex flex-wrap gap-2">{[...choices, ...recovered].map(item => {
      const pressed = selected.some(value => value.id === item.id);
      return <button key={item.id} type="button" aria-pressed={pressed} onClick={() => onChange(pressed ? selected.filter(value => value.id !== item.id) : [...selected, item])} className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${pressed ? "border-transparent bg-accent text-accent-foreground" : "border-border bg-card hover:bg-secondary"}`}>{fa(item.name)}</button>;
    })}</div>
  </fieldset>;
}

/** Presentation only. Without an explicitly supplied adapter, saving is unavailable. */
export function ArticleForm({ article, categories, tags, saveAction, renderContent, publicationAction, deleteAction, readingHref, contentBlocked = false, contentEmpty, uploadImage, backLabel = copy.back, helpText = copy.preview, saveText = copy.save, savedText = copy.saved, errorText = copy.error, uncertainText = copy.uncertain, production = false, isAdmin = false }: Props) {
  const formId = useId();
  const router = useRouter();
  const [coverImage, setCoverImage] = useState(article?.coverImage ?? null);
  const [coverPending, setCoverPending] = useState(false);
  const blocked = contentBlocked || coverPending;
  const [saved, setSaved] = useState(article);
  const [title, setTitle] = useState(article?.title ?? "");
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [description, setDescription] = useState(article?.description ?? "");
  const [slugError, setSlugError] = useState(false);
  const [descriptionError, setDescriptionError] = useState(false);
  const slugLocked = saved?.status === "PUBLISHED";
  // A Persian-only title with an empty slug would get a meaningless
  // temporary slug (post-<hash>); warn clearly instead of silently
  // publishing broken Finglish or a hash URL.
  const slugNeedsEnglish = !slugLocked && slug.trim() === "" && title.trim() !== "" && !/[a-zA-Z0-9]/.test(title);
  const [content, setContent] = useState(article?.content ?? "");
  const [selectedCategories, setCategories] = useState(article?.categories ?? []);
  const [selectedTags, setTags] = useState(article?.tags ?? []);
  const [errors, setErrors] = useState({ title: false, content: false });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error" | "uncertain">("idle");
  const [writeMessage, setWriteMessage] = useState("");
  const pending = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [lifecyclePending, setLifecyclePending] = useState(false);
  const [lifecycleBlocked, setLifecycleBlocked] = useState(false);
  const busy = state === "saving" || lifecyclePending;

  function edited() { setDirty(true); if (state === "saved") setState("idle"); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saveAction || pending.current || lifecycleBlocked || blocked || state === "uncertain") return;
    const invalid = { title: !title.trim(), content: contentEmpty ? contentEmpty() : !content.trim() };
    setErrors(invalid);
    const badSlug = slug.trim() !== "" && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim());
    const badDescription = description.length > 320;
    setSlugError(badSlug);
    setDescriptionError(badDescription);
    if (invalid.title || invalid.content || badSlug || badDescription) {
      event.currentTarget.querySelector<HTMLElement>(invalid.title ? "#article-title" : badSlug ? "#article-slug" : badDescription ? "#article-description" : "#article-content")?.focus();
      return;
    }
    pending.current = true;
    setState("saving");
    setWriteMessage("");
    try {
      const result = await saveAction(saved?.id, { title, slug: slug.trim() || undefined, description: description.trim() ? description : null, content, ...(uploadImage ? { coverImage } : {}), categoryIds: selectedCategories.map(item => item.id), tagIds: selectedTags.map(item => item.id) });
      setState(result.state);
      if (result.state !== "saved" && result.message) setWriteMessage(result.message);
      if (result.state === "saved") {
        setSaved(result.post);
        setSlug(result.post.slug);
        setDescription(result.post.description ?? "");
        setDirty(false);
        if (!saved) window.history.replaceState(null, "", `/dashboard/posts/${encodeURIComponent(result.post.id)}/edit`);
      }
    } catch {
      setState("uncertain");
    } finally { pending.current = false; }
  }

  return <Card className="min-h-64 space-y-6 p-6 sm:p-8">
    <p>{saveAction ? helpText : copy.unavailable}</p>
    <form id={formId} noValidate onSubmit={submit} className="space-y-6" aria-busy={busy}>
      <fieldset disabled={!saveAction || busy} className="min-w-0 space-y-8">
        <div className="space-y-6">
        <Field label={copy.title} htmlFor="article-title"><Input id="article-title" value={title} onChange={event => { setTitle(event.target.value); setErrors(prev => (prev.title ? { ...prev, title: false } : prev)); edited(); }} required aria-invalid={errors.title} aria-describedby={errors.title ? "article-title-error" : undefined} />{errors.title && <p id="article-title-error" className="text-sm text-destructive">{copy.requiredTitle}</p>}</Field>
        <Field label={copy.slug} htmlFor="article-slug" hint={slugLocked ? copy.slugLocked : copy.slugHelp}>
          <Input id="article-slug" dir="ltr" value={slug} disabled={slugLocked} placeholder="what-is-system-design" onChange={event => { setSlug(event.target.value); setSlugError(false); edited(); }} aria-invalid={slugError} aria-describedby={slugError ? "article-slug-error" : "article-slug-preview"} />
          <p id="article-slug-preview" className="text-sm text-muted-foreground">{copy.slugPreview} {slug.trim() ? <span dir="ltr" className="font-bold text-foreground">/posts/{slug.trim()}</span> : copy.slugAuto}</p>
          {slugNeedsEnglish && <p role="alert" className="text-sm font-bold text-destructive">{copy.slugPersianWarning}</p>}
          {slugError && <p id="article-slug-error" className="text-sm text-destructive">{copy.slugInvalid}</p>}
        </Field>
        <Field label={copy.description} htmlFor="article-description" hint={copy.descriptionHelp}>
          <Textarea id="article-description" value={description} rows={3} onChange={event => { setDescription(event.target.value); setDescriptionError(false); edited(); }} aria-invalid={descriptionError} aria-describedby={descriptionError ? "article-description-error" : "article-description-count"} />
          <p id="article-description-count" className="text-sm text-muted-foreground">{fa(description.length)} / {fa(320)} {copy.characters}</p>
          {descriptionError && <p id="article-description-error" className="text-sm text-destructive">{copy.descriptionTooLong}</p>}
        </Field>
        </div>
        {renderContent ? <Field label={copy.content} htmlFor="article-content">{renderContent({ id: "article-content", label: copy.content, editable: Boolean(saveAction) && !busy, error: errors.content ? copy.requiredContent : undefined, onChange: text => { setContent(text); setErrors(prev => (prev.content ? { ...prev, content: false } : prev)); edited(); } })}</Field> : <Field label={copy.content} htmlFor="article-content" hint={copy.plain}><Textarea id="article-content" value={content} onChange={event => { setContent(event.target.value); setErrors(prev => (prev.content ? { ...prev, content: false } : prev)); edited(); }} required rows={10} aria-invalid={errors.content} aria-describedby={errors.content ? "article-content-error" : undefined} />{errors.content && <p id="article-content-error" className="text-sm text-destructive">{copy.requiredContent}</p>}</Field>}
        {uploadImage && <CoverImageField value={coverImage} disabled={busy || !saveAction || contentBlocked} uploadImage={uploadImage} onChange={value => { setCoverImage(value); edited(); }} onPending={setCoverPending} />}
        <div className="space-y-6 border-t border-border pt-6">
        <div className="space-y-2">
          <TaxonomyChoices label={copy.categories} choices={categories} original={article?.categories ?? []} selected={selectedCategories} onChange={value => { setCategories(value); edited(); }} emptyGuidance={isAdmin ? copy.noCategoriesAdmin : copy.noCategoriesAuthor} manageHref={isAdmin ? "/dashboard/categories" : undefined} manageLabel={copy.manageCategories} />
          {selectedCategories.length === 0 && <p className="text-sm text-muted-foreground">{copy.publishNeedsCategory}</p>}
        </div>
        <TaxonomyChoices label={copy.tags} choices={tags} original={article?.tags ?? []} selected={selectedTags} onChange={value => { setTags(value); edited(); }} emptyGuidance={isAdmin ? copy.noTagsAdmin : copy.noTagsAuthor} manageHref={isAdmin ? "/dashboard/tags" : undefined} manageLabel={copy.manageTags} />
        </div>
      </fieldset>
      {(state === "error" || state === "uncertain") && <p role="alert">{state === "error" ? writeMessage || errorText : writeMessage || uncertainText}</p>}
      <p role="status" aria-live="polite">{state === "saved" ? savedText : state === "saving" ? copy.saving : ""}</p>
    </form>
    <PublicationControls article={saved} action={publicationAction} readingHref={readingHref} busy={busy} dirty={dirty} blocked={lifecycleBlocked || blocked || state === "uncertain"} production={production} onSaved={post => { setSaved(post); setState("idle"); }} onPending={value => { pending.current = value; setLifecyclePending(value); }} onUncertain={() => setLifecycleBlocked(true)}
      deleteControl={saved && deleteAction ? <DeleteArticleButton postId={saved.id} postTitle={saved.title} onDelete={deleteAction} onDeleted={() => router.push("/dashboard/posts")} size="md" className="min-h-11 w-full motion-reduce:transition-none sm:w-auto" /> : undefined}
      saveControl={<Button type="submit" form={formId} size="md" disabled={!saveAction || busy || lifecycleBlocked || blocked || state === "uncertain"} className="min-h-11 w-full motion-reduce:transition-none sm:w-auto">{state === "saving" ? copy.saving : saveText}</Button>} />
    <Link href="/dashboard/posts" className="inline-flex min-h-11 items-center rounded-control px-4 underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{backLabel}</Link>
  </Card>;
}
