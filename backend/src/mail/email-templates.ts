/**
 * User-facing email templates: one shared notebook skeleton, one
 * section per email type. Table-based layout with inline CSS only
 * (email clients strip <style> and ignore modern layout), RTL
 * Persian, ~600px, no images, no JavaScript. Vazirmatn is named
 * first in the font stack but nothing depends on it loading —
 * Tahoma/Arial carry the layout when it does not.
 *
 * Every template returns subject + full plain text + HTML. The
 * relay sends both as a real multipart message (MailApp body +
 * htmlBody); an older relay script that ignores htmlBody still
 * delivers the complete plain-text version.
 *
 * Spam hygiene inside this infrastructure: one consistent brand
 * sender name, specific natural subjects, real text around the
 * link, button and fallback link on the same site domain, and a
 * footer naming the site. No URL shorteners, no misleading text.
 */

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FONT =
  "font-family:'Vazirmatn',Tahoma,Arial,sans-serif;";
const INK = '#22303c';
const MUTED = '#5b6b78';

interface SkeletonOptions {
  /** Per-type accent color for the top band, mark and button. */
  accent: string;
  /** Small per-type mark shown in the band (text glyph, no image). */
  mark: string;
  title: string;
  preheader: string;
  /** Already-escaped HTML paragraphs. */
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Small print under the button (expiry, ignore-if-not-you). */
  notes: string[];
  siteUrl: string;
}

