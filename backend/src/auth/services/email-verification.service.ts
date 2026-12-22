import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from '../../mail/mail.service';
import { normalizeEmail } from '../utils/normalize-email.util';
import type { ResendVerificationDto } from '../dto/resend-verification.dto';

@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  private hashToken(token: string): string {
    // Hash token before storing or looking it up
    return createHash('sha256').update(token).digest('hex');
  }

  async createAndSend(userId: string, email: string) {
    // Generate secure one-time token
    const rawToken = randomBytes(32).toString('hex');

    const tokenHash = this.hashToken(rawToken);

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // A new verification link invalidates every earlier outstanding
    // one, so at most one live verification token exists per account.
    // Tokens are stored only as SHA-256 hashes and claimed single-use
    // in verifyEmail below.
    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.emailVerificationToken.create({
        data: {
          tokenHash,
          userId,
          expiresAt,
        },
      }),
    ]);

    const appUrl = this.configService
      .getOrThrow<string>('APP_URL')
      .replace(/\/+$/, '');
    const verificationUrl = `${appUrl}/verify-email?token=${rawToken}`;

    // Fire-and-forget: mail latency/failure must not change the
    // registration or resend response (account probing / timing).
    // MailService logs failures without address or link.
    void this.mailService
      .sendEmailVerification(email, verificationUrl)
      .catch(() => undefined);

    return verificationUrl;
  }

  /**
   * Resend the verification link. The response is identical whether
   * the account exists, is already verified, or is disabled, so the
   * endpoint cannot enumerate accounts. A fresh link invalidates
   * every earlier outstanding one (see createAndSend).
   */
  async resendVerification(dto: ResendVerificationDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(dto.email) },
      select: { id: true, email: true, emailVerified: true, disabledAt: true },
    });

    if (user && !user.emailVerified && !user.disabledAt) {
      await this.createAndSend(user.id, user.email);
    }

    return {
      message:
        'If an unverified account with that email exists, a verification link has been sent.',
    };
  }

  async verifyEmail(rawToken: string) {
    // Hash incoming raw token for DB lookup
    const tokenHash = this.hashToken(rawToken);

    const now = new Date();

    return this.prisma.$transaction(async (transaction) => {
      const verificationToken =
        await transaction.emailVerificationToken.findUnique({
          where: {
            tokenHash,
          },
        });

      // Reject invalid, used, or expired tokens before attempting to claim one.
      if (
        !verificationToken ||
        verificationToken.usedAt ||
        verificationToken.expiresAt <= now
      ) {
        throw new UnauthorizedException(
          'Invalid or expired verification token.',
        );
      }

      // Claim the token with a conditional write. If two requests race, only
      // one can change usedAt from null and continue the workflow.
      const claimedToken = await transaction.emailVerificationToken.updateMany({
        where: {
          id: verificationToken.id,
          usedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          usedAt: now,
        },
      });

      if (claimedToken.count !== 1) {
        throw new UnauthorizedException(
          'Invalid or expired verification token.',
        );
      }

      // The user update and token claim commit or roll back together.
      await transaction.user.update({
        where: {
          id: verificationToken.userId,
        },
        data: {
          emailVerified: true,
        },
      });

      return {
        message: 'Email verified successfully.',
      };
    });
  }
}
