/**
 * User-facing email templates: one shared notebook skeleton, one
 * section per email type. Table-based layout with inline CSS only
 * (email clients strip <style> and ignore modern layout), RTL
 * Persian, ~600px, no images, no JavaScript. Vazirmatn is loaded
 * via Google Fonts link + @import for clients that allow webfonts
 * (Apple Mail etc.) and named first in every inline font stack;
 * clients that strip webfonts (Gmail) fall back to Tahoma/Arial,
 * which carry the same layout.
 *
 * RTL root cause (owner saw LTR in real Gmail): Gmail removes the
 * <html>/<body> tags, so dir/lang placed only there vanish, and
 * table cells then follow the mailbox UI direction. The fix is
 * dir="rtl" lang="fa" plus inline direction/text-align/font on
 * the outer div and every table, td, p and h1.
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
/** Inline on every text cell: Gmail strips <html>/<body> (and with
 *  them dir/lang), resets paragraph alignment to the mailbox UI
 *  direction, and ignores inherited font on some elements. Putting
 *  direction + alignment + font on each table/td/p is what makes
 *  the message actually RTL inside Gmail, not only in a browser
 *  preview. */
const RTL = `direction:rtl;text-align:right;unicode-bidi:embed;${FONT}`;
const INK = '#22303c';
const MUTED = '#5b6b78';
const PAPER = '#fffaf0';
const PAGE = '#f4eddd';
const LINE = '#e5d9bd';

interface SkeletonOptions {
  /** Per-type accent color for the header band, badge and button. */
  accent: string;
  /** Soft tint of the accent for the badge / notes box. */
  accentSoft: string;
  /** Small per-type mark shown in the header disc (text glyph). */
  mark: string;
  /** Short per-type badge label, e.g. «تأیید ایمیل». */
  badge: string;
  title: string;
  preheader: string;
  /** Already-escaped HTML paragraphs. */
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Small print in the notes box (expiry, ignore-if-not-you). */
  notes: string[];
  siteUrl: string;
  /** Override for the small print under the card (admin mail is
   *  replyable, unlike user mail). */
  footerNote?: string;
}

