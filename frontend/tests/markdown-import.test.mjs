import assert from "node:assert/strict";
import test from "node:test";
import {
  convertMarkdownToDocument,
  safeMarkdownLink,
} from "../src/lib/markdown-import.ts";
import { buildArticleWritePayload } from "../src/lib/article-write.ts";

function headingLevels(document) {
  return document.content
    .filter((node) => node.type === "heading")
    .map((node) => node.attrs?.level);
}

function textOf(node) {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(textOf).join("");
}

test("maps markdown headings to editor levels 2 and 3", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "# یک\n\n## دو\n\n### سه\n\n#### چهار\n\n##### پنج\n\n###### شش",
  );
  assert.deepEqual(headingLevels(document), [2, 2, 3, 3, 3, 3]);
  assert.equal(document.content.every((node) => node.type === "heading"), true);
  assert.equal(skipped.length, 0);
});

test("converts bulleted, nested and ordered lists", () => {
  const { document } = convertMarkdownToDocument(
    "- یک\n- دو\n  - دو-یک\n\n1. اول\n2. دوم",
  );
  assert.deepEqual(document.content.map((node) => node.type), ["bulletList", "orderedList"]);
  const bullet = document.content[0];
  assert.equal(bullet.content.length, 2);
  assert.deepEqual(bullet.content[0].content.map((node) => node.type), ["paragraph"]);
  // The second item keeps its paragraph and gains the nested list.
  assert.deepEqual(bullet.content[1].content.map((node) => node.type), ["paragraph", "bulletList"]);
  assert.equal(bullet.content[1].content[1].content.length, 1);
  const ordered = document.content[1];
  assert.equal(ordered.content.length, 2);
  assert.deepEqual(ordered.content.map((item) => textOf(item)), ["اول", "دوم"]);
});

test("keeps bold, italic, inline code and safe links as marks", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "**پررنگ** و *کج* و `کد` و [پیوند](https://example.com/a?b=1)",
  );
  const inline = document.content[0].content;
  const markTypes = inline.flatMap((node) => (node.marks ?? []).map((mark) => mark.type));
  assert.deepEqual([...new Set(markTypes)].sort(), ["bold", "code", "italic", "link"]);
  const link = inline.find((node) => node.marks?.some((mark) => mark.type === "link"));
  assert.equal(
    link.marks.find((mark) => mark.type === "link").attrs.href,
    "https://example.com/a?b=1",
  );
  assert.equal(skipped.length, 0);
});

test("renders unsafe links as plain text and lists them", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "[ایمیل](mailto:a@example.com)",
  );
  const inline = document.content[0].content;
  assert.equal(inline.some((node) => node.marks?.some((mark) => mark.type === "link")), false);
  assert.equal(inline.map(textOf).join(""), "ایمیل");
  assert.deepEqual(skipped, [{ kind: "link", detail: "mailto:a@example.com" }]);
  assert.equal(safeMarkdownLink("https://example.com"), true);
  assert.equal(safeMarkdownLink("mailto:a@example.com"), false);
});

test("converts fenced code blocks without a language crash", () => {
  const { document } = convertMarkdownToDocument("```js\nconst a = 1;\n```");
  assert.equal(document.content[0].type, "codeBlock");
  assert.equal(textOf(document.content[0]), "const a = 1;");
});

test("converts blockquotes", () => {
  const { document } = convertMarkdownToDocument("> نقل‌قول");
  assert.equal(document.content[0].type, "blockquote");
  assert.equal(document.content[0].content[0].type, "paragraph");
  assert.equal(textOf(document.content[0]), "نقل‌قول");
});

test("skips markdown images, including nested in links, and lists them", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "متن\n\n![توضیح](https://example.com/a.png)\n\n[![نشانی](https://example.com/b.png)](https://example.com)",
  );
  assert.equal(JSON.stringify(document).includes('"image"'), false);
  assert.deepEqual(
    skipped.filter((item) => item.kind === "image").map((item) => item.detail),
    ["توضیح", "نشانی"],
  );
});

test("skips tables and lists them", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "| الف | ب |\n| --- | --- |\n| ۱ | ۲ |",
  );
  assert.equal(JSON.stringify(document).includes('"table"'), false);
  assert.deepEqual(skipped.map((item) => item.kind), ["table"]);
});

