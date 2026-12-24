import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppsScriptMailService } from './apps-script-mail.service';
import {
  contactAdminEmail,
  contactThankYouEmail,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
  type EmailContent,
} from './email-templates';

/**
 * User-facing mail (email verification, password reset, contact
 * thank-you, password-changed notice) goes through the same Google
 * Apps Script relay as the contact form — no separate email
 * service. The relay URL and shared secret live only in the backend
 * environment (APPS_SCRIPT_URL / APPS_SCRIPT_SECRET); the browser
 * never sees them.
 *
 * Every message is a real multipart pair: full plain text plus an
 * HTML alternative from email-templates.ts. An older relay script
 * that ignores htmlBody still delivers the complete plain text, so
 * this backend can ship before the script is updated. The only
 * user-supplied value rendered anywhere is the contact sender's
 * name, HTML-escaped in the template; nothing user-supplied reaches
 * a header. Auth mail replies go to the admin mailbox.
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

  constructor(
    private readonly appsScriptMail: AppsScriptMailService,
    private readonly configService: ConfigService,
  ) {}

  private siteUrl(): string {
    return (
      this.configService.get<string>('APP_URL')?.trim().replace(/\/+$/, '') ??
      ''
    );
  }

  async sendEmailVerification(
    email: string,
    verificationUrl: string,
  ): Promise<void> {
    await this.send(email, verificationEmail(verificationUrl));
  }

  async sendPasswordReset(email: string, resetUrl: string): Promise<void> {
    await this.send(email, passwordResetEmail(resetUrl));
  }

  async sendContactThankYou(email: string, name: string): Promise<void> {
    await this.send(email, contactThankYouEmail(name, this.siteUrl()));
  }

  /**
   * Admin notification for a contact submission: same designed
   * template family as user mail, replyTo = the sender so Reply
   * answers them directly. Unlike user mail this THROWS on
   * failure — the contact request must not report success when
   * the message never reached the admin mailbox.
   */
  async sendContactAdminNotification(
    name: string,
    email: string,
    message: string,
  ): Promise<void> {
    const content = contactAdminEmail(name, email, message, this.siteUrl());
    await this.appsScriptMail.sendMail({
      to: this.appsScriptMail.adminEmail,
      subject: content.subject,
      text: content.text,
      html: content.html,
      replyTo: email,
    });
  }

  async sendPasswordChanged(email: string): Promise<void> {
    await this.send(email, passwordChangedEmail(this.siteUrl()));
  }

  private async send(to: string, content: EmailContent): Promise<void> {
    if (!this.appsScriptMail.isConfigured()) {
      this.logger.warn(
        'Mail relay is not configured (APPS_SCRIPT_URL/APPS_SCRIPT_SECRET/ADMIN_EMAIL); user email was not sent.',
      );
      return;
    }
    try {
      await this.appsScriptMail.sendMail({
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
        replyTo: this.appsScriptMail.adminEmail,
      });
    } catch (error) {
      // Never log the recipient or the one-time link.
      this.logger.error(
        `Mail delivery failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
