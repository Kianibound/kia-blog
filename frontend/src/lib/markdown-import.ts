import { marked, type Token, type Tokens } from "marked";
import type { EditorDocument } from "@/components/editor/types";
import { normalizeLinkHref } from "./link-policy.ts";

/**
 * Markdown import is a one-way conversion into the editor's transient document
 * format. It never stores markdown and it never invents image nodes: article
 * images must be uploaded media with a real `mediaId`, so markdown images are
 * reported instead of converted.
 */

export type SkippedMarkdownKind =
  | "image"
  | "table"
  | "rule"
  | "html"
  | "link"
  | "strike"
  | "other";

export type SkippedMarkdownItem = {
  kind: SkippedMarkdownKind;
  /** Alt text, URL or token type the user can look up and re-add manually. */
  detail?: string;
};

export type MarkdownImportResult = {
  document: EditorDocument;
  skipped: SkippedMarkdownItem[];
};

type Mark = { type: string; attrs?: Record<string, unknown> };

/** Same link policy as everywhere else: http(s) or internal /posts/<slug>. */
export function safeMarkdownLink(value: unknown): value is string {
  return normalizeLinkHref(value) !== null;
}

/** H1 and H2 both become H2 (the article title owns H1); H3 stays, H4+ folds into H3. */
function headingLevel(depth: number): 2 | 3 {
  return depth >= 3 ? 3 : 2;
}

function withMark(marks: Mark[], mark: Mark): Mark[] {
  return [...marks, mark];
}

function textNode(text: string, marks: Mark[]): EditorDocument {
  return {
    type: "text",
    text,
    ...(marks.length ? { marks: marks.map(mark => ({ ...mark })) } : {}),
  };
}

function inlineNodes(tokens: Token[] | undefined, skipped: SkippedMarkdownItem[], marks: Mark[] = []): EditorDocument[] {
  if (!tokens) return [];
  const nodes: EditorDocument[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "text":
        // marked nests inline tokens in text tokens when marks are combined.
        if (token.tokens?.length) nodes.push(...inlineNodes(token.tokens, skipped, marks));
        else if (token.text) nodes.push(textNode(token.text, marks));
        break;
      case "escape":
        nodes.push(textNode(token.text, marks));
        break;
      case "strong":
        nodes.push(...inlineNodes(token.tokens, skipped, withMark(marks, { type: "bold" })));
        break;
      case "em":
        nodes.push(...inlineNodes(token.tokens, skipped, withMark(marks, { type: "italic" })));
        break;
      case "codespan":
        nodes.push(textNode(token.text, withMark(marks, { type: "code" })));
        break;
      case "link": {
        // Legacy /blog/<slug> is stored as the canonical /posts/<slug>.
        const href = normalizeLinkHref(token.href);
        if (href) {
          nodes.push(...inlineNodes(token.tokens, skipped, withMark(marks, {
            type: "link",
            attrs: { href, ...(token.title ? { title: token.title } : {}) },
          })));
        } else {
          // Unsafe or relative links keep their text, and the loss is reported.
          skipped.push({ kind: "link", detail: token.href });
          nodes.push(...inlineNodes(token.tokens, skipped, marks));
        }
        break;
      }
      case "image": {
        skipped.push({ kind: "image", detail: token.text || token.href });
        // Keep the image's place with a visible placeholder carrying its alt
        // text, so the author can upload the real image exactly there.
        const alt = token.text?.trim();
        nodes.push(textNode(
          alt ? `[جای تصویر: ${alt}]` : "[جای تصویر]",
          marks.filter((mark) => mark.type !== "link"),
        ));
        break;
      }
      case "br":
        nodes.push({ type: "hardBreak" });
        break;
      case "del":
        // Strike is disabled in the editor schema; keep the words, report the loss.
        skipped.push({ kind: "strike", detail: token.text });
        nodes.push(...inlineNodes(token.tokens, skipped, marks));
        break;
      case "html":
        skipped.push({ kind: "html", detail: token.text.slice(0, 80) });
        break;
      default: {
        const unknown = token as Tokens.Generic;
        skipped.push({ kind: "other", detail: unknown.type });
        if (typeof unknown.text === "string" && unknown.text) nodes.push(textNode(unknown.text, marks));
      }
    }
  }
  return nodes;
}

