import { Injectable, Logger } from '@nestjs/common';
import { AppsScriptMailService } from './apps-script-mail.service';

/**
 * Auth mail (email verification + password reset) goes through the
 * same Google Apps Script relay as the contact form — no separate
 * email service. The relay URL and shared secret live only in the
 * backend environment (APPS_SCRIPT_URL / APPS_SCRIPT_SECRET); the
 * browser never sees them.
 *
 * Messages are plain text built entirely server-side: the only
 * variable part is the one-time link this server generated, so no
 * user input reaches a header or an HTML body.
 *
 * When the relay is not configured (local development) sending is a
 * logged no-op; developers use ALLOW_DEV_AUTH_LINKS to get the link
 * in the API response instead. Send failures are logged without the
 * recipient address or the link and never fail the auth request, so
 * registration/forgot-password cannot be used to probe accounts or
 * mail configuration.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly appsScriptMail: AppsScriptMailService) {}

  async sendEmailVerification(
    email: string,
    verificationUrl: string,
  ): Promise<void> {
    await this.send(email, 'تأیید ایمیل در کیا بلاگ', [
      'سلام،',
      '',
      'برای تأیید ایمیل حسابت در کیا بلاگ، روی لینک زیر بزن:',
      verificationUrl,
      '',
      'این لینک ۲۴ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
      'اگر تو این حساب را نساخته‌ای، این ایمیل را نادیده بگیر.',
      '',
      '— کیا بلاگ',
    ]);
  }

  async sendPasswordReset(email: string, resetUrl: string): Promise<void> {
    await this.send(email, 'بازیابی رمز عبور کیا بلاگ', [
      'سلام،',
      '',
      'برای ساختن رمز عبور تازه برای حسابت در کیا بلاگ، روی لینک زیر بزن:',
      resetUrl,
      '',
      'این لینک ۱ ساعت اعتبار دارد و فقط یک بار قابل استفاده است.',
      'اگر تو درخواست بازیابی رمز نداده‌ای، این ایمیل را نادیده بگیر؛ رمزت عوض نمی‌شود.',
      '',
      '— کیا بلاگ',
    ]);
  }

  private async send(
    to: string,
    subject: string,
    lines: string[],
  ): Promise<void> {
    if (!this.appsScriptMail.isConfigured()) {
      this.logger.warn(
        'Auth mail relay is not configured (APPS_SCRIPT_URL/APPS_SCRIPT_SECRET/ADMIN_EMAIL); verification/reset email was not sent.',
      );
      return;
    }
    try {
      await this.appsScriptMail.sendMail({
        to,
        subject,
        text: lines.join('\n'),
      });
    } catch (error) {
      // Never log the recipient or the one-time link.
      this.logger.error(
        `Auth mail delivery failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