test("skips rules and raw HTML instead of dropping them silently", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "متن\n\n---\n\n<div>خام</div>",
  );
  assert.deepEqual(skipped.map((item) => item.kind).sort(), ["html", "rule"]);
  assert.equal(document.content.length, 1);
});

test("converted documents pass buildArticleWritePayload", () => {
  const { document } = convertMarkdownToDocument(
    "# عنوان\n\nمتن **پررنگ** و *کج* و `کد`\n\n- یک\n  - یک‌یک\n\n> نقل‌قول\n\n```\ncode\n```\n\n[پیوند](https://example.com)\n\n![عکس](https://example.com/a.png)\n\n| a | b |\n| --- | --- |\n| 1 | 2 |",
  );
  const payload = buildArticleWritePayload({
    title: "مقاله",
    document,
    categoryIds: [],
    tagIds: [],
  });
  assert.deepEqual(payload.contentDocument, document);
  assert.equal(
    headingLevels(document).every((level) => level === 2 || level === 3),
    true,
  );
});

test("empty markdown produces a valid empty paragraph document", () => {
  const { document, skipped } = convertMarkdownToDocument("   ");
  assert.deepEqual(document, { type: "doc", content: [{ type: "paragraph" }] });
  assert.deepEqual(skipped, []);
  assert.doesNotThrow(() =>
    buildArticleWritePayload({ title: "خالی", document, categoryIds: [], tagIds: [] }),
  );
});

test("keeps internal /posts links and maps legacy /blog links", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "[داخلی](/posts/my-article) و [قدیمی](/blog/old-article) و [بد](//evil.example/x) و [بدتر](/posts/Bad_Slug)",
  );
  const links = document.content[0].content.flatMap((node) =>
    (node.marks ?? []).filter((mark) => mark.type === "link").map((mark) => mark.attrs.href),
  );
  assert.deepEqual(links, ["/posts/my-article", "/posts/old-article"]);
  assert.equal(skipped.filter((item) => item.kind === "link").length, 2);
  assert.equal(safeMarkdownLink("/posts/a-b"), true);
  assert.equal(safeMarkdownLink("//evil.example"), false);
  assert.equal(safeMarkdownLink("/posts\\a"), false);
});

test("converts tables to a list without losing cell content", () => {
  const { document, skipped } = convertMarkdownToDocument(
    "| نام | مقدار |\n| --- | --- |\n| الف | ۱ |\n| ب | ۲ |",
  );
  assert.equal(document.content[0].type, "bulletList");
  const text = document.content[0].content.map(textOf).join(" ");
  assert.match(text, /نام: الف/);
  assert.match(text, /مقدار: ۲/);
  assert.deepEqual(skipped.map((item) => item.kind), ["table"]);
});

test("keeps a placeholder paragraph for skipped images with alt text", () => {
  const { document } = convertMarkdownToDocument(
    "قبل\n\n![نمودار معماری](https://example.com/a.png)\n\nبعد",
  );
  const texts = document.content.map(textOf);
  assert.deepEqual(texts, ["قبل", "[جای تصویر: نمودار معماری]", "بعد"]);
});

test("accepts the four real source links that used to break saving", () => {
  const markdown = [
    "[System Design Roadmap for Beginners — Masai School](https://www.masaischool.com/blog/system-design-roadmap-for-beginners/)",
    "[System Design: A Practical Field Guide](https://www.builtbymatias.dev/system-design/)",
    "[Building a Reliable AWS Architecture: Practical Principles for Developers — AWS Builder Center](https://builder.aws.com/content/3IbGJpPndcmYgSdwVrFqegHNw7H/building-a-reliable-aws-architecture-practical-principles-for-developers)",
    "[Redis Cache-Aside with ioredis — مستندات رسمی Redis](https://redis.io/docs/latest/develop/use-cases/cache-aside/ioredis/)",
  ].join("\n\n");
  const { document, skipped } = convertMarkdownToDocument(markdown);
  assert.equal(skipped.length, 0);
  const payload = buildArticleWritePayload({
    title: "منابع",
    document,
    categoryIds: [],
    tagIds: [],
  });
  const hrefs = JSON.stringify(payload.contentDocument).match(/https:[^"]+/g);
  assert.equal(hrefs.length, 4);
});
