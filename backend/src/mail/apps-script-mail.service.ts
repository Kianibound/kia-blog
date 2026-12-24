import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AppsScriptMailOptions {
  to: string;
  subject: string;
  text: string;
  /**
   * Optional HTML alternative. Sent as htmlBody; an older relay
   * script that does not read it simply delivers the plain text,
   * so backend and script can be updated in any order.
   */
  html?: string;
  replyTo?: string;
}

interface AppsScriptResponse {
  ok?: boolean;
  error?: string;
}

@Injectable()
export class AppsScriptMailService {
  private readonly logger = new Logger(AppsScriptMailService.name);
  private readonly appsScriptUrl: string;
  private readonly appsScriptSecret: string;
  readonly adminEmail: string;

  constructor(private readonly configService: ConfigService) {
    this.appsScriptUrl = this.get('APPS_SCRIPT_URL');
    this.appsScriptSecret = this.get('APPS_SCRIPT_SECRET');
    this.adminEmail = this.get('ADMIN_EMAIL');

    if (!this.isConfigured()) {
      this.logger.warn(
        'Contact mail is not configured (APPS_SCRIPT_URL/APPS_SCRIPT_SECRET/ADMIN_EMAIL missing); contact messages cannot be delivered.',
      );
    }
  }

  isConfigured(): boolean {
    return Boolean(
      this.appsScriptUrl && this.appsScriptSecret && this.adminEmail,
    );
  }

  async sendMail(options: AppsScriptMailOptions): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('Contact mail is not configured.');
    }

    let response: Response;
    try {
      response = await fetch(this.appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: this.appsScriptSecret,
          to: options.to,
          subject: options.subject,
          text: options.text,
          ...(options.html ? { htmlBody: options.html } : {}),
          fromName: 'کیا بلاگ',
          ...(options.replyTo ? { replyTo: options.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      throw new Error(
        `Apps Script mail request failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }

    const body = (await response
      .json()
      .catch(() => null)) as AppsScriptResponse | null;

    if (!response.ok || body?.ok !== true) {
      const detail = body?.error ? `: ${body.error}` : '';
      throw new Error(
        `Apps Script mail request failed with status ${response.status}${detail}`,
      );
    }
  }

  private get(key: string): string {
    return this.configService.get<string>(key)?.trim() ?? '';
  }
}
