"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { AlignLeft, AlignRight, Bold, ClipboardPaste, Code2, Heading2, Heading3, Heading4, ImageOff, ImagePlus, Italic, Link2, List, ListOrdered, Pilcrow, Quote, Redo2, Undo2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { editorMessages as copy } from "@/i18n/messages/editor.fa";
import type { EditorDocument, RichEditorProps } from "./types";
import { hasArticleContent } from "@/lib/article-write";
import { convertMarkdownToDocument, type MarkdownImportResult, type SkippedMarkdownItem } from "@/lib/markdown-import";
import { MediaUploadError, mediaUploadMessage, validateImageFile } from "@/lib/media-upload";
import { isInternalPostLink, normalizeLinkHref } from "@/lib/link-policy";
import "./rich-editor.css";

function skippedMarkdownLabel(item: SkippedMarkdownItem): string {
  switch (item.kind) {
    case "image":
      return item.detail ? `${copy.importSkippedImage}: ${item.detail}` : copy.importSkippedImage;
    case "table":
      return copy.importSkippedTable;
    case "rule":
      return copy.importSkippedRule;
    case "html":
      return copy.importSkippedHtml;
    case "link":
      return item.detail ? `${copy.importSkippedLink}: ${item.detail}` : copy.importSkippedLink;
    case "strike":
      return item.detail ? `${copy.importSkippedStrike}: ${item.detail}` : copy.importSkippedStrike;
    default:
      return item.detail ? `${copy.importSkippedOther}: ${item.detail}` : copy.importSkippedOther;
  }
}

/** http(s) or internal /posts/<slug>; legacy /blog/<slug> normalizes. */
function safeLink(value: string) {
  return normalizeLinkHref(value) !== null;
}

function safeImage(value: unknown): value is string {
  return typeof value === "string" && (/^\/(?!\/)[\w/-]+$/.test(value) || safeLink(value));
}

const ArticleImage = Image.extend({
  addInputRules() { return []; },
  parseHTML() { return [{ tag: "img[src]", getAttrs: element => safeImage(element.getAttribute("src")) ? null : false }]; },
  addAttributes() {
    return {
      ...this.parent?.(),
      src: { default: null, renderHTML: attrs => safeImage(attrs.src) ? { src: attrs.src } : {} },
      mediaId: {
        default: null,
        parseHTML: element => element.getAttribute("data-media-id"),
        renderHTML: attrs => typeof attrs.mediaId === "string" && attrs.mediaId ? { "data-media-id": attrs.mediaId } : {},
      },
    };
  },
});

const extensions = [ArticleImage.configure({ allowBase64: false }), StarterKit.configure({
  heading: { levels: [2, 3, 4] }, horizontalRule: false, strike: false, underline: false, trailingNode: false,
  link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: (url) => safeLink(url) },
})];

