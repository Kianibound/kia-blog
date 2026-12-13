import { BadRequestException } from '@nestjs/common';
import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { Prisma } from '../generated/prisma/client';

export const RICH_DOCUMENT_LIMITS = {
  bytes: 262_144,
  depth: 16,
  nodes: 8_000,
} as const;

/** Safe internal article links: /posts/<slug> with an optional trailing slash. */
export const INTERNAL_POST_LINK = /^\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/;
const blocks = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'image',
]);
const inline = new Set(['text', 'hardBreak']);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
/**
 * Every rejection carries a stable [code] plus the exact numbers or href that
 * tripped it, so the frontend can show a specific Persian message instead of
 * a generic "invalid article data" (the source-links incident: valid links
 * were blamed for a document-size rejection nobody could see).
 */
function ensure(condition: unknown, reason = 'invalid-document'): asserts condition {
  if (!condition)
    throw new BadRequestException(`Invalid contentDocument [${reason}].`);
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key));
  ensure(extra.length === 0, `unexpected-keys keys=${extra.join(',')}`);
}
function unicode(value: string) {
  // PostgreSQL JSONB cannot store NUL or unpaired UTF-16 surrogates.
  ensure(!value.includes('\u0000'), 'invalid-text detail=nul-character');
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++i);
      ensure(next >= 0xdc00 && next <= 0xdfff, 'invalid-text detail=unpaired-surrogate');
    } else ensure(unit < 0xdc00 || unit > 0xdfff, 'invalid-text detail=unpaired-surrogate');
  }
}