function skeleton(options: SkeletonOptions): string {
  const {
    accent,
    accentSoft,
    mark,
    badge,
    title,
    preheader,
    paragraphs,
    button,
    notes,
    siteUrl,
    footerNote,
  } = options;
  const siteHost = siteUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const paragraphHtml = paragraphs
    .map(
      (paragraph) =>
        `<p dir="rtl" lang="fa" style="margin:0 0 14px;font-size:16px;line-height:1.95;color:${INK};${RTL}">${paragraph}</p>`,
    )
    .join('');
  const buttonHtml = button
    ? `<table role="presentation" dir="rtl" lang="fa" cellpadding="0" cellspacing="0" align="center" style="margin:26px auto 8px;${RTL}">
        <tr><td align="center" bgcolor="${accent}" style="background-color:${accent};border-radius:14px;box-shadow:0 6px 16px rgba(34,48,60,0.18);">
          <a href="${escapeHtml(button.url)}" target="_blank" style="display:inline-block;background-color:${accent};padding:14px 40px;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:14px;${FONT}">${escapeHtml(button.label)}</a>
        </td></tr>
      </table>
      <table role="presentation" dir="rtl" lang="fa" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 4px;width:100%;${RTL}">
        <tr><td dir="rtl" lang="fa" style="background-color:${PAGE};border:1px dashed ${LINE};border-radius:12px;padding:12px 16px;${RTL}">
          <p dir="rtl" lang="fa" style="margin:0 0 6px;font-size:13px;line-height:1.8;color:${MUTED};${RTL}">اگر دکمه کار نکرد، این لینک را در مرورگر باز کن:</p>
          <p dir="ltr" style="margin:0;font-size:12px;line-height:1.7;text-align:left;direction:ltr;unicode-bidi:embed;${FONT}"><a href="${escapeHtml(button.url)}" target="_blank" style="color:${accent};word-break:break-all;text-decoration:underline;">${escapeHtml(button.url)}</a></p>
        </td></tr>
      </table>`
    : '';
  const notesHtml = notes.length
    ? `<table role="presentation" dir="rtl" lang="fa" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;width:100%;${RTL}">
        <tr><td dir="rtl" lang="fa" style="background-color:${accentSoft};border-right:4px solid ${accent};border-radius:10px;padding:12px 16px;${RTL}">
          ${notes
            .map(
              (note) =>
                `<p dir="rtl" lang="fa" style="margin:0 0 4px;font-size:13px;line-height:1.9;color:${INK};${RTL}">${note}</p>`,
            )
            .join('')}
        </td></tr>
      </table>`
    : '';
  // Spiral-binding holes down the RTL start (right) edge, echoing
  // the site notebook. Pure table cells + glyphs, no images.
  const holes = Array.from({ length: 10 }, () =>
    `<tr><td align="center" style="height:64px;font-size:15px;line-height:1;color:#c9b586;">&#9675;</td></tr>`,
  ).join('');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;900&amp;display=swap" rel="stylesheet">
<style>
@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;900&display=swap');
body,table,td,p,h1,a{font-family:'Vazirmatn',Tahoma,Arial,sans-serif;}
</style>
</head>
<body dir="rtl" lang="fa" style="margin:0;padding:0;background-color:${PAGE};${RTL}">
<div dir="rtl" lang="fa" style="display:none;max-height:0;overflow:hidden;opacity:0;${RTL}">${escapeHtml(preheader)}</div>
<table role="presentation" dir="rtl" lang="fa" width="100%" cellpadding="0" cellspacing="0" style="background-color:${PAGE};padding:30px 12px;${RTL}">
  <tr><td align="center" dir="rtl" lang="fa" style="${RTL}">
    <table role="presentation" dir="rtl" lang="fa" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:${PAPER};border:1px solid ${LINE};border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(34,48,60,0.10);${RTL}">
      <tr><td dir="rtl" lang="fa" bgcolor="${accent}" style="background-color:${accent};padding:20px 26px;${RTL}">
        <table role="presentation" dir="ltr" width="100%" cellpadding="0" cellspacing="0" style="direction:ltr;width:100%;table-layout:fixed;"><tr>
          <td align="left" width="52" style="width:52px;vertical-align:middle;text-align:left;direction:ltr;">
            <span style="display:inline-block;width:44px;height:44px;line-height:44px;text-align:center;font-size:21px;color:${accent};background-color:#ffffff;border-radius:50%;">${mark}</span>
          </td>
          <td dir="rtl" lang="fa" align="right" style="vertical-align:middle;${RTL}">
            <span style="font-size:23px;font-weight:900;color:#ffffff;${FONT}">کیا بلاگ</span>
            <span style="font-size:13px;color:#ffffff;opacity:0.85;${FONT}"> — دفتر یادداشت‌های احسان</span>
          </td>
        </tr></table>
      </td></tr>
      <tr><td dir="rtl" lang="fa" style="padding:0;${RTL}">
        <table role="presentation" dir="rtl" lang="fa" width="100%" cellpadding="0" cellspacing="0" style="${RTL}"><tr>
          <td dir="rtl" lang="fa" width="34" valign="top" style="background-color:${PAGE};border-left:1px dashed ${LINE};padding:14px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" width="34">${holes}</table>
          </td>
          <td dir="rtl" lang="fa" valign="top" style="padding:28px 28px 26px 24px;background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 31px,rgba(91,122,153,0.10) 31px,rgba(91,122,153,0.10) 32px);${RTL}">
            <p dir="rtl" lang="fa" style="margin:0 0 12px;${RTL}"><span style="display:inline-block;background-color:${accentSoft};color:${accent};border:1px solid ${accent};border-radius:999px;padding:3px 14px;font-size:12px;font-weight:bold;${FONT}">${escapeHtml(badge)}</span></p>
            <h1 dir="rtl" lang="fa" style="margin:0 0 16px;font-size:24px;line-height:1.5;font-weight:900;color:${INK};${RTL}">${escapeHtml(title)}</h1>
            ${paragraphHtml}
            ${buttonHtml}
            ${notesHtml}
          </td>
        </tr></table>
      </td></tr>
      <tr><td dir="rtl" lang="fa" style="padding:16px 26px;border-top:1px dashed ${LINE};background-color:${PAGE};${RTL}">
        <p dir="rtl" lang="fa" style="margin:0;font-size:12px;line-height:1.9;color:${MUTED};text-align:center;direction:rtl;${FONT}">
          کیا بلاگ — دفتر یادداشت‌های احسان<br>
          <a href="${escapeHtml(siteUrl)}" target="_blank" dir="ltr" style="color:${accent};text-decoration:none;${FONT}">${escapeHtml(siteHost)}</a>
        </p>
      </td></tr>
    </table>
    <p dir="rtl" lang="fa" style="margin:14px 0 0;font-size:11px;line-height:1.8;color:${MUTED};text-align:center;direction:rtl;${FONT}">${footerNote ?? 'این ایمیل از کیا بلاگ برای تو فرستاده شده؛ به آن پاسخ نده، کسی آن را نمی‌خواند.'}</p>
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
      accentSoft: '#e2f2e9',
      badge: 'تأیید ایمیل',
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
      accentSoft: '#fbf0dd',
      badge: 'بازیابی رمز عبور',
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
      'در اولین فرصت می‌خوانمش و جواب می‌دهم.',
      '',
      '— احسان',
      'کیا بلاگ',
      siteUrl,
    ].join('\n'),
    html: skeleton({
      accent: '#2563eb',
      accentSoft: '#e3ecfd',
      badge: 'فرم تماس',
      mark: '✎',
      title: 'پیامت رسید، ممنونم',
      preheader: 'پیامت از فرم تماس کیا بلاگ به دستم رسید.',
      paragraphs: [
        `سلام ${safeName} عزیز،`,
        'پیامت از فرم تماس کیا بلاگ به دستم رسید. ممنون که وقت گذاشتی و برام نوشتی.',
        'در اولین فرصت می‌خوانمش و جواب می‌دهم.',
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
      accentSoft: '#efe7fd',
      badge: 'اطلاع‌رسانی امنیتی',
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

/**
 * Admin notification for a contact-form submission. Same notebook
 * skeleton as the user templates (it used to go out as raw plain
 * text). Sender name/email/message are user input: HTML-escaped
 * here, and the message keeps its line breaks. replyTo is set by
 * the caller to the sender, so Reply in the mailbox answers them
 * directly — hence the replyable footer note.
 */
export function contactAdminEmail(
  name: string,
  email: string,
  message: string,
  siteUrl: string,
): EmailContent {
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');
  return {
    subject: `پیام جدید از فرم تماس وبلاگ: ${name}`,
    text: [`نام: ${name}`, `ایمیل: ${email}`, '', message].join('\n'),
    html: skeleton({
      accent: '#0f766e',
      accentSoft: '#e0f2f1',
      badge: 'فرم تماس — برای ادمین',
      mark: '✉',
      title: 'پیام تازه از فرم تماس',
      preheader: `پیام تازه‌ای از ${name} در فرم تماس کیا بلاگ رسید.`,
      paragraphs: [
        `<strong>نام:</strong> ${safeName}`,
        `<strong>ایمیل:</strong> <span dir="ltr" style="unicode-bidi:embed;">${safeEmail}</span>`,
        `<strong>پیام:</strong><br>${safeMessage}`,
      ],
      notes: [
        'برای جواب دادن روی Reply بزن؛ جواب مستقیم به ایمیل فرستنده می‌رود.',
      ],
      footerNote:
        'این پیام از فرم تماس کیا بلاگ آمده و Reply آن به ایمیل فرستنده می‌رود.',
      siteUrl,
    }),
  };
}
