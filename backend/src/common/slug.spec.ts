import { slugBase, SLUG_PATTERN } from './slug';

describe('slugBase', () => {
  it('slugifies an English title normally', () => {
    expect(slugBase('What Is System Design?', 'post')).toBe(
      'what-is-system-design',
    );
  });

  it('never transliterates a Persian title into broken Finglish', () => {
    const slug = slugBase('سیستم دیزاین چیست؟ یادداشت من از صفر', 'post');
    expect(slug).toMatch(/^post-[0-9a-f]{8}$/);
    expect(slug).not.toContain('systm');
    expect(SLUG_PATTERN.test(slug)).toBe(true);
  });

  it('is deterministic for the same Persian title', () => {
    expect(slugBase('سیستم دیزاین چیست؟', 'post')).toBe(
      slugBase('سیستم دیزاین چیست؟', 'post'),
    );
  });

  it('keeps only the Latin words of a mixed title', () => {
    expect(slugBase('NestJS چیست و چرا PostgreSQL؟', 'post')).toBe(
      'nestjs-postgresql',
    );
  });

  it('uses the caller prefix for category and tag fallbacks', () => {
    expect(slugBase('بک اند', 'category')).toMatch(/^category-[0-9a-f]{8}$/);
    expect(slugBase('دیتابیس', 'tag')).toMatch(/^tag-[0-9a-f]{8}$/);
  });
});
