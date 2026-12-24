import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import * as argon2 from 'argon2';
import { UnauthorizedException } from '@nestjs/common';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { TokenService } from './services/token.service';
import { EmailVerificationService } from './services/email-verification.service';
import { PasswordResetService } from './services/password-reset.service';
import { SessionService } from './services/session.service';
import { RolesService } from '../roles/roles.service';
import { isRoleName } from '../roles/constants/role.constants';
import { randomBytes } from 'node:crypto';
import { normalizeEmail } from './utils/normalize-email.util';
import { MailService } from '../mail/mail.service';
import { allowDevAuthLinks } from './utils/dev-auth-links.util';

@Injectable()
export class AuthService {
  // Console audit trail for failed authentication. Never log emails, passwords
  // or tokens: those fields stay out of the payload by construction.
  private readonly logger = new Logger(AuthService.name);

  // Lazily computed Argon2 hash of a random throwaway password. Login
  // verifies against it when the account is unknown, disabled or has no
  // password, so response timing does not reveal whether an email exists.
  private dummyPasswordHash: Promise<string> | null = null;

  private async verifyDummyPassword(password: string): Promise<void> {
    this.dummyPasswordHash ??= argon2.hash(
      randomBytes(32).toString('base64url'),
    );
    await argon2
      .verify(await this.dummyPasswordHash, password)
      .catch(() => false);
  }

  constructor(
    private readonly usersService: UsersService,
    private readonly tokenService: TokenService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly passwordResetService: PasswordResetService,
    private readonly sessionService: SessionService,
    private readonly rolesService: RolesService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async register(dto: RegisterDto) {
    if (
      dto.confirmPassword !== undefined &&
      dto.confirmPassword !== dto.password
    ) {
      throw new BadRequestException(
        'confirmPassword must exactly match password',
      );
    }
    const email = normalizeEmail(dto.email);
    const username =
      dto.username ??
      `user_${createHash('sha256').update(email).digest('hex')}`;
    // Hash password before saving
    const passwordHash = await argon2.hash(dto.password);

    // Resolve the default role for new registrations
    const defaultRole = await this.rolesService.findRequiredByName('USER');

    // Create user
    const user = await this.usersService
      .create({
        email,
        username,
        name: dto.name ?? username,
        passwordHash,
        roleId: defaultRole.id,
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            'An account with this email or username already exists.',
          );
        }
        throw error;
      });

    // Create and optionally send verification email
    const verificationUrl = await this.emailVerificationService.createAndSend(
      user.id,
      user.email,
    );

