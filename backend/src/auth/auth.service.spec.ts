import { jest } from '@jest/globals';
import { Logger, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import type { UsersService } from '../users/users.service';
import type { TokenService } from './services/token.service';
import type { EmailVerificationService } from './services/email-verification.service';
import type { PasswordResetService } from './services/password-reset.service';
import type { SessionService } from './services/session.service';
import type { RolesService } from '../roles/roles.service';

// Failed logins must leave a visible audit trail without ever writing the
// attempted email, password or any token material to the log payload.
describe('AuthService failed-login logging', () => {
  const email = 'owner@example.com';
  const password = 'CorrectPassword123!';
  let service: AuthService;
  let findByEmailForAuth: ReturnType<typeof jest.fn<(email: string) => Promise<unknown>>>;
  let warn: ReturnType<typeof jest.spyOn>;

  const user = (overrides: Record<string, unknown> = {}) => ({
    id: 'user-1',
    email,
    username: 'owner',
    name: 'Owner',
    avatarUrl: null,
    emailVerified: true,
    disabledAt: null as Date | null,
    passwordHash: '',
    role: { name: 'ADMIN' },
    ...overrides,
  });

  beforeAll(async () => {
    const passwordHash = await argon2.hash(password);
    findByEmailForAuth = jest.fn<(email: string) => Promise<unknown>>(
      async () => user({ passwordHash }),
    );
    service = new AuthService(
      { findByEmailForAuth } as unknown as UsersService,
      {} as TokenService,
      {} as EmailVerificationService,
      {} as PasswordResetService,
      {} as SessionService,
      {} as RolesService,
    );
  });

  beforeEach(() => {
    findByEmailForAuth.mockClear();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => warn.mockRestore());

  it('warns once for an unknown email without logging it', async () => {
    findByEmailForAuth.mockResolvedValueOnce(null);

    await expect(
      service.login({ email, password }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.login.failed',
        target: 'unknown',
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain(email);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(password);
  });

  it('warns once for a wrong password with the user id and no secrets', async () => {
    await expect(
      service.login({ email, password: 'WrongPassword123!' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.login.failed',
        target: 'user-1',
      }),
    );
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(email);
    expect(logged).not.toContain(password);
    expect(logged).not.toContain('WrongPassword123!');
    expect(logged).not.toMatch(/token|hash/i);
  });

  it('does not warn for a successful login', async () => {
    const createSession = jest
      .spyOn(service, 'createSession')
      .mockResolvedValue({ accessToken: 'a', refreshToken: 'r' } as never);

    await service.login({ email, password });

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    createSession.mockRestore();
  });
});
