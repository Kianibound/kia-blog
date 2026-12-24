import { jest } from '@jest/globals';

import type { ConfigService } from '@nestjs/config';
import type { AppsScriptMailService } from './apps-script-mail.service';
import { MailService } from './mail.service';

const config = {
  get: (key: string) =>
    key === 'APP_URL' ? 'https://kia-blog-chi.vercel.app' : undefined,
} as unknown as ConfigService;

describe('MailService (Apps Script relay)', () => {
  const build = (configured: boolean) => {
    const relay = {
      isConfigured: jest.fn(() => configured),
      adminEmail: 'admin@example.com',
      sendMail: jest.fn<(options: unknown) => Promise<void>>(async () => undefined),
    };
    const service = new MailService(
      relay as unknown as AppsScriptMailService,
      config,
    );
    return { relay, service };
  };

  it('sends verification and reset mail as text+HTML multipart via the relay', async () => {
    const { relay, service } = build(true);
    await service.sendEmailVerification(
      'owner@example.com',
      'https://example.test/verify-email?token=abc',
    );
    await service.sendPasswordReset(
      'owner@example.com',
      'https://example.test/reset-password?token=abc',
    );
    expect(relay.sendMail).toHaveBeenCalledTimes(2);
    for (const call of relay.sendMail.mock.calls) {
      const options = call[0] as unknown as {
        to: string;
        subject: string;
        text: string;
        html: string;
        replyTo: string;
      };
      expect(options.to).toBe('owner@example.com');
      // Full plain text always present (old relay scripts deliver it
      // alone), HTML alternative carries the same real link.
      expect(options.text).toContain('https://example.test/');
      expect(options.text).not.toContain('<a ');
      expect(options.html).toContain('https://example.test/');
      expect(options.html).toContain('dir="rtl"');
      expect(options.replyTo).toBe('admin@example.com');
    }
  });

  it('sends contact thank-you and password-changed through the same relay', async () => {
    const { relay, service } = build(true);
    await service.sendContactThankYou('guest@example.com', '<b>مهمان</b>');
    await service.sendPasswordChanged('owner@example.com');
    expect(relay.sendMail).toHaveBeenCalledTimes(2);
    const thankYou = relay.sendMail.mock.calls[0][0] as unknown as {
      html: string;
      text: string;
    };
    expect(thankYou.html).not.toContain('<b>مهمان</b>');
    expect(thankYou.html).toContain('&lt;b&gt;');
    const changed = relay.sendMail.mock.calls[1][0] as unknown as {
      subject: string;
      text: string;
    };
    expect(changed.subject).toContain('تغییر کرد');
    expect(changed.text).toContain('/forgot-password');
  });

  it('is a no-op when the relay is not configured (local dev)', async () => {
    const { relay, service } = build(false);
    await expect(
      service.sendPasswordReset(
        'owner@example.com',
        'https://example.test/reset-password?token=abc',
      ),
    ).resolves.toBeUndefined();
    expect(relay.sendMail).not.toHaveBeenCalled();
  });

  it('never throws on relay failure', async () => {
    const relay = {
      isConfigured: jest.fn(() => true),
      adminEmail: 'admin@example.com',
      sendMail: jest.fn(async () => {
        throw new Error('relay down');
      }),
    };
    const service = new MailService(
      relay as unknown as AppsScriptMailService,
      config,
    );
    await expect(
      service.sendEmailVerification(
        'owner@example.com',
        'https://example.test/verify-email?token=abc',
      ),
    ).resolves.toBeUndefined();
  });
});