/** Validate before cloning; never parse legacy content or render HTML here. */
export function parseRichDocument(value: unknown): {
  document: Prisma.InputJsonObject;
  plainText: string;
} {
  // Measure first so size/count rejections report the exact actual numbers.
  const serializedUpfront = JSON.stringify(value) ?? '';
  const documentBytes = Buffer.byteLength(serializedUpfront, 'utf8');
  ensure(
    documentBytes <= RICH_DOCUMENT_LIMITS.bytes,
    `document-too-large bytes=${documentBytes} limit=${RICH_DOCUMENT_LIMITS.bytes}`,
  );
  let totalNodes = 0;
  const countStack: unknown[] = [value];
  while (countStack.length) {
    const current = countStack.pop();
    if (Array.isArray(current)) {
      countStack.push(...current);
    } else if (record(current)) {
      if (typeof current.type === 'string') totalNodes++;
      if (Array.isArray(current.marks)) totalNodes += current.marks.length;
      countStack.push(...Object.values(current));
    }
  }
  ensure(
    totalNodes <= RICH_DOCUMENT_LIMITS.nodes,
    `document-too-many-nodes nodes=${totalNodes} limit=${RICH_DOCUMENT_LIMITS.nodes}`,
  );
  let count = 0;
  let stringBytes = 0;
  const string = (
    input: unknown,
    max: number = RICH_DOCUMENT_LIMITS.bytes,
  ): input is string => {
    if (typeof input !== 'string' || input.length > max) return false;
    unicode(input);
    stringBytes += Buffer.byteLength(input, 'utf8');
    ensure(
      stringBytes <= RICH_DOCUMENT_LIMITS.bytes,
      `document-too-large bytes=${stringBytes} limit=${RICH_DOCUMENT_LIMITS.bytes}`,
    );
    return true;
  };
  const marks = (input: unknown, codeBlock: boolean) => {
    if (input === undefined) return;
    ensure(Array.isArray(input), 'invalid-marks');
    ensure(!codeBlock || input.length === 0, 'invalid-marks detail=code-block-marks');
    const names = new Set<string>();
    for (const mark of input) {
      ensure(
        ++count <= RICH_DOCUMENT_LIMITS.nodes,
        `document-too-many-nodes nodes=${totalNodes} limit=${RICH_DOCUMENT_LIMITS.nodes}`,
      );
      ensure(record(mark), 'invalid-mark');
      keys(mark, ['type', 'attrs']);
      ensure(
        typeof mark.type === 'string' &&
          ['bold', 'italic', 'code', 'link'].includes(mark.type),
        `invalid-mark type=${String(mark.type)}`,
      );
      ensure(!names.has(mark.type as string), `duplicate-mark type=${String(mark.type)}`);
      names.add(mark.type);
      if (mark.type !== 'link') {
        ensure(mark.attrs === undefined, `invalid-mark type=${String(mark.type)}`);
        continue;
      }
      ensure(record(mark.attrs), 'invalid-link href=');
      const attrs = mark.attrs;
      keys(attrs, ['href', 'target', 'rel', 'class', 'title']);
      const href = attrs.href;
      const hrefLabel =
        typeof href === 'string' ? href.slice(0, 300) : String(href);
      ensure(string(href, 2048), `invalid-link href=${hrefLabel}`);
      const internal = INTERNAL_POST_LINK.test(href as string);
      if (!internal) {
        // Reject URL control characters explicitly, including DEL. Internal
        // /posts/<slug> links are the only relative form allowed; //, a
        // backslash or a control character can never match either rule.
        ensure(
          // eslint-disable-next-line no-control-regex
          /^https?:\/\/[^\s\u0000-\u001f\u007f]+$/i.test(href as string),
          `invalid-link href=${hrefLabel}`,
        );
        let url: URL;
        try {
          url = new URL(href as string);
        } catch {
          throw new BadRequestException(
            `Invalid contentDocument [invalid-link href=${hrefLabel}].`,
          );
        }
        ensure(
          ['https:', 'http:'].includes(url.protocol) &&
            !url.username &&
            !url.password,
          `invalid-link href=${hrefLabel}`,
        );
      }
      ensure(
        attrs.target === undefined ||
          attrs.target === null ||
          attrs.target === '_blank' ||
          attrs.target === '_self',
        `invalid-link-target href=${hrefLabel}`,
      );
      // Internal links always stay in the same tab.
      if (internal)
        ensure(
          attrs.target === undefined ||
            attrs.target === null ||
            attrs.target === '_self',
          `invalid-link-target href=${hrefLabel}`,
        );
      ensure(
        attrs.class === undefined || attrs.class === null,
        `invalid-link-class href=${hrefLabel}`,
      );
      if (attrs.title !== undefined && attrs.title !== null)
        ensure(
          string(attrs.title, 256),
          `invalid-link-title href=${hrefLabel}`,
        );
      if (internal) {
        ensure(
          attrs.rel === undefined || attrs.rel === null,
          `invalid-link-rel href=${hrefLabel}`,
        );
      } else if (attrs.rel === null)
        ensure(
          attrs.target === null || attrs.target === '_self',
          `invalid-link-rel href=${hrefLabel}`,
        );
      else if (attrs.rel !== undefined) {
        ensure(string(attrs.rel, 64), `invalid-link-rel href=${hrefLabel}`);
        const tokens = (attrs.rel as string).split(' ');
        ensure(
          tokens.every((token) =>
            ['noopener', 'noreferrer', 'nofollow'].includes(token),
          ) &&
            tokens.includes('noopener') &&
            tokens.includes('noreferrer'),
          `invalid-link-rel href=${hrefLabel}`,
        );
      }
    }
    ensure(!names.has('code') || names.size === 1, 'invalid-marks detail=code-combined');
  };
  const visit = (node: unknown, depth: number, parent?: string): string => {
    ensure(
      depth <= RICH_DOCUMENT_LIMITS.depth,
      `document-too-deep depth=${depth} limit=${RICH_DOCUMENT_LIMITS.depth}`,
    );
    ensure(
      ++count <= RICH_DOCUMENT_LIMITS.nodes,
      `document-too-many-nodes nodes=${totalNodes} limit=${RICH_DOCUMENT_LIMITS.nodes}`,
    );
    ensure(record(node), `invalid-node parent=${parent ?? 'root'}`);
    const type = node.type;
    ensure(typeof type === 'string', `invalid-node parent=${parent ?? 'root'}`);
    const nodeReason = `invalid-node type=${String(type)} parent=${parent ?? 'root'}`;
    if (!parent) ensure(type === 'doc', nodeReason);
    else if (parent === 'paragraph' || parent === 'heading')
      ensure(inline.has(type as string), nodeReason);
    else if (parent === 'codeBlock') ensure(type === 'text', nodeReason);
    else if (parent === 'bulletList' || parent === 'orderedList')
      ensure(type === 'listItem', nodeReason);
    else ensure(blocks.has(type as string) && type !== 'listItem', nodeReason);
    if (type === 'text') {
      keys(node, ['type', 'text', 'marks']);
      ensure(
        string(node.text) && node.text.length > 0,
        'invalid-text detail=empty-or-too-long',
      );
      marks(node.marks, parent === 'codeBlock');
      return node.text;
    }
    if (type === 'image') {
      keys(node, ['type', 'attrs']);
      ensure(record(node.attrs), 'invalid-image detail=missing-attrs');
      keys(node.attrs, ['mediaId', 'alt', 'title']);
      ensure(
        string(node.attrs.mediaId, 36) &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            node.attrs.mediaId as string,
          ),
        'invalid-image detail=media-id',
      );
      ensure(
        string(node.attrs.alt, 500) &&
          (node.attrs.alt as string).trim().length > 0,
        'invalid-image detail=alt-required-max-500',
      );
      if (node.attrs.title !== undefined)
        ensure(string(node.attrs.title, 256), 'invalid-image detail=title-max-256');
      return node.attrs.alt;
    }
    ensure(
      type === 'doc' || blocks.has(type as string) || type === 'hardBreak',
      nodeReason,
    );
    keys(
      node,
      type === 'hardBreak'
        ? ['type', 'attrs', 'marks']
        : ['type', 'attrs', 'content'],
    );
    if (node.attrs !== undefined) {
      ensure(record(node.attrs), `invalid-attrs type=${String(type)}`);
      const attrs = node.attrs;
      keys(attrs, [
        'dir',
        ...(type === 'heading' ? ['level'] : []),
        ...(type === 'orderedList' ? ['start', 'type'] : []),
        ...(type === 'codeBlock' ? ['language'] : []),
      ]);
      ensure(
        attrs.dir === undefined ||
          attrs.dir === null ||
          (typeof attrs.dir === 'string' &&
            ['rtl', 'ltr', 'auto'].includes(attrs.dir)),
        `invalid-attrs type=${String(type)} detail=dir`,
      );
      if (type === 'orderedList') {
        ensure(
          attrs.start === undefined ||
            (Number.isSafeInteger(attrs.start) &&
              Number(attrs.start) >= 1 &&
              Number(attrs.start) <= 1_000_000),
          'invalid-attrs type=orderedList detail=start',
        );
        ensure(
          attrs.type === undefined ||
            attrs.type === null ||
            (typeof attrs.type === 'string' &&
              ['1', 'a', 'A', 'i', 'I'].includes(attrs.type)),
          'invalid-attrs type=orderedList detail=type',
        );
      }
      if (
        type === 'codeBlock' &&
        attrs.language !== undefined &&
        attrs.language !== null
      )
        ensure(
          string(attrs.language, 64) &&
            /^[A-Za-z0-9_+.#-]*$/.test(attrs.language as string),
          'invalid-attrs type=codeBlock detail=language',
        );
    }
    if (type === 'heading') {
      // The real editor omits attrs on headings, so a missing level is the
      // default heading level, not an invalid document.
      const attrs = record(node.attrs) ? node.attrs : {};
      if (attrs.level === undefined) {
        node.attrs = { ...attrs, level: 2 };
      } else {
        ensure(
          [2, 3, 4].includes(Number(attrs.level)) &&
            typeof attrs.level === 'number',
          `invalid-heading-level level=${String(attrs.level)}`,
        );
      }
    }
    if (type === 'hardBreak') {
      marks(node.marks, false);
      return '\n';
    }
    ensure(
      node.content === undefined || Array.isArray(node.content),
      nodeReason,
    );
    const children = node.content === undefined ? [] : node.content;
    if (
      ['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(
        type,
      )
    )
      ensure(children.length > 0, `empty-node type=${String(type)}`);
    if (type === 'listItem')
      ensure(
        record(children[0]) && children[0].type === 'paragraph',
        'invalid-node type=listItem detail=first-child-paragraph',
      );
    const text = children.map((child) => visit(child, depth + 1, type));
    return text.join(
      ['paragraph', 'heading', 'codeBlock'].includes(type) ? '' : '\n',
    );
  };
  const plainText = visit(value, 1);
  const serialized = JSON.stringify(value);
  ensure(
    Buffer.byteLength(serialized, 'utf8') <= RICH_DOCUMENT_LIMITS.bytes,
    `document-too-large bytes=${Buffer.byteLength(serialized, 'utf8')} limit=${RICH_DOCUMENT_LIMITS.bytes}`,
  );
  return {
    document: JSON.parse(serialized) as Prisma.InputJsonObject,
    plainText,
  };
}