function listNode(token: Tokens.List, skipped: SkippedMarkdownItem[]): EditorDocument {
  const items = token.items.map((item): EditorDocument => {
    const content: EditorDocument[] = [];
    for (const child of item.tokens) {
      if (child.type === "text") {
        const inline = inlineNodes(child.tokens, skipped);
        content.push({ type: "paragraph", ...(inline.length ? { content: inline } : {}) });
      } else if (child.type === "list") {
        content.push(listNode(child as Tokens.List, skipped));
      } else {
        content.push(...blockNodes([child], skipped));
      }
    }
    return { type: "listItem", content };
  });
  return {
    type: token.ordered ? "orderedList" : "bulletList",
    ...(token.ordered && typeof token.start === "number" && token.start !== 1
      ? { attrs: { start: token.start } }
      : {}),
    content: items,
  };
}

/**
 * Tables become a bullet list of "header: value" rows so no cell content is
 * lost; the conversion is still reported in the import result.
 */
function tableNode(token: Tokens.Table, skipped: SkippedMarkdownItem[]): EditorDocument {
  const headers = token.header.map((cell) =>
    inlineNodes(cell.tokens, skipped).map((node) => node.text ?? "").join("").trim(),
  );
  const rows = token.rows.length ? token.rows : [token.header];
  const items = rows.map((row): EditorDocument => {
    const inline: EditorDocument[] = [];
    row.forEach((cell, index) => {
      if (index > 0) inline.push(textNode(" — ", []));
      const header = headers[index];
      if (header && token.rows.length)
        inline.push(textNode(`${header}: `, [{ type: "bold" }]));
      inline.push(...inlineNodes(cell.tokens, skipped));
    });
    return {
      type: "listItem",
      content: [{ type: "paragraph", ...(inline.length ? { content: inline } : {}) }],
    };
  });
  return { type: "bulletList", content: items };
}

function blockNodes(tokens: Token[], skipped: SkippedMarkdownItem[]): EditorDocument[] {
  const nodes: EditorDocument[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "space":
      case "def":
        break;
      case "heading": {
        const content = inlineNodes(token.tokens, skipped);
        nodes.push({
          type: "heading",
          attrs: { level: headingLevel(token.depth) },
          ...(content.length ? { content } : {}),
        });
        break;
      }
      case "paragraph": {
        const content = inlineNodes(token.tokens, skipped);
        nodes.push({ type: "paragraph", ...(content.length ? { content } : {}) });
        break;
      }
      case "text":
        // Tight list items and stray text blocks surface as text tokens.
        nodes.push({ type: "paragraph", content: inlineNodes(token.tokens, skipped) });
        break;
      case "blockquote":
        nodes.push({ type: "blockquote", content: blockNodes(token.tokens ?? [], skipped) });
        break;
      case "list":
        nodes.push(listNode(token as Tokens.List, skipped));
        break;
      case "code": {
        const text = token.text.replace(/\n$/, "");
        nodes.push({ type: "codeBlock", ...(text ? { content: [{ type: "text", text }] } : {}) });
        break;
      }
      case "table":
        // Tables are not in the editor schema; convert, never drop.
        skipped.push({ kind: "table", detail: token.raw.split("\n")[0]?.slice(0, 80) });
        nodes.push(tableNode(token as Tokens.Table, skipped));
        break;
      case "hr":
        skipped.push({ kind: "rule" });
        break;
      case "html":
        skipped.push({ kind: "html", detail: token.text.slice(0, 80) });
        break;
      default: {
        const unknown = token as Tokens.Generic;
        skipped.push({ kind: "other", detail: unknown.type });
      }
    }
  }
  return nodes;
}

/**
 * Converts pasted markdown into an editor document plus a list of blocks that
 * could not be represented. Never returns image nodes or heading levels outside 2 and 3.
 */
export function convertMarkdownToDocument(markdown: string): MarkdownImportResult {
  const skipped: SkippedMarkdownItem[] = [];
  const content = markdown.trim() ? blockNodes(marked.lexer(markdown), skipped) : [];
  return {
    document: {
      type: "doc",
      content: content.length ? content : [{ type: "paragraph" }],
    },
    skipped,
  };
}
