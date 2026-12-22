import { jest } from '@jest/globals';

import type { AppsScriptMailService } from './apps-script-mail.service';
import { MailService } from './mail.service';

describe('MailService (Apps Script relay)', () => {
  const build = (configured: boolean) => {
    const relay = {
      isConfigured: jest.fn(() => configured),
      sendMail: jest.fn<(options: unknown) => Promise<void>>(async () => undefined),
    };
    const service = new MailService(
      relay as unknown as AppsScriptMailService,
    );
    return { relay, service };
  };

  it('sends verification and reset mail as plain text via the relay', async () => {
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
      };
      expect(options.to).toBe('owner@example.com');
      expect(options.text).toContain('https://example.test/');
      // Plain text only: no HTML body for a link to hide in.
      expect(options.text).not.toContain('<a ');
    }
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
      sendMail: jest.fn(async () => {
        throw new Error('relay down');
      }),
    };
    const service = new MailService(
      relay as unknown as AppsScriptMailService,
    );
    await expect(
      service.sendEmailVerification(
        'owner@example.com',
        'https://example.test/verify-email?token=abc',
      ),
    ).resolves.toBeUndefined();
  });
});