@ValidatorConstraint({ name: 'canonicalRichDocument', async: false })
export class RichDocumentConstraint implements ValidatorConstraintInterface {
  private reason?: string;
  validate(value: unknown, args: ValidationArguments): boolean {
    if ((args.object as { content?: unknown }).content !== undefined)
      return false;
    try {
      parseRichDocument(value);
      return true;
    } catch (error) {
      // Surface the exact reason (size, node count, offending href) instead
      // of the generic constraint text; the guard normally throws it first.
      this.reason =
        error instanceof Error ? error.message : undefined;
      return false;
    }
  }
  defaultMessage() {
    return (
      this.reason ??
      'contentDocument must be an allowed, bounded Tiptap document and cannot accompany content'
    );
  }
}

export function preparePostContent(input: {
  content?: string;
  contentDocument?: unknown;
}) {
  if (input.contentDocument !== undefined) {
    ensure(input.content === undefined, 'content-and-document');
    const parsed = parseRichDocument(input.contentDocument);
    return { content: parsed.plainText, contentDocument: parsed.document };
  }
  if (input.content !== undefined) {
    ensure(
      typeof input.content === 'string' && input.content.length > 0,
      'invalid-content',
    );
    return { content: input.content, contentDocument: Prisma.DbNull };
  }
  return undefined;
}
