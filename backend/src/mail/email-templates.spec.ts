import {
  contactAdminEmail,
  contactThankYouEmail,
  escapeHtml,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from './email-templates';

const SITE = 'https://kia-blog-chi.vercel.app';

describe('email templates', () => {
  it('verification: subject, full text link, HTML button + fallback same domain', () => {
    const url = `${SITE}/verify-email?token=${'a'.repeat(64)}`;
    const mail = verificationEmail(url);
    expect(mail.subject).toContain('تأیید ایمیل');
    expect(mail.text).toContain(url);
    expect(mail.text).toContain('۲۴ ساعت');
    expect(mail.text).toContain('نادیده بگیر');
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain(`href="${url}"`);
    // Button and fallback both point at the real site domain.
    expect(mail.html.split(url).length - 1).toBeGreaterThanOrEqual(2);
    expect(mail.html).toContain('max-width:600px');
    expect(mail.html).not.toContain('<script');
  });

  it('reset: one-hour expiry and ignore-if-not-you in both parts', () => {
    const url = `${SITE}/reset-password?token=${'b'.repeat(64)}`;
    const mail = passwordResetEmail(url);
    expect(mail.text).toContain(url);
    expect(mail.text).toContain('۱ ساعت');
    expect(mail.html).toContain('۱ ساعت');
    expect(mail.html).toContain('نادیده بگیر');
    expect(mail.html).toContain(`href="${url}"`);
  });

  it('contact thank-you: sender name is HTML-escaped, text stays readable', () => {
    const mail = contactThankYouEmail('<script>alert(1)</script>', SITE);
    expect(mail.html).not.toContain('<script>alert(1)</script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.text).toContain('پیامت از فرم تماس کیا بلاگ');
    // Owner wording: no «اگر لازم بود» hedge, in either part.
    expect(mail.text).not.toContain('اگر لازم بود');
    expect(mail.html).not.toContain('اگر لازم بود');
    expect(mail.text).toContain('جواب می‌دهم');
    expect(mail.html).toContain(SITE);
  });

  it('password changed: security notice without an action button', () => {
    const mail = passwordChangedEmail(SITE);
    expect(mail.subject).toContain('تغییر کرد');
    expect(mail.text).toContain('بقیه‌ی نشست‌های حسابت بسته شدند');
    expect(mail.text).toContain(`${SITE}/forgot-password`);
    // No big call-to-action button training clicks in security mail.
    expect(mail.html).not.toMatch(/display:inline-block;padding:\d+px \d+px/);
    expect(mail.html).toContain('اگر تو نبودی');
  });

  it('each type has its own accent and title', () => {
    const mails = [
      verificationEmail(`${SITE}/verify-email?token=x`),
      passwordResetEmail(`${SITE}/reset-password?token=x`),
      contactThankYouEmail('احسان', SITE),
      passwordChangedEmail(SITE),
    ];
    const subjects = new Set(mails.map((mail) => mail.subject));
    expect(subjects.size).toBe(4);
    for (const mail of mails) {
      expect(mail.text.length).toBeGreaterThan(80);
      expect(mail.html).toContain('کیا بلاگ');
      expect(mail.html).toContain('kia-blog-chi.vercel.app');
    }
  });

  it('RTL survives Gmail stripping html/body: dir+lang+inline direction on cells', () => {
    const mail = verificationEmail(`${SITE}/verify-email?token=${'c'.repeat(64)}`);
    // Not only on <html>: outer div, tables and cells carry it too.
    expect(mail.html.split('dir="rtl"').length - 1).toBeGreaterThanOrEqual(10);
    expect(mail.html.split('lang="fa"').length - 1).toBeGreaterThanOrEqual(10);
    expect(mail.html).toContain('direction:rtl;text-align:right');
    expect(mail.html).toContain('unicode-bidi:embed');
    // Vazirmatn webfont for clients that allow it + inline stack
    // with Tahoma/Arial fallback for clients that strip it (Gmail).
    expect(mail.html).toContain('fonts.googleapis.com/css2?family=Vazirmatn');
    expect(mail.html).toContain("@import url('https://fonts.googleapis.com");
    expect(mail.html.split("'Vazirmatn',Tahoma,Arial").length - 1).toBeGreaterThanOrEqual(5);
    // Notebook identity + per-type badge.
    expect(mail.html).toContain('تأیید ایمیل');
    expect(mail.html).toContain('دفتر یادداشت‌های احسان');
  });

  it('escapeHtml covers the five HTML metacharacters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });

  it('contact admin: designed RTL template, sender input escaped, text complete', () => {
    const mail = contactAdminEmail(
      '<b>مهمان</b>',
      'guest@example.com',
      'سلام\n<script>alert(1)</script>',
      SITE,
    );
    expect(mail.subject).toContain('پیام جدید از فرم تماس');
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain('Vazirmatn');
    expect(mail.html).not.toContain('<b>مهمان</b>');
    expect(mail.html).toContain('&lt;b&gt;');
    expect(mail.html).not.toContain('<script>alert(1)</script>');
    expect(mail.html).toContain('guest@example.com');
    // Replyable: footer must not say do-not-reply.
    expect(mail.html).not.toContain('به آن پاسخ نده');
    expect(mail.text).toContain('guest@example.com');
    expect(mail.text).toContain('سلام');
  });
});
