import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';

import type { PrismaService } from '../../database/prisma.service';
import { SessionService } from './session.service';
import type { TokenService } from './token.service';

// Refresh rotation: every refresh revokes the presented token and issues
// a replacement; presenting a revoked token again is reuse and revokes
// every session for the account.
describe('SessionService refresh rotation', () => {
  const presented = 'presented-refresh-token';
  let presentedHash: string;

  beforeAll(async () => {
    presentedHash = await argon2.hash(presented);
  });

  const createFixture = (rows: Array<Record<string, unknown>>) => {
    const prisma = {
      refreshToken: {
        findMany: jest.fn(async () => rows),
        updateMany: jest.fn(async () => ({ count: 1 })),
        create: jest.fn(async () => ({ id: 'new-session-id' })),
      },
      user: {
        findUnique: jest.fn(async () => ({
          id: 'user-id',
          email: 'user@example.com',
          disabledAt: null,
          role: { name: 'USER' },
        })),
      },
    };
    const tokenService = {
      verifyRefreshToken: jest.fn(async () => ({ sub: 'user-id' })),
      createRefreshToken: jest.fn(async () => 'rotated-refresh-token'),
      createAccessToken: jest.fn(async () => 'new-access-token'),
    };
    const service = new SessionService(
      prisma as unknown as PrismaService,
      tokenService as unknown as TokenService,
    );
    return { prisma, service, tokenService };
  };

  const activeRow = () => ({
    id: 'session-id',
    userId: 'user-id',
    tokenHash: presentedHash,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
  });

  it('rotates: revokes the presented token and returns a replacement', async () => {
    const { prisma, service, tokenService } = createFixture([activeRow()]);

    await expect(service.refresh(presented)).resolves.toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'rotated-refresh-token',
    });

    // Presented session claimed/revoked exactly once.
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'session-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    // Replacement stored hashed, access token bound to the new session.
    expect(prisma.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-id',
        tokenHash: expect.not.stringContaining('rotated-refresh-token'),
      }),
    });
    expect(tokenService.createAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'user-id', sid: 'new-session-id' }),
    );
  });

  it('reuse of a revoked token revokes every session and returns 401', async () => {
    const revoked = { ...activeRow(), revokedAt: new Date() };
    const { prisma, service } = createFixture([revoked]);

    await expect(service.refresh(presented)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('unknown token is refused without revoking anything', async () => {
    const otherHash = await argon2.hash('some-other-token');
    const { prisma, service } = createFixture([
      { ...activeRow(), tokenHash: otherHash },
    ]);

    await expect(service.refresh(presented)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('losing the rotation claim is treated as reuse', async () => {
    const { prisma, service } = createFixture([activeRow()]);
    prisma.refreshToken.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 3 });

    await expect(service.refresh(presented)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenLastCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });
});