/** Tiptap stays internal; initialDocument is consumed once per mounted document. */
export function RichEditor({ id, label, initialDocument, editable, readOnly = false, error, onChange, uploadImage, onImagePending }: RichEditorProps) {
  const canEdit = editable && !readOnly;
  const toolbar = useRef<HTMLDivElement>(null);
  const [linkSelection, setLinkSelection] = useState<{ from: number; to: number } | null>(null);
  const [activeTool, setActiveTool] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const [linkError, setLinkError] = useState("");
  const [imageOpen, setImageOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File>();
  const [imageAlt, setImageAlt] = useState("");
  const [imageError, setImageError] = useState("");
  const [uploading, setUploading] = useState(false);
  const imageRequest = useRef<AbortController | null>(null);
  const [imagePosition, setImagePosition] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const [importStep, setImportStep] = useState<"input" | "confirm" | "result">("input");
  const [importSkipped, setImportSkipped] = useState<SkippedMarkdownItem[]>([]);
  const [pendingImport, setPendingImport] = useState<MarkdownImportResult | null>(null);
  useEffect(() => () => { imageRequest.current?.abort(); }, []);
  const editor = useEditor({
    extensions, content: initialDocument, immediatelyRender: false, shouldRerenderOnTransaction: false, textDirection: "rtl", editable: canEdit,
    editorProps: { attributes: { id, role: readOnly ? "document" : "textbox", "aria-label": label, ...(readOnly ? { tabindex: "0" } : { "aria-multiline": "true" }) } },
    onUpdate: ({ editor }) => { if (canEdit) onChange({ document: editor.getJSON(), plainText: editor.getText({ blockSeparator: "\n" }) }); },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => editor ? {
    bold: editor.isActive("bold"), italic: editor.isActive("italic"), paragraph: editor.isActive("paragraph"),
    heading: [2, 3, 4].find(level => editor.isActive("heading", { level })), bullet: editor.isActive("bulletList"), ordered: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    code: editor.isActive("codeBlock"), link: editor.isActive("link"), rtl: editor.isActive({ dir: "rtl" }), ltr: editor.isActive({ dir: "ltr" }),
    undo: editor.can().undo(), redo: editor.can().redo(),
    image: editor.isActive("image"),
  } : null });

  useEffect(() => { editor?.setEditable(canEdit, false); }, [editor, canEdit]);
  useEffect(() => {
    if (!editor) return;
    if (readOnly) {
      for (const attribute of ["aria-invalid", "aria-readonly", "aria-describedby"]) editor.view.dom.removeAttribute(attribute);
      return;
    }
    editor.view.dom.setAttribute("aria-invalid", String(Boolean(error)));
    editor.view.dom.setAttribute("aria-readonly", String(!editable));
    editor.view.dom.setAttribute("aria-describedby", `${id}-help${error ? ` ${id}-error` : ""}`);
  }, [editor, error, editable, id, readOnly]);

  if (readOnly) return <div className="min-h-64">
    {!editor && <div role="status"><span className="sr-only">{copy.loading}</span><Skeleton className="h-64 w-full motion-reduce:animate-none" /></div>}
    <EditorContent editor={editor} className="rich-editor" />
  </div>;

  function openLink() {
    if (!editor) return;
    if (editor.state.selection.empty && !editor.isActive("link")) { setLinkError(copy.selectLink); return; }
    setLinkSelection({ from: editor.state.selection.from, to: editor.state.selection.to });
    setHref(editor.getAttributes("link").href ?? "");
    setLinkError("");
    setLinkOpen(true);
  }

  function applyLink(remove = false) {
    if (!editor || !editable || !linkSelection) return;
    const normalized = remove ? null : normalizeLinkHref(href);
    if (!remove && !normalized) { setLinkError(copy.invalidLink); return; }
    const chain = editor.chain().focus().setTextSelection(linkSelection).extendMarkRange("link");
    if (remove) chain.unsetLink().run();
    else if (normalized)
      chain.setLink({
        href: normalized,
        target: isInternalPostLink(normalized) ? "_self" : "_blank",
      }).run();
    setLinkOpen(false);
    setLinkError("");
  }

  function closeImage() {
    imageRequest.current?.abort();
    imageRequest.current = null;
    setUploading(false);
    onImagePending?.(false);
    setImageOpen(false);
    setImageFile(undefined);
    setImageAlt("");
    setImageError("");
    editor?.commands.focus();
  }

  function openImage() {
    if (!editor) return;
    setImagePosition(editor.state.selection.from);
    setLinkOpen(false);
    setImageOpen(true);
    onImagePending?.(true);
  }

  async function insertImage() {
    if (!editor || !canEdit || !uploadImage || imageRequest.current) return;
    if (!imageFile || !imageAlt.trim()) { setImageError(copy.imageRequired); return; }
    const invalidImage = validateImageFile(imageFile);
    if (invalidImage) { setImageError(mediaUploadMessage(invalidImage)); return; }
    const controller = new AbortController();
    imageRequest.current = controller;
    setUploading(true);
    setImageError("");
    onImagePending?.(true);
    try {
      const uploaded = await uploadImage(imageFile, controller.signal);
      if (controller.signal.aborted || editor.isDestroyed) return;
      const src = typeof uploaded === "string" ? uploaded : uploaded.url;
      const mediaId = typeof uploaded === "string" ? null : uploaded.id;
      if (!safeImage(src) || (mediaId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mediaId))) throw new Error("Invalid image reference");
      editor.chain().focus().setTextSelection(imagePosition).setImage({ src, alt: imageAlt.trim(), ...(mediaId ? { mediaId } : {}) }).run();
      toast("عکس داخل متن مقاله قرار گرفت.");
      closeImage();
    } catch (error) {
      if (!controller.signal.aborted)
        setImageError(error instanceof MediaUploadError ? mediaUploadMessage(error.kind) : copy.imageError);
    } finally {
      if (imageRequest.current === controller) { imageRequest.current = null; setUploading(false); }
      // Failed uploads remain unresolved until retry or cancel.
    }
  }

  /** Markdown import: parse once, then replace the whole document only on confirmation. */
  function openImport() {
    if (!editor) return;
    setLinkOpen(false);
    setImageOpen(false);
    setImportText("");
    setImportError("");
    setImportStep("input");
    setImportSkipped([]);
    setPendingImport(null);
    setImportOpen(true);
  }

  function closeImport() {
    setPendingImport(null);
    setImportOpen(false);
    setImportText("");
    setImportError("");
    setImportStep("input");
    setImportSkipped([]);
    editor?.commands.focus();
  }

  function applyImport(result: MarkdownImportResult) {
    if (!editor) return;
    // emitUpdate keeps the form's live document in sync; nothing is saved or published here.
    editor.commands.setContent(result.document, { emitUpdate: true });
    setPendingImport(null);
    setImportSkipped(result.skipped);
    setImportStep("result");
  }

  function submitImport() {
    if (!editor) return;
    if (!importText.trim()) { setImportError(copy.importEmpty); return; }
    const result = convertMarkdownToDocument(importText);
    setImportError("");
    if (hasArticleContent(editor.getJSON() as EditorDocument)) {
      setPendingImport(result);
      setImportStep("confirm");
      return;
    }
    applyImport(result);
  }

  function confirmImport() {
    if (pendingImport) applyImport(pendingImport);
  }

  /** Mockup order and groups: bold/italic | headings | quote/code/link/lists/import | image | direction | undo/redo. */
  type Tool = { label: string; icon: LucideIcon; group: number; pressed?: boolean; disabled?: boolean; accent?: boolean; run: () => void };
  const tools: Tool[] = [
    { label: copy.bold, icon: Bold, group: 0, pressed: state?.bold, run: () => editor?.chain().focus().toggleBold().run() },
    { label: copy.italic, icon: Italic, group: 0, pressed: state?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
    { label: copy.paragraph, icon: Pilcrow, group: 1, pressed: state?.paragraph, run: () => editor?.chain().focus().setParagraph().run() },
    ...([2, 3, 4] as const).map(level => ({ label: copy[`heading${level}`], icon: level === 2 ? Heading2 : level === 3 ? Heading3 : Heading4, group: 1, pressed: state?.heading === level, run: () => editor?.chain().focus().toggleHeading({ level }).run() })),
    { label: copy.blockquote, icon: Quote, group: 2, pressed: state?.blockquote, run: () => editor?.chain().focus().toggleBlockquote().run() },
    { label: copy.code, icon: Code2, group: 2, pressed: state?.code, run: () => editor?.chain().focus().toggleCodeBlock().setTextDirection("ltr").run() },
    { label: copy.link, icon: Link2, group: 2, pressed: state?.link, run: openLink },
    { label: copy.bullet, icon: List, group: 2, pressed: state?.bullet, run: () => editor?.chain().focus().toggleBulletList().run() },
    { label: copy.ordered, icon: ListOrdered, group: 2, pressed: state?.ordered, run: () => editor?.chain().focus().toggleOrderedList().run() },
    { label: copy.importMarkdown, icon: ClipboardPaste, group: 2, run: openImport },
    ...(uploadImage ? [
      { label: copy.image, icon: ImagePlus, group: 3, accent: true, disabled: imageOpen, run: openImage },
      { label: copy.imageRemove, icon: ImageOff, group: 3, disabled: !state?.image || imageOpen, run: () => { editor?.chain().focus().deleteSelection().run(); toast("عکس از متن برداشته شد."); } },
    ] : []),
    { label: copy.rtl, icon: AlignRight, group: 4, pressed: state?.rtl && !state.code, disabled: state?.code, run: () => editor?.chain().focus().setTextDirection("rtl").run() },
    { label: copy.ltr, icon: AlignLeft, group: 4, pressed: state?.ltr || state?.code, disabled: state?.code, run: () => editor?.chain().focus().setTextDirection("ltr").run() },
    { label: copy.undo, icon: Undo2, group: 5, disabled: !state?.undo, run: () => editor?.chain().focus().undo().run() },
    { label: copy.redo, icon: Redo2, group: 5, disabled: !state?.redo, run: () => editor?.chain().focus().redo().run() },
  ];
  const tabTool = tools[activeTool]?.disabled ? tools.findIndex(tool => !tool.disabled) : activeTool;

  function toolbarKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); editor?.commands.focus(); return; }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(toolbar.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const enabled = buttons.map((button, index) => ({ button, index })).filter(item => !item.button.disabled);
    const current = enabled.findIndex(item => item.button === document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1 : (current + (event.key === "ArrowLeft" ? 1 : -1) + enabled.length) % enabled.length;
    if (enabled[next]) { setActiveTool(enabled[next].index); enabled[next].button.focus(); }
  }

  return <div className="min-h-96 space-y-4" onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    if (event.altKey && event.key === "F10") { event.preventDefault(); toolbar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }
  }}>
    <p id={`${id}-help`} className="text-sm text-muted-foreground">{copy.help}</p>
    <div ref={toolbar} role="toolbar" aria-label={copy.toolbar} aria-orientation="horizontal" className="flex flex-wrap gap-1 rounded-t-xl border border-border border-b-0 bg-muted p-2" onKeyDown={toolbarKey}>
        {tools.map((tool, index) => {
          const Icon = tool.icon;
          const separator = index > 0 && tools[index - 1].group !== tool.group;
          return <Fragment key={tool.label}>
            {separator && <span aria-hidden="true" className="w-px self-stretch bg-border" />}
            <Button size="tool" variant="ghost" tabIndex={index === tabTool ? 0 : -1} aria-label={tool.label} title={tool.label} aria-pressed={tool.pressed} disabled={!editor || !editable || imageOpen || tool.disabled} onFocus={() => setActiveTool(index)} onMouseDown={event => event.preventDefault()} onClick={tool.run} className={tool.accent ? "bg-accent text-accent-foreground motion-reduce:transition-none aria-pressed:bg-accent" : "motion-reduce:transition-none aria-pressed:bg-accent"}><Icon aria-hidden="true" /></Button>
          </Fragment>;
        })}
    </div>
    {linkOpen && <div role="group" aria-label={copy.link} className="space-y-4 rounded-xl border border-border bg-muted p-4" onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); setLinkOpen(false); editor?.commands.focus(); }
      if (event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) { event.preventDefault(); applyLink(); }
    }}>
      <Field label={copy.url} htmlFor={`${id}-url`}><Input autoFocus id={`${id}-url`} dir="ltr" value={href} onChange={event => setHref(event.target.value)} aria-invalid={Boolean(linkError)} aria-describedby={linkError ? `${id}-link-error` : undefined} /></Field>
      <div className="flex flex-wrap gap-2"><Button size="md" onClick={() => applyLink()}>{copy.apply}</Button><Button size="md" variant="outline" onClick={() => applyLink(true)}>{copy.remove}</Button><Button size="md" variant="outline" onClick={() => { setLinkOpen(false); editor?.commands.focus(); }}>{copy.cancel}</Button></div>
    </div>}
    {linkError && <p id={`${id}-link-error`} role="alert" className="text-sm text-destructive">{linkError}</p>}
    {imageOpen && <div role="group" aria-label={copy.image} className="min-h-64 space-y-4 rounded-xl border border-border bg-muted p-4" onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); closeImage(); }
      if (event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) { event.preventDefault(); void insertImage(); }
    }}>
      <p id={`${id}-image-help`} className="text-sm text-muted-foreground"><b>{copy.imagePanelTitle}</b> — {copy.imagePanelHelp}</p>
      <Field label={copy.imageFile} htmlFor={`${id}-image-file`}><Input autoFocus id={`${id}-image-file`} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={uploading} aria-describedby={`${id}-image-help ${id}-image-error`} aria-invalid={Boolean(imageError)} onChange={event => { setImageFile(event.target.files?.[0]); setImageError(""); }} className="min-w-0 max-w-full" /></Field>
      <Field label={copy.imageAlt} htmlFor={`${id}-image-alt`}><Input id={`${id}-image-alt`} value={imageAlt} disabled={uploading} aria-describedby={`${id}-image-error`} aria-invalid={Boolean(imageError)} onChange={event => { setImageAlt(event.target.value); setImageError(""); }} /></Field>
      <div className="min-h-12" aria-live="polite">{uploading && <div role="status"><p>{copy.imageUploading}</p><Skeleton className="h-12 w-full motion-reduce:animate-none" /></div>}<p id={`${id}-image-error`} role={imageError ? "alert" : undefined}>{imageError}</p></div>
      <div className="flex flex-wrap gap-2"><Button size="md" disabled={uploading} onClick={() => void insertImage()} className="motion-reduce:transition-none">{imageError === copy.imageError ? copy.imageRetry : copy.imageInsert}</Button><Button size="md" variant="ghost" onClick={closeImage} className="motion-reduce:transition-none">{copy.imageCancel}</Button></div>
    </div>}
    <Dialog
      open={importOpen}
      onOpenChange={open => { if (!open) closeImport(); }}
      title={copy.importTitle}
      description={importStep === "input" ? copy.importHelp : importStep === "confirm" ? copy.importConfirm : undefined}
      footer={importStep === "input"
        ? <><Button size="md" onClick={submitImport}>{copy.importAction}</Button><Button size="md" variant="outline" onClick={closeImport}>{copy.importCancel}</Button></>
        : importStep === "confirm"
          ? <><Button size="md" variant="destructive" onClick={confirmImport}>{copy.importReplace}</Button><Button size="md" variant="outline" onClick={closeImport}>{copy.importCancel}</Button></>
          : <Button size="md" onClick={closeImport}>{copy.importClose}</Button>}
    >
      {importStep === "input" && <div className="space-y-2">
        <p className="rounded-xl border border-border bg-muted p-3 text-sm">{copy.importWarning}</p>
        <Field label={copy.importSourceLabel} htmlFor={`${id}-markdown`}>
          <Textarea data-autofocus="" id={`${id}-markdown`} dir="ltr" rows={10} value={importText} placeholder={copy.importPlaceholder}
            aria-invalid={Boolean(importError)} aria-describedby={importError ? `${id}-markdown-error` : undefined}
            onChange={event => { setImportText(event.target.value); setImportError(""); }} className="min-h-56" />
        </Field>
        {importError && <p id={`${id}-markdown-error`} role="alert" className="text-sm text-destructive">{importError}</p>}
      </div>}
      {importStep === "result" && <div className="space-y-2" aria-live="polite">
        <p>{copy.importDone}</p>
        {importSkipped.length > 0 && <>
          <p>{copy.importSkippedIntro}</p>
          <ul className="list-disc space-y-1 ps-5 text-sm">{importSkipped.map((item, index) => <li key={`${item.kind}-${index}`}>{skippedMarkdownLabel(item)}</li>)}</ul>
        </>}
      </div>}
    </Dialog>
    {!editor && <div role="status" className="min-h-64 space-y-4"><p>{copy.loading}</p><Skeleton className="h-64 w-full motion-reduce:animate-none" /></div>}
    <EditorContent editor={editor} className="rich-editor rich-editor-editable" inert={imageOpen} />
    {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
  </div>;
}

/** Read-only rendering through the same schema, direction styles and link validation. */
export function RichDocument({ id, label, document }: { id: string; label: string; document: EditorDocument }) {
  return <RichEditor id={id} label={label} initialDocument={document} editable={false} readOnly onChange={() => {}} />;
}
