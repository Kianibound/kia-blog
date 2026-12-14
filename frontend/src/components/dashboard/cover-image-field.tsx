"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { articleFormMessages as copy } from "@/i18n/messages/article-form.fa";
import { editorMessages } from "@/i18n/messages/editor.fa";
import { fa } from "@/lib/utils";
import { parseCoverImage, type CoverImage } from "@/lib/posts-contract";
import {
  MediaUploadError,
  mediaUploadMessage,
  validateImageFile,
} from "@/lib/media-upload";

export function CoverImageField({ value, disabled, uploadImage, onChange, onPending }: {
  value: CoverImage | null; disabled: boolean;
  uploadImage: (file: File, signal: AbortSignal) => Promise<string | { id: string; url: string; width?: number | null; height?: number | null }>;
  onChange: (value: CoverImage | null) => void; onPending: (pending: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  function cancel() {
    request.current?.abort(); request.current = null;
    setUploading(false); setFile(undefined); setAlt(""); setError(""); onPending(false);
    setInputKey(value => value + 1);
    setOpen(false);
  }

  async function choose() {
    if (disabled || request.current) return;
    if (!file || !alt.trim()) { setError(editorMessages.imageRequired); return; }
    if (alt.length > 500) { setError(copy.coverAltTooLong); return; }
    const invalid = validateImageFile(file);
    if (invalid) { setError(mediaUploadMessage(invalid)); return; }
    const controller = new AbortController(); request.current = controller;
    setUploading(true); setError(""); onPending(true);
    try {
      const uploaded = await uploadImage(file, controller.signal);
      if (controller.signal.aborted) return;
      onChange(typeof uploaded === "string"
        ? parseCoverImage({ src: uploaded, alt: alt.trim() })
        : parseCoverImage({ id: uploaded.id, url: uploaded.url, alt: alt.trim(), width: uploaded.width ?? null, height: uploaded.height ?? null }));
      cancel();
    } catch (error) {
      if (!controller.signal.aborted)
        setError(error instanceof MediaUploadError ? mediaUploadMessage(error.kind) : editorMessages.imageError);
    }
    finally { if (request.current === controller) { request.current = null; setUploading(false); } }
  }

  return <>
    <section aria-labelledby="cover-heading" aria-describedby="cover-help" className="min-w-0 space-y-4 rounded-surface border border-dashed border-border bg-muted p-5 sm:p-6">
      <h3 id="cover-heading" className="text-sm font-bold">{copy.cover}</h3>
      <div className="flex flex-wrap items-start gap-4">
        {/* Selected bytes are served by the supplied fixture adapter, without image optimization. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value && <img src={value.src} alt={value.alt} width={640} height={360} className="aspect-video w-full rounded-lg object-cover sm:w-42" />}
        <div className="min-w-0 flex-1 space-y-2">
          <p id="cover-help" className="text-sm text-muted-foreground">{copy.coverHelp} {editorMessages.imageHelp}</p>
          {value && <p className="text-sm text-muted-foreground">{copy.coverAlt}: {value.alt}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="md" aria-haspopup="dialog" disabled={disabled || uploading} onClick={() => setOpen(true)} className="motion-reduce:transition-none"><ImagePlus aria-hidden="true" className="size-[18px]" strokeWidth={2} />{value ? copy.coverChoose : copy.coverChooseEmpty}</Button>
        {value && <Button size="md" variant="destructive-outline" aria-haspopup="dialog" disabled={disabled} onClick={() => setRemoveOpen(true)} className="motion-reduce:transition-none"><Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />{copy.coverRemove}</Button>}
      </div>
    </section>
    <Dialog open={open} onOpenChange={next => { if (!next && !uploading) cancel(); }} title={value ? copy.coverChoose : copy.coverChooseEmpty} description={`${copy.coverHelp} ${editorMessages.imageHelp}`} dismissible={!uploading}
      footer={<><Button size="md" loading={uploading} disabled={uploading} onClick={() => void choose()} className="motion-reduce:transition-none">{value ? copy.coverChoose : copy.coverChooseEmpty}</Button><Button size="md" variant="outline" onClick={cancel} className="motion-reduce:transition-none">{copy.coverCancel}</Button></>}>
      <div className="space-y-4">
        <Field label={copy.coverFile} htmlFor="cover-file"><Input key={inputKey} data-autofocus="" id="cover-file" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={uploading} aria-describedby="cover-help cover-error" aria-invalid={Boolean(error)} onChange={event => { setFile(event.target.files?.[0]); setError(""); onPending(Boolean(event.target.files?.length) || Boolean(alt)); }} className="min-w-0 max-w-full" /></Field>
        {previewUrl && <figure className="space-y-2">
          {/* Local object URL preview of the chosen file, before upload. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt={alt || copy.coverPreview} width={640} height={360} className="aspect-video w-full rounded-lg bg-muted object-contain" />
          {file && <figcaption dir="ltr" className="truncate text-start text-sm text-muted-foreground">{file.name}</figcaption>}
        </figure>}
        <Field label={copy.coverAlt} htmlFor="cover-alt"><Input id="cover-alt" value={alt} disabled={uploading} aria-describedby="cover-alt-count cover-error" aria-invalid={Boolean(error)} onChange={event => { setAlt(event.target.value); setError(event.target.value.length > 500 ? copy.coverAltTooLong : ""); onPending(Boolean(file) || Boolean(event.target.value)); }} /><p id="cover-alt-count" className="text-sm text-muted-foreground">{fa(alt.length)} / {fa(500)} {copy.characters}</p></Field>
        <div className="min-h-12" aria-live="polite">{uploading && <div role="status"><p>{editorMessages.imageUploading}</p><Skeleton className="h-12 w-full motion-reduce:animate-none" /></div>}<p id="cover-error" role={error ? "alert" : undefined} className={error ? "text-sm text-destructive" : undefined}>{error}</p></div>
      </div>
    </Dialog>
    <Dialog open={removeOpen} role="alertdialog" onOpenChange={next => { if (!next) setRemoveOpen(false); }} title={copy.coverRemove} description={copy.coverRemoveConfirm}
      footer={<><Button data-autofocus="" size="md" variant="warning" onClick={() => setRemoveOpen(false)}>{copy.coverRemoveCancel}</Button><Button size="md" variant="destructive" style={{ backgroundColor: "var(--ribbon)" }} onClick={() => { cancel(); setRemoveOpen(false); onChange(null); }}><Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />{copy.coverRemove}</Button></>} />
  </>;
}
