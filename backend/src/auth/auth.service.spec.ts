import { jest } from '@jest/globals';
import {
  ForbiddenException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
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

    await service.login({ email, password }, 'admin');

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    createSession.mockRestore();
  });

  it('rejects a correct admin password on the public portal', async () => {
    const createSession = jest.spyOn(service, 'createSession');
    await expect(service.login({ email, password }, 'public')).rejects.toEqual(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'ADMIN_PORTAL_REQUIRED',
        }),
      }),
    );
    await expect(
      service.login({ email, password }, 'public'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(createSession).not.toHaveBeenCalled();
    createSession.mockRestore();
  });

  it('keeps a wrong admin password generic on the public portal', async () => {
    await expect(
      service.login({ email, password: 'WrongPassword123!' }, 'public'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a non-admin account on the admin portal generically', async () => {
    findByEmailForAuth.mockResolvedValueOnce(
      user({
        passwordHash: await argon2.hash(password),
        role: { name: 'USER' },
      }),
    );
    await expect(
      service.login({ email, password }, 'admin'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('never creates an ADMIN session from OAuth', async () => {
    await expect(
      service.createSession(
        { id: 'user-1', email, disabledAt: null, role: { name: 'ADMIN' } },
        'oauth',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthService email normalization and dev-link gating', () => {
  const buildRegisterService = () => {
    const create = jest.fn(async (data: Record<string, unknown>) => ({
      id: 'user-1',
      ...data,
    }));
    const service = new AuthService(
      { create } as unknown as UsersService,
      {} as TokenService,
      {
        createAndSend: jest.fn(async () => 'https://example.test/verify'),
      } as unknown as EmailVerificationService,
      {} as PasswordResetService,
      {} as SessionService,
      {
        findRequiredByName: jest.fn(async () => ({ id: 'role-user' })),
      } as unknown as RolesService,
    );
    return { create, service };
  };

  const dto = {
    email: '  Owner@Example.COM ',
    password: 'CorrectPassword123!',
  };

  afterEach(() => {
    delete process.env.ALLOW_DEV_AUTH_LINKS;
    delete process.env.NODE_ENV;
  });

  it('registers with the normalized email', async () => {
    const { create, service } = buildRegisterService();
    await service.register(dto);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'owner@example.com' }),
    );
  });

  it('omits verificationUrl when NODE_ENV is unset (fail closed)', async () => {
    delete process.env.NODE_ENV;
    delete process.env.ALLOW_DEV_AUTH_LINKS;
    const { service } = buildRegisterService();
    const result = await service.register(dto);
    expect(result).not.toHaveProperty('verificationUrl');
  });

  it('omits verificationUrl in production even with the opt-in', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_DEV_AUTH_LINKS = 'true';
    const { service } = buildRegisterService();
    const result = await service.register(dto);
    expect(result).not.toHaveProperty('verificationUrl');
  });

  it('includes verificationUrl only with opt-in outside production', async () => {
    process.env.NODE_ENV = 'development';
    process.env.ALLOW_DEV_AUTH_LINKS = 'true';
    const { service } = buildRegisterService();
    const result = await service.register(dto);
    expect(result).toHaveProperty(
      'verificationUrl',
      'https://example.test/verify',
    );
  });

  it('looks up login by normalized email and refuses unknown accounts', async () => {
    const findByEmailForAuth = jest.fn(async () => null);
    const service = new AuthService(
      { findByEmailForAuth } as unknown as UsersService,
      {} as TokenService,
      {} as EmailVerificationService,
      {} as PasswordResetService,
      {} as SessionService,
      {} as RolesService,
    );
    await expect(
      service.login({
        email: '  Owner@Example.COM ',
        password: 'CorrectPassword123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findByEmailForAuth).toHaveBeenCalledWith('owner@example.com');
  });

  it('refuses disabled and passwordless accounts with the same error', async () => {
    for (const account of [
      { id: 'u1', disabledAt: new Date(), passwordHash: 'x' },
      { id: 'u2', disabledAt: null, passwordHash: null },
    ]) {
      const service = new AuthService(
        {
          findByEmailForAuth: jest.fn(async () => account),
        } as unknown as UsersService,
        {} as TokenService,
        {} as EmailVerificationService,
        {} as PasswordResetService,
        {} as SessionService,
        {} as RolesService,
      );
      await expect(
        service.login({
          email: 'owner@example.com',
          password: 'CorrectPassword123!',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });
});

describe('AuthService changePassword', () => {
  const currentPassword = 'CurrentPassword123!';
  const newPassword = 'NewPassword456?';

  async function build(passwordHash: string | null) {
    const replace = jest.fn(
      async (_id: string, _hash: string, _keep: string) => undefined,
    );
    const service = new AuthService(
      {
        findByIdForAuth: jest.fn(async () => ({
          id: 'user-1',
          disabledAt: null,
          passwordHash,
        })),
        replacePasswordAndRevokeOtherSessions: replace,
      } as unknown as UsersService,
      {} as TokenService,
      {} as EmailVerificationService,
      {} as PasswordResetService,
      {} as SessionService,
      {} as RolesService,
    );
    return { service, replace };
  }

  it('rejects a wrong current password and changes nothing', async () => {
    const { service, replace } = await build(await argon2.hash(currentPassword));
    await expect(
      service.changePassword('user-1', 'session-1', {
        currentPassword: 'WrongPassword123!',
        newPassword,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(replace).not.toHaveBeenCalled();
  });

  it('rejects reusing the current password as the new one', async () => {
    const { service, replace } = await build(await argon2.hash(currentPassword));
    await expect(
      service.changePassword('user-1', 'session-1', {
        currentPassword,
        newPassword: currentPassword,
      }),
    ).rejects.toThrow('must differ');
    expect(replace).not.toHaveBeenCalled();
  });

  it('refuses OAuth-only accounts with PASSWORD_NOT_SET', async () => {
    const { service, replace } = await build(null);
    await expect(
      service.changePassword('user-1', 'session-1', {
        currentPassword,
        newPassword,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PASSWORD_NOT_SET' }),
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it('hashes the new password and keeps only the current session', async () => {
    const { service, replace } = await build(await argon2.hash(currentPassword));
    await service.changePassword('user-1', 'session-1', {
      currentPassword,
      newPassword,
    });
    expect(replace).toHaveBeenCalledTimes(1);
    const [id, hash, keepSessionId] = replace.mock.calls[0];
    expect(id).toBe('user-1');
    expect(keepSessionId).toBe('session-1');
    expect(hash).not.toContain(newPassword);
    await expect(argon2.verify(hash, newPassword)).resolves.toBe(true);
  });
});
