import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { TokenService } from './token.service';
import type { RefreshTokenPayload } from '../types/refresh-token-payload.type';
import { PrismaService } from '../../database/prisma.service';
import { isRoleName } from '../../roles/constants/role.constants';

@Injectable()
export class SessionService {
  // Failed refreshes are audited without the token itself.
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: TokenService,
  ) {}

  async storeRefreshToken(
    userId: string,
    refreshToken: string,
    expiresAt: Date,
  ) {
    // Store only the hashed refresh token
    const tokenHash = await argon2.hash(refreshToken);

    return this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  }

  async logoutAll(userId: string) {
    // Revoke every active refresh-token session for this user
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    this.logger.log({ action: 'auth.logout_all', target: userId });
    return {
      message: 'Logged out from all devices successfully.',
    };
  }

  // Revoke every active session for the user. Used on refresh-token
  // reuse: a revoked token being presented again means it was copied,
  // so no session for this account can be trusted anymore.
  private async revokeAllSessions(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async refresh(refreshToken: string) {
    let payload: RefreshTokenPayload;

    try {
      // Verify the refresh token and extract the user id
      payload = await this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      this.logger.warn({
        action: 'auth.refresh.failed',
        target: 'unknown',
        reason: 'invalid_token',
      });
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Find this user's unexpired sessions, revoked ones included: a match
    // against a revoked row is token reuse and must be detected, not
    // treated as an unknown token.
    const tokens = await this.prisma.refreshToken.findMany({
      where: {
        userId: payload.sub,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    // Compare the provided refresh token with stored Argon2 hashes
    const matches = await Promise.all(
      tokens.map(async (token) => ({
        token,
        matches: await argon2.verify(token.tokenHash, refreshToken),
      })),
    );

    const matched = matches.find((item) => item.matches);

    if (!matched) {
      this.logger.warn({
        action: 'auth.refresh.failed',
        target: payload.sub,
        reason: 'unknown_session',
      });
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    if (matched.token.revokedAt) {
      // Reuse of an already-rotated/revoked refresh token: revoke every
      // session for this user and refuse. Identifiers only in the log.
      await this.revokeAllSessions(payload.sub);
      this.logger.warn({
        action: 'auth.refresh.reuse_detected',
        target: payload.sub,
        session: matched.token.id,
      });
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Load the current user and current role from the database
    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
      },
      select: {
        id: true,
        email: true,
        disabledAt: true,
        role: {
          select: {
            name: true,
          },
        },
      },
    });

    // The user must still exist and have a valid role
    if (!user || user.disabledAt || !user.role) {
      this.logger.warn({
        action: 'auth.refresh.failed',
        target: payload.sub,
        reason: 'user_unavailable',
      });
      throw new UnauthorizedException('User or role is no longer available.');
    }

    // Ensure the current database role is supported by the application
    if (!isRoleName(user.role.name)) {
      this.logger.warn({
        action: 'auth.refresh.failed',
        target: payload.sub,
        reason: 'invalid_role',
      });
      throw new UnauthorizedException('User role is invalid.');
    }

    // Rotate: claim the presented session with a conditional write so two
    // concurrent refreshes of the same token cannot both succeed. The
    // loser is indistinguishable from reuse, so it revokes everything.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: matched.token.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) {
      await this.revokeAllSessions(payload.sub);
      this.logger.warn({
        action: 'auth.refresh.reuse_detected',
        target: payload.sub,
        session: matched.token.id,
      });
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Issue the replacement refresh token and store only its hash. The
    // client must replace its stored refresh token with this one; the
    // presented token is revoked from this moment on.
    const newRefreshToken = await this.tokenService.createRefreshToken({
      sub: user.id,
    });
    const session = await this.storeRefreshToken(
      user.id,
      newRefreshToken,
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    );

    // Create a new access token with the user's current role, bound to
    // the new session so the previous access token stops working too.
    const accessToken = await this.tokenService.createAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role.name,
      sid: session.id,
    });
    this.logger.log({
      action: 'auth.refresh.rotated',
      target: user.id,
      session: session.id,
    });
    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }
  async logout(refreshToken: string) {
    let payload: RefreshTokenPayload;

    try {
      // Verify refresh token before revoking it
      payload = await this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Get active sessions for this user
    const tokens = await this.prisma.refreshToken.findMany({
      where: {
        userId: payload.sub,
        revokedAt: null,
      },
    });

    const matches = await Promise.all(
      tokens.map(async (token) => ({
        token,
        matches: await argon2.verify(token.tokenHash, refreshToken),
      })),
    );

    const validToken = matches.find((item) => item.matches);

    if (!validToken) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    // Revoke only this session
    await this.prisma.refreshToken.update({
      where: {
        id: validToken.token.id,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      message: 'Logged out successfully.',
    };
  }
}
