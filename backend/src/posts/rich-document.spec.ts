import { describe, expect, it } from '@jest/globals';
import { parseRichDocument } from './rich-document';

// The real browser editor emits headings without attrs; the document the
// user actually sent failed with 400 before this fix.
describe('parseRichDocument heading level', () => {
  it('defaults a missing heading level to 2', () => {
    const { document, plainText } = parseRichDocument({
      type: 'doc',
      content: [
        {
          type: 'heading',
          content: [{ type: 'text', text: 'این تست دیباگ است' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'hardBreak' },
            {
              type: 'text',
              marks: [{ type: 'bold' }],
              text: 'این تست برای تست دیباگ مقاله است',
            },
          ],
        },
      ],
    });
    const content = document.content as Array<Record<string, unknown>>;
    const heading = content[0] as Record<string, unknown>;
    const attrs = heading.attrs as Record<string, unknown>;
    expect(attrs.level).toBe(2);
    expect(plainText).toContain('این تست دیباگ است');
    expect(plainText).toContain('این تست برای تست دیباگ مقاله است');
  });

  it('still rejects an out-of-range heading level', () => {
    expect(() =>
      parseRichDocument({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 5 },
            content: [{ type: 'text', text: 'عنوان' }],
          },
        ],
      }),
    ).toThrow('[invalid-heading-level level=5]');
  });
});

describe('parseRichDocument links and caps', () => {
  const linkDoc = (href: string, text: string, attrs: object = {}) => ({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text, marks: [{ type: 'link', attrs: { href, ...attrs } }] },
        ],
      },
    ],
  });

  it('accepts the four real source links that used to break saving', () => {
    const links: Array<[string, string]> = [
      [
        'https://www.masaischool.com/blog/system-design-roadmap-for-beginners/',
        'System Design Roadmap for Beginners — Masai School',
      ],
      [
        'https://www.builtbymatias.dev/system-design/',
        'System Design: A Practical Field Guide',
      ],
      [
        'https://builder.aws.com/content/3IbGJpPndcmYgSdwVrFqegHNw7H/building-a-reliable-aws-architecture-practical-principles-for-developers',
        'Building a Reliable AWS Architecture: Practical Principles for Developers — AWS Builder Center',
      ],
      [
        'https://redis.io/docs/latest/develop/use-cases/cache-aside/ioredis/',
        'Redis Cache-Aside with ioredis — مستندات رسمی Redis',
      ],
    ];
    for (const [href, text] of links)
      expect(() => parseRichDocument(linkDoc(href, text))).not.toThrow();
  });

  it('accepts internal /posts links in the same tab only', () => {
    expect(() =>
      parseRichDocument(linkDoc('/posts/my-article', 'داخلی')),
    ).not.toThrow();
    expect(() =>
      parseRichDocument(linkDoc('/posts/my-article', 'داخلی', { target: '_blank' })),
    ).toThrow('[invalid-link-target href=/posts/my-article]');
    expect(() => parseRichDocument(linkDoc('//evil.example/x', 'بد'))).toThrow(
      '[invalid-link href=//evil.example/x]',
    );
    expect(() => parseRichDocument(linkDoc('/blog/old', 'قدیمی'))).toThrow(
      '[invalid-link href=/blog/old]',
    );
  });

  it('names the exact invalid href', () => {
    expect(() =>
      parseRichDocument(linkDoc('javascript:alert(1)', 'بد')),
    ).toThrow('[invalid-link href=javascript:alert(1)]');
  });

  it('reports exact size and node counts when over the caps', () => {
    const big = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(300_000) }] },
      ],
    };
    expect(() => parseRichDocument(big)).toThrow(/\[document-too-large bytes=\d+ limit=262144\]/);
    const many = {
      type: 'doc',
      content: Array.from({ length: 8_001 }, () => ({ type: 'paragraph' })),
    };
    expect(() => parseRichDocument(many)).toThrow(
      '[document-too-many-nodes nodes=8002 limit=8000]',
    );
  });

  it('accepts a document between the old and new caps', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'ی'.repeat(40_000) }] },
      ],
    };
    expect(() => parseRichDocument(doc)).not.toThrow();
  });
});