    return {
      user,
      message:
        'Registration successful. Log in with your email and password. No session was created.',
      ...(allowDevAuthLinks() && {
        verificationUrl,
      }),
    };
  }

  /**
   * Portal separation: ADMIN accounts can only sign in through the
   * dedicated admin portal (POST /auth/admin-login, which itself
   * requires the frontend-server shared secret). The public login
   * rejects a correct admin password with ADMIN_PORTAL_REQUIRED so
   * the form can point the admin to the dedicated page; a wrong
   * password stays the generic error, so the admin email cannot be
   * probed. Non-admin accounts are rejected on the admin portal
   * with the same generic error.
   */
  async login(dto: LoginDto, portal: 'public' | 'admin' = 'public') {
    // Find the user with password hash and role for authentication
    const user = await this.usersService.findByEmailForAuth(
      normalizeEmail(dto.email),
    );

    // Use the same error for unknown email or missing password
    // to avoid leaking whether an email exists
    if (!user || user.disabledAt || !user.passwordHash) {
      // Burn the same Argon2 work as a real password check so timing
      // does not enumerate accounts.
      await this.verifyDummyPassword(dto.password);
      this.logger.warn({
        action: 'auth.login.failed',
        target: user?.id ?? 'unknown',
        reason: 'invalid_credentials',
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    // Compare the provided password with the stored Argon2 hash
    const passwordMatches = await argon2.verify(
      user.passwordHash,
      dto.password,
    );

    if (!passwordMatches) {
      this.logger.warn({
        action: 'auth.login.failed',
        target: user.id,
        reason: 'invalid_credentials',
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    const isAdmin = user.role?.name === 'ADMIN';
    if (isAdmin && portal !== 'admin') {
      this.logger.warn({
        action: 'auth.login.failed',
        target: user.id,
        reason: 'admin_portal_required',
      });
      throw new ForbiddenException({
        code: 'ADMIN_PORTAL_REQUIRED',
        message:
          'Admin accounts must sign in through the dedicated admin login page.',
      });
    }
    if (!isAdmin && portal === 'admin') {
      this.logger.warn({
        action: 'auth.login.failed',
        target: user.id,
        reason: 'admin_portal_only',
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    return this.createSession(user);
  }

  async createSession(
    user: {
      id: string;
      email: string;
      disabledAt: Date | null;
      role: { name: string } | null;
    },
    source: 'password' | 'oauth' = 'password',
  ) {
    // OAuth never creates an ADMIN session: the admin account signs
    // in only with email + password on the dedicated admin page.
    if (source === 'oauth' && user.role?.name === 'ADMIN') {
      this.logger.warn({
        action: 'auth.login.failed',
        target: user.id,
        reason: 'admin_oauth_blocked',
      });
      throw new UnauthorizedException('Account is unavailable.');
    }
    if (user.disabledAt)
      throw new UnauthorizedException('Account is unavailable.');

    // Every authenticated user must have a valid role
    if (!user.role) {
      throw new UnauthorizedException('User role is not available.');
    }

    // Ensure the database role is one of the supported application roles
    if (!isRoleName(user.role.name)) {
      throw new UnauthorizedException('User role is invalid.');
    }

    // Refresh token only identifies the user/session.
    // Current role will be loaded from the database when refreshing.
    const refreshToken = await this.tokenService.createRefreshToken({
      sub: user.id,
    });

    // Store only the hashed refresh token in the database
    const session = await this.sessionService.storeRefreshToken(
      user.id,
      refreshToken,
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    );
    const accessToken = await this.tokenService.createAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role.name,
      sid: session.id,
    });

    // Load the public/safe user response without passwordHash
    const safeUser = await this.usersService.findById(user.id);

    return {
      accessToken,
      refreshToken,
      user: safeUser,
    };
  }

  async getMe(userId: string) {
    const [user, hasPassword] = await Promise.all([
      this.usersService.findById(userId),
      this.usersService.hasPassword(userId),
    ]);
    // hasPassword lets the profile tab show the change-password form
    // or, for OAuth-only accounts, the set-a-password guidance. The
    // hash itself never leaves the server.
    return { ...user, hasPassword };
  }

  /**
   * Change the signed-in account's password. The current password is
   * verified against the stored Argon2 hash; OAuth-only accounts (no
   * hash) get a distinct code so the profile tab can point them at
   * the reset-link path instead of a form that can never succeed.
   * On success every other session is revoked atomically and only
   * the current session (sid) survives. Audit carries ids only.
   */
  async changePassword(
    userId: string,
    sessionId: string,
    dto: ChangePasswordDto,
  ) {
    const user = await this.usersService.findByIdForAuth(userId);
    if (!user || user.disabledAt) {
      throw new UnauthorizedException('Account is unavailable.');
    }
    if (!user.passwordHash) {
      throw new BadRequestException({
        code: 'PASSWORD_NOT_SET',
        message:
          'This account has no password yet. Set one through the password reset link.',
      });
    }
    const currentMatches = await argon2.verify(
      user.passwordHash,
      dto.currentPassword,
    );
    if (!currentMatches) {
      this.logger.warn({
        action: 'auth.change_password.failed',
        target: userId,
        reason: 'invalid_current_password',
      });
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'New password must differ from the current password.',
      );
    }
    const passwordHash = await argon2.hash(dto.newPassword);
    await this.usersService.replacePasswordAndRevokeOtherSessions(
      userId,
      passwordHash,
      sessionId,
    );
    this.logger.log({
      action: 'auth.change_password.completed',
      target: userId,
      session: sessionId,
    });
    // Security notice without an action link; fire-and-forget so
    // mail latency/failure never changes the change-password result.
    void this.mailService
      ?.sendPasswordChanged(user.email)
      .catch(() => undefined);
    return {
      message:
        'Password changed. Other sessions were signed out; this session stays active.',
    };
  }

  async refresh(dto: RefreshTokenDto) {
    return this.sessionService.refresh(dto.refreshToken);
  }

  async logout(dto: RefreshTokenDto) {
    return this.sessionService.logout(dto.refreshToken);
  }

  async logoutAll(userId: string) {
    return this.sessionService.logoutAll(userId);
  }

  async verifyEmail(token: string) {
    return this.emailVerificationService.verifyEmail(token);
  }

  async resendVerification(dto: ResendVerificationDto) {
    return this.emailVerificationService.resendVerification(dto);
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    return this.passwordResetService.forgotPassword(dto);
  }

  async resetPassword(dto: ResetPasswordDto) {
    return this.passwordResetService.resetPassword(dto);
  }
}
