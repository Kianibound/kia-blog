"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { AlignLeft, AlignRight, Bold, ClipboardPaste, Code, Code2, Heading2, Heading3, Heading4, ImageOff, ImagePlus, Italic, Link2, List, ListOrdered, Pilcrow, Quote, Redo2, Undo2, type LucideIcon } from "lucide-react";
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
  const [removeImageOpen, setRemoveImageOpen] = useState(false);
  const [importFileKey, setImportFileKey] = useState(0);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>();
  useEffect(() => () => { imageRequest.current?.abort(); }, []);
  useEffect(() => {
    if (!imageFile) { setImagePreviewUrl(undefined); return; }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  const editor = useEditor({
    extensions, content: initialDocument, immediatelyRender: false, shouldRerenderOnTransaction: false, textDirection: "rtl", editable: canEdit,
    editorProps: { attributes: { id, role: readOnly ? "document" : "textbox", "aria-label": label, ...(readOnly ? { tabindex: "0" } : { "aria-multiline": "true" }) } },
    onUpdate: ({ editor }) => { if (canEdit) onChange({ document: editor.getJSON(), plainText: editor.getText({ blockSeparator: "\n" }) }); },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => editor ? {
    bold: editor.isActive("bold"), italic: editor.isActive("italic"), paragraph: editor.isActive("paragraph"),
    heading: [2, 3, 4].find(level => editor.isActive("heading", { level })), bullet: editor.isActive("bulletList"), ordered: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    code: editor.isActive("codeBlock"), inlineCode: editor.isActive("code"), link: editor.isActive("link"), rtl: editor.isActive({ dir: "rtl" }), ltr: editor.isActive({ dir: "ltr" }),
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
    setImportFileKey(key => key + 1);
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

  /** Mockup order and groups: undo/redo | bold/italic/inline-code |
   * headings/paragraph | lists/quote/code-block |
   * link/image/remove-image/markdown | direction. */
  type Tool = { label: string; icon: LucideIcon; group: number; pressed?: boolean; disabled?: boolean; run: () => void };
  const tools: Tool[] = [
    { label: copy.undo, icon: Undo2, group: 0, disabled: !state?.undo, run: () => editor?.chain().focus().undo().run() },
    { label: copy.redo, icon: Redo2, group: 0, disabled: !state?.redo, run: () => editor?.chain().focus().redo().run() },
    { label: copy.bold, icon: Bold, group: 1, pressed: state?.bold, run: () => editor?.chain().focus().toggleBold().run() },
    { label: copy.italic, icon: Italic, group: 1, pressed: state?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
    { label: copy.inlineCode, icon: Code, group: 1, pressed: state?.inlineCode, run: () => editor?.chain().focus().toggleCode().run() },
    ...([2, 3, 4] as const).map(level => ({ label: copy[`heading${level}`], icon: level === 2 ? Heading2 : level === 3 ? Heading3 : Heading4, group: 2, pressed: state?.heading === level, run: () => editor?.chain().focus().toggleHeading({ level }).run() })),
    { label: copy.paragraph, icon: Pilcrow, group: 2, pressed: state?.paragraph, run: () => editor?.chain().focus().setParagraph().run() },
    { label: copy.bullet, icon: List, group: 3, pressed: state?.bullet, run: () => editor?.chain().focus().toggleBulletList().run() },
    { label: copy.ordered, icon: ListOrdered, group: 3, pressed: state?.ordered, run: () => editor?.chain().focus().toggleOrderedList().run() },
    { label: copy.blockquote, icon: Quote, group: 3, pressed: state?.blockquote, run: () => editor?.chain().focus().toggleBlockquote().run() },
    { label: copy.code, icon: Code2, group: 3, pressed: state?.code, run: () => editor?.chain().focus().toggleCodeBlock().setTextDirection("ltr").run() },
    { label: copy.link, icon: Link2, group: 4, pressed: state?.link, run: openLink },
    ...(uploadImage ? [
      { label: copy.image, icon: ImagePlus, group: 4, disabled: imageOpen, run: openImage },
      { label: copy.imageRemove, icon: ImageOff, group: 4, disabled: !state?.image || imageOpen, run: () => setRemoveImageOpen(true) },
    ] : []),
    { label: copy.importMarkdown, icon: ClipboardPaste, group: 4, run: openImport },
    { label: copy.rtl, icon: AlignRight, group: 5, pressed: state?.rtl && !state.code, disabled: state?.code, run: () => editor?.chain().focus().setTextDirection("rtl").run() },
    { label: copy.ltr, icon: AlignLeft, group: 5, pressed: state?.ltr || state?.code, disabled: state?.code, run: () => editor?.chain().focus().setTextDirection("ltr").run() },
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
    <div ref={toolbar} role="toolbar" aria-label={copy.toolbar} aria-orientation="horizontal" className="flex flex-wrap items-center gap-1 rounded-t-xl border border-border border-b-0 bg-muted p-2" onKeyDown={toolbarKey}>
        {tools.map((tool, index) => {
          const Icon = tool.icon;
          const separator = index > 0 && tools[index - 1].group !== tool.group;
          return <Fragment key={tool.label}>
            {separator && <span aria-hidden="true" className="mx-1 w-px self-stretch bg-border" />}
            <Button size="tool" variant="ghost" tabIndex={index === tabTool ? 0 : -1} aria-label={tool.label} data-tip={tool.label} aria-pressed={tool.pressed} disabled={!editor || !editable || imageOpen || tool.disabled} onFocus={() => setActiveTool(index)} onMouseDown={event => event.preventDefault()} onClick={tool.run} className="db-tip motion-reduce:transition-none aria-pressed:bg-accent aria-pressed:text-accent-foreground"><Icon aria-hidden="true" className="size-[18px]" strokeWidth={2} /></Button>
          </Fragment>;
        })}
    </div>
    <Dialog open={linkOpen} onOpenChange={open => { if (!open) { setLinkOpen(false); editor?.commands.focus(); } }} title={copy.link}
      footer={<><Button size="md" onClick={() => applyLink()}>{copy.apply}</Button><Button size="md" variant="outline" onClick={() => applyLink(true)}>{copy.remove}</Button><Button size="md" variant="outline" onClick={() => { setLinkOpen(false); editor?.commands.focus(); }}>{copy.cancel}</Button></>}>
      <div className="space-y-4" onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) { event.preventDefault(); applyLink(); }
      }}>
        <Field label={copy.url} htmlFor={`${id}-url`}><Input data-autofocus="" id={`${id}-url`} dir="ltr" value={href} onChange={event => setHref(event.target.value)} aria-invalid={Boolean(linkError)} aria-describedby={linkError ? `${id}-link-error` : undefined} /></Field>
        {linkOpen && linkError && <p id={`${id}-link-error`} role="alert" className="text-sm text-destructive">{linkError}</p>}
      </div>
    </Dialog>
    {!linkOpen && linkError && <p id={`${id}-link-error`} role="alert" className="text-sm text-destructive">{linkError}</p>}
    <Dialog open={imageOpen} onOpenChange={open => { if (!open && !uploading) closeImage(); }} title={copy.imagePanelTitle} description={copy.imagePanelHelp} dismissible={!uploading}
      footer={<><Button size="md" disabled={uploading} onClick={() => void insertImage()} className="motion-reduce:transition-none">{imageError === copy.imageError ? copy.imageRetry : copy.imageInsert}</Button><Button size="md" variant="ghost" onClick={closeImage} className="motion-reduce:transition-none">{copy.imageCancel}</Button></>}>
      <div className="min-h-64 space-y-4" onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) { event.preventDefault(); void insertImage(); }
      }}>
        <p id={`${id}-image-help`} className="text-sm text-muted-foreground">{copy.imageHelp}</p>
        <Field label={copy.imageFile} htmlFor={`${id}-image-file`}><Input data-autofocus="" id={`${id}-image-file`} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={uploading} aria-describedby={`${id}-image-help ${id}-image-error`} aria-invalid={Boolean(imageError)} onChange={event => { setImageFile(event.target.files?.[0]); setImageError(""); }} className="min-w-0 max-w-full" /></Field>
        {imagePreviewUrl && <figure className="space-y-2">
          {/* Local object URL preview of the chosen file, before upload. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imagePreviewUrl} alt={imageAlt || copy.imagePreview} width={640} height={360} className="aspect-video w-full rounded-lg bg-muted object-contain" />
          {imageFile && <figcaption dir="ltr" className="truncate text-start text-sm text-muted-foreground">{imageFile.name}</figcaption>}
        </figure>}
        <Field label={copy.imageAlt} htmlFor={`${id}-image-alt`}><Input id={`${id}-image-alt`} value={imageAlt} disabled={uploading} aria-describedby={`${id}-image-error`} aria-invalid={Boolean(imageError)} onChange={event => { setImageAlt(event.target.value); setImageError(""); }} /></Field>
        <div className="min-h-12" aria-live="polite">{uploading && <div role="status"><p>{copy.imageUploading}</p><Skeleton className="h-12 w-full motion-reduce:animate-none" /></div>}<p id={`${id}-image-error`} role={imageError ? "alert" : undefined} className={imageError ? "text-sm text-destructive" : undefined}>{imageError}</p></div>
      </div>
    </Dialog>
    <Dialog open={removeImageOpen} role="alertdialog" onOpenChange={open => { if (!open) setRemoveImageOpen(false); }} title={copy.imageRemove} description={copy.imageRemoveConfirm}
      footer={<><Button data-autofocus="" size="md" variant="warning" onClick={() => setRemoveImageOpen(false)}>{copy.importCancel}</Button><Button size="md" variant="destructive" style={{ backgroundColor: "var(--ribbon)" }} onClick={() => { setRemoveImageOpen(false); editor?.chain().focus().deleteSelection().run(); toast("عکس از متن برداشته شد."); }}>{copy.imageRemove}</Button></>} />
    <Dialog
      open={importOpen}
      onOpenChange={open => { if (!open) closeImport(); }}
      title={copy.importTitle}
      description={importStep === "input" ? copy.importHelp : importStep === "confirm" ? copy.importConfirm : undefined}
      footer={importStep === "input"
        ? <><Button size="md" onClick={submitImport}>{copy.importAction}</Button><Button size="md" variant="outline" onClick={closeImport}>{copy.importCancel}</Button></>
        : importStep === "confirm"
          ? <><Button size="md" variant="destructive" style={{ backgroundColor: "var(--ribbon)" }} onClick={confirmImport}>{copy.importReplace}</Button><Button size="md" variant="outline" onClick={closeImport}>{copy.importCancel}</Button></>
          : <Button size="md" onClick={closeImport}>{copy.importClose}</Button>}
    >
      {importStep === "input" && <div className="space-y-4">
        <p className="nb-sticky rounded-xl border border-border p-4 text-sm">{copy.importWarning}</p>
        <Field label={copy.importFileLabel} htmlFor={`${id}-markdown-file`} hint={copy.importFileHelp}>
          <Input key={importFileKey} id={`${id}-markdown-file`} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="min-w-0 max-w-full"
            onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then(text => { setImportText(text); setImportError(""); }, () => setImportError(copy.importFileError));
            }} />
        </Field>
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
