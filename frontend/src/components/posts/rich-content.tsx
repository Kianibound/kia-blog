import { Fragment, type ReactNode } from "react";
import { messages } from "@/i18n/messages/fa";
import {
  buildRichBlocks,
  type ContentMedia,
  type InlineRun,
  type RichBlock,
  type RichDocument,
} from "@/lib/posts-contract";

function renderRuns(runs: InlineRun[]): ReactNode[] {
  return runs.map((run, index) => {
    if (run.kind === "break") return <br key={index} />;
    let node: ReactNode = run.text;
    if (run.code)
      node = (
        <code dir="ltr" className="rounded-md bg-secondary px-1.5 py-0.5 text-sm text-foreground">
          {node}
        </code>
      );
    if (run.italic) node = <em>{node}</em>;
    if (run.bold) node = <strong>{node}</strong>;
    if (run.href)
      node = (
        <a
          href={run.href}
          target={run.target === "_blank" ? "_blank" : undefined}
          rel={run.target === "_blank" ? "noopener noreferrer" : undefined}
          className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {node}
        </a>
      );
    return <Fragment key={index}>{node}</Fragment>;
  });
}

const headingClass = {
  2: "nb-underline nb-underline-done w-fit pt-4 text-xl font-extrabold leading-tight text-foreground",
  3: "pt-2 text-lg font-extrabold leading-tight text-foreground",
  4: "text-base font-extrabold leading-tight text-foreground",
} as const;

function renderBlock(block: RichBlock, index: number): ReactNode {
  if (block.kind === "paragraph")
    return (
      <p key={index} dir={block.dir}>
        {renderRuns(block.runs)}
      </p>
    );

  if (block.kind === "heading") {
    const Tag = (`h${block.level}`) as "h2" | "h3" | "h4";
    return (
      <Tag key={index} dir={block.dir} className={headingClass[block.level]}>
        {renderRuns(block.runs)}
      </Tag>
    );
  }

  if (block.kind === "blockquote")
    return (
      <blockquote
        key={index}
        dir={block.dir}
        className="nb-sticky space-y-2 rounded-[12px] border-s-4 border-brand py-3 ps-4.5 pe-4 font-medium"
      >
        {block.blocks.map(renderBlock)}
      </blockquote>
    );

  if (block.kind === "list") {
    const items = block.items.map((item, itemIndex) => (
      <li key={itemIndex} className="space-y-2">
        {item.map(renderBlock)}
      </li>
    ));
    const listClass = block.ordered ? "list-decimal space-y-2 ps-6" : "list-disc space-y-2 ps-6";
    return block.ordered ? (
      <ol key={index} dir={block.dir} start={block.start} type={block.listType} className={listClass}>
        {items}
      </ol>
    ) : (
      <ul key={index} dir={block.dir} className={listClass}>
        {items}
      </ul>
    );
  }

  if (block.kind === "codeBlock")
    return (
      <pre
        key={index}
        dir={block.dir ?? "ltr"}
        tabIndex={0}
        aria-label={messages.article.codeBlock}
        className="overflow-x-auto rounded-[12px] border border-border bg-[var(--nb-page)] p-4 px-4.5 text-sm leading-7 text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <code>{block.text}</code>
      </pre>
    );

  if (block.kind === "image") {
    if (!block.media)
      return (
        <figure
          key={index}
          className="space-y-1 rounded-[12px] border border-dashed border-border bg-secondary/50 p-6 text-center text-sm"
        >
          <p className="font-medium">{block.alt}</p>
          <p className="text-muted-foreground">{messages.article.imageUnavailable}</p>
        </figure>
      );
    return (
      <figure key={index} className="space-y-2">
        <span
          className="relative block overflow-hidden rounded-[12px] border border-border bg-secondary"
          style={
            block.media.width && block.media.height
              ? { aspectRatio: `${block.media.width} / ${block.media.height}` }
              : undefined
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={block.media.url}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-md"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={block.media.url}
            alt={block.alt}
            width={block.media.width ?? undefined}
            height={block.media.height ?? undefined}
            loading="lazy"
            className="relative h-full w-full object-contain"
          />
        </span>
        {block.title && (
          <figcaption className="text-sm text-muted-foreground">{block.title}</figcaption>
        )}
      </figure>
    );
  }

  return null;
}

/** Server-rendered canonical rich content. No client-supplied URLs or raw HTML. */
export function RichContent({
  document,
  media,
}: {
  document: RichDocument;
  media: ContentMedia[];
}) {
  return (
    <div dir={document.dir} className="space-y-5 text-base leading-9 text-secondary-foreground">
      {buildRichBlocks(document, media).map(renderBlock)}
    </div>
  );
}
