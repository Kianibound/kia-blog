import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service';
import type { MailService } from '../../mail/mail.service';
import { PasswordResetService } from './password-reset.service';

describe('PasswordResetService', () => {
  const createFixture = () => {
    const transaction = {
      passwordResetToken: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      user: {
        update: jest.fn(),
      },
      refreshToken: {
        updateMany: jest.fn(),
      },
      emailVerificationToken: {
        updateMany: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn(
        async (callback: (client: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };

    const service = new PasswordResetService(
      prisma as unknown as PrismaService,
      {} as ConfigService,
      {} as MailService,
    );

    return { prisma, service, transaction };
  };

  it('consumes the token, changes the password, and revokes sessions atomically', async () => {
    const { prisma, service, transaction } = createFixture();

    transaction.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-token-id',
      userId: 'user-id',
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    transaction.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
    transaction.user.update.mockResolvedValue({ id: 'user-id' });
    transaction.refreshToken.updateMany.mockResolvedValue({ count: 2 });
    transaction.emailVerificationToken.updateMany.mockResolvedValue({
      count: 1,
    });

    await expect(
      service.resetPassword({
        token: 'raw-token',
        newPassword: 'StrongPassword123!',
      }),
    ).resolves.toEqual({ message: 'Password reset successfully.' });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.user.update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { passwordHash: expect.any(String) },
    });
    expect(transaction.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id', revokedAt: null },
      }),
    );
    // Outstanding reset and verification links are spent too.
    expect(transaction.passwordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id', usedAt: null },
      }),
    );
    expect(
      transaction.emailVerificationToken.updateMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id', usedAt: null },
      }),
    );
  });

  it('does not change the password when the token claim is lost', async () => {
    const { service, transaction } = createFixture();

    transaction.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-token-id',
      userId: 'user-id',
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    transaction.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.resetPassword({
        token: 'raw-token',
        newPassword: 'StrongPassword123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(transaction.user.update).not.toHaveBeenCalled();
    expect(transaction.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});

describe('PasswordResetService forgotPassword', () => {
  const build = (env: Record<string, string | undefined>) => {
    const prisma = {
      user: {
        findUnique: jest.fn(async () => ({
          id: 'user-id',
          email: 'owner@example.com',
          disabledAt: null,
        })),
      },
      passwordResetToken: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        create: jest.fn(async () => ({ id: 'reset-1' })),
      },
      $transaction: jest.fn(async (operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };
    const config = {
      getOrThrow: jest.fn(() => 'https://example.test'),
      get: jest.fn((key: string) => env[key]),
    };
    const mail = { sendPasswordReset: jest.fn(async () => undefined) };
    const service = new PasswordResetService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
      mail as unknown as MailService,
    );
    return { mail, prisma, service };
  };

  it('normalizes the email and invalidates earlier reset tokens', async () => {
    const { prisma, service } = build({ NODE_ENV: 'development' });
    const result = await service.forgotPassword({
      email: '  Owner@Example.COM ',
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'owner@example.com' },
    });
    expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    // No opt-in: no resetUrl in the response, even outside production.
    expect(result).not.toHaveProperty('resetUrl');
  });

  it('sends the reset link through the mail relay to the frontend page', async () => {
    const { mail, service } = build({ NODE_ENV: 'production' });
    await service.forgotPassword({ email: 'owner@example.com' });
    expect(mail.sendPasswordReset).toHaveBeenCalledTimes(1);
    const [to, url] = mail.sendPasswordReset.mock.calls[0] as unknown as [
      string,
      string,
    ];
    expect(to).toBe('owner@example.com');
    expect(url).toMatch(
      /^https:\/\/example\.test\/reset-password\?token=[0-9a-f]{64}$/,
    );
  });

  it('never returns resetUrl in production, opt-in or not', async () => {
    const { service } = build({
      NODE_ENV: 'production',
      ALLOW_DEV_AUTH_LINKS: 'true',
    });
    const result = await service.forgotPassword({
      email: 'owner@example.com',
    });
    expect(result).not.toHaveProperty('resetUrl');
  });

  it('returns resetUrl only with the opt-in outside production', async () => {
    const { service } = build({
      NODE_ENV: 'development',
      ALLOW_DEV_AUTH_LINKS: 'true',
    });
    const result = await service.forgotPassword({
      email: 'owner@example.com',
    });
    expect(result).toHaveProperty('resetUrl');
  });
});