function skeleton(options: SkeletonOptions): string {
  const { accent, mark, title, preheader, paragraphs, button, notes, siteUrl } =
    options;
  const siteHost = siteUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const paragraphHtml = paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;font-size:16px;line-height:1.9;color:${INK};">${paragraph}</p>`,
    )
    .join('');
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 6px;">
        <tr><td align="center" bgcolor="${accent}" style="border-radius:12px;">
          <a href="${escapeHtml(button.url)}" target="_blank" style="display:inline-block;padding:13px 34px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:12px;${FONT}">${escapeHtml(button.label)}</a>
        </td></tr>
      </table>
      <p style="margin:10px 0 0;font-size:13px;line-height:1.8;color:${MUTED};text-align:center;">
        اگر دکمه کار نکرد، این لینک را در مرورگر باز کن:<br>
        <a href="${escapeHtml(button.url)}" target="_blank" dir="ltr" style="color:${accent};word-break:break-all;">${escapeHtml(button.url)}</a>
      </p>`
    : '';
  const notesHtml = notes
    .map(
      (note) =>
        `<p style="margin:8px 0 0;font-size:13px;line-height:1.8;color:${MUTED};">${note}</p>`,
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#f4eddd;${FONT}">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4eddd;padding:28px 12px;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#fffaf0;border:1px solid #e5d9bd;border-radius:16px;overflow:hidden;">
      <tr><td bgcolor="${accent}" style="padding:18px 28px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-size:20px;font-weight:bold;color:#ffffff;${FONT}">کیا بلاگ</td>
          <td align="left" style="font-size:22px;color:#ffffff;">${mark}</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:22px;line-height:1.5;color:${INK};">${escapeHtml(title)}</h1>
        ${paragraphHtml}
        ${buttonHtml}
        ${notesHtml}
      </td></tr>
      <tr><td style="padding:16px 28px;border-top:1px dashed #e5d9bd;">
        <p style="margin:0;font-size:12px;line-height:1.8;color:${MUTED};text-align:center;">
          کیا بلاگ — دفتر یادداشت‌های احسان<br>
          <a href="${escapeHtml(siteUrl)}" target="_blank" dir="ltr" style="color:${MUTED};">${escapeHtml(siteHost)}</a>
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function siteOriginOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export function verificationEmail(verificationUrl: string): EmailContent {
  const siteUrl = siteOriginOf(verificationUrl);
  return {
    subject: 'تأیید ایمیل حسابت در کیا بلاگ',
    text: [
      'سلام،',
      '',
      'حسابت در کیا بلاگ ساخته شد. برای تأیید ایمیلت روی لینک زیر بزن:',
      verificationUrl,
      '',
      'این لینک ۲۴ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
      'اگر تو این حساب را نساخته‌ای، این ایمیل را نادیده بگیر.',
      '',
      '— کیا بلاگ',
      siteUrl,
    ].join('\n'),
    html: skeleton({
      accent: '#0d7a4e',
      mark: '✉',
      title: 'ایمیلت را تأیید کن',
      preheader: 'حسابت در کیا بلاگ ساخته شد؛ برای تأیید ایمیل روی دکمه بزن.',
      paragraphs: [
        'سلام،',
        'حسابت در کیا بلاگ ساخته شد. برای اینکه مطمئن شویم این ایمیل مال خودت است، روی دکمه‌ی زیر بزن تا تأیید کامل شود.',
      ],
      button: { label: 'تأیید ایمیل', url: verificationUrl },
      notes: [
        'این لینک ۲۴ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
        'اگر تو این حساب را نساخته‌ای، این ایمیل را نادیده بگیر؛ حسابی با ایمیل تو فعال نمی‌شود.',
      ],
      siteUrl,
    }),
  };
}

export function passwordResetEmail(resetUrl: string): EmailContent {
  const siteUrl = siteOriginOf(resetUrl);
  return {
    subject: 'ساختن رمز عبور تازه برای حسابت در کیا بلاگ',
    text: [
      'سلام،',
      '',
      'درخواست ساختن رمز عبور تازه برای حسابت در کیا بلاگ ثبت شد.',
      'برای انتخاب رمز تازه روی لینک زیر بزن:',
      resetUrl,
      '',
      'این لینک ۱ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
      'اگر تو این درخواست را نداده‌ای، این ایمیل را نادیده بگیر؛ رمزت عوض نمی‌شود.',
      '',
      '— کیا بلاگ',
      siteUrl,
    ].join('\n'),
    html: skeleton({
      accent: '#b45309',
      mark: '↻',
      title: 'رمز عبور تازه بساز',
      preheader: 'لینک ساختن رمز عبور تازه برای حسابت در کیا بلاگ.',
      paragraphs: [
        'سلام،',
        'درخواست ساختن رمز عبور تازه برای حسابت در کیا بلاگ ثبت شد. روی دکمه‌ی زیر بزن و رمز تازه‌ات را انتخاب کن.',
      ],
      button: { label: 'ساختن رمز تازه', url: resetUrl },
      notes: [
        'این لینک ۱ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
        'اگر تو این درخواست را نداده‌ای، این ایمیل را نادیده بگیر؛ رمزت عوض نمی‌شود.',
      ],
      siteUrl,
    }),
  };
}

export function contactThankYouEmail(
  name: string,
  siteUrl: string,
): EmailContent {
  const safeName = escapeHtml(name);
  return {
    subject: 'پیامت به کیا بلاگ رسید، ممنونم',
    text: [
      `سلام ${name} عزیز،`,
      '',
      'پیامت از فرم تماس کیا بلاگ به دستم رسید. ممنون که وقت گذاشتی و برام نوشتی.',
      'در اولین فرصت می‌خوانمش و اگر لازم بود، جواب می‌دهم.',
      '',
      '— احسان',
      'کیا بلاگ',
      siteUrl,
    ].join('\n'),
    html: skeleton({
      accent: '#2563eb',
      mark: '✎',
      title: 'پیامت رسید، ممنونم',
      preheader: 'پیامت از فرم تماس کیا بلاگ به دستم رسید.',
      paragraphs: [
        `سلام ${safeName} عزیز،`,
        'پیامت از فرم تماس کیا بلاگ به دستم رسید. ممنون که وقت گذاشتی و برام نوشتی.',
        'در اولین فرصت می‌خوانمش و اگر لازم بود، جواب می‌دهم.',
        '— احسان',
      ],
      button: { label: 'سر زدن به کیا بلاگ', url: siteUrl },
      notes: [],
      siteUrl,
    }),
  };
}

/**
 * Security notification after a successful change-password. No
 * action link on purpose: a «رمزت عوض شد» mail must never train the
 * reader to click links in security mail.
 */
export function passwordChangedEmail(siteUrl: string): EmailContent {
  return {
    subject: 'رمز عبور حسابت در کیا بلاگ تغییر کرد',
    text: [
      'سلام،',
      '',
      'رمز عبور حسابت در کیا بلاگ همین حالا تغییر کرد و بقیه‌ی نشست‌های حسابت بسته شدند.',
      'اگر خودت این کار را کردی، لازم نیست کاری بکنی.',
      'اگر تو نبودی، سریع از صفحه‌ی ورود گزینه‌ی فراموشی رمز را بزن و رمز تازه بساز:',
      `${siteUrl}/forgot-password`,
      '',
      '— کیا بلاگ',
      siteUrl,
    ].join('\n'),
    html: skeleton({
      accent: '#7c3aed',
      mark: '⚑',
      title: 'رمزت تغییر کرد',
      preheader: 'رمز عبور حسابت در کیا بلاگ تغییر کرد و بقیه‌ی نشست‌ها بسته شدند.',
      paragraphs: [
        'سلام،',
        'رمز عبور حسابت در کیا بلاگ همین حالا تغییر کرد و بقیه‌ی نشست‌های حسابت بسته شدند.',
        'اگر خودت این کار را کردی، لازم نیست کاری بکنی.',
      ],
      notes: [
        `اگر تو نبودی، سریع رمز تازه بساز: <a href="${escapeHtml(siteUrl)}/forgot-password" target="_blank" style="color:#7c3aed;">صفحه‌ی فراموشی رمز کیا بلاگ</a>`,
      ],
      siteUrl,
    }),
  };
}
