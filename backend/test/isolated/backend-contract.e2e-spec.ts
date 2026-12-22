import { vi as jest } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  INestApplication,
  InternalServerErrorException,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';
import { MailService } from '../../src/mail/mail.service';
import { CloudinaryService } from '../../src/media/cloudinary.service';
import { userAdminListSelect, userAdminSelect, userPublicSelect } from '../../src/users/user.select';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Prisma } from '../../src/generated/prisma/client';
import { setupSwagger, setupSwaggerIfEnabled } from '../../src/swagger';
import { GOOGLE_OAUTH_CLIENT } from '../../src/auth/services/google-oauth.service';
import { GITHUB_FETCH } from '../../src/auth/services/github-oauth.service';
import type {
  OpenAPIObject,
  SchemaObject,
  ReferenceObject,
} from '@nestjs/swagger';

const query = () => jest.fn<(args: unknown) => Promise<unknown>>();
const taxonomy = () => ({
  create: query(),
  findFirst: query(),
  findUnique: query(),
  findMany: query(),
  update: query(),
  delete: query(),
});

// Real application, workflows, JWT guards and DTO validation. Only I/O adapters vary.
describe('Backend contracts with isolated I/O', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let passwordHash: string;
  const safeUser = {
    id: 'user-1',
    email: 'reader@example.com',
    username: 'reader',
    name: 'Reader',
    avatarUrl: null,
    emailVerified: true,
    createdAt: new Date('2020-01-01'),
    updatedAt: new Date('2020-01-01'),
    role: { name: 'USER' },
  };
  const persistence = {
    $transaction:
      jest.fn<
        (run: (transaction: unknown) => Promise<unknown>) => Promise<unknown>
      >(),
    githubOAuthState: { create: query(), updateMany: query() },
    githubIdentity: { findUnique: query() },
    googleOAuthState: { create: query(), updateMany: query() },
    googleIdentity: { findUnique: query() },
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
    user: {
      updateMany: query(),
      delete: query(),
      deleteMany: query(),
      findFirst: query(),
      findUnique: query(),
      findMany: query(),
      count: query(),
      create: query(),
      update: query(),
    },
    role: { findUnique: query() },
    refreshToken: {
      findUnique: query(),
      create: query(),
      findMany: query(),
      update: query(),
      updateMany: query(),
    },
    emailVerificationToken: {
      create: query(),
      findUnique: query(),
      updateMany: query(),
    },
    passwordResetToken: {
      create: query(),
      findUnique: query(),
      updateMany: query(),
    },
    category: taxonomy(),
    tag: taxonomy(),
    post: {
      create: query(),
      update: query(),
      delete: query(),
      findFirst: query(),
      findUnique: query(),
      findMany: query(),
      count: query(),
      groupBy: query(),
    },
    comment: {
      create: query(),
      findFirst: query(),
      findMany: query(),
      findUnique: query(),
      update: query(),
      updateMany: query(),
      count: query(),
      delete: query(),
      groupBy: query(),
    },
    bookmark: {
      create: query(),
      findUnique: query(),
      findMany: query(),
      delete: query(),
    },
    postLike: { create: query(), findUnique: query(), delete: query(), count: query() },
    media: {
      findUnique: query(),
      findMany: query(),
      delete: query(),
      create: query(),
    },
  };
  const mail = {
    sendEmailVerification: jest.fn(async () => undefined),
    sendPasswordReset: jest.fn(async () => undefined),
  };
  const cloudinary = { uploadImage: jest.fn(), deleteImage: jest.fn() };
  // Google SDK boundary only; no real provider requests or credentials.
  const googleUrlClient = new OAuth2Client();
  const google = {
    generateAuthUrl: googleUrlClient.generateAuthUrl.bind(googleUrlClient),
    getToken: jest.fn(),
    verifyIdToken: jest.fn(),
  };
  const settings: Record<string, string> = {
    NODE_ENV: 'test',
    GITHUB_CLIENT_ID: 'isolated-github-client',
    GITHUB_CLIENT_SECRET: 'isolated-github-secret',
    GITHUB_REDIRECT_URI: 'http://localhost:3001/auth/github/callback',
    GOOGLE_CLIENT_ID: 'isolated-test-client',
    GOOGLE_CLIENT_SECRET: 'isolated-test-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3001/auth/google/callback',
    JWT_ACCESS_SECRET: 'backend-contract-access-secret',
    JWT_ACCESS_EXPIRES_IN: '900',
    JWT_REFRESH_SECRET: 'backend-contract-refresh-secret',
    APP_URL: 'https://example.invalid',
  };
  // In-memory persistence test double for atomic state consumption only.
  const googleStates = new Map<
    string,
    {
      stateHash: string;
      verifierHash: string;
      expiresAt: Date;
      usedAt: Date | null;
    }
  >();
  const githubStates: typeof googleStates = new Map();
  // GitHub network boundary; all provider responses below are test doubles.
  const githubFetch = jest.fn<typeof fetch>();

  beforeAll(async () => {
    passwordHash = await argon2.hash('CorrectPassword123!');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GITHUB_FETCH)
      .useValue(githubFetch)
      .overrideProvider(GOOGLE_OAUTH_CLIENT)
      .useValue(google)
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string) => settings[key],
        getOrThrow: (key: string) => {
          if (!(key in settings))
            throw new Error(`Unexpected configuration: ${key}`);
          return settings[key];
        },
      })
      .overrideProvider(PrismaService)
      .useValue(persistence)
      .overrideProvider(MailService)
      .useValue(mail)
      .overrideProvider(CloudinaryService)
      .useValue(cloudinary)
      // Rate-limit windows are not the subject of isolated contract examples.
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: async () => ({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: false,
          timeToBlockExpire: 0,
        }),
      })
      .compile();
    app = module.createNestApplication();
    // Mirror main.ts: rich documents may reach 262144 bytes, above the
    // Express 100kb JSON default.
    (app as NestExpressApplication).useBodyParser('json', { limit: '1mb' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    setupSwagger(app);
    await app.init();
    jwt = module.get(JwtService);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    persistence.$transaction.mockReset();
    persistence.$transaction.mockImplementation(async (run) =>
      // Prisma supports both the callback form and the array-of-operations
      // form (used by email-verification / password-reset token rotation).
      Array.isArray(run) ? Promise.all(run) : run(persistence),
    );
    githubFetch.mockReset();
    persistence.githubOAuthState.create.mockReset();
    persistence.githubOAuthState.updateMany.mockReset();
    persistence.githubIdentity.findUnique.mockReset();
    githubStates.clear();
    persistence.githubOAuthState.create.mockImplementation(async (args) => {
      const { data } = args as {
        data: { stateHash: string; verifierHash: string; expiresAt: Date };
      };
      githubStates.set(data.stateHash, { ...data, usedAt: null });
      return data;
    });
    persistence.githubOAuthState.updateMany.mockImplementation(async (args) => {
      const { where, data } = args as {
        where: {
          stateHash: string;
          verifierHash: string;
          usedAt: null;
          expiresAt: { gt: Date };
        };
        data: { usedAt: Date };
      };
      const row = githubStates.get(where.stateHash);
      if (
        !row ||
        row.verifierHash !== where.verifierHash ||
        row.usedAt !== where.usedAt ||
        row.expiresAt <= where.expiresAt.gt
      )
        return { count: 0 };
      row.usedAt = data.usedAt;
      return { count: 1 };
    });
    persistence.googleOAuthState.create.mockReset();
    persistence.googleOAuthState.updateMany.mockReset();
    persistence.googleIdentity.findUnique.mockReset();
    google.getToken.mockReset();
    google.verifyIdToken.mockReset();
    googleStates.clear();
    persistence.googleOAuthState.create.mockImplementation(async (args) => {
      const { data } = args as {
        data: { stateHash: string; verifierHash: string; expiresAt: Date };
      };
      googleStates.set(data.stateHash, { ...data, usedAt: null });
      return data;
    });
    persistence.googleOAuthState.updateMany.mockImplementation(async (args) => {
      const { where, data } = args as {
        where: {
          stateHash: string;
          verifierHash: string;
          usedAt: null;
          expiresAt: { gt: Date };
        };
        data: { usedAt: Date };
      };
      const row = googleStates.get(where.stateHash);
      if (
        !row ||
        row.verifierHash !== where.verifierHash ||
        row.usedAt !== where.usedAt ||
        row.expiresAt <= where.expiresAt.gt
      )
        return { count: 0 };
      row.usedAt = data.usedAt;
      return { count: 1 };
    });
    Object.values(persistence.user).forEach((fn) => fn.mockReset());
    Object.values(persistence.refreshToken).forEach((fn) => fn.mockReset());
    persistence.role.findUnique.mockReset();
    persistence.user.findUnique.mockImplementation(async (args) =>
      (args as { select?: unknown }).select
        ? safeUser
        : { ...safeUser, passwordHash },
    );
    persistence.user.findMany.mockResolvedValue([safeUser]);
    persistence.user.count.mockResolvedValue(1);
    persistence.user.create.mockResolvedValue(safeUser);
    persistence.user.update.mockResolvedValue(safeUser);
    persistence.role.findUnique.mockImplementation(async (args) => ({
      id: 'role-id',
      name: (args as { where: { name: string } }).where.name,
    }));
    persistence.refreshToken.create.mockResolvedValue({ id: 'session-1' });
    persistence.refreshToken.findUnique.mockResolvedValue({
      userId: 'user-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60000),
      user: safeUser,
    });
    persistence.refreshToken.findMany.mockResolvedValue([]);
    // Rotation claims the presented session conditionally; default: claim wins.
    persistence.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    persistence.refreshToken.update.mockResolvedValue({ id: 'session-1' });
    for (const delegate of [
      persistence.emailVerificationToken,
      persistence.passwordResetToken,
    ]) {
      Object.values(delegate).forEach((fn) => fn.mockReset());
      delegate.create.mockResolvedValue({ id: 'token-1' });
      delegate.findUnique.mockResolvedValue(null);
      delegate.updateMany.mockResolvedValue({ count: 1 });
    }
    persistence.post.findFirst.mockResolvedValue(null);
    persistence.post.findUnique.mockReset();
    persistence.post.create.mockReset();
    persistence.post.update.mockReset();
    persistence.post.delete.mockReset();
    persistence.post.findMany.mockReset();
    persistence.post.findMany.mockResolvedValue([]);
    persistence.post.count.mockReset();
    persistence.post.count.mockResolvedValue(0);
    persistence.post.groupBy.mockReset();
    persistence.post.groupBy.mockResolvedValue([]);
    persistence.media.findUnique.mockResolvedValue(null);
    persistence.media.findMany.mockReset();
    persistence.media.delete.mockReset();
    persistence.media.create.mockReset();
    persistence.bookmark.findMany.mockReset();
    persistence.bookmark.findUnique.mockReset();
    persistence.bookmark.delete.mockReset();
    for (const fn of Object.values(persistence.comment)) fn.mockReset();
    persistence.comment.groupBy.mockResolvedValue([]);
    persistence.comment.findMany.mockResolvedValue([]);
    persistence.comment.count.mockResolvedValue(0);
    for (const delegate of [persistence.category, persistence.tag]) {
      Object.values(delegate).forEach((fn) => fn.mockReset());
      delegate.findFirst.mockResolvedValue(null);
      delegate.findUnique.mockResolvedValue({
        id: 'term-1',
        name: 'Old Name',
        slug: 'old-name',
        previousSlugs: [],
      });
      delegate.findMany.mockResolvedValue([]);
      delegate.create.mockImplementation(async (args) => ({
        id: 'term-1',
        ...(args as { data: object }).data,
      }));
      delegate.update.mockImplementation(async (args) => ({
        id: 'term-1',
        ...(args as { data: object }).data,
      }));
    }
  });
  afterAll(async () => {
    await app?.close();
  });
  const auth = (role = 'ADMIN') => {
    persistence.refreshToken.findUnique.mockResolvedValue({
      userId: 'user-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60000),
      user: { ...safeUser, role: { name: role } },
    });
    return jwt.sign({
      sub: 'user-1',
      email: safeUser.email,
      role,
      sid: 'session-1',
    });
  };

  it('initiates GitHub login with single-use state and S256 PKCE for the server adapter', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/github')
      .send({})
      .expect(200);
    const url = new URL(response.body.authorizationUrl);
    expect(url.origin + url.pathname).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/auth/github/callback',
    );
    expect(url.searchParams.get('scope')).toBe('user:email');
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(
      /^[A-Za-z0-9_-]{43}$/,
    );
    expect(response.body.flowVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.body.expiresIn).toBe(600);
    expect(url.searchParams.has('flowVerifier')).toBe(false);
    expect(url.searchParams.has('client_secret')).toBe(false);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(githubFetch).not.toHaveBeenCalled();
  });

  it('rejects unmatched GitHub state before provider I/O or session issuance', async () => {
    persistence.githubOAuthState.updateMany.mockResolvedValue({ count: 0 });
    await request(app.getHttpServer())
      .post('/auth/github/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(401);
    expect(githubFetch).not.toHaveBeenCalled();
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it('logs in a linked GitHub AUTHOR by numeric ID even when public email is private', async () => {
    persistence.githubOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.githubIdentity.findUnique.mockResolvedValue({
      subject: '12345',
      user: { ...safeUser, disabledAt: null, role: { name: 'AUTHOR' } },
    });
    githubFetch
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'test-only-github-token',
          token_type: 'bearer',
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ id: 12345, login: 'renamed-login', email: null }),
      );
    const response = await request(app.getHttpServer())
      .post('/auth/github/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(200);
    expect(jwt.verify(response.body.accessToken)).toMatchObject({
      sub: safeUser.id,
      email: safeUser.email,
      role: 'AUTHOR',
      sid: 'session-1',
    });
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain(
      'test-only-github-token',
    );
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(persistence.githubIdentity.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { subject: '12345' } }),
    );
    expect(githubFetch).toHaveBeenCalledTimes(2);
    const [url, options] = githubFetch.mock.calls[0];
    expect(url).toBe('https://github.com/login/oauth/access_token');
    const body = new URLSearchParams(options!.body as URLSearchParams);
    expect(body.get('code_verifier')).toBe('v'.repeat(43));
    expect(body.get('redirect_uri')).toBe(
      'http://localhost:3001/auth/github/callback',
    );
  });

  const githubCallback = (overrides: object = {}) =>
    request(app.getHttpServer())
      .post('/auth/github/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
        ...overrides,
      });
  const githubIdentityResponses = () => {
    persistence.githubOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.githubIdentity.findUnique.mockResolvedValue(null);
    persistence.user.findFirst.mockResolvedValue(null);
    githubFetch
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'test-only-github-token',
          token_type: 'bearer',
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ id: 12345, login: 'github-reader', email: null }),
      );
  };

  it('registers a new GitHub identity as USER using its verified private primary email', async () => {
    githubIdentityResponses();
    githubFetch.mockResolvedValueOnce(
      Response.json([
        { email: 'unverified@example.com', primary: false, verified: false },
        {
          email: safeUser.email,
          primary: true,
          verified: true,
          visibility: 'private',
        },
      ]),
    );
    const response = await githubCallback().expect(200);
    expect(jwt.verify(response.body.accessToken)).toMatchObject({
      role: 'USER',
      sid: 'session-1',
    });
    expect(persistence.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: safeUser.email,
          emailVerified: true,
          roleId: 'role-id',
          githubIdentity: { create: { subject: '12345' } },
        }),
      }),
    );
    expect(persistence.user.create.mock.calls[0][0]).not.toHaveProperty(
      'data.passwordHash',
    );
    expect(persistence.role.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'USER' } }),
    );
    expect(githubFetch.mock.calls[2][0]).toBe(
      'https://api.github.com/user/emails?per_page=100&page=1',
    );
  });

  it('refuses GitHub email collisions without linking to a password or Google account', async () => {
    githubIdentityResponses();
    githubFetch.mockResolvedValueOnce(
      Response.json([
        { email: 'READER@example.com', primary: true, verified: true },
      ]),
    );
    persistence.user.findFirst.mockResolvedValue({ id: safeUser.id });
    await githubCallback().expect(409);
    expect(persistence.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: 'READER@example.com', mode: 'insensitive' } },
      }),
    );
    expect(persistence.user.create).not.toHaveBeenCalled();
    expect(persistence.user.update).not.toHaveBeenCalled();
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it('returns a safe conflict on concurrent GitHub identity or email registration', async () => {
    githubIdentityResponses();
    githubFetch.mockResolvedValueOnce(
      Response.json([{ email: safeUser.email, primary: true, verified: true }]),
    );
    persistence.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('private-provider-collision', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const result = await githubCallback().expect(409);
    expect(JSON.stringify(result.body)).not.toContain(
      'private-provider-collision',
    );
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it('finds the verified primary GitHub email across provider email pages', async () => {
    githubIdentityResponses();
    githubFetch.mockResolvedValueOnce(
      Response.json(
        Array.from({ length: 100 }, () => ({
          email: 'secondary@example.com',
          primary: false,
          verified: true,
        })),
      ),
    );
    githubFetch.mockResolvedValueOnce(
      Response.json([{ email: safeUser.email, primary: true, verified: true }]),
    );
    await githubCallback().expect(200);
    expect(githubFetch.mock.calls[3][0]).toBe(
      'https://api.github.com/user/emails?per_page=100&page=2',
    );
  });

  it.each([
    { label: 'no email', emails: [] },
    {
      label: 'no primary email',
      emails: [{ email: safeUser.email, primary: false, verified: true }],
    },
    {
      label: 'unverified primary email',
      emails: [{ email: safeUser.email, primary: true, verified: false }],
    },
    {
      label: 'malformed email',
      emails: [{ email: 'not-email', primary: true, verified: true }],
    },
    {
      label: 'ambiguous primary emails',
      emails: [
        { email: safeUser.email, primary: true, verified: true },
        { email: 'other@example.com', primary: true, verified: true },
      ],
    },
    {
      label: 'malformed email response',
      emails: { message: 'test provider failure' },
    },
  ])('refuses new GitHub registration with $label', async ({ emails }) => {
    githubIdentityResponses();
    githubFetch.mockResolvedValueOnce(Response.json(emails));
    await githubCallback().expect(401);
    expect(persistence.user.create).not.toHaveBeenCalled();
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'disabled', user: { ...safeUser, disabledAt: new Date() } },
    {
      label: 'missing role',
      user: { ...safeUser, disabledAt: null, role: null },
    },
    {
      label: 'unsupported role',
      user: { ...safeUser, disabledAt: null, role: { name: 'OWNER' } },
    },
  ])('rejects a $label linked GitHub account', async ({ user }) => {
    githubIdentityResponses();
    persistence.githubIdentity.findUnique.mockResolvedValue({
      subject: '12345',
      user,
    });
    await githubCallback().expect(401);
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    expect(githubFetch).toHaveBeenCalledTimes(2);
  });

  it.each([null, '12345', -1, 0, 1.5, 9007199254740992])(
    'rejects malformed GitHub subject %s',
    async (id) => {
      githubIdentityResponses();
      githubFetch.mockReset();
      githubFetch
        .mockResolvedValueOnce(
          Response.json({ access_token: 'test-token', token_type: 'bearer' }),
        )
        .mockResolvedValueOnce(
          Response.json({ id, login: 'untrusted', email: safeUser.email }),
        );
      await githubCallback().expect(401);
      expect(persistence.githubIdentity.findUnique).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    'network',
    'token-error',
    'token-type',
    'profile-status',
    'emails-status',
    'invalid-json',
  ])('sanitizes GitHub %s failures and issues no session', async (failure) => {
    persistence.githubOAuthState.updateMany.mockResolvedValue({ count: 1 });
    if (failure === 'network')
      githubFetch.mockRejectedValueOnce(
        new Error('private-test-provider-detail'),
      );
    else if (failure === 'token-error')
      githubFetch.mockResolvedValueOnce(
        Response.json({ error: 'private-test-provider-detail' }),
      );
    else if (failure === 'token-type')
      githubFetch.mockResolvedValueOnce(
        Response.json({ access_token: 'test-token', token_type: 'wrong' }),
      );
    else if (failure === 'invalid-json')
      githubFetch.mockResolvedValueOnce(new Response('invalid-json'));
    else {
      githubFetch.mockResolvedValueOnce(
        Response.json({ access_token: 'test-token', token_type: 'bearer' }),
      );
      if (failure === 'profile-status')
        githubFetch.mockResolvedValueOnce(
          Response.json(
            { message: 'private-test-provider-detail' },
            { status: 403 },
          ),
        );
      else {
        persistence.githubIdentity.findUnique.mockResolvedValue(null);
        githubFetch
          .mockResolvedValueOnce(
            Response.json({ id: 12345, email: safeUser.email }),
          )
          .mockResolvedValueOnce(
            Response.json(
              { message: 'private-test-provider-detail' },
              { status: 403 },
            ),
          );
      }
    }
    const response = await githubCallback().expect(401);
    expect(JSON.stringify(response.body)).not.toContain(
      'private-test-provider-detail',
    );
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    expect(persistence.user.create).not.toHaveBeenCalled();
  });

  it('rejects malformed GitHub callback fields and caller role/redirect selection', async () => {
    for (const extra of [
      { code: 42 },
      { state: 'short' },
      { flowVerifier: [] },
      { role: 'ADMIN' },
      { redirectUri: 'https://attacker.invalid' },
    ]) {
      await githubCallback(extra).expect(400);
    }
    expect(githubFetch).not.toHaveBeenCalled();
  });

  it('consumes GitHub state on denial and rejects wrong verifiers, expiry and replay', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/github')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    const fields = {
      state,
      flowVerifier: start.body.flowVerifier,
      code: undefined,
      error: 'access_denied',
    };
    await githubCallback({ ...fields, flowVerifier: 'x'.repeat(43) }).expect(
      401,
    );
    const denial = await githubCallback(fields).expect(401);
    expect(denial.body.message).toBe('GitHub login failed.');
    const replay = await githubCallback(fields).expect(401);
    expect(replay.body.message).toBe('Invalid or expired GitHub login state.');
    const expired = await request(app.getHttpServer())
      .post('/auth/github')
      .send({})
      .expect(200);
    const expiredState = new URL(
      expired.body.authorizationUrl,
    ).searchParams.get('state')!;
    for (const row of githubStates.values()) row.expiresAt = new Date(0);
    await githubCallback({
      state: expiredState,
      flowVerifier: expired.body.flowVerifier,
    }).expect(401);
    expect(githubFetch).not.toHaveBeenCalled();
  });

  it('rejects Google state at the GitHub callback', async () => {
    const googleStart = await request(app.getHttpServer())
      .post('/auth/google')
      .send({})
      .expect(200);
    const state = new URL(googleStart.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    await githubCallback({
      state,
      flowVerifier: googleStart.body.flowVerifier,
    }).expect(401);
    expect(githubFetch).not.toHaveBeenCalled();
  });

  it('accepts only one simultaneous GitHub callback for initiated state', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/github')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    persistence.githubIdentity.findUnique.mockResolvedValue({
      subject: '12345',
      user: { ...safeUser, disabledAt: null },
    });
    githubFetch
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'test-only-token',
          token_type: 'bearer',
        }),
      )
      .mockResolvedValueOnce(Response.json({ id: 12345, email: null }));
    const replies = await Promise.all([
      githubCallback({ state, flowVerifier: start.body.flowVerifier }),
      githubCallback({ state, flowVerifier: start.body.flowVerifier }),
    ]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(githubFetch).toHaveBeenCalledTimes(2);
    for (const [, options] of githubFetch.mock.calls) {
      expect(options).toMatchObject({
        redirect: 'error',
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      });
    }
  });

  it('keeps consumed GitHub state unusable after provider failure', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/github')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    githubFetch.mockRejectedValueOnce(new Error('test-only-provider-outage'));
    await githubCallback({
      state,
      flowVerifier: start.body.flowVerifier,
    }).expect(401);
    await githubCallback({
      state,
      flowVerifier: start.body.flowVerifier,
    }).expect(401);
    expect(githubFetch).toHaveBeenCalledTimes(1);
  });

  it('requires safe GitHub configuration without affecting other auth', async () => {
    const original = { ...settings };
    try {
      for (const uri of [
        '',
        'http://remote.example/auth/github/callback',
        'https://example.com/auth/google/callback',
        'https://example.com/auth/github/callback?next=bad',
      ]) {
        settings.GITHUB_REDIRECT_URI = uri;
        await request(app.getHttpServer())
          .post('/auth/github')
          .send({})
          .expect(503);
      }
      settings.GITHUB_REDIRECT_URI = original.GITHUB_REDIRECT_URI;
      settings.GITHUB_CLIENT_SECRET = '';
      await request(app.getHttpServer())
        .post('/auth/github')
        .send({})
        .expect(503);
      await request(app.getHttpServer())
        .post('/auth/google')
        .send({})
        .expect(200);
    } finally {
      Object.assign(settings, original);
    }
    expect(githubFetch).not.toHaveBeenCalled();
  });

  it('initiates Google login with state and S256 PKCE for the server adapter', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/google')
      .send({})
      .expect(200);
    const url = new URL(response.body.authorizationUrl);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/auth/google/callback',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.body.flowVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.has('flowVerifier')).toBe(false);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('rejects unknown, expired, consumed or wrong-verifier Google state before contacting Google', async () => {
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 0 });
    await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(401);
    expect(google.getToken).not.toHaveBeenCalled();
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it('logs in a linked Google AUTHOR using the stored role and existing session JWT contract', async () => {
    const state = 's'.repeat(43);
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.googleIdentity.findUnique.mockResolvedValue({
      subject: 'google-subject-1',
      user: { ...safeUser, disabledAt: null, role: { name: 'AUTHOR' } },
    });
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-subject-1',
        email: safeUser.email,
        email_verified: true,
        nonce: createHash('sha256').update(state).digest('base64url'),
      }),
    });
    const response = await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state,
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(200);
    expect(jwt.verify(response.body.accessToken)).toMatchObject({
      sub: safeUser.id,
      role: 'AUTHOR',
      sid: 'session-1',
    });
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(google.getToken).toHaveBeenCalledWith(
      expect.objectContaining({
        codeVerifier: 'v'.repeat(43),
        redirect_uri: 'http://localhost:3001/auth/google/callback',
      }),
    );
  });

  it('registers a new Google subject as USER with no password and atomically linked identity', async () => {
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.googleIdentity.findUnique.mockResolvedValue(null);
    persistence.user.findFirst.mockResolvedValue(null);
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'new-google-subject',
        email: safeUser.email,
        email_verified: true,
        nonce: createHash('sha256').update('s'.repeat(43)).digest('base64url'),
      }),
    });
    const response = await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(200);
    expect(jwt.verify(response.body.accessToken)).toMatchObject({
      role: 'USER',
    });
    expect(persistence.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          googleIdentity: { create: { subject: 'new-google-subject' } },
          roleId: 'role-id',
          emailVerified: true,
        }),
      }),
    );
    expect(persistence.role.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'USER' } }),
    );
    expect(persistence.user.create.mock.calls[0][0]).not.toHaveProperty(
      'data.passwordHash',
    );
  });

  it('refuses email-based linking to an existing account without changing it or issuing a session', async () => {
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.googleIdentity.findUnique.mockResolvedValue(null);
    persistence.user.findFirst.mockResolvedValue({ id: safeUser.id });
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'unlinked-subject',
        email: 'READER@example.com',
        email_verified: true,
        nonce: createHash('sha256').update('s'.repeat(43)).digest('base64url'),
      }),
    });
    await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(409);
    expect(persistence.user.create).not.toHaveBeenCalled();
    expect(persistence.user.update).not.toHaveBeenCalled();
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    expect(persistence.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: 'READER@example.com', mode: 'insensitive' } },
      }),
    );
  });

  it('returns a safe conflict if simultaneous Google registration hits a unique constraint', async () => {
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.googleIdentity.findUnique.mockResolvedValue(null);
    persistence.user.findFirst.mockResolvedValue(null);
    persistence.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('private collision detail', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'racing-subject',
        email: safeUser.email,
        email_verified: true,
        nonce: createHash('sha256').update('s'.repeat(43)).digest('base64url'),
      }),
    });
    const result = await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
      })
      .expect(409);
    expect(JSON.stringify(result.body)).not.toContain(
      'private collision detail',
    );
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  const validGooglePayload = () => ({
    sub: 'google-subject-1',
    email: safeUser.email,
    email_verified: true,
    nonce: createHash('sha256').update('s'.repeat(43)).digest('base64url'),
  });
  const googleCallback = (overrides: object = {}) =>
    request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({
        state: 's'.repeat(43),
        flowVerifier: 'v'.repeat(43),
        code: 'test-code',
        ...overrides,
      });
  const linkedGoogle = (user: object = { ...safeUser, disabledAt: null }) => {
    persistence.googleOAuthState.updateMany.mockResolvedValue({ count: 1 });
    persistence.googleIdentity.findUnique.mockResolvedValue({
      subject: 'google-subject-1',
      user,
    });
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({ getPayload: validGooglePayload });
  };

  it.each([
    {
      label: 'disabled account',
      user: { ...safeUser, disabledAt: new Date() },
    },
    {
      label: 'missing role',
      user: { ...safeUser, disabledAt: null, role: null },
    },
    {
      label: 'unsupported role',
      user: { ...safeUser, disabledAt: null, role: { name: 'OWNER' } },
    },
  ])('rejects Google login for $label', async ({ user }) => {
    linkedGoogle(user);
    await googleCallback().expect(401);
    expect(persistence.refreshToken.create).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'missing subject', payload: { sub: '' } },
    { label: 'non-string subject', payload: { sub: 42 } },
    { label: 'missing email', payload: { email: undefined } },
    { label: 'malformed email', payload: { email: 'invalid-email' } },
    { label: 'unverified email', payload: { email_verified: false } },
    { label: 'wrong nonce', payload: { nonce: 'wrong-nonce' } },
  ])(
    'rejects Google identity with $label before account lookup',
    async ({ payload }) => {
      linkedGoogle();
      google.verifyIdToken.mockResolvedValue({
        getPayload: () => ({ ...validGooglePayload(), ...payload }),
      });
      await googleCallback().expect(401);
      expect(persistence.googleIdentity.findUnique).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    },
  );

  it.each(['exchange', 'verification', 'missing-token'])(
    'sanitizes Google %s failures without issuing a session',
    async (failure) => {
      linkedGoogle();
      if (failure === 'exchange')
        google.getToken.mockRejectedValue(new Error('private-provider-detail'));
      if (failure === 'verification')
        google.verifyIdToken.mockRejectedValue(
          new Error('private-provider-detail'),
        );
      if (failure === 'missing-token')
        google.getToken.mockResolvedValue({ tokens: {} });
      const response = await googleCallback().expect(401);
      expect(JSON.stringify(response.body)).not.toContain(
        'private-provider-detail',
      );
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    },
  );

  it('does not accept role selection or redirect overrides in the Google callback', async () => {
    await googleCallback({
      role: 'ADMIN',
      redirectUri: 'https://attacker.invalid',
    }).expect(400);
    expect(google.getToken).not.toHaveBeenCalled();
  });

  it('keeps the linked account identity even if the Google email changes', async () => {
    linkedGoogle();
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        ...validGooglePayload(),
        email: 'changed@example.com',
      }),
    });
    const response = await googleCallback().expect(200);
    expect(jwt.verify(response.body.accessToken)).toMatchObject({
      sub: safeUser.id,
      email: safeUser.email,
    });
    expect(persistence.user.update).not.toHaveBeenCalled();
  });

  it('consumes real initiated state once, rejects replay and requires the private verifier', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/google')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    const body = {
      state,
      flowVerifier: start.body.flowVerifier,
      error: 'access_denied',
    };
    await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send({ ...body, flowVerifier: 'x'.repeat(43) })
      .expect(401);
    const denied = await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send(body)
      .expect(401);
    expect(denied.body.message).toBe('Google login failed.');
    const replay = await request(app.getHttpServer())
      .post('/auth/google/callback')
      .send(body)
      .expect(401);
    expect(replay.body.message).toBe('Invalid or expired Google login state.');
    expect(google.getToken).not.toHaveBeenCalled();
  });

  it('rejects expired initiated Google state', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/google')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    for (const row of googleStates.values()) row.expiresAt = new Date(0);
    await googleCallback({
      state,
      flowVerifier: start.body.flowVerifier,
    }).expect(401);
    expect(google.getToken).not.toHaveBeenCalled();
  });

  it('allows only one of two simultaneous callbacks for the same initiated Google state', async () => {
    const start = await request(app.getHttpServer())
      .post('/auth/google')
      .send({})
      .expect(200);
    const state = new URL(start.body.authorizationUrl).searchParams.get(
      'state',
    )!;
    persistence.googleIdentity.findUnique.mockResolvedValue({
      subject: 'google-subject-1',
      user: { ...safeUser, disabledAt: null },
    });
    google.getToken.mockResolvedValue({
      tokens: { id_token: 'test-only-id-token' },
    });
    google.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        ...validGooglePayload(),
        nonce: createHash('sha256').update(state).digest('base64url'),
      }),
    });
    const responses = await Promise.all([
      googleCallback({ state, flowVerifier: start.body.flowVerifier }),
      googleCallback({ state, flowVerifier: start.body.flowVerifier }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(google.getToken).toHaveBeenCalledTimes(1);
  });

  it('disables Google login safely when configuration is absent or redirect URI is unsafe', async () => {
    const original = settings.GOOGLE_REDIRECT_URI;
    try {
      for (const redirect of [
        '',
        'http://example.com/auth/google/callback',
        'https://example.com/wrong-path',
        'https://example.com/auth/google/callback?next=evil',
      ]) {
        settings.GOOGLE_REDIRECT_URI = redirect;
        await request(app.getHttpServer())
          .post('/auth/google')
          .send({})
          .expect(503);
      }
    } finally {
      settings.GOOGLE_REDIRECT_URI = original;
    }
    expect(persistence.googleOAuthState.create).not.toHaveBeenCalled();
  });

  it('documents requests and declared responses with complete, resolvable schemas', async () => {
    const response = await request(app.getHttpServer())
      .get('/api-json')
      .expect(200);
    const document: OpenAPIObject = response.body;
    const resolve = (schema: SchemaObject | ReferenceObject): SchemaObject =>
      '$ref' in schema
        ? resolve(document.components!.schemas![schema.$ref.split('/').pop()!])
        : schema;
    const checkedSchemas = new Set<SchemaObject>();
    const checkSchema = (schema: SchemaObject | ReferenceObject): void => {
      const resolved = resolve(schema);
      if (checkedSchemas.has(resolved)) return; // Recursive Tiptap node schema.
      checkedSchemas.add(resolved);
      expect(resolved).toBeDefined();
      if (resolved.allOf || resolved.oneOf || resolved.anyOf) {
        for (const variant of resolved.allOf ??
          resolved.oneOf ??
          resolved.anyOf ??
          [])
          checkSchema(variant);
      } else {
        expect(resolved.type).toBeDefined();
      }
      if (
        resolved.type === 'object' &&
        !resolved.allOf &&
        !resolved.oneOf &&
        !resolved.anyOf
      ) {
        if (!Object.keys(resolved.properties ?? {}).length)
          throw new Error(`Empty object schema: ${JSON.stringify(schema)}`);
        expect(Object.keys(resolved.properties ?? {}).length).toBeGreaterThan(
          0,
        );
        for (const property of Object.values(resolved.properties!))
          checkSchema(property);
      }
      if (resolved.type === 'array') {
        expect(resolved.items).toBeDefined();
        checkSchema(resolved.items!);
      }
    };
    for (const item of Object.values(document.paths)) {
      for (const method of ['get', 'post', 'patch', 'delete'] as const) {
        const operation = item[method];
        if (!operation) continue;
        if (operation.requestBody && !('$ref' in operation.requestBody)) {
          for (const media of Object.values(operation.requestBody.content)) {
            expect(media.schema).toBeDefined();
            checkSchema(media.schema!);
          }
        }
        for (const result of Object.values(operation.responses)) {
          if (!result || '$ref' in result) continue;
          const media = Object.values(result.content ?? {});
          if (!media.length) {
            // Description-only error response (e.g. health/db 401): it must
            // still be documented, it just carries no body schema.
            expect(result.description).toBeDefined();
            continue;
          }
          expect(media[0]?.schema).toBeDefined();
          for (const item of media) checkSchema(item.schema!);
        }
      }
    }
    const create = resolve(document.components!.schemas!.CreatePostDto);
    expect(create.required).toEqual(['title']);
    const registration = resolve(document.components!.schemas!.RegisterDto);
    expect(registration.required).toEqual(['email', 'password']);
    expect(registration.properties!.password).toMatchObject({
      minLength: 8,
      pattern: expect.any(String),
    });
    expect(registration.properties).toHaveProperty('confirmPassword');
    expect(registration.properties).not.toHaveProperty('role');
    expect(
      resolve(document.components!.schemas!.RegisterResponseDto).properties,
    ).not.toHaveProperty('accessToken');
    expect(create.properties!.categoryIds).toEqual({
      type: 'array',
      items: { type: 'string', format: 'uuid' },
    });
    expect(
      resolve(document.components!.schemas!.UpdatePostDto).required ?? [],
    ).toEqual([]);
    expect(
      resolve(document.components!.schemas!.UserResponseDto).properties,
    ).not.toHaveProperty('passwordHash');
    expect(create.properties!.status).toMatchObject({
      enum: ['DRAFT', 'PUBLISHED', 'DEPRECATED'],
      default: 'DRAFT',
    });
    const detail = resolve(document.components!.schemas!.PostDetailResponseDto);
    // Inherited DTOs are documented as allOf; flatten before asserting.
    const flatten = (schema: SchemaObject): SchemaObject => ({
      ...schema,
      properties: Object.assign(
        {},
        ...(schema.allOf ?? []).map(
          (part) => flatten(resolve(part)).properties ?? {},
        ),
        schema.properties ?? {},
      ),
      required: [
        ...new Set([
          ...(schema.allOf ?? []).flatMap(
            (part) => flatten(resolve(part)).required ?? [],
          ),
          ...(schema.required ?? []),
        ]),
      ],
    });
    expect(flatten(detail).required).toEqual(
      expect.arrayContaining(['author', 'categories', 'tags']),
    );
    expect(flatten(detail).properties!.publishedAt).toMatchObject({
      type: 'string',
      format: 'date-time',
      nullable: true,
    });
    const feed = resolve(document.components!.schemas!.PostFeedResponseDto);
    expect(feed.properties!.data).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/PostSummaryResponseDto' },
    });
    expect(
      resolve(document.components!.schemas!.MyPostsResponseDto).properties!
        .data,
    ).toMatchObject({
      items: { $ref: '#/components/schemas/MyPostSummaryResponseDto' },
    });
    expect(document.paths['/posts/mine/{id}'].get!.security).toEqual([
      { 'access-token': [] },
    ]);
    expect(document.paths['/posts'].get!.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'limit',
          required: false,
          schema: expect.objectContaining({ default: 10, maximum: 50 }),
        }),
        expect.objectContaining({
          name: 'sort',
          required: false,
          schema: expect.objectContaining({ enum: ['newest', 'oldest'] }),
        }),
      ]),
    );
  });

  describe('Private post detail', () => {
    const categories = [
      { id: 'category-1', name: 'Development', slug: 'development' },
    ];
    const tags = [{ id: 'tag-1', name: 'NestJS', slug: 'nestjs' }];
    beforeEach(() => {
      // Persistence test double honors requested relations so missing includes fail over HTTP.
      persistence.post.findUnique.mockImplementation(async (args) => {
        const include = (args as { include: Record<string, unknown> }).include;
        return {
          id: 'post-1',
          authorId: 'user-1',
          status: 'DRAFT',
          author: {
            id: 'user-1',
            username: 'reader',
            name: 'Reader',
            avatarUrl: null,
          },
          ...(include.categories ? { categories } : {}),
          ...(include.tags ? { tags } : {}),
        };
      });
    });
    it.each(['AUTHOR', 'ADMIN'])('returns taxonomy to %s', async (role) => {
      const response = await request(app.getHttpServer())
        .get('/posts/mine/post-1')
        .auth(auth(role), { type: 'bearer' })
        .expect(200);
      expect(response.body.categories).toEqual(categories);
      expect(response.body.tags).toEqual(tags);
      expect(response.body.author).not.toHaveProperty('passwordHash');
    });
    it('keeps anonymous and ordinary users out', async () => {
      await request(app.getHttpServer()).get('/posts/mine/post-1').expect(401);
      await request(app.getHttpServer())
        .get('/posts/mine/post-1')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(403);
      expect(persistence.post.findUnique).not.toHaveBeenCalled();
    });
    it('returns empty taxonomy arrays for an uncategorized post', async () => {
      persistence.post.findUnique.mockResolvedValue({
        id: 'post-1',
        authorId: 'user-1',
        categories: [],
        tags: [],
      });
      const response = await request(app.getHttpServer())
        .get('/posts/mine/post-1')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(200);
      expect(response.body.categories).toEqual([]);
      expect(response.body.tags).toEqual([]);
    });
    it('denies another author while allowing an admin', async () => {
      persistence.post.findUnique.mockResolvedValue({
        id: 'post-1',
        authorId: 'other',
        categories,
        tags,
      });
      await request(app.getHttpServer())
        .get('/posts/mine/post-1')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/posts/mine/post-1')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(200);
    });
    it('returns 404 for a missing post', async () => {
      persistence.post.findUnique.mockResolvedValue(null);
      await request(app.getHttpServer())
        .get('/posts/mine/missing')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(404);
    });
  });

  it('boots the real application without connecting to database or remote providers', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
    expect(mail.sendEmailVerification).not.toHaveBeenCalled();
    expect(cloudinary.uploadImage).not.toHaveBeenCalled();
  });

  describe.each(['categories', 'tags'] as const)('%s', (route) => {
    const delegate = () =>
      route === 'categories' ? persistence.category : persistence.tag;
    const relation = route === 'categories' ? 'categories' : 'tags';
    beforeEach(() => {
      // No article references by default; individual tests override this.
      persistence.post.count.mockResolvedValue(0);
    });
    it('allows public ordered listing', async () => {
      await request(app.getHttpServer())
        .get(`/${route}`)
        .expect(200)
        .expect([]);
      expect(delegate().findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
        include: {
          _count: { select: { posts: { where: { status: 'PUBLISHED' } } } },
        },
      });
    });
    it('requires admin rights for writes', async () => {
      await request(app.getHttpServer())
        .post(`/${route}`)
        .send({ name: 'Hello' })
        .expect(401);
      await request(app.getHttpServer())
        .post(`/${route}`)
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ name: 'Hello' })
        .expect(403);
      expect(delegate().create).not.toHaveBeenCalled();
    });
    it('validates input before persistence', async () => {
      await request(app.getHttpServer())
        .post(`/${route}`)
        .auth(auth(), { type: 'bearer' })
        .send({ name: 42 })
        .expect(400);
      expect(delegate().create).not.toHaveBeenCalled();
    });
    it.each(['   ', '\t\n ', ''])(
      'rejects blank name %j before persistence',
      async (name) => {
        await request(app.getHttpServer())
          .post(`/${route}`)
          .auth(auth(), { type: 'bearer' })
          .send({ name })
          .expect(400);
        await request(app.getHttpServer())
          .patch(`/${route}/term-1`)
          .auth(auth(), { type: 'bearer' })
          .send({ name })
          .expect(400);
        expect(delegate().create).not.toHaveBeenCalled();
        expect(delegate().update).not.toHaveBeenCalled();
      },
    );
    it.each([null, 42])(
      'rejects non-string name %j with 400 on create and rename',
      async (name) => {
        await request(app.getHttpServer())
          .post(`/${route}`)
          .auth(auth(), { type: 'bearer' })
          .send({ name })
          .expect(400);
        await request(app.getHttpServer())
          .patch(`/${route}/term-1`)
          .auth(auth(), { type: 'bearer' })
          .send({ name })
          .expect(400);
        expect(delegate().create).not.toHaveBeenCalled();
        expect(delegate().update).not.toHaveBeenCalled();
      },
    );
    it('trims surrounding whitespace before persisting and slugging', async () => {
      await request(app.getHttpServer())
        .post(`/${route}`)
        .auth(auth(), { type: 'bearer' })
        .send({ name: '  Spaced Name  ' })
        .expect(201);
      expect(delegate().create).toHaveBeenCalledWith({
        data: { name: 'Spaced Name', slug: 'spaced-name' },
      });
      await request(app.getHttpServer())
        .patch(`/${route}/term-1`)
        .auth(auth(), { type: 'bearer' })
        .send({ name: '  Renamed  ' })
        .expect(200);
      expect(delegate().update).toHaveBeenCalledWith({
        where: { id: 'term-1' },
        data: { name: 'Renamed', slug: 'renamed', previousSlugs: ['old-name'] },
      });
    });
    it.each([
      { label: 'create', method: 'post' as const, where: null },
      { label: 'rename', method: 'patch' as const, where: { id: 'term-1' } },
    ])(
      'maps a concurrent name/slug collision on $label to 409',
      async ({ method, where }) => {
        if (where)
          delegate().findUnique.mockResolvedValue({
            ...where,
            name: 'Old Name',
            slug: 'old-name',
            previousSlugs: [],
          });
        const target = method === 'post' ? `/${route}` : `/${route}/term-1`;
        const call = request(app.getHttpServer())
          [method](target)
          .auth(auth(), { type: 'bearer' })
          .send({ name: 'Duplicate' });
        if (method === 'post')
          delegate().create.mockRejectedValue(
            new Prisma.PrismaClientKnownRequestError('duplicate', {
              code: 'P2002',
              clientVersion: 'test-double',
            }),
          );
        else
          delegate().update.mockRejectedValue(
            new Prisma.PrismaClientKnownRequestError('duplicate', {
              code: 'P2002',
              clientVersion: 'test-double',
            }),
          );
        await call.expect(409);
      },
    );
    it('rejects deleting a term referenced by draft or published articles with 409', async () => {
      persistence.post.count.mockResolvedValue(1);
      await request(app.getHttpServer())
        .delete(`/${route}/term-1`)
        .auth(auth(), { type: 'bearer' })
        .expect(409);
      // The guard is status-agnostic: any referencing article, draft or
      // published, blocks removal (and so protects the #50 invariant).
      expect(persistence.post.count).toHaveBeenCalledWith({
        where: { [relation]: { some: { id: 'term-1' } } },
      });
      expect(delegate().delete).not.toHaveBeenCalled();
    });
    it('maps a serialization conflict during deletion to 409', async () => {
      persistence.$transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('serialization failure', {
          code: 'P2034',
          clientVersion: 'test-double',
        }),
      );
      await request(app.getHttpServer())
        .delete(`/${route}/term-1`)
        .auth(auth(), { type: 'bearer' })
        .expect(409);
    });
    it('requires admin rights for deletion', async () => {
      await request(app.getHttpServer())
        .delete(`/${route}/term-1`)
        .expect(401);
      await request(app.getHttpServer())
        .delete(`/${route}/term-1`)
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(403);
      expect(delegate().delete).not.toHaveBeenCalled();
    });
    it('documents validation and conflict responses', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const paths = response.body.paths;
      expect(paths[`/${route}`].post.responses['400']).toBeDefined();
      expect(paths[`/${route}`].post.responses['409']).toBeDefined();
      expect(paths[`/${route}/{id}`].delete.responses['409']).toBeDefined();
    });
    it('creates a normalized slug and regenerates it on rename', async () => {
      await request(app.getHttpServer())
        .post(`/${route}`)
        .auth(auth(), { type: 'bearer' })
        .send({ name: 'New Name!' })
        .expect(201);
      expect(delegate().create).toHaveBeenCalledWith({
        data: { name: 'New Name!', slug: 'new-name' },
      });
      await request(app.getHttpServer())
        .patch(`/${route}/term-1`)
        .auth(auth(), { type: 'bearer' })
        .send({ name: 'Renamed Term' })
        .expect(200);
      expect(delegate().update).toHaveBeenCalledWith({
        where: { id: 'term-1' },
        data: {
          name: 'Renamed Term',
          slug: 'renamed-term',
          previousSlugs: ['old-name'],
        },
      });
    });
    it.each(['patch', 'delete'] as const)(
      'returns 404 for missing %s target before writing',
      async (method) => {
        delegate().findUnique.mockResolvedValue(null);
        const call = request(app.getHttpServer())
          [method](`/${route}/missing`)
          .auth(auth(), { type: 'bearer' });
        if (method === 'patch') call.send({ name: 'Updated' });
        await call.expect(404);
        expect(delegate().update).not.toHaveBeenCalled();
        expect(delegate().delete).not.toHaveBeenCalled();
      },
    );
    it('deletes an existing term', async () => {
      await request(app.getHttpServer())
        .delete(`/${route}/term-1`)
        .auth(auth(), { type: 'bearer' })
        .expect(200);
      expect(delegate().delete).toHaveBeenCalledWith({
        where: { id: 'term-1' },
      });
    });
  });

  describe('Canonical rich article content', () => {
    const categoryId = '33333333-3333-4333-8333-333333333333';
    const imageId = '7a3e0fe6-81f3-4f42-b61e-361beea3a217';
    const image = {
      id: imageId,
      ownerId: 'user-1',
      resourceType: 'image',
      format: 'png',
      bytes: 128,
      width: 10,
      height: 20,
      publicId: 'kia-blog/image',
      url: 'https://res.cloudinary.com/test/image/upload/v1/kia-blog/image.png',
    };
    const imageDocument = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Article' }] },
        {
          type: 'image',
          attrs: { mediaId: imageId, alt: 'A landscape', title: 'View' },
        },
      ],
    };
    const document = {
      type: 'doc',
      attrs: { dir: 'rtl' },
      content: [
        {
          type: 'heading',
          attrs: { level: 2, dir: 'rtl' },
          content: [{ type: 'text', text: 'Heading' }],
        },
        {
          type: 'paragraph',
          attrs: { dir: 'ltr' },
          content: [
            {
              type: 'text',
              text: 'Searchable words',
              marks: [{ type: 'bold' }, { type: 'italic' }],
            },
          ],
        },
      ],
    };
    // Stateful Post I/O double: the real controller, validators, commands and queries run.
    const articleStore = () => {
      let saved: Record<string, unknown> | undefined;
      const detail = () =>
        saved
          ? {
              ...structuredClone(saved),
              author: {
                id: 'user-1',
                username: 'reader',
                name: 'Reader',
                avatarUrl: null,
              },
            }
          : null;
      persistence.post.create.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        const fields = Object.fromEntries(
          Object.entries(data)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [
              key,
              key === 'contentDocument' && value === Prisma.DbNull
                ? null
                : structuredClone(value),
            ]),
        );
        const relation = (input: unknown) =>
          ((input as { connect?: Array<{ id: string }> } | undefined)?.connect ??
            []).map(({ id }) => ({ id }));
        saved = {
          id: 'rich-post',
          createdAt: new Date('2020-01-01'),
          updatedAt: new Date('2020-01-01'),
          status: 'DRAFT',
          publishedAt: null,
          contentDocument: null,
          ...fields,
          categories: relation(data.categories),
          tags: relation(data.tags),
        };
        return detail();
      });
      persistence.post.update.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        for (const [key, value] of Object.entries(data)) {
          if (value === undefined) continue;
          if (key === 'categories' || key === 'tags') {
            const set = (value as { set?: Array<{ id: string }> }).set ?? [];
            saved![key] = set.map(({ id }) => ({ id }));
            continue;
          }
          saved![key] =
            key === 'contentDocument' && value === Prisma.DbNull
              ? null
              : structuredClone(value);
        }
        return detail();
      });
      persistence.post.findUnique.mockImplementation(async (args) =>
        (args as { where: { slug?: string } }).where.slug ? null : detail(),
      );
      persistence.post.findFirst.mockImplementation(async () =>
        saved?.status === 'PUBLISHED' ? detail() : null,
      );
      const matches = (args: unknown) => {
        const { where } = (args ?? {}) as {
          where?: {
            status?: string;
            authorId?: string;
            OR?: Array<{
              title?: { contains: string };
              content?: { contains: string };
            }>;
          };
        };
        return (
          !!saved &&
          (!where?.status || saved.status === where.status) &&
          (!where?.authorId || saved.authorId === where.authorId) &&
          (!where?.OR ||
            where.OR.some((term) =>
              term.title
                ? String(saved!.title)
                    .toLowerCase()
                    .includes(term.title.contains.toLowerCase())
                : String(saved!.content)
                    .toLowerCase()
                    .includes(term.content!.contains.toLowerCase()),
            ))
        );
      };
      persistence.post.findMany.mockImplementation(async (args) => {
        if (!matches(args)) return [];
        const row = detail() as Record<string, unknown>;
        // Respect a Prisma select projection like the real client does, so
        // list endpoints cannot leak body fields the query did not select.
        const select = (args as { select?: Record<string, unknown> }).select;
        if (!select) return [row];
        return [
          Object.fromEntries(
            Object.keys(select)
              .filter((key) => key in row)
              .map((key) => [key, row[key]]),
          ),
        ];
      });
      persistence.post.count.mockImplementation(async (args) =>
        matches(args) ? 1 : 0,
      );
      return { detail };
    };

    it('round-trips stable body image references and resolves safe media fields for public readers', async () => {
      articleStore();
      persistence.media.findMany.mockResolvedValue([image]);
      const created = await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({
          title: 'Rich article',
          contentDocument: imageDocument,
          status: 'PUBLISHED',
          categoryIds: [categoryId],
        })
        .expect(201);
      expect(created.body.contentDocument).toEqual(imageDocument);
      expect(created.body.content).toBe('Article\nA landscape');
      expect(created.body.contentMedia).toEqual([
        { id: imageId, url: image.url, width: 10, height: 20 },
      ]);
      const read = await request(app.getHttpServer())
        .get('/posts/rich-article')
        .expect(200);
      expect(read.body.contentDocument).toEqual(imageDocument);
      expect(read.body.contentMedia).toEqual(created.body.contentMedia);
      const {
        content: _content,
        contentDocument: _document,
        contentMedia: _media,
        ...summaryPost
      } = read.body;
      persistence.bookmark.findMany.mockResolvedValue([
        { id: 'bookmark', post: summaryPost },
      ]);
      const bookmarks = await request(app.getHttpServer())
        .get('/bookmarks')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(200);
      // Lists are summaries: no body fields, cover projection only. The
      // full document/media stay on the detail response asserted above.
      expect(bookmarks.body[0].post).not.toHaveProperty('content');
      expect(bookmarks.body[0].post).not.toHaveProperty('contentDocument');
      expect(bookmarks.body[0].post).not.toHaveProperty('contentMedia');
      expect(bookmarks.body[0].post).toHaveProperty('coverImage');
      const feed = await request(app.getHttpServer()).get('/posts').expect(200);
      expect(feed.body.data[0]).not.toHaveProperty('content');
      expect(feed.body.data[0]).not.toHaveProperty('contentDocument');
      expect(feed.body.data[0]).not.toHaveProperty('contentMedia');
      expect(feed.body.data[0]).toHaveProperty('coverImage');
    });

    it('rejects deletion before remote I/O when a body image reference restricts it', async () => {
      persistence.media.findUnique.mockResolvedValue(image);
      persistence.media.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('referenced', {
          code: 'P2003',
          clientVersion: 'test-double',
        }),
      );
      await request(app.getHttpServer())
        .delete(`/media/${imageId}`)
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(409);
      expect(cloudinary.deleteImage).not.toHaveBeenCalled();
    });

    it.each([
      { label: 'missing', media: [] },
      { label: 'SVG', media: [{ ...image, format: 'svg' }] },
      { label: 'video', media: [{ ...image, resourceType: 'video' }] },
      { label: 'oversized', media: [{ ...image, bytes: 5 * 1024 * 1024 }] },
      { label: 'empty', media: [{ ...image, bytes: 0 }] },
      {
        label: 'insecure URL',
        media: [
          {
            ...image,
            url: 'http://res.cloudinary.com/test/image/upload/a.png',
          },
        ],
      },
      {
        label: 'foreign URL',
        media: [{ ...image, url: 'https://attacker.test/image.png' }],
      },
      {
        label: 'credentials',
        media: [
          {
            ...image,
            url: 'https://user:pass@res.cloudinary.com/test/image/upload/a.png',
          },
        ],
      },
      {
        label: 'non-image delivery',
        media: [
          { ...image, url: 'https://res.cloudinary.com/test/raw/upload/a.png' },
        ],
      },
    ])('rejects $label media without writing an article', async ({ media }) => {
      articleStore();
      persistence.media.findMany.mockResolvedValue(media);
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ title: 'Image article', contentDocument: imageDocument })
        .expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it('rejects foreign-owned attachments for AUTHOR but permits ADMIN', async () => {
      articleStore();
      persistence.media.findMany.mockResolvedValue([
        { ...image, ownerId: 'another-user' },
      ]);
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ title: 'Image article', contentDocument: imageDocument })
        .expect(403);
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .send({ title: 'Image article', contentDocument: imageDocument })
        .expect(201);
    });

    it.each([
      { mediaId: imageId, alt: '' },
      { mediaId: imageId, alt: '   ' },
      { mediaId: imageId, alt: 'a'.repeat(501) },
      { mediaId: 'not-a-uuid', alt: 'Image' },
      { mediaId: imageId, alt: 'Image', src: image.url },
      { mediaId: imageId, alt: 'Image', width: 10 },
      { mediaId: imageId, alt: 'Image', dir: 'rtl' },
      { mediaId: imageId, alt: 'Image', title: null },
    ])(
      'rejects unsupported image attributes %j before media lookup',
      async (attrs) => {
        await request(app.getHttpServer())
          .post('/posts')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .send({
            title: 'Image article',
            contentDocument: {
              type: 'doc',
              content: [{ type: 'image', attrs }],
            },
          })
          .expect(400);
        expect(persistence.media.findMany).not.toHaveBeenCalled();
      },
    );

    it('preserves image references on metadata edits and replaces them when editing rich content', async () => {
      articleStore();
      persistence.media.findMany.mockResolvedValue([image]);
      const token = auth('AUTHOR');
      await request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Image article', contentDocument: imageDocument })
        .expect(201);
      const metadata = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Edited' })
        .expect(200);
      expect(metadata.body.contentDocument).toEqual(imageDocument);
      const updatedDocument = {
        ...imageDocument,
        content: [imageDocument.content[1], imageDocument.content[1]],
      };
      const edited = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ contentDocument: updatedDocument })
        .expect(200);
      expect(edited.body.contentDocument).toEqual(updatedDocument);
      expect(edited.body.contentMedia).toHaveLength(1);
      const legacy = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ content: 'Literal legacy' })
        .expect(200);
      expect(legacy.body.contentDocument).toBeNull();
      expect(legacy.body.contentMedia).toEqual([]);
    });

    it.each(['USER', 'AUTHOR'])(
      'denies %s deleting someone else’s media',
      async (role) => {
        persistence.media.findUnique.mockResolvedValue({
          ...image,
          ownerId: 'another-user',
        });
        await request(app.getHttpServer())
          .delete(`/media/${imageId}`)
          .auth(auth(role), { type: 'bearer' })
          .expect(403);
        expect(persistence.media.delete).not.toHaveBeenCalled();
        expect(cloudinary.deleteImage).not.toHaveBeenCalled();
      },
    );

    it('allows ADMIN to delete unreferenced foreign media and returns 404 for missing media', async () => {
      persistence.media.findUnique.mockResolvedValue({
        ...image,
        ownerId: 'another-user',
      });
      persistence.media.delete.mockResolvedValue(image);
      cloudinary.deleteImage.mockResolvedValue({ result: 'ok' });
      const token = auth('ADMIN');
      await request(app.getHttpServer())
        .delete(`/media/${imageId}`)
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(cloudinary.deleteImage).toHaveBeenCalledWith(image.publicId);
      persistence.media.findUnique.mockResolvedValue(null);
      await request(app.getHttpServer())
        .delete(`/media/${imageId}`)
        .auth(token, { type: 'bearer' })
        .expect(404);
    });

    it('rejects a concurrent attachment/deletion conflict safely', async () => {
      articleStore();
      persistence.media.findMany.mockResolvedValue([image]);
      persistence.post.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('media vanished', {
          code: 'P2003',
          clientVersion: 'test-double',
        }),
      );
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ title: 'Image article', contentDocument: imageDocument })
        .expect(400);
    });

    it('uploads a validated PNG using existing Cloudinary I/O and returns its stable Media identity', async () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jIh8AAAAASUVORK5CYII=',
        'base64',
      );
      cloudinary.uploadImage.mockResolvedValue({
        secure_url: image.url,
        public_id: image.publicId,
        resource_type: 'image',
        format: 'png',
        bytes: png.length,
        width: 1,
        height: 1,
      });
      persistence.media.create.mockImplementation(async (args) => ({
        id: imageId,
        ...(args as { data: object }).data,
      }));
      const response = await request(app.getHttpServer())
        .post('/media/images')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .attach('file', png, {
          filename: 'image.png',
          contentType: 'image/png',
        })
        .expect(201);
      expect(response.body.id).toBe(imageId);
      expect(response.body.ownerId).toBe('user-1');
      expect(response.body.url).toBe(image.url);
    });

    it('rejects spoofed image bytes and oversized uploads before Cloudinary', async () => {
      const token = auth('AUTHOR');
      await request(app.getHttpServer())
        .post('/media/images')
        .auth(token, { type: 'bearer' })
        .attach(
          'file',
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
          { filename: 'fake.png', contentType: 'image/png' },
        )
        .expect(422);
      await request(app.getHttpServer())
        .post('/media/images')
        .auth(token, { type: 'bearer' })
        .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), {
          filename: 'large.png',
          contentType: 'image/png',
        })
        .expect(413);
      expect(cloudinary.uploadImage).not.toHaveBeenCalled();
    });

    it('requires authentication for upload and deletion', async () => {
      await request(app.getHttpServer()).post('/media/images').expect(401);
      await request(app.getHttpServer())
        .delete(`/media/${imageId}`)
        .expect(401);
      expect(cloudinary.uploadImage).not.toHaveBeenCalled();
      expect(cloudinary.deleteImage).not.toHaveBeenCalled();
    });

    it('keeps a referenced previous avatar after successful replacement without deleting the shared asset', async () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jIh8AAAAASUVORK5CYII=',
        'base64',
      );
      persistence.user.findUnique.mockResolvedValue({
        id: 'user-1',
        avatarMedia: { id: imageId, publicId: image.publicId },
      });
      persistence.user.update.mockResolvedValue({
        ...safeUser,
        avatarUrl: 'https://res.cloudinary.com/test/image/upload/new.png',
      });
      persistence.media.findUnique.mockResolvedValue(image);
      persistence.media.create.mockResolvedValue({
        id: 'new-media',
        url: 'https://res.cloudinary.com/test/image/upload/new.png',
      });
      persistence.media.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('referenced', {
          code: 'P2003',
          clientVersion: 'test-double',
        }),
      );
      cloudinary.uploadImage.mockResolvedValue({
        secure_url: 'https://res.cloudinary.com/test/image/upload/new.png',
        public_id: 'new-media',
        resource_type: 'image',
        format: 'png',
        bytes: 128,
      });
      const response = await request(app.getHttpServer())
        .patch('/media/avatar')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .attach('file', png, {
          filename: 'image.png',
          contentType: 'image/png',
        })
        .expect(200);
      expect(response.body.avatarUrl).toBe(
        'https://res.cloudinary.com/test/image/upload/new.png',
      );
      expect(cloudinary.deleteImage).not.toHaveBeenCalled();
    });

    describe('Avatar removal (Issue #52)', () => {
      const avatarUser = {
        id: 'user-1',
        email: 'reader@example.com',
        username: 'reader',
        name: 'Reader',
        avatarUrl: null as string | null,
        createdAt: new Date('2020-01-01'),
        updatedAt: new Date('2020-01-01'),
        role: { name: 'USER' },
      };
      it('clears both avatar fields in one update and deletes unshared media', async () => {
        persistence.user.findUnique.mockResolvedValue({
          id: 'user-1',
          avatarMedia: { id: imageId, publicId: image.publicId },
        });
        persistence.user.update.mockResolvedValue(avatarUser);
        persistence.media.findUnique.mockResolvedValue(image);
        persistence.media.delete.mockResolvedValue(image);
        cloudinary.deleteImage.mockResolvedValue({ result: 'ok' });
        const response = await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(200);
        expect(response.body).toMatchObject({
          id: 'user-1',
          email: 'reader@example.com',
          username: 'reader',
          name: 'Reader',
          avatarUrl: null,
          role: { name: 'USER' },
        });
        expect(response.body).not.toHaveProperty('emailVerified');
        expect(persistence.user.update).toHaveBeenCalledWith({
          where: { id: 'user-1', avatarMediaId: imageId },
          data: { avatarMediaId: null, avatarUrl: null },
          select: expect.objectContaining({
            id: true,
            email: true,
            username: true,
            name: true,
            avatarUrl: true,
          }),
        });
        expect(cloudinary.deleteImage).toHaveBeenCalledWith(image.publicId);
      });
      it('is idempotent when no avatar is set and preserves other fields', async () => {
        persistence.user.findUnique
          .mockResolvedValueOnce({ id: 'user-1', avatarMedia: null })
          .mockResolvedValueOnce(avatarUser);
        const response = await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('USER'), { type: 'bearer' })
          .expect(200);
        expect(response.body.name).toBe('Reader');
        expect(response.body.avatarUrl).toBeNull();
        // A no-avatar removal must not write, so a concurrent upload survives.
        expect(persistence.user.update).not.toHaveBeenCalled();
        expect(persistence.media.delete).not.toHaveBeenCalled();
        expect(cloudinary.deleteImage).not.toHaveBeenCalled();
      });
      it('does not clear a concurrently replaced avatar', async () => {
        persistence.user.findUnique
          .mockResolvedValueOnce({
            id: 'user-1',
            avatarMedia: { id: imageId, publicId: image.publicId },
          })
          // The user still exists, so the failed condition is a real conflict.
          .mockResolvedValueOnce({ id: 'user-1' });
        persistence.user.update.mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('no matching avatar', {
            code: 'P2025',
            clientVersion: 'test-double',
          }),
        );
        await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(409);
        expect(persistence.user.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'user-1', avatarMediaId: imageId },
          }),
        );
        // The replacement's new media must be neither cleared nor deleted.
        expect(persistence.media.delete).not.toHaveBeenCalled();
        expect(cloudinary.deleteImage).not.toHaveBeenCalled();
      });
      it('returns 404 when the user disappears during removal', async () => {
        persistence.user.findUnique
          .mockResolvedValueOnce({
            id: 'user-1',
            avatarMedia: { id: imageId, publicId: image.publicId },
          })
          .mockResolvedValueOnce(null);
        persistence.user.update.mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('no user', {
            code: 'P2025',
            clientVersion: 'test-double',
          }),
        );
        await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(404);
        expect(persistence.media.delete).not.toHaveBeenCalled();
      });
      it('requires authentication and allows any authenticated role', async () => {
        await request(app.getHttpServer()).delete('/media/avatar').expect(401);
        expect(persistence.user.findUnique).not.toHaveBeenCalled();
        persistence.user.findUnique.mockResolvedValue({
          id: 'user-1',
          avatarMedia: { id: imageId, publicId: image.publicId },
        });
        persistence.user.update.mockResolvedValue(avatarUser);
        persistence.media.findUnique.mockResolvedValue(image);
        persistence.media.delete.mockResolvedValue(image);
        await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('USER'), { type: 'bearer' })
          .expect(200);
      });
      it('retains avatar media referenced by an article body or cover', async () => {
        persistence.user.findUnique.mockResolvedValue({
          id: 'user-1',
          avatarMedia: { id: imageId, publicId: image.publicId },
        });
        persistence.user.update.mockResolvedValue(avatarUser);
        persistence.media.findUnique.mockResolvedValue(image);
        persistence.media.delete.mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('referenced', {
            code: 'P2003',
            clientVersion: 'test-double',
          }),
        );
        const response = await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(200);
        expect(response.body.avatarUrl).toBeNull();
        expect(cloudinary.deleteImage).not.toHaveBeenCalled();
      });
      it('keeps the avatar removed when remote cleanup fails', async () => {
        persistence.user.findUnique.mockResolvedValue({
          id: 'user-1',
          avatarMedia: { id: imageId, publicId: image.publicId },
        });
        persistence.user.update.mockResolvedValue(avatarUser);
        persistence.media.findUnique.mockResolvedValue(image);
        persistence.media.delete.mockResolvedValue(image);
        cloudinary.deleteImage.mockRejectedValue(new Error('Cloudinary timeout'));
        const response = await request(app.getHttpServer())
          .delete('/media/avatar')
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(200);
        expect(response.body.avatarUrl).toBeNull();
        expect(cloudinary.deleteImage).toHaveBeenCalledWith(image.publicId);
      });
      it('documents the removal contract', async () => {
        const response = await request(app.getHttpServer())
          .get('/api-json')
          .expect(200);
        const operation = response.body.paths['/media/avatar'].delete;
        expect(operation.responses['200']).toBeDefined();
        expect(operation.responses['401']).toBeDefined();
        expect(operation.responses['404']).toBeDefined();
        expect(operation.responses['409']).toBeDefined();
        expect(operation.security).toEqual([{ 'access-token': [] }]);
      });
    });

    it('round-trips canonical JSON through creation, private detail, public detail and edit while deriving search text', async () => {
      articleStore();
      const token = auth('AUTHOR');
      const created = await request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'Rich article',
          contentDocument: document,
          status: 'PUBLISHED',
          categoryIds: [categoryId],
        })
        .expect(201);
      expect(created.body.contentDocument).toEqual(document);
      expect(created.body.content).toBe('Heading\nSearchable words');
      const own = await request(app.getHttpServer())
        .get('/posts/mine/rich-post')
        .auth(token, { type: 'bearer' })
        .expect(200);
      const published = await request(app.getHttpServer())
        .get('/posts/rich-article')
        .expect(200);
      expect(own.body.contentDocument).toEqual(document);
      expect(published.body.contentDocument).toEqual(document);
      const edited = {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Edited plain projection' }],
          },
        ],
      };
      const updated = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ contentDocument: edited })
        .expect(200);
      expect(updated.body.contentDocument).toEqual(edited);
      expect(updated.body.content).toBe('Edited plain projection');
      const listed = await request(app.getHttpServer())
        .get('/posts')
        .expect(200);
      expect(listed.body.data[0].title).toBe('Rich article');
      // Feed rows are summaries: the body only comes from detail/write.
      expect(listed.body.data[0]).not.toHaveProperty('contentDocument');
      expect(listed.body.data[0]).not.toHaveProperty('content');
    });

    it('rejects excessively deep raw JSON safely before DTO transformation', async () => {
      let node: object = { type: 'paragraph' };
      for (let depth = 0; depth < 2000; depth++)
        node = { type: 'blockquote', content: [node] };
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({
          title: 'Too deep',
          contentDocument: { type: 'doc', content: [node] },
        })
        .expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    const textDocument = (text: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    const createDocument = (contentDocument: unknown) =>
      request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ title: 'Rich article', contentDocument });

    it('preserves lists, blockquotes, inline/code-block text, links, directions and text marks exactly', async () => {
      articleStore();
      const formatted = {
        type: 'doc',
        attrs: { dir: 'rtl' },
        content: [
          {
            type: 'heading',
            attrs: { level: 3, dir: 'rtl' },
            content: [
              {
                type: 'text',
                text: 'عنوان',
                marks: [{ type: 'bold' }, { type: 'italic' }],
              },
            ],
          },
          {
            type: 'bulletList',
            attrs: { dir: 'rtl' },
            content: [
              {
                type: 'listItem',
                attrs: { dir: 'rtl' },
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'First' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Second' }],
                  },
                  {
                    type: 'orderedList',
                    attrs: { start: 3, type: 'I', dir: 'rtl' },
                    content: [
                      {
                        type: 'listItem',
                        content: [
                          {
                            type: 'paragraph',
                            content: [{ type: 'text', text: 'Nested' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            type: 'blockquote',
            attrs: { dir: 'auto' },
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Quoted' }],
              },
            ],
          },
          {
            type: 'codeBlock',
            attrs: { dir: 'ltr', language: 'typescript' },
            content: [{ type: 'text', text: 'const n = 123;\n// فارسی ۱۲۳' }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Inline ' },
              { type: 'text', text: 'code', marks: [{ type: 'code' }] },
              { type: 'hardBreak', attrs: { dir: 'rtl' } },
              {
                type: 'text',
                text: 'Guide',
                marks: [
                  {
                    type: 'link',
                    attrs: {
                      href: 'https://example.test/guide',
                      target: '_blank',
                      rel: 'noopener noreferrer nofollow',
                      class: null,
                      title: null,
                    },
                  },
                ],
              },
            ],
          },
        ],
      };
      const response = await createDocument(formatted).expect(201);
      expect(response.body.contentDocument).toEqual(formatted);
      expect(response.body.content).toBe(
        'عنوان\nFirst\nSecond\nNested\nQuoted\nconst n = 123;\n// فارسی ۱۲۳\nInline code\nGuide',
      );
    });

    it.each([
      { label: 'null', document: null },
      { label: 'serialized JSON', document: JSON.stringify(document) },
      { label: 'array root', document: [] },
      { label: 'wrong root', document: { type: 'paragraph' } },
      { label: 'empty doc', document: { type: 'doc', content: [] } },
      {
        label: 'unknown node',
        document: { type: 'doc', content: [{ type: 'table' }] },
      },
      {
        label: 'image',
        document: {
          type: 'doc',
          content: [
            { type: 'image', attrs: { src: 'https://example.test/image.png' } },
          ],
        },
      },
      {
        label: 'raw HTML attribute',
        document: {
          type: 'doc',
          content: [{ type: 'paragraph', attrs: { onclick: 'unsafe' } }],
        },
      },
      {
        label: 'heading level',
        document: {
          type: 'doc',
          content: [{ type: 'heading', attrs: { level: 1 } }],
        },
      },
      {
        label: 'heading string level',
        document: {
          type: 'doc',
          content: [{ type: 'heading', attrs: { level: '2' } }],
        },
      },
      {
        label: 'invalid child',
        document: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'paragraph' }] }],
        },
      },
      {
        label: 'marked code block text',
        document: {
          type: 'doc',
          content: [
            {
              type: 'codeBlock',
              content: [
                { type: 'text', text: 'Code', marks: [{ type: 'bold' }] },
              ],
            },
          ],
        },
      },
      {
        label: 'list without items',
        document: {
          type: 'doc',
          content: [{ type: 'bulletList', content: [{ type: 'paragraph' }] }],
        },
      },
      {
        label: 'invalid list item',
        document: {
          type: 'doc',
          content: [
            {
              type: 'orderedList',
              content: [
                {
                  type: 'listItem',
                  content: [{ type: 'heading', attrs: { level: 2 } }],
                },
              ],
            },
          ],
        },
      },
      {
        label: 'invalid start',
        document: {
          type: 'doc',
          content: [
            {
              type: 'orderedList',
              attrs: { start: -1 },
              content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
            },
          ],
        },
      },
      {
        label: 'invalid direction',
        document: {
          type: 'doc',
          attrs: { dir: ['rtl'] },
          content: [{ type: 'paragraph' }],
        },
      },
      { label: 'empty text', document: textDocument('') },
      { label: 'NUL text', document: textDocument('bad\u0000text') },
      { label: 'unpaired surrogate', document: textDocument('bad\ud800text') },
      {
        label: 'unknown field',
        document: { ...document, version: 'fixture-preview' },
      },
      {
        label: 'preview envelope',
        document: { format: 'tiptap-ui-proposal-1', document },
      },
    ])(
      'rejects $label rich documents before writes',
      async ({ document: invalid }) => {
        await createDocument(invalid).expect(400);
        expect(persistence.post.create).not.toHaveBeenCalled();
        expect(persistence.post.findUnique).not.toHaveBeenCalled();
      },
    );

    it.each([
      { marks: [{ type: 'strike' }] },
      { marks: [{ type: 'underline' }] },
      { marks: [{ type: 'textStyle' }] },
      { marks: [{ type: 'bold', attrs: { style: 'color:red' } }] },
      { marks: [{ type: 'bold' }, { type: 'bold' }] },
      { marks: [{ type: 'code' }, { type: 'bold' }] },
    ])(
      'rejects unsupported or incompatible marks $marks',
      async ({ marks }) => {
        await createDocument({
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Marked', marks }],
            },
          ],
        }).expect(400);
        expect(persistence.post.create).not.toHaveBeenCalled();
      },
    );

    it.each([
      'javascript:alert(1)',
      'data:text/html,unsafe',
      'blob:unsafe',
      'file:///tmp/test',
      'mailto:user@example.test',
      '/relative',
      '//example.test',
      'https://user:pass@example.test',
      'https://example.test/\nunsafe',
    ])('rejects unsafe or unsupported link %s', async (href) => {
      await createDocument({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Link',
                marks: [{ type: 'link', attrs: { href } }],
              },
            ],
          },
        ],
      }).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it.each([
      { target: 'named-window' },
      { target: '_blank', rel: null },
      { rel: 'opener' },
      { class: 'unsafe-class' },
      { onclick: 'unsafe' },
      { title: 'x'.repeat(257) },
    ])('rejects unsafe link attributes %j', async (attrs) => {
      await createDocument({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Link',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://example.test', ...attrs },
                  },
                ],
              },
            ],
          },
        ],
      }).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it('rejects prototype keys from the raw document before transformation can discard them', async () => {
      const hostile: unknown = JSON.parse(
        '{"type":"doc","attrs":{"__proto__":{"injected":true}},"content":[{"type":"paragraph"}]}',
      );
      await createDocument(hostile).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it('bounds serialized UTF-8 bytes, structural depth and node/mark count', async () => {
      articleStore();
      const overhead = Buffer.byteLength(JSON.stringify(textDocument('')));
      const boundary = textDocument('a'.repeat(262144 - overhead));
      await createDocument(boundary).expect(201);
      await createDocument(textDocument('a'.repeat(262145 - overhead))).expect(
        400,
      );
      await createDocument(textDocument('ی'.repeat(131072))).expect(400);
      const nested = (levels: number) => {
        let node: object = {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Nested' }],
        };
        for (let i = 0; i < levels; i++)
          node = { type: 'blockquote', content: [node] };
        return { type: 'doc', content: [node] };
      };
      await createDocument(nested(13)).expect(201);
      await createDocument(nested(14)).expect(400);
      await createDocument({
        type: 'doc',
        content: Array.from({ length: 7999 }, () => ({ type: 'paragraph' })),
      }).expect(201);
      await createDocument({
        type: 'doc',
        content: Array.from({ length: 8000 }, () => ({ type: 'paragraph' })),
      }).expect(400);
    });

    it('never parses legacy strings, preserves omitted content, and clears JSON on explicit legacy replacement', async () => {
      articleStore();
      const token = auth('AUTHOR');
      const literal =
        '{"type":"doc","content":[]} <script>literal only</script> ۱۲۳';
      const old = await request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'Legacy',
          content: literal,
          status: 'PUBLISHED',
          categoryIds: [categoryId],
        })
        .expect(201);
      expect(old.body.content).toBe(literal);
      expect(old.body.contentDocument).toBeNull();
      const rich = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ contentDocument: document })
        .expect(200);
      const metadata = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Title only' })
        .expect(200);
      expect(metadata.body.contentDocument).toEqual(document);
      expect(metadata.body.content).toBe(rich.body.content);
      const legacy = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ content: literal })
        .expect(200);
      expect(legacy.body.content).toBe(literal);
      expect(legacy.body.contentDocument).toBeNull();
      const published = await request(app.getHttpServer())
        .get('/posts/legacy')
        .expect(200);
      expect(published.body.content).toBe(literal);
      const largeLegacy = 'x'.repeat(70000);
      const retainedPolicy = await request(app.getHttpServer())
        .patch('/posts/rich-post')
        .auth(token, { type: 'bearer' })
        .send({ content: largeLegacy })
        .expect(200);
      expect(retainedPolicy.body.content).toBe(largeLegacy);
    });

    it('rejects ambiguous content sources, explicit nulls and malformed transport JSON', async () => {
      articleStore();
      const token = auth('AUTHOR');
      for (const input of [
        { title: 'Missing' },
        { title: 'Both', content: 'text', contentDocument: document },
        { title: 'Null', content: null },
      ]) {
        await request(app.getHttpServer())
          .post('/posts')
          .auth(token, { type: 'bearer' })
          .send(input)
          .expect(400);
      }
      for (const input of [
        { content: 'text', contentDocument: document },
        { contentDocument: null },
        { content: null },
      ]) {
        await request(app.getHttpServer())
          .patch('/posts/rich-post')
          .auth(token, { type: 'bearer' })
          .send(input)
          .expect(400);
      }
      await request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .set('Content-Type', 'application/json')
        .send('{"title":')
        .expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
      expect(persistence.post.update).not.toHaveBeenCalled();
    });

    it('searches derived text across inline marks without indexing JSON metadata or link attributes', async () => {
      articleStore();
      const rich = {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Need', marks: [{ type: 'bold' }] },
              { type: 'text', text: 'leWord', marks: [{ type: 'italic' }] },
              {
                type: 'text',
                text: ' Guide',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://example.test/secret-keyword' },
                  },
                ],
              },
            ],
          },
        ],
      };
      await request(app.getHttpServer())
        .post('/posts')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({
          title: 'Search article',
          status: 'PUBLISHED',
          categoryIds: [categoryId],
          contentDocument: rich,
        })
        .expect(201);
      const found = await request(app.getHttpServer())
        .get('/posts?search=NeedleWord')
        .expect(200);
      expect(found.body.meta.total).toBe(1);
      expect(found.body.data[0].title).toBe('Search article');
      expect(found.body.data[0]).not.toHaveProperty('content');
      for (const term of ['secret-keyword', 'paragraph']) {
        const absent = await request(app.getHttpServer())
          .get('/posts')
          .query({ search: term })
          .expect(200);
        expect(absent.body).toMatchObject({
          data: [],
          meta: { total: 0, totalPages: 0 },
        });
      }
    });

    it('documents mutually exclusive content inputs and recursive nullable response JSON', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const api: OpenAPIObject = response.body;
      const create = api.paths['/posts'].post!.requestBody;
      expect(create).toMatchObject({
        content: {
          'application/json': { schema: { oneOf: expect.any(Array) } },
        },
      });
      const flatten = (schema: SchemaObject): SchemaObject => ({
        ...schema,
        properties: Object.assign(
          {},
          ...(schema.allOf ?? []).map(
            (part) =>
              flatten(
                ('$ref' in part
                  ? api.components!.schemas![part.$ref.split('/').pop()!]
                  : part) as SchemaObject,
              ).properties ?? {},
          ),
          schema.properties ?? {},
        ),
      });
      const post = flatten(
        api.components!.schemas!.PostDetailResponseDto as SchemaObject,
      );
      expect(post.properties!.content).toMatchObject({ type: 'string' });
      expect(post.properties!.contentDocument).toMatchObject({
        nullable: true,
      });
      expect(JSON.stringify(post.properties!.contentDocument)).toContain(
        '#/components/schemas/TiptapDocumentDto',
      );
      const nodes = api.components!.schemas!.TiptapNodeDto as SchemaObject;
      expect((nodes.properties!.type as SchemaObject).enum).toContain('image');
      expect(post.properties!.contentMedia).toMatchObject({
        type: 'array',
        items: { $ref: '#/components/schemas/ContentMediaResponseDto' },
      });
      const media = api.components!.schemas!
        .ContentMediaResponseDto as SchemaObject;
      expect(Object.keys(media.properties!).sort()).toEqual([
        'height',
        'id',
        'url',
        'width',
      ]);
      expect(
        api.paths['/media/{mediaId}'].delete!.responses['409'],
      ).toBeDefined();
      expect(api.paths['/media/images'].post!.responses['413']).toBeDefined();
      expect(nodes.properties!.content).toMatchObject({
        type: 'array',
        items: { $ref: '#/components/schemas/TiptapNodeDto' },
      });
    });

    it.each(['anonymous', 'USER'])(
      'preserves create permissions for rich content submitted by %s',
      async (role) => {
        const operation = request(app.getHttpServer()).post('/posts');
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation
          .send({ title: 'Rich', contentDocument: document })
          .expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.post.create).not.toHaveBeenCalled();
      },
    );
  });

  describe('Optional article cover images', () => {
    const categoryId = '33333333-3333-4333-8333-333333333333';
    const coverId = '11111111-1111-4111-8111-111111111111';
    const coverMedia = {
      id: coverId,
      ownerId: 'user-1',
      resourceType: 'image',
      format: 'png',
      bytes: 128,
      width: 320,
      height: 180,
      publicId: 'kia-blog/cover',
      url: 'https://res.cloudinary.com/test/image/upload/v1/kia-blog/cover.png',
    };
    const coverId2 = '22222222-2222-4222-8222-222222222222';
    const coverMedia2 = {
      id: coverId2,
      ownerId: 'user-1',
      resourceType: 'image',
      format: 'jpg',
      bytes: 200,
      width: 640,
      height: 360,
      publicId: 'kia-blog/cover2',
      url: 'https://res.cloudinary.com/test/image/upload/v1/kia-blog/cover2.jpg',
    };
    const bodyDocument = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }],
    };
    const coverStore = () => {
      let saved: Record<string, unknown> | undefined;
      const detail = () =>
        saved
          ? {
              ...structuredClone(saved),
              author: {
                id: 'user-1',
                username: 'reader',
                name: 'Reader',
                avatarUrl: null,
              },
            }
          : null;
      persistence.post.create.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        const fields = Object.fromEntries(
          Object.entries(data)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [key, structuredClone(value)]),
        );
        const relation = (input: unknown) =>
          ((input as { connect?: Array<{ id: string }> } | undefined)?.connect ??
            []).map(({ id }) => ({ id }));
        saved = {
          id: 'cover-post',
          createdAt: new Date('2020-01-01'),
          updatedAt: new Date('2020-01-01'),
          status: 'DRAFT',
          publishedAt: null,
          ...fields,
          categories: relation(data.categories),
          tags: relation(data.tags),
        };
        return detail();
      });
      persistence.post.update.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        for (const [key, value] of Object.entries(data)) {
          if (value === undefined) continue;
          if (key === 'categories' || key === 'tags') {
            const set = (value as { set?: Array<{ id: string }> }).set ?? [];
            saved![key] = set.map(({ id }) => ({ id }));
            continue;
          }
          saved![key] = structuredClone(value);
        }
        return detail();
      });
      persistence.post.findUnique.mockImplementation(async (args) =>
        (args as { where: { slug?: string } }).where.slug ? null : detail(),
      );
      persistence.post.findFirst.mockImplementation(async () =>
        saved?.status === 'PUBLISHED' ? detail() : null,
      );
      const matches = (args: unknown) => {
        const { where } = (args ?? {}) as { where?: { status?: string } };
        return !!saved && (!where?.status || saved.status === where.status);
      };
      persistence.post.findMany.mockImplementation(async (args) => {
        if (!matches(args)) return [];
        const row = detail() as Record<string, unknown>;
        // Respect a Prisma select projection like the real client does, so
        // list endpoints cannot leak body fields the query did not select.
        const select = (args as { select?: Record<string, unknown> }).select;
        if (!select) return [row];
        return [
          Object.fromEntries(
            Object.keys(select)
              .filter((key) => key in row)
              .map((key) => [key, row[key]]),
          ),
        ];
      });
      persistence.post.count.mockImplementation(async (args) =>
        matches(args) ? 1 : 0,
      );
      return { detail };
    };
    const createWithCover = (token: string, body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .send(body);

    it('creates a post with a validated cover and resolves its safe card image', async () => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue(coverMedia);
      persistence.media.findMany.mockResolvedValue([coverMedia]);
      const created = await createWithCover(auth('AUTHOR'), {
        title: 'Cover article',
        contentDocument: bodyDocument,
        status: 'PUBLISHED',
        categoryIds: [categoryId],
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(201);
      expect(created.body.coverImage).toEqual({
        id: coverId,
        url: coverMedia.url,
        width: 320,
        height: 180,
        alt: 'A cover',
      });
      expect(created.body.contentMedia).toEqual([]);
      expect(created.body).not.toHaveProperty('coverAlt');
      expect(created.body).not.toHaveProperty('coverMediaId');
      const read = await request(app.getHttpServer())
        .get('/posts/cover-article')
        .expect(200);
      expect(read.body.coverImage).toEqual(created.body.coverImage);
      expect(read.body).not.toHaveProperty('coverAlt');
      expect(read.body).not.toHaveProperty('coverMediaId');
      const feed = await request(app.getHttpServer()).get('/posts').expect(200);
      expect(feed.body.data[0].coverImage).toEqual(created.body.coverImage);
      expect(feed.body.data[0]).not.toHaveProperty('coverAlt');
      expect(feed.body.data[0]).not.toHaveProperty('coverMediaId');
    });

    it('returns a null cover for posts without one, including legacy content', async () => {
      coverStore();
      const created = await createWithCover(auth('AUTHOR'), {
        title: 'Plain article',
        contentDocument: bodyDocument,
        status: 'PUBLISHED',
        categoryIds: [categoryId],
      }).expect(201);
      expect(created.body.coverImage).toBeNull();
      expect(created.body).not.toHaveProperty('coverMediaId');
      expect(created.body).not.toHaveProperty('coverAlt');
      const read = await request(app.getHttpServer())
        .get('/posts/plain-article')
        .expect(200);
      expect(read.body.coverImage).toBeNull();
    });

    it.each([
      { label: 'alt without media id', body: { coverAlt: 'A cover' } },
      { label: 'media id without alt', body: { coverMediaId: coverId } },
      { label: 'blank alt', body: { coverMediaId: coverId, coverAlt: '   ' } },
      {
        label: 'oversized alt',
        body: { coverMediaId: coverId, coverAlt: 'a'.repeat(501) },
      },
      { label: 'invalid media id', body: { coverMediaId: 'not-a-uuid', coverAlt: 'Alt' } },
    ])('rejects $label before writing a post', async ({ body }) => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue(coverMedia);
      await createWithCover(auth('AUTHOR'), {
        title: 'Cover article',
        contentDocument: bodyDocument,
        ...body,
      }).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it.each([
      { label: 'missing', media: null },
      { label: 'SVG', media: { ...coverMedia, format: 'svg' } },
      { label: 'video', media: { ...coverMedia, resourceType: 'video' } },
      {
        label: 'insecure URL',
        media: { ...coverMedia, url: 'http://res.cloudinary.com/test/image/upload/a.png' },
      },
      {
        label: 'foreign URL',
        media: { ...coverMedia, url: 'https://attacker.test/image.png' },
      },
    ])('rejects $label cover media without writing', async ({ media }) => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue(media);
      await createWithCover(auth('AUTHOR'), {
        title: 'Cover article',
        contentDocument: bodyDocument,
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it('rejects a foreign-owned cover for AUTHOR but permits ADMIN', async () => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue({
        ...coverMedia,
        ownerId: 'another-user',
      });
      await createWithCover(auth('AUTHOR'), {
        title: 'Cover article',
        contentDocument: bodyDocument,
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(403);
      await createWithCover(auth('ADMIN'), {
        title: 'Cover article',
        contentDocument: bodyDocument,
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(201);
    });

    it('replaces, removes and preserves the cover across updates', async () => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue(coverMedia);
      const token = auth('AUTHOR');
      await createWithCover(token, {
        title: 'Cover article',
        contentDocument: bodyDocument,
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(201);
      persistence.media.findUnique.mockResolvedValue(coverMedia2);
      const replaced = await request(app.getHttpServer())
        .patch('/posts/cover-post')
        .auth(token, { type: 'bearer' })
        .send({ coverMediaId: coverId2, coverAlt: 'New cover' })
        .expect(200);
      expect(replaced.body.coverImage).toEqual({
        id: coverId2,
        url: coverMedia2.url,
        width: 640,
        height: 360,
        alt: 'New cover',
      });
      const preserved = await request(app.getHttpServer())
        .patch('/posts/cover-post')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Renamed' })
        .expect(200);
      expect(preserved.body.coverImage).toEqual(replaced.body.coverImage);
      expect(replaced.body).not.toHaveProperty('coverMediaId');
      expect(replaced.body).not.toHaveProperty('coverAlt');
      expect(preserved.body).not.toHaveProperty('coverMediaId');
      expect(preserved.body).not.toHaveProperty('coverAlt');
      const removed = await request(app.getHttpServer())
        .patch('/posts/cover-post')
        .auth(token, { type: 'bearer' })
        .send({ coverMediaId: null })
        .expect(200);
      expect(removed.body.coverImage).toBeNull();
      expect(removed.body).not.toHaveProperty('coverMediaId');
      expect(removed.body).not.toHaveProperty('coverAlt');
    });

    it('rejects a replacement cover without alt before writing', async () => {
      coverStore();
      persistence.media.findUnique.mockResolvedValue(coverMedia);
      const token = auth('AUTHOR');
      await createWithCover(token, {
        title: 'Cover article',
        contentDocument: bodyDocument,
        coverMediaId: coverId,
        coverAlt: 'A cover',
      }).expect(201);
      await request(app.getHttpServer())
        .patch('/posts/cover-post')
        .auth(token, { type: 'bearer' })
        .send({ coverMediaId: coverId2 })
        .expect(400);
    });

    it('blocks deletion of a cover-referenced media with 409 before remote I/O', async () => {
      persistence.media.findUnique.mockResolvedValue(coverMedia);
      persistence.media.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('referenced', {
          code: 'P2003',
          clientVersion: 'test-double',
        }),
      );
      await request(app.getHttpServer())
        .delete(`/media/${coverId}`)
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(409);
      expect(cloudinary.deleteImage).not.toHaveBeenCalled();
    });

    it('documents the optional cover contract in the OpenAPI schema', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const api: OpenAPIObject = response.body;
      const create = api.components!.schemas!.CreatePostDto as SchemaObject;
      expect(create.properties!.coverMediaId).toMatchObject({
        type: 'string',
        format: 'uuid',
      });
      expect(create.properties!.coverAlt).toMatchObject({ type: 'string' });
      const update = api.components!.schemas!.UpdatePostDto as SchemaObject;
      expect(update.properties!.coverMediaId).toMatchObject({
        type: 'string',
        format: 'uuid',
        nullable: true,
      });
      const flatten = (schema: SchemaObject): SchemaObject => ({
        ...schema,
        properties: Object.assign(
          {},
          ...(schema.allOf ?? []).map(
            (part) =>
              flatten(
                ('$ref' in part
                  ? api.components!.schemas![part.$ref.split('/').pop()!]
                  : part) as SchemaObject,
              ).properties ?? {},
          ),
          schema.properties ?? {},
        ),
      });
      const post = flatten(
        api.components!.schemas!.PostDetailResponseDto as SchemaObject,
      );
      expect(post.properties).not.toHaveProperty('coverMediaId');
      expect(post.properties).not.toHaveProperty('coverAlt');
      expect(post.properties!.coverImage).toMatchObject({ nullable: true });
      expect(JSON.stringify(post.properties!.coverImage)).toContain(
        '#/components/schemas/CoverImageResponseDto',
      );
      const cover = flatten(
        api.components!.schemas!.CoverImageResponseDto as SchemaObject,
      );
      expect(Object.keys(cover.properties!).sort()).toEqual([
        'alt',
        'height',
        'id',
        'url',
        'width',
      ]);
    });
  });

  describe('Publication category invariant and ADMIN-only deletion', () => {
    const categoryId = '33333333-3333-4333-8333-333333333333';
    const otherCategoryId = '44444444-4444-4444-8444-444444444444';
    const body = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
      ],
    };
    // Faithful store: relations model connect/set so invariants see real state.
    // An optional initial record simulates pre-existing (legacy) rows.
    const store = (initial?: Record<string, unknown>) => {
      let saved: Record<string, unknown> | undefined = initial;
      const detail = () =>
        saved
          ? {
              ...structuredClone(saved),
              author: {
                id: 'user-1',
                username: 'reader',
                name: 'Reader',
                avatarUrl: null,
              },
            }
          : null;
      persistence.post.create.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        const connect = (input: unknown) =>
          ((input as { connect?: Array<{ id: string }> } | undefined)
            ?.connect ?? []).map(({ id }) => ({ id }));
        saved = {
          id: 'invariant-post',
          createdAt: new Date('2020-01-01'),
          updatedAt: new Date('2020-01-01'),
          status: 'DRAFT',
          publishedAt: null,
          contentDocument: null,
          ...Object.fromEntries(
            Object.entries(data)
              .filter(
                ([key, value]) =>
                  value !== undefined &&
                  key !== 'categories' &&
                  key !== 'tags',
              )
              .map(([key, value]) => [key, structuredClone(value)]),
          ),
          categories: connect(data.categories),
          tags: connect(data.tags),
        };
        return detail();
      });
      persistence.post.update.mockImplementation(async (args) => {
        const { data } = args as { data: Record<string, unknown> };
        for (const [key, value] of Object.entries(data)) {
          if (value === undefined) continue;
          if (key === 'categories' || key === 'tags') {
            const set = (value as { set?: Array<{ id: string }> }).set ?? [];
            saved![key] = set.map(({ id }) => ({ id }));
            continue;
          }
          saved![key] =
            key === 'contentDocument' && value === Prisma.DbNull
              ? null
              : structuredClone(value);
        }
        return detail();
      });
      persistence.post.findUnique.mockImplementation(async (args) =>
        (args as { where: { slug?: string } }).where.slug ? null : detail(),
      );
      persistence.post.findFirst.mockImplementation(async () =>
        saved?.status === 'PUBLISHED' ? detail() : null,
      );
      const matches = (args: unknown) => {
        const { where } = (args ?? {}) as { where?: { status?: string } };
        return !!saved && (!where?.status || saved.status === where.status);
      };
      persistence.post.findMany.mockImplementation(async (args) => {
        if (!matches(args)) return [];
        const row = detail() as Record<string, unknown>;
        // Respect a Prisma select projection like the real client does, so
        // list endpoints cannot leak body fields the query did not select.
        const select = (args as { select?: Record<string, unknown> }).select;
        if (!select) return [row];
        return [
          Object.fromEntries(
            Object.keys(select)
              .filter((key) => key in row)
              .map((key) => [key, row[key]]),
          ),
        ];
      });
      persistence.post.count.mockImplementation(async (args) =>
        matches(args) ? 1 : 0,
      );
      return {
        read: () => structuredClone(saved) as Record<string, unknown>,
      };
    };
    const createPost = (token: string, extra: Record<string, unknown> = {}) =>
      request(app.getHttpServer())
        .post('/posts')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Invariant article', contentDocument: body, ...extra });

    it('publishes a draft only with at least one connected category', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token, { categoryIds: [categoryId] }).expect(201);
      const published = await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ status: 'PUBLISHED' })
        .expect(200);
      expect(published.body.status).toBe('PUBLISHED');
      expect(published.body.publishedAt).toEqual(expect.any(String));
    });

    it.each([
      { label: 'no categories supplied', categoryIds: undefined },
      { label: 'an empty category list', categoryIds: [] },
    ])(
      'rejects DRAFT to PUBLISHED without $label',
      async ({ categoryIds }) => {
        store();
        const token = auth('AUTHOR');
        await createPost(token).expect(201);
        await request(app.getHttpServer())
          .patch('/posts/invariant-post')
          .auth(token, { type: 'bearer' })
          .send({
            status: 'PUBLISHED',
            ...(categoryIds === undefined ? {} : { categoryIds }),
          })
          .expect(400);
        expect(persistence.post.update).not.toHaveBeenCalled();
      },
    );

    it('rejects creating a published post without a category', async () => {
      store();
      await createPost(auth('AUTHOR'), { status: 'PUBLISHED' }).expect(400);
      expect(persistence.post.create).not.toHaveBeenCalled();
    });

    it('rejects removing the last category from a published article', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token, {
        status: 'PUBLISHED',
        categoryIds: [categoryId],
      }).expect(201);
      await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ categoryIds: [] })
        .expect(400);
      expect(persistence.post.update).not.toHaveBeenCalled();
      const read = await request(app.getHttpServer())
        .get('/posts/invariant-article')
        .expect(200);
      expect(read.body.status).toBe('PUBLISHED');
    });

    it('allows replacing categories and metadata edits while published', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token, {
        status: 'PUBLISHED',
        categoryIds: [categoryId],
      }).expect(201);
      const replaced = await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ categoryIds: [otherCategoryId] })
        .expect(200);
      expect(replaced.body.categories).toEqual([{ id: otherCategoryId }]);
      const renamed = await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Renamed' })
        .expect(200);
      expect(renamed.body.categories).toEqual([{ id: otherCategoryId }]);
    });

    it('keeps legacy published posts without categories editable', async () => {
      const legacy = (status: string) => {
        store({
          id: 'legacy-post',
          title: 'Legacy',
          slug: 'legacy-article',
          content: 'Body',
          contentDocument: null,
          status,
          publishedAt: status === 'PUBLISHED' ? new Date('2020-01-01') : null,
          authorId: 'user-1',
          categories: [],
          tags: [],
        });
      };
      legacy('PUBLISHED');
      const token = auth('AUTHOR');
      const renamed = await request(app.getHttpServer())
        .patch('/posts/legacy-post')
        .auth(token, { type: 'bearer' })
        .send({ title: 'Renamed legacy' })
        .expect(200);
      expect(renamed.body.title).toBe('Renamed legacy');
      expect(renamed.body.status).toBe('PUBLISHED');
      expect(renamed.body.categories).toEqual([]);
      // Sending the unchanged empty category list is not a removal attempt.
      await request(app.getHttpServer())
        .patch('/posts/legacy-post')
        .auth(token, { type: 'bearer' })
        .send({ categoryIds: [] })
        .expect(200);
      // Adding a category still works and restores the invariant.
      const assigned = await request(app.getHttpServer())
        .patch('/posts/legacy-post')
        .auth(token, { type: 'bearer' })
        .send({ categoryIds: [categoryId] })
        .expect(200);
      expect(assigned.body.categories).toEqual([{ id: categoryId }]);
    });

    it('requires a category before republishing a legacy categoryless post', async () => {
      store({
        id: 'legacy-post',
        title: 'Legacy deprecated',
        slug: 'legacy-article',
        content: 'Body',
        contentDocument: null,
        status: 'DEPRECATED',
        publishedAt: new Date('2020-01-01'),
        authorId: 'user-1',
        categories: [],
        tags: [],
      });
      await request(app.getHttpServer())
        .patch('/posts/legacy-post')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ status: 'PUBLISHED' })
        .expect(400);
      expect(persistence.post.update).not.toHaveBeenCalled();
    });

    it('allows an author to unpublish and then remove every category', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token, {
        status: 'PUBLISHED',
        categoryIds: [categoryId],
      }).expect(201);
      const unpublished = await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ status: 'DRAFT' })
        .expect(200);
      expect(unpublished.body.status).toBe('DRAFT');
      expect(unpublished.body.publishedAt).toBeNull();
      await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ categoryIds: [] })
        .expect(200);
    });

    it('keeps public visibility PUBLISHED-only while a draft lacks categories', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token).expect(201);
      await request(app.getHttpServer())
        .get('/posts/invariant-article')
        .expect(404);
      const mine = await request(app.getHttpServer())
        .get('/posts/mine')
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(mine.body.data[0].status).toBe('DRAFT');
    });

    it('restricts permanent deletion to ADMIN and preserves author unpublishing', async () => {
      store();
      const token = auth('AUTHOR');
      await createPost(token, { categoryIds: [categoryId] }).expect(201);
      await request(app.getHttpServer())
        .delete('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .expect(403);
      expect(persistence.post.delete).not.toHaveBeenCalled();
      await request(app.getHttpServer())
        .patch('/posts/invariant-post')
        .auth(token, { type: 'bearer' })
        .send({ status: 'DRAFT' })
        .expect(200);
      await request(app.getHttpServer())
        .delete('/posts/invariant-post')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(200);
      expect(persistence.post.delete).toHaveBeenCalledWith({
        where: { id: 'invariant-post' },
      });
    });

    it.each(['anonymous', 'USER'])(
      'denies permanent deletion for %s callers',
      async (role) => {
        store();
        const operation = request(app.getHttpServer()).delete(
          '/posts/invariant-post',
        );
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation.expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.post.delete).not.toHaveBeenCalled();
      },
    );

    it('returns 404 for a missing post before deletion or category checks', async () => {
      store();
      await request(app.getHttpServer())
        .delete('/posts/missing-post')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(404);
      await request(app.getHttpServer())
        .patch('/posts/missing-post')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ status: 'PUBLISHED' })
        .expect(404);
    });

    it('documents the publication invariant and ADMIN-only deletion in OpenAPI', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const api: OpenAPIObject = response.body;
      expect(
        api.paths['/posts/{id}'].delete!.responses['403'],
      ).toBeDefined();
      expect(
        (api.paths['/posts/{id}'].delete!.responses['403'] as {
          description: string;
        }).description,
      ).toContain('ADMIN');
      expect(api.paths['/posts/{id}'].delete!.security).toEqual([
        { 'access-token': [] },
      ]);
    });
  });

  describe('Bookmarks (Issue #53)', () => {
    const bookmark = {
      id: 'bm-1',
      userId: 'user-1',
      postId: 'post-1',
      createdAt: new Date('2020-01-01'),
    };
    const postRow = {
      id: 'post-1',
      title: 'Bookmarked',
      slug: 'bookmarked',
      content: 'Body',
      contentDocument: null,
      status: 'PUBLISHED',
      publishedAt: new Date('2020-01-01'),
      authorId: 'user-1',
      createdAt: new Date('2020-01-01'),
      updatedAt: new Date('2020-01-01'),
      author: {
        id: 'user-1',
        username: 'reader',
        name: 'Reader',
        avatarUrl: null,
      },
      categories: [],
      tags: [],
    };
    const authAs = (id: string) => {
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { ...safeUser, id, role: { name: 'USER' } },
      });
      return jwt.sign({
        sub: id,
        email: safeUser.email,
        role: 'USER',
        sid: 'session-1',
      });
    };
    const bookmarkPost = (token: string) =>
      request(app.getHttpServer())
        .post('/posts/post-1/bookmark')
        .auth(token, { type: 'bearer' });
    const unbookmarkPost = (token: string) =>
      request(app.getHttpServer())
        .delete('/posts/post-1/bookmark')
        .auth(token, { type: 'bearer' });

    beforeEach(() => {
      persistence.post.findFirst.mockResolvedValue({ id: 'post-1' });
    });

    it('creates a bookmark for a published post', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(null);
      persistence.bookmark.create.mockResolvedValue(bookmark);
      const response = await bookmarkPost(authAs('user-1')).expect(201);
      expect(response.body).toEqual({
        ...bookmark,
        createdAt: bookmark.createdAt.toISOString(),
      });
      expect(persistence.bookmark.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', postId: 'post-1' },
      });
    });

    it('returns the existing bookmark without a second create', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(bookmark);
      await bookmarkPost(authAs('user-1')).expect(201);
      expect(persistence.bookmark.create).not.toHaveBeenCalled();
    });

    it('returns the concurrent winner when the unique constraint conflicts', async () => {
      persistence.bookmark.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(bookmark);
      persistence.bookmark.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test-double',
        }),
      );
      const response = await bookmarkPost(authAs('user-1')).expect(201);
      expect(response.body.id).toBe('bm-1');
      expect(persistence.bookmark.create).toHaveBeenCalledTimes(1);
    });

    it('rejects a missing or non-published post before writing', async () => {
      persistence.post.findFirst.mockResolvedValue(null);
      await bookmarkPost(authAs('user-1')).expect(404);
      expect(persistence.bookmark.create).not.toHaveBeenCalled();
      expect(persistence.bookmark.findUnique).not.toHaveBeenCalled();
    });

    it('removes an existing bookmark', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(bookmark);
      persistence.bookmark.delete.mockResolvedValue(bookmark);
      const response = await unbookmarkPost(authAs('user-1')).expect(200);
      expect(response.body).toEqual({
        message: 'Bookmark removed successfully.',
      });
      expect(persistence.bookmark.delete).toHaveBeenCalledWith({
        where: { id: 'bm-1' },
      });
    });

    it('treats an already-removed bookmark as a successful no-op', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(null);
      const response = await unbookmarkPost(authAs('user-1')).expect(200);
      expect(response.body).toEqual({
        message: 'Bookmark removed successfully.',
      });
      expect(persistence.bookmark.delete).not.toHaveBeenCalled();
    });

    it('treats a concurrent removal race as a successful no-op', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(bookmark);
      persistence.bookmark.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('gone', {
          code: 'P2025',
          clientVersion: 'test-double',
        }),
      );
      await unbookmarkPost(authAs('user-1')).expect(200);
    });

    it('lists only PUBLISHED bookmarks with stable projections', async () => {
      persistence.bookmark.findMany.mockResolvedValue([
        { ...bookmark, post: postRow },
      ]);
      const response = await request(app.getHttpServer())
        .get('/bookmarks')
        .auth(authAs('user-1'), { type: 'bearer' })
        .expect(200);
      expect(persistence.bookmark.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', post: { status: 'PUBLISHED' } },
          orderBy: { createdAt: 'desc' },
        }),
      );
      expect(response.body[0].post).toMatchObject({
        id: 'post-1',
        title: 'Bookmarked',
        coverImage: null,
        author: { id: 'user-1', username: 'reader' },
        categories: [],
        tags: [],
      });
      // Card projection only: no body fields in the saved-article list.
      expect(response.body[0].post).not.toHaveProperty('contentMedia');
      expect(persistence.bookmark.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: {
            post: {
              select: expect.not.objectContaining({
                content: true,
                contentDocument: true,
              }),
            },
          },
        }),
      );
    });

    it('scopes bookmark access to the authenticated user', async () => {
      persistence.bookmark.findUnique.mockResolvedValue(null);
      await unbookmarkPost(authAs('user-2')).expect(200);
      expect(persistence.bookmark.findUnique).toHaveBeenCalledWith({
        where: { userId_postId: { userId: 'user-2', postId: 'post-1' } },
      });
      persistence.bookmark.findMany.mockResolvedValue([]);
      await request(app.getHttpServer())
        .get('/bookmarks')
        .auth(authAs('user-2'), { type: 'bearer' })
        .expect(200);
      expect(persistence.bookmark.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: 'user-2' }) }),
      );
    });

    it('requires authentication and documents the contracts', async () => {
      await request(app.getHttpServer())
        .post('/posts/post-1/bookmark')
        .expect(401);
      await request(app.getHttpServer())
        .delete('/posts/post-1/bookmark')
        .expect(401);
      await request(app.getHttpServer()).get('/bookmarks').expect(401);
      const api = (
        await request(app.getHttpServer()).get('/api-json').expect(200)
      ).body;
      expect(api.paths['/posts/{postId}/bookmark'].post.responses['201']).toBeDefined();
      expect(api.paths['/posts/{postId}/bookmark'].post.responses['404']).toBeDefined();
      expect(api.paths['/posts/{postId}/bookmark'].delete.responses['200']).toBeDefined();
      expect(api.paths['/bookmarks'].get.responses['200']).toBeDefined();
    });
  });

  describe('Comment moderation states (Issue #54)', () => {
    const author = {
      id: 'user-1',
      username: 'reader',
      name: 'Reader',
      avatarUrl: null,
    };
    const comment = (overrides: Record<string, unknown> = {}) => ({
      id: 'c1',
      content: 'Hello',
      status: 'PENDING',
      postId: 'post-1',
      authorId: 'user-1',
      parentId: null,
      createdAt: new Date('2020-01-01'),
      updatedAt: new Date('2020-01-01'),
      author,
      ...overrides,
    });
    const authAs = (id = 'user-1') => {
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { ...safeUser, id, role: { name: 'USER' } },
      });
      return jwt.sign({
        sub: id,
        email: safeUser.email,
        role: 'USER',
        sid: 'session-1',
      });
    };
    const createComment = (token: string, content: unknown) =>
      request(app.getHttpServer())
        .post('/posts/post-1/comments')
        .auth(token, { type: 'bearer' })
        .send({ content });
    const replyTo = (token: string, content: unknown) =>
      request(app.getHttpServer())
        .post('/comments/parent/replies')
        .auth(token, { type: 'bearer' })
        .send({ content });
    const editComment = (token: string, content: unknown) =>
      request(app.getHttpServer())
        .patch('/comments/c1')
        .auth(token, { type: 'bearer' })
        .send({ content });

    beforeEach(() => {
      persistence.post.findFirst.mockResolvedValue({ id: 'post-1' });
      persistence.comment.create.mockImplementation(async (args) => ({
        id: 'c1',
        createdAt: new Date('2020-01-01'),
        updatedAt: new Date('2020-01-01'),
        author,
        ...(args as { data: Record<string, unknown> }).data,
      }));
    });

    it('creates top-level comments as PENDING with trimmed content', async () => {
      const response = await createComment(authAs(), '  Hello  ').expect(201);
      expect(persistence.comment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            content: 'Hello',
            postId: 'post-1',
            authorId: 'user-1',
            status: 'PENDING',
          },
        }),
      );
      expect(response.body.status).toBe('PENDING');
    });

    it('creates replies as PENDING with server-controlled post and parent', async () => {
      persistence.comment.findFirst.mockResolvedValue({
        id: 'parent',
        postId: 'post-1',
      });
      await replyTo(authAs(), ' Reply ').expect(201);
      expect(persistence.comment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            content: 'Reply',
            authorId: 'user-1',
            postId: 'post-1',
            parentId: 'parent',
            status: 'PENDING',
          },
        }),
      );
    });

    it.each(['   ', '\t\n ', ''])(
      'rejects blank content %j on create, reply and edit',
      async (content) => {
        persistence.comment.findFirst.mockResolvedValue({
          id: 'parent',
          postId: 'post-1',
        });
        persistence.comment.findUnique.mockResolvedValue(comment());
        await createComment(authAs(), content).expect(400);
        await replyTo(authAs(), content).expect(400);
        await editComment(authAs(), content).expect(400);
        expect(persistence.comment.create).not.toHaveBeenCalled();
        expect(persistence.comment.update).not.toHaveBeenCalled();
      },
    );

    it('returns only APPROVED comments and approved direct replies', async () => {
      persistence.comment.findMany.mockResolvedValue([
        comment({ status: 'APPROVED', replies: [] }),
      ]);
      const response = await request(app.getHttpServer())
        .get('/posts/post-1/comments')
        .expect(200);
      expect(persistence.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            postId: 'post-1',
            parentId: null,
            status: 'APPROVED',
            deletedAt: null,
          },
          include: expect.objectContaining({
            replies: expect.objectContaining({
              where: { status: 'APPROVED', deletedAt: null },
            }),
          }),
        }),
      );
      expect(response.body[0].status).toBe('APPROVED');
    });

    it('returns 404 for comments on a missing or unpublished post', async () => {
      persistence.post.findFirst.mockResolvedValue(null);
      await request(app.getHttpServer())
        .get('/posts/missing/comments')
        .expect(404);
    });

    it('atomically resets an APPROVED comment to PENDING on edit', async () => {
      persistence.comment.findUnique.mockResolvedValue(
        comment({ status: 'APPROVED' }),
      );
      persistence.comment.update.mockResolvedValue(
        comment({ content: 'Revised', status: 'PENDING' }),
      );
      const response = await editComment(authAs(), '  Revised  ').expect(200);
      expect(persistence.comment.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: {
          content: 'Revised',
          status: 'PENDING',
          version: { increment: 1 },
        },
      });
      expect(response.body.status).toBe('PENDING');
    });

    it('preserves ownership checks on edit', async () => {
      persistence.comment.findUnique.mockResolvedValue(
        comment({ authorId: 'other' }),
      );
      await editComment(authAs('user-1'), 'Revised').expect(403);
      expect(persistence.comment.update).not.toHaveBeenCalled();
    });

    it('does not expose edited content until re-approved', async () => {
      interface Row {
        id: string;
        content: string;
        status: string;
        version: number;
        postId: string;
        authorId: string;
        parentId: string | null;
        createdAt: Date;
        updatedAt: Date;
        author: typeof author;
      }
      const rows: Row[] = [
        {
          id: 'c1',
          content: 'Original',
          status: 'APPROVED',
          version: 1,
          postId: 'post-1',
          authorId: 'user-1',
          parentId: null,
          createdAt: new Date('2020-01-01'),
          updatedAt: new Date('2020-01-01'),
          author,
        },
      ];
      persistence.comment.findMany.mockImplementation(async (raw) => {
        const args = raw as {
          where: { postId: string; parentId: string | null; status: string };
          include: { replies: { where: { status: string } } };
        };
        return rows
          .filter(
            (row) =>
              row.postId === args.where.postId &&
              row.parentId === args.where.parentId &&
              row.status === args.where.status,
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((parent) => ({
            ...parent,
            replies: rows.filter(
              (row) =>
                row.parentId === parent.id &&
                row.status === args.include.replies.where.status,
            ),
          }));
      });
      persistence.comment.findUnique.mockImplementation(
        async (raw) =>
          rows.find((row) => row.id === (raw as { where: { id: string } }).where.id) ??
          null,
      );
      persistence.comment.update.mockImplementation(async (raw) => {
        const args = raw as {
          where: { id: string };
          data: {
            content?: string;
            status?: string;
            version?: { increment: number };
          };
        };
        const row = rows.find((entry) => entry.id === args.where.id)!;
        const { version, ...rest } = args.data;
        Object.assign(row, rest, { updatedAt: new Date() });
        if (version) row.version += version.increment;
        return row;
      });

      const token = authAs();
      const before = await request(app.getHttpServer())
        .get('/posts/post-1/comments')
        .expect(200);
      expect(before.body[0].content).toBe('Original');

      await editComment(token, '  Revised text  ').expect(200);
      expect(rows[0].content).toBe('Revised text');
      expect(rows[0].status).toBe('PENDING');

      const after = await request(app.getHttpServer())
        .get('/posts/post-1/comments')
        .expect(200);
      expect(after.body).toEqual([]);
      expect(JSON.stringify(after.body)).not.toContain('Revised text');
    });

    it('documents the comment status contract', async () => {
      const api = (
        await request(app.getHttpServer()).get('/api-json').expect(200)
      ).body;
      const schema = api.components.schemas.CommentResponseDto;
      expect(JSON.stringify(schema.properties.status)).toContain('PENDING');
      expect(JSON.stringify(schema.properties.status)).toContain('APPROVED');
      expect(
        api.paths['/posts/{postId}/comments'].post.responses['400'],
      ).toBeDefined();
      expect(api.paths['/comments/{commentId}'].patch.responses['400']).toBeDefined();
    });
  });

  describe('ADMIN comment moderation (Issue #55)', () => {
    const author = {
      id: 'user-1',
      username: 'reader',
      name: 'Reader',
      avatarUrl: null,
    };
    const adminRow = (overrides: Record<string, unknown> = {}) => ({
      id: 'c1',
      status: 'PENDING',
      content: 'Needs review',
      version: 2,
      author,
      createdAt: new Date('2020-01-01'),
      updatedAt: new Date('2020-01-01'),
      ...overrides,
    });
    const approve = (id: string, body: object, token = auth('ADMIN')) =>
      request(app.getHttpServer())
        .patch(`/admin/comments/${id}/approve`)
        .auth(token, { type: 'bearer' })
        .send(body);

    beforeEach(() => {
      persistence.comment.findMany.mockResolvedValue([]);
      persistence.comment.count.mockResolvedValue(0);
    });

    it('lists comments for ADMIN with safe fields and pagination', async () => {
      persistence.comment.findMany.mockResolvedValue([adminRow()]);
      persistence.comment.count.mockResolvedValue(5);
      const response = await request(app.getHttpServer())
        .get('/admin/comments?page=2&limit=2')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(200);
      const args = persistence.comment.findMany.mock.calls[0][0] as {
        orderBy: unknown;
        skip: number;
        take: number;
        select: Record<string, unknown>;
      };
      expect(args).toMatchObject({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 2,
        take: 2,
      });
      expect(args.select).not.toHaveProperty('postId');
      // Moderation needs reply/deleted state to render the inventory.
      expect(args.select).toMatchObject({
        parentId: true,
        deletedAt: true,
        deletedBy: true,
      });
      expect(response.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      });
      expect(response.body.data[0]).toMatchObject({
        id: 'c1',
        status: 'PENDING',
        content: 'Needs review',
        version: 2,
        author: { id: 'user-1', username: 'reader' },
      });
      expect(response.body.data[0]).not.toHaveProperty('postId');
    });

    it('requires ADMIN for the inventory', async () => {
      await request(app.getHttpServer()).get('/admin/comments').expect(401);
      await request(app.getHttpServer())
        .get('/admin/comments')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/admin/comments')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(403);
      expect(persistence.comment.findMany).not.toHaveBeenCalled();
    });

    it('validates inventory pagination and rejects extra filters', async () => {
      await request(app.getHttpServer())
        .get('/admin/comments?limit=51')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(400);
      await request(app.getHttpServer())
        .get('/admin/comments?status=PENDING')
        .auth(auth('ADMIN'), { type: 'bearer' })
        .expect(400);
      expect(persistence.comment.findMany).not.toHaveBeenCalled();
    });

    it('approves the exact pending revision atomically', async () => {
      persistence.comment.updateMany.mockResolvedValue({ count: 1 });
      persistence.comment.findUnique.mockResolvedValue(
        adminRow({ status: 'APPROVED', version: 3 }),
      );
      const response = await approve('c1', { version: 2 }).expect(200);
      expect(persistence.comment.updateMany).toHaveBeenCalledWith({
        where: { id: 'c1', status: 'PENDING', deletedAt: null, version: 2 },
        data: { status: 'APPROVED', version: { increment: 1 } },
      });
      expect(response.body.status).toBe('APPROVED');
    });

    it('rejects approval when the comment changed since it was loaded', async () => {
      persistence.comment.updateMany.mockResolvedValue({ count: 0 });
      persistence.comment.findUnique.mockResolvedValue({
        id: 'c1',
        status: 'PENDING',
      });
      await approve('c1', { version: 1 }).expect(409);
    });

    it('rejects approval when the comment is no longer pending', async () => {
      persistence.comment.updateMany.mockResolvedValue({ count: 0 });
      persistence.comment.findUnique.mockResolvedValue({
        id: 'c1',
        status: 'APPROVED',
      });
      await approve('c1', { version: 2 }).expect(409);
    });

    it('returns 404 for a missing comment', async () => {
      persistence.comment.updateMany.mockResolvedValue({ count: 0 });
      persistence.comment.findUnique.mockResolvedValue(null);
      await approve('missing', { version: 1 }).expect(404);
    });

    it.each([{}, { version: 0 }, { version: 'x' }, { version: 2, extra: true }])(
      'rejects invalid approval body %j',
      async (body) => {
        await approve('c1', body).expect(400);
        expect(persistence.comment.updateMany).not.toHaveBeenCalled();
      },
    );

    it('requires ADMIN to approve', async () => {
      await request(app.getHttpServer())
        .patch('/admin/comments/c1/approve')
        .send({ version: 1 })
        .expect(401);
      await request(app.getHttpServer())
        .patch('/admin/comments/c1/approve')
        .auth(auth('USER'), { type: 'bearer' })
        .send({ version: 1 })
        .expect(403);
      await request(app.getHttpServer())
        .patch('/admin/comments/c1/approve')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .send({ version: 1 })
        .expect(403);
      expect(persistence.comment.updateMany).not.toHaveBeenCalled();
    });

    it('documents the admin comment contracts', async () => {
      const api = (
        await request(app.getHttpServer()).get('/api-json').expect(200)
      ).body;
      expect(api.paths['/admin/comments'].get.security).toEqual([
        { 'access-token': [] },
      ]);
      expect(api.paths['/admin/comments'].get.responses['403']).toBeDefined();
      const operation = api.paths['/admin/comments/{commentId}/approve'].patch;
      expect(operation.responses['200']).toBeDefined();
      expect(operation.responses['404']).toBeDefined();
      expect(operation.responses['409']).toBeDefined();
      const schema = api.components.schemas.AdminCommentSummaryResponseDto;
      expect(Object.keys(schema.properties).sort()).toEqual([
        'author',
        'content',
        'createdAt',
        'deletedAt',
        'deletedBy',
        'id',
        'parentId',
        'status',
        'updatedAt',
        'version',
      ]);
      expect(schema.properties).not.toHaveProperty('postId');
    });
  });

  describe('USER own comments (Issue #56)', () => {
    const authAs = (id = 'user-1') => {
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { ...safeUser, id, role: { name: 'USER' } },
      });
      return jwt.sign({
        sub: id,
        email: safeUser.email,
        role: 'USER',
        sid: 'session-1',
      });
    };
    const row = (overrides: Record<string, unknown> = {}) => ({
      id: 'c1',
      content: 'My comment',
      status: 'PENDING',
      version: 1,
      postId: 'post-1',
      authorId: 'user-1',
      parentId: null,
      createdAt: new Date('2020-01-01'),
      updatedAt: new Date('2020-01-01'),
      ...overrides,
    });

    beforeEach(() => {
      persistence.comment.findMany.mockResolvedValue([]);
      persistence.comment.count.mockResolvedValue(0);
      persistence.post.findFirst.mockResolvedValue({ id: 'post-1' });
    });

    it('returns the current user PENDING and APPROVED comments, paginated', async () => {
      persistence.comment.findMany.mockResolvedValue([
        row({ id: 'c2', status: 'APPROVED', version: 2 }),
        row({ id: 'c1', status: 'PENDING' }),
      ]);
      persistence.comment.count.mockResolvedValue(5);
      const response = await request(app.getHttpServer())
        .get('/comments/mine?page=2&limit=2')
        .auth(authAs('user-1'), { type: 'bearer' })
        .expect(200);
      expect(persistence.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { authorId: 'user-1' },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: 2,
          take: 2,
        }),
      );
      const args = persistence.comment.findMany.mock.calls[0][0] as {
        select: Record<string, unknown>;
      };
      expect(args.select).toMatchObject({
        id: true,
        content: true,
        status: true,
        version: true,
        postId: true,
        authorId: true,
        parentId: true,
        createdAt: true,
        updatedAt: true,
      });
      expect(persistence.comment.count).toHaveBeenCalledWith({
        where: { authorId: 'user-1' },
      });
      expect(response.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 5,
        totalPages: 3,
      });
      expect(response.body.data.map((item: { status: string }) => item.status)).toEqual(
        ['APPROVED', 'PENDING'],
      );
    });

    it('requires authentication and never queries other users', async () => {
      await request(app.getHttpServer()).get('/comments/mine').expect(401);
      expect(persistence.comment.findMany).not.toHaveBeenCalled();
    });

    it('scopes the personal list to the authenticated user', async () => {
      persistence.comment.findMany.mockResolvedValue([
        row({ id: 'c9', authorId: 'user-2' }),
      ]);
      const response = await request(app.getHttpServer())
        .get('/comments/mine')
        .auth(authAs('user-2'), { type: 'bearer' })
        .expect(200);
      expect(persistence.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authorId: 'user-2' } }),
      );
      expect(persistence.comment.count).toHaveBeenCalledWith({
        where: { authorId: 'user-2' },
      });
      expect(response.body.data[0].authorId).toBe('user-2');
    });

    it('validates pagination and rejects extra filters', async () => {
      await request(app.getHttpServer())
        .get('/comments/mine?limit=51')
        .auth(authAs(), { type: 'bearer' })
        .expect(400);
      await request(app.getHttpServer())
        .get('/comments/mine?status=PENDING')
        .auth(authAs(), { type: 'bearer' })
        .expect(400);
      expect(persistence.comment.findMany).not.toHaveBeenCalled();
    });

    it('rejects an authorId override and keeps JWT-derived ownership', async () => {
      await request(app.getHttpServer())
        .get('/comments/mine?authorId=user-2')
        .auth(authAs('user-1'), { type: 'bearer' })
        .expect(400);
      expect(persistence.comment.findMany).not.toHaveBeenCalled();

      persistence.comment.findMany.mockResolvedValue([]);
      persistence.comment.count.mockResolvedValue(0);
      await request(app.getHttpServer())
        .get('/comments/mine')
        .auth(authAs('user-1'), { type: 'bearer' })
        .expect(200);
      expect(persistence.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authorId: 'user-1' } }),
      );
    });

    it('enforces ownership on soft delete and removal from the public list', async () => {
      interface Row {
        id: string;
        content: string;
        status: string;
        version: number;
        postId: string;
        authorId: string;
        parentId: string | null;
        deletedAt: Date | null;
        deletedBy: string | null;
        createdAt: Date;
        updatedAt: Date;
      }
      const rows: Row[] = [
        row({ status: 'APPROVED', deletedAt: null, deletedBy: null }) as Row,
      ];
      persistence.comment.findMany.mockImplementation(async (raw) => {
        const where = (raw as { where: Record<string, unknown> }).where;
        if (typeof where.authorId === 'string')
          return rows.filter((entry) => entry.authorId === where.authorId);
        return rows.filter(
          (entry) =>
            entry.postId === where.postId &&
            entry.parentId === where.parentId &&
            entry.status === where.status &&
            entry.deletedAt === where.deletedAt,
        );
      });
      persistence.comment.count.mockImplementation(async (raw) => {
        const where = (raw as { where: { authorId?: string } }).where;
        return where.authorId
          ? rows.filter((entry) => entry.authorId === where.authorId).length
          : 0;
      });
      persistence.comment.findUnique.mockImplementation(async (raw) => {
        const id = (raw as { where: { id: string } }).where.id;
        return rows.find((entry) => entry.id === id) ?? null;
      });
      // Soft delete: updateMany cascades to replies, update marks the row.
      persistence.comment.updateMany.mockImplementation(async (raw) => {
        const { where, data } = raw as {
          where: { parentId: string; deletedAt: null };
          data: { deletedAt: Date; deletedBy: string };
        };
        const replies = rows.filter(
          (entry) =>
            entry.parentId === where.parentId &&
            entry.deletedAt === where.deletedAt,
        );
        for (const reply of replies) Object.assign(reply, data);
        return { count: replies.length };
      });
      persistence.comment.update.mockImplementation(async (raw) => {
        const { where, data } = raw as {
          where: { id: string };
          data: { deletedAt: Date; deletedBy: string };
        };
        const entry = rows.find((item) => item.id === where.id);
        if (entry) Object.assign(entry, data);
        return entry ?? {};
      });

      const mine = () =>
        request(app.getHttpServer())
          .get('/comments/mine')
          .auth(authAs('user-1'), { type: 'bearer' });
      const publicList = () =>
        request(app.getHttpServer()).get('/posts/post-1/comments');
      const removeMine = (token: string) =>
        request(app.getHttpServer())
          .delete('/comments/c1')
          .auth(token, { type: 'bearer' });

      expect((await mine().expect(200)).body.data).toHaveLength(1);
      expect((await publicList().expect(200)).body).toHaveLength(1);

      await removeMine(authAs('user-2')).expect(403);
      expect(rows).toHaveLength(1);

      await removeMine(authAs('user-1')).expect(200);
      expect(persistence.comment.delete).not.toHaveBeenCalled();
      // Owner list keeps the soft-deleted row with who deleted it; the
      // public thread no longer shows it.
      const mineAfter = (await mine().expect(200)).body.data;
      expect(mineAfter).toHaveLength(1);
      expect(mineAfter[0].deletedAt).toEqual(expect.any(String));
      expect(mineAfter[0].deletedBy).toBe('AUTHOR');
      expect((await publicList().expect(200)).body).toHaveLength(0);
    });

    it('documents the personal comment contract', async () => {
      const api = (
        await request(app.getHttpServer()).get('/api-json').expect(200)
      ).body;
      const operation = api.paths['/comments/mine'].get;
      expect(operation.security).toEqual([{ 'access-token': [] }]);
      expect(operation.responses['200']).toBeDefined();
      expect(operation.responses['401']).toBeDefined();
    });
  });

  describe('ADMIN post inventory', () => {
    // Test-only rows behind the existing persistence seam, including private
    // author data so response projection is exercised rather than assumed.
    const entry = (
      id: string,
      authorId: string,
      status: string,
      day: number,
    ) => ({
      id,
      authorId,
      status,
      title: `Title ${id}`,
      slug: `slug-${id}`,
      content: 'Body excluded from inventory',
      createdAt: new Date(`2020-01-${String(day).padStart(2, '0')}T00:00:00Z`),
      updatedAt: new Date('2020-02-01'),
      publishedAt: status === 'PUBLISHED' ? new Date('2020-01-01') : null,
      author: {
        id: authorId,
        username: authorId,
        name: `Author ${authorId}`,
        avatarUrl: null,
        email: 'private@example.invalid',
        passwordHash: 'test-only-private-hash',
        disabledAt: authorId === 'author-b' ? new Date('2020-01-01') : null,
        refreshTokens: ['test-only-private-token'],
      },
    });
    const entries = [
      entry('p1', 'author-a', 'DRAFT', 1),
      entry('p4', 'author-b', 'PUBLISHED', 3),
      entry('p3', 'author-a', 'DEPRECATED', 2),
      entry('p5', 'author-b', 'DRAFT', 3),
      entry('p2', 'author-c', 'PUBLISHED', 1),
    ];
    beforeEach(() => {
      const matching = (where: { authorId?: string; status?: string } = {}) =>
        entries.filter(
          (post) =>
            (!where.authorId || post.authorId === where.authorId) &&
            (!where.status || post.status === where.status),
        );
      persistence.post.findMany.mockImplementation(async (args) => {
        const { where, orderBy, skip, take, select } = args as {
          where?: { authorId?: string; status?: string };
          orderBy: Record<string, string> | Array<Record<string, string>>;
          skip: number;
          take: number;
          select?: Record<
            string,
            boolean | { select: Record<string, boolean> }
          >;
        };
        const selected = matching(where);
        const order = Array.isArray(orderBy) ? orderBy : [orderBy];
        selected.sort((a, b) => {
          for (const clause of order)
            for (const [key, direction] of Object.entries(clause)) {
              const left = a[key as keyof typeof a];
              const right = b[key as keyof typeof b];
              const result =
                left instanceof Date && right instanceof Date
                  ? left.getTime() - right.getTime()
                  : String(left).localeCompare(String(right));
              if (result) return direction === 'desc' ? -result : result;
            }
          return 0;
        });
        return selected.slice(skip, skip + take).map((post) =>
          !select
            ? post
            : Object.fromEntries(
                Object.entries(select)
                  .filter(([, value]) => value)
                  .map(([key, value]) => [
                    key,
                    key === 'author' && typeof value === 'object'
                      ? Object.fromEntries(
                          Object.keys(value.select)
                            .filter((field) => value.select[field])
                            .map((field) => [
                              field,
                              post.author[field as keyof typeof post.author],
                            ]),
                        )
                      : post[key as keyof typeof post],
                  ]),
              ),
        );
      });
      persistence.post.count.mockImplementation(
        async (args) =>
          matching(
            (
              args as
                { where?: { authorId?: string; status?: string } } | undefined
            )?.where,
          ).length,
      );
    });

    it('lets ADMIN inventory all authors and statuses with safe author identity and action identifiers', async () => {
      const response = await request(app.getHttpServer())
        .get('/posts/admin/inventory')
        .auth(auth(), { type: 'bearer' })
        .expect(200);
      expect(response.body.meta).toEqual({
        page: 1,
        limit: 10,
        total: 5,
        totalPages: 1,
      });
      expect(response.body.data.map((post: { id: string }) => post.id)).toEqual(
        ['p5', 'p4', 'p3', 'p2', 'p1'],
      );
      expect(
        new Set(
          response.body.data.map((post: { status: string }) => post.status),
        ),
      ).toEqual(new Set(['DRAFT', 'PUBLISHED', 'DEPRECATED']));
      expect(
        new Set(
          response.body.data.map((post: { authorId: string }) => post.authorId),
        ),
      ).toEqual(new Set(['author-a', 'author-b', 'author-c']));
      for (const post of response.body.data) {
        expect(Object.keys(post).sort()).toEqual([
          'author',
          'authorId',
          'createdAt',
          'id',
          'publishedAt',
          'slug',
          'status',
          'title',
          'updatedAt',
        ]);
        expect(post.author).toMatchObject({
          id: post.authorId,
          username: post.authorId,
          name: expect.any(String),
          avatarUrl: null,
        });
        expect(Object.keys(post.author).sort()).toEqual([
          'avatarUrl',
          'id',
          'name',
          'username',
        ]);
      }
      expect(JSON.stringify(response.body)).not.toContain('test-only-private');
    });

    it.each(['anonymous', 'USER', 'AUTHOR'])(
      'denies ADMIN inventory to %s before reading posts',
      async (role) => {
        const operation = request(app.getHttpServer()).get(
          '/posts/admin/inventory',
        );
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation.expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.post.findMany).not.toHaveBeenCalled();
        expect(persistence.post.count).not.toHaveBeenCalled();
      },
    );

    it.each([
      { page: 1, ids: ['p5', 'p4'] },
      { page: 2, ids: ['p3', 'p2'] },
      { page: 3, ids: ['p1'] },
      { page: 4, ids: [] },
    ])(
      'paginates the complete inventory at page $page with deterministic ties',
      async ({ page, ids }) => {
        const response = await request(app.getHttpServer())
          .get('/posts/admin/inventory')
          .query({ page, limit: 2 })
          .auth(auth(), { type: 'bearer' })
          .expect(200);
        expect(
          response.body.data.map((post: { id: string }) => post.id),
        ).toEqual(ids);
        expect(response.body.meta).toEqual({
          page,
          limit: 2,
          total: 5,
          totalPages: 3,
        });
      },
    );

    it.each([
      { status: 'DRAFT', ids: ['p5', 'p1'] },
      { status: 'PUBLISHED', ids: ['p4', 'p2'] },
    ])(
      'filters the inventory by status $status before pagination',
      async ({ status, ids }) => {
        const response = await request(app.getHttpServer())
          .get('/posts/admin/inventory')
          .query({ status })
          .auth(auth(), { type: 'bearer' })
          .expect(200);
        expect(
          response.body.data.map((post: { id: string }) => post.id),
        ).toEqual(ids);
        expect(response.body.meta).toEqual({
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
        });
      },
    );

    it('returns an empty inventory with zero pages when no posts exist', async () => {
      persistence.post.findMany.mockResolvedValue([]);
      persistence.post.count.mockResolvedValue(0);
      const response = await request(app.getHttpServer())
        .get('/posts/admin/inventory')
        .auth(auth(), { type: 'bearer' })
        .expect(200);
      expect(response.body).toEqual({
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      });
    });

    it('reuses pagination bounds and rejects filters that are outside inventory scope', async () => {
      for (const query of [
        'page=0',
        'page=1.5',
        'page=wrong',
        'limit=0',
        'limit=51',
        'status=DEPRECATED',
        'status=wrong',
        'status=DRAFT&status=PUBLISHED',
        'author=author-a',
        'search=Title',
        'sort=oldest',
      ]) {
        await request(app.getHttpServer())
          .get(`/posts/admin/inventory?${query}`)
          .auth(auth(), { type: 'bearer' })
          .expect(400);
      }
      expect(persistence.post.findMany).not.toHaveBeenCalled();
      expect(persistence.post.count).not.toHaveBeenCalled();
    });

    it('does not reserve the existing public article slug admin', async () => {
      persistence.post.findFirst.mockResolvedValue({
        id: 'public-admin',
        slug: 'admin',
        title: 'Public admin article',
        status: 'PUBLISHED',
      });
      const response = await request(app.getHttpServer())
        .get('/posts/admin')
        .expect(200);
      expect(response.body.id).toBe('public-admin');
      expect(persistence.post.findMany).not.toHaveBeenCalled();
    });

    it('documents inventory authorization, pagination and exact safe summary fields', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const document: OpenAPIObject = response.body;
      const operation = document.paths['/posts/admin/inventory'].get!;
      expect(operation.security).toEqual([{ 'access-token': [] }]);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining(['200', '400', '401', '403']),
      );
      expect(
        operation
          .parameters!.map((parameter) =>
            'name' in parameter ? parameter.name : '',
          )
          .sort(),
      ).toEqual(['limit', 'page', 'status']);
      expect(operation.responses['200']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/AdminPostsResponseDto' },
          },
        },
      });
      const envelope = document.components!.schemas!
        .AdminPostsResponseDto as SchemaObject;
      expect(envelope.properties!.data).toMatchObject({
        type: 'array',
        items: { $ref: '#/components/schemas/AdminPostSummaryResponseDto' },
      });
      expect(envelope.properties!.meta).toMatchObject({
        $ref: '#/components/schemas/PaginationMetaResponseDto',
      });
      const summary = document.components!.schemas!
        .AdminPostSummaryResponseDto as SchemaObject;
      expect(Object.keys(summary.properties!).sort()).toEqual([
        'author',
        'authorId',
        'createdAt',
        'id',
        'publishedAt',
        'slug',
        'status',
        'title',
        'updatedAt',
      ]);
      expect(summary.properties!.status).toMatchObject({
        enum: ['DRAFT', 'PUBLISHED', 'DEPRECATED'],
      });
      expect(summary.properties!.author).toMatchObject({
        $ref: '#/components/schemas/AuthorResponseDto',
      });
      const author = document.components!.schemas!
        .AuthorResponseDto as SchemaObject;
      expect(Object.keys(author.properties!).sort()).toEqual([
        'avatarUrl',
        'id',
        'name',
        'username',
      ]);
    });
  });

  describe('Own-post status filters', () => {
    // Test-only posts behind the existing substituted persistence boundary.
    const row = (
      id: string,
      status: string,
      day: number,
      authorId = 'user-1',
    ) => ({
      id,
      status,
      authorId,
      title: id,
      slug: id,
      content: 'Test article',
      publishedAt:
        status === 'PUBLISHED'
          ? new Date(`2020-01-${String(day).padStart(2, '0')}T00:00:00Z`)
          : null,
      createdAt: new Date(`2020-01-${String(day).padStart(2, '0')}T00:00:00Z`),
      updatedAt: new Date('2020-02-01'),
    });
    const rows = [
      row('draft-old', 'DRAFT', 1),
      row('foreign-draft', 'DRAFT', 10, 'other-author'),
      row('draft-new', 'DRAFT', 9),
      row('published-old', 'PUBLISHED', 2),
      row('deprecated', 'DEPRECATED', 6),
      row('published-middle', 'PUBLISHED', 4),
      row('draft-middle', 'DRAFT', 5),
      row('published-new', 'PUBLISHED', 8),
      row('foreign-published', 'PUBLISHED', 11, 'other-author'),
    ];
    beforeEach(() => {
      const matches = (where: { authorId?: string; status?: string }) =>
        rows.filter(
          (row) =>
            (!where.authorId || row.authorId === where.authorId) &&
            (!where.status || row.status === where.status),
        );
      persistence.post.findMany.mockImplementation(async (args) => {
        const { where, orderBy, skip, take } = args as {
          where: { authorId?: string; status?: string };
          orderBy: { createdAt?: string };
          skip: number;
          take: number;
        };
        const selected = matches(where);
        if (orderBy.createdAt)
          selected.sort(
            (a, b) =>
              (orderBy.createdAt === 'desc' ? -1 : 1) *
              (a.createdAt.getTime() - b.createdAt.getTime()),
          );
        return selected.slice(skip, skip + take);
      });
      persistence.post.count.mockImplementation(
        async (args) =>
          matches(
            (args as { where: { authorId?: string; status?: string } }).where,
          ).length,
      );
    });

    it('filters owned DRAFT posts before pagination and counts only matching posts', async () => {
      const response = await request(app.getHttpServer())
        .get('/posts/mine?status=DRAFT&page=2&limit=2')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(200);
      expect(response.body.data.map((post: { id: string }) => post.id)).toEqual(
        ['draft-old'],
      );
      expect(response.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
    });

    it.each([
      { status: 'DRAFT', ids: ['draft-new', 'draft-middle'] },
      { status: 'PUBLISHED', ids: ['published-new', 'published-middle'] },
    ])(
      'returns owned $status posts in existing newest-created order',
      async ({ status, ids }) => {
        const response = await request(app.getHttpServer())
          .get('/posts/mine')
          .query({ status, limit: 2 })
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(200);
        expect(
          response.body.data.map((post: { id: string }) => post.id),
        ).toEqual(ids);
        expect(response.body.meta).toEqual({
          page: 1,
          limit: 2,
          total: 3,
          totalPages: 2,
        });
      },
    );

    it('includes owned DEPRECATED posts when status is omitted and retains default pagination', async () => {
      const response = await request(app.getHttpServer())
        .get('/posts/mine')
        .auth(auth('AUTHOR'), { type: 'bearer' })
        .expect(200);
      expect(response.body.data.map((post: { id: string }) => post.id)).toEqual(
        [
          'draft-new',
          'published-new',
          'deprecated',
          'draft-middle',
          'published-middle',
          'published-old',
          'draft-old',
        ],
      );
      expect(response.body.meta).toEqual({
        page: 1,
        limit: 10,
        total: 7,
        totalPages: 1,
      });
    });

    it.each([
      { status: 'DRAFT', page: 3, limit: 1, ids: ['draft-old'], totalPages: 3 },
      { status: 'DRAFT', page: 4, limit: 1, ids: [], totalPages: 3 },
      {
        status: 'PUBLISHED',
        page: 2,
        limit: 2,
        ids: ['published-old'],
        totalPages: 2,
      },
      { status: 'PUBLISHED', page: 3, limit: 2, ids: [], totalPages: 2 },
    ])(
      'preserves page $page boundaries for $status with limit $limit',
      async ({ status, page, limit, ids, totalPages }) => {
        const response = await request(app.getHttpServer())
          .get('/posts/mine')
          .query({ status, page, limit })
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(200);
        expect(
          response.body.data.map((post: { id: string }) => post.id),
        ).toEqual(ids);
        expect(response.body.meta).toEqual({
          page,
          limit,
          total: 3,
          totalPages,
        });
      },
    );

    it.each(['AUTHOR', 'ADMIN'])(
      'keeps %s filtering scoped to the current owner despite an author query parameter',
      async (role) => {
        const response = await request(app.getHttpServer())
          .get('/posts/mine?status=DRAFT&author=other-author')
          .auth(auth(role), { type: 'bearer' })
          .expect(200);
        expect(
          response.body.data.map((post: { id: string }) => post.id),
        ).toEqual(['draft-new', 'draft-middle', 'draft-old']);
        expect(response.body.meta.total).toBe(3);
        expect(
          response.body.data.every(
            (post: { authorId: string }) => post.authorId === safeUser.id,
          ),
        ).toBe(true);
      },
    );

    it('returns zero filtered pages for an owner with no matching posts', async () => {
      const token = jwt.sign({
        sub: 'empty-author',
        sid: 'empty-session',
        email: 'empty@example.com',
        role: 'AUTHOR',
      });
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: 'empty-author',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: { ...safeUser, id: 'empty-author', role: { name: 'AUTHOR' } },
      });
      const response = await request(app.getHttpServer())
        .get('/posts/mine?status=DRAFT')
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(response.body).toEqual({
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      });
    });

    it.each(['DEPRECATED', 'draft', 'PUBLISHED ', 'UNKNOWN', ''])(
      'rejects unsupported own-post status %j before querying posts',
      async (status) => {
        await request(app.getHttpServer())
          .get('/posts/mine')
          .query({ status })
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(400);
        expect(persistence.post.findMany).not.toHaveBeenCalled();
        expect(persistence.post.count).not.toHaveBeenCalled();
      },
    );

    it('rejects repeated status values and preserves existing pagination validation', async () => {
      for (const query of [
        'status=DRAFT&status=PUBLISHED',
        'status=DRAFT&page=0',
        'status=DRAFT&page=1.5',
        'status=DRAFT&page=wrong',
        'status=PUBLISHED&limit=0',
        'status=PUBLISHED&limit=51',
      ]) {
        await request(app.getHttpServer())
          .get(`/posts/mine?${query}`)
          .auth(auth('AUTHOR'), { type: 'bearer' })
          .expect(400);
      }
      expect(persistence.post.findMany).not.toHaveBeenCalled();
      expect(persistence.post.count).not.toHaveBeenCalled();
    });

    it.each(['anonymous', 'USER'])(
      'does not expose own-post filtering to %s',
      async (role) => {
        const operation = request(app.getHttpServer()).get(
          '/posts/mine?status=DRAFT',
        );
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation.expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.post.findMany).not.toHaveBeenCalled();
        expect(persistence.post.count).not.toHaveBeenCalled();
      },
    );

    it('documents the optional own-post status enum and keeps the public feed contract unchanged', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const document: OpenAPIObject = response.body;
      const mine = document.paths['/posts/mine'].get!;
      expect(mine.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'status',
            required: false,
            schema: { type: 'string', enum: ['DRAFT', 'PUBLISHED'] },
          }),
        ]),
      );
      expect(mine.responses['400']).toBeDefined();
      expect(mine.responses['200']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/MyPostsResponseDto' },
          },
        },
      });
      expect(document.paths['/posts'].get!.parameters).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'status' })]),
      );
    });
  });

  describe('Author deactivation', () => {
    // Stateful persistence test double at the existing I/O seam; no live resources.
    const managedAuthor = () => {
      const author = {
        ...safeUser,
        id: 'author-1',
        email: 'author@example.com',
        role: { name: 'AUTHOR' },
        disabledAt: null as Date | null,
      };
      const sessions: Array<{
        id: string;
        userId: string;
        tokenHash: string;
        expiresAt: Date;
        revokedAt: Date | null;
      }> = [];
      const projection = (select: unknown) => {
        const { disabledAt, ...publicUser } = author;
        return (select as { disabledAt?: boolean })?.disabledAt
          ? { ...publicUser, disabledAt }
          : publicUser;
      };
      persistence.user.findUnique.mockImplementation(async (args) => {
        const query = args as {
          where: { id?: string; email?: string };
          select?: unknown;
        };
        if (query.where.id !== author.id && query.where.email !== author.email)
          return null;
        return query.select
          ? projection(query.select)
          : { ...author, passwordHash };
      });
      persistence.user.findMany.mockImplementation(async (args) => [
        projection((args as { select?: unknown }).select),
      ]);
      persistence.user.updateMany.mockImplementation(async (args) => {
        const { where, data } = args as {
          where: {
            id: string;
            disabledAt: null;
            role: { is: { name: string } };
          };
          data: { disabledAt: Date };
        };
        if (
          author.id !== where.id ||
          author.role.name !== where.role.is.name ||
          author.disabledAt !== where.disabledAt
        )
          return { count: 0 };
        author.disabledAt = data.disabledAt;
        return { count: 1 };
      });
      persistence.refreshToken.create.mockImplementation(async (args) => {
        const { data } = args as {
          data: { userId: string; tokenHash: string; expiresAt: Date };
        };
        const session = {
          ...data,
          id: `author-session-${sessions.length + 1}`,
          revokedAt: null,
        };
        sessions.push(session);
        return session;
      });
      persistence.refreshToken.findUnique.mockImplementation(async (args) => {
        const { where } = args as { where: { id: string } };
        if (where.id === 'session-1')
          return {
            userId: safeUser.id,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 60000),
            user: { ...safeUser, role: { name: 'ADMIN' } },
          };
        const session = sessions.find((session) => session.id === where.id);
        return session ? { ...session, user: { ...author } } : null;
      });
      persistence.refreshToken.findMany.mockImplementation(async (args) => {
        const where = (args as { where?: { userId?: string; revokedAt?: null } })
          .where;
        return sessions.filter(
          (session) =>
            (!where?.userId || session.userId === where.userId) &&
            // Refresh queries omit revokedAt so reuse can be detected;
            // logout queries pin revokedAt: null.
            (where?.revokedAt === undefined ||
              session.revokedAt === where.revokedAt),
        );
      });
      persistence.refreshToken.updateMany.mockImplementation(async (args) => {
        const { where, data } = args as {
          where: { id?: string; userId?: string; revokedAt: null };
          data: { revokedAt: Date };
        };
        // Rotation claim targets one session by id; revocation targets
        // every active session of a user.
        const active = sessions.filter(
          (session) =>
            (where.id
              ? session.id === where.id
              : session.userId === where.userId) &&
            session.revokedAt === where.revokedAt,
        );
        for (const session of active) session.revokedAt = data.revokedAt;
        return { count: active.length };
      });
      persistence.$transaction.mockImplementation(async (run) => {
        const before = structuredClone(author);
        const oldSessions = structuredClone(sessions);
        try {
          return await run(persistence);
        } catch (error) {
          Object.assign(author, before);
          sessions.splice(0, sessions.length, ...oldSessions);
          throw error;
        }
      });
      return { author, sessions };
    };

    it('lets ADMIN deactivate an AUTHOR and invalidates issued sessions and future logins', async () => {
      const admin = auth();
      const { author } = managedAuthor();
      const first = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(200);
      const second = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(200);
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(first.body.accessToken, { type: 'bearer' })
        .expect(200);
      const disabled = await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(disabled.body).toMatchObject({
        id: author.id,
        role: { name: 'AUTHOR' },
        disabledAt: expect.any(String),
      });
      expect(disabled.body).not.toHaveProperty('passwordHash');
      for (const login of [first, second]) {
        await request(app.getHttpServer())
          .get('/auth/me')
          .auth(login.body.accessToken, { type: 'bearer' })
          .expect(401);
        await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: login.body.refreshToken })
          .expect(401);
      }
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(401);
      expect(persistence.user.delete).not.toHaveBeenCalled();
      expect(persistence.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: author.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('shows enabled and disabled AUTHOR state truthfully in existing ADMIN list and detail responses', async () => {
      const admin = auth();
      managedAuthor();
      const enabled = await request(app.getHttpServer())
        .get('/admin/users/author-1')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(enabled.body.disabledAt).toBeNull();
      const disabled = await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      const detail = await request(app.getHttpServer())
        .get('/admin/users/author-1')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      const list = await request(app.getHttpServer())
        .get('/admin/users')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(detail.body.disabledAt).toBe(disabled.body.disabledAt);
      expect(list.body.data[0].disabledAt).toBe(disabled.body.disabledAt);
      expect(detail.body).not.toHaveProperty('passwordHash');
    });

    it.each(['anonymous', 'USER', 'AUTHOR'])(
      'denies AUTHOR deactivation to %s',
      async (role) => {
        const operation = request(app.getHttpServer()).patch(
          '/admin/authors/author-1/deactivate',
        );
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation.expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.$transaction).not.toHaveBeenCalled();
        expect(persistence.user.updateMany).not.toHaveBeenCalled();
        expect(persistence.refreshToken.updateMany).not.toHaveBeenCalled();
      },
    );

    it.each(['USER', 'ADMIN'])(
      'rejects deactivation of a %s target without changing it or its sessions',
      async (role) => {
        const admin = auth();
        const { author } = managedAuthor();
        author.role.name = role;
        await request(app.getHttpServer())
          .patch('/admin/authors/author-1/deactivate')
          .auth(admin, { type: 'bearer' })
          .expect(409);
        expect(author.disabledAt).toBeNull();
        expect(persistence.refreshToken.updateMany).not.toHaveBeenCalled();
        expect(persistence.user.delete).not.toHaveBeenCalled();
      },
    );

    it('returns 404 for an unknown deactivation target', async () => {
      const admin = auth();
      const { author } = managedAuthor();
      await request(app.getHttpServer())
        .patch('/admin/authors/missing/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(404);
      expect(author.disabledAt).toBeNull();
      expect(persistence.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('preserves the original disabled timestamp and revoked sessions on repeated deactivation', async () => {
      const admin = auth();
      const { author, sessions } = managedAuthor();
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(200);
      const first = await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      const revokedAt = sessions[0].revokedAt!.toISOString();
      const second = await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(second.body.disabledAt).toBe(first.body.disabledAt);
      expect(sessions[0].revokedAt!.toISOString()).toBe(revokedAt);
      expect(persistence.user.delete).not.toHaveBeenCalled();
    });

    it('revokes lingering sessions even when an AUTHOR was already disabled', async () => {
      const admin = auth();
      const { author, sessions } = managedAuthor();
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(200);
      author.disabledAt = new Date('2026-01-01T00:00:00.000Z');
      const response = await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(response.body.disabledAt).toBe('2026-01-01T00:00:00.000Z');
      expect(sessions[0].revokedAt).toEqual(expect.any(Date));
    });

    it('rolls back deactivation if session revocation cannot commit', async () => {
      const admin = auth();
      const { author } = managedAuthor();
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: 'CorrectPassword123!' })
        .expect(200);
      persistence.refreshToken.updateMany.mockRejectedValueOnce(
        new InternalServerErrorException('Test-only persistence failure'),
      );
      await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(500);
      const detail = await request(app.getHttpServer())
        .get('/admin/users/author-1')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(detail.body.disabledAt).toBeNull();
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(200);
    });

    it('preserves the AUTHOR record, published post and ownership while writing only account status', async () => {
      const admin = auth();
      const { author } = managedAuthor();
      const post = {
        id: 'retained-post',
        slug: 'retained-post',
        title: 'Retained content',
        content: 'Existing published article with media',
        status: 'PUBLISHED',
        authorId: author.id,
        author: { id: author.id, name: author.name },
        categories: [],
        tags: [],
      };
      persistence.post.findFirst.mockResolvedValue(post);
      const before = await request(app.getHttpServer())
        .get('/posts/retained-post')
        .expect(200);
      await request(app.getHttpServer())
        .patch('/admin/authors/author-1/deactivate')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      const after = await request(app.getHttpServer())
        .get('/posts/retained-post')
        .expect(200);
      const retained = await request(app.getHttpServer())
        .get('/admin/users/author-1')
        .auth(admin, { type: 'bearer' })
        .expect(200);
      expect(after.body).toEqual(before.body);
      expect(after.body.authorId).toBe(author.id);
      expect(retained.body.id).toBe(author.id);
      expect(persistence.user.delete).not.toHaveBeenCalled();
      expect(persistence.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: author.id,
          role: { is: { name: 'AUTHOR' } },
          disabledAt: null,
        },
        data: { disabledAt: expect.any(Date) },
      });
      expect(persistence.user.update).not.toHaveBeenCalled();
    });

    it('keeps disabled state in role-change responses and enabled state in author-creation responses', async () => {
      const admin = auth();
      const { author } = managedAuthor();
      author.disabledAt = new Date('2026-01-01T00:00:00.000Z');
      persistence.user.update.mockResolvedValue({ ...author });
      const changed = await request(app.getHttpServer())
        .patch('/admin/users/author-1/role')
        .auth(admin, { type: 'bearer' })
        .send({ role: 'AUTHOR' })
        .expect(200);
      expect(changed.body.disabledAt).toBe(author.disabledAt.toISOString());
      persistence.user.findFirst.mockResolvedValue(null);
      persistence.user.create.mockResolvedValue({
        ...author,
        id: 'new-author',
        disabledAt: null,
      });
      const created = await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(admin, { type: 'bearer' })
        .send({
          name: 'New Author',
          email: 'new-author@example.com',
          password: 'AuthorInitial123!',
        })
        .expect(201);
      expect(created.body.disabledAt).toBeNull();
      expect(persistence.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ select: userAdminSelect }),
      );
    });

    it('documents deactivation and ADMIN disabled-state responses without expanding the public user schema', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const document: OpenAPIObject = response.body;
      const operation = document.paths['/admin/authors/{id}/deactivate'].patch!;
      expect(operation.security).toEqual([{ 'access-token': [] }]);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining(['200', '401', '403', '404', '409']),
      );
      const adminSchema = document.components!.schemas!
        .AdminUserResponseDto as SchemaObject;
      expect(adminSchema.required).toContain('disabledAt');
      expect(adminSchema.properties!.disabledAt).toMatchObject({
        type: 'string',
        format: 'date-time',
        nullable: true,
      });
      const publicSchema = document.components!.schemas!
        .UserResponseDto as SchemaObject;
      expect(publicSchema.properties).not.toHaveProperty('disabledAt');
      expect(
        JSON.stringify(
          document.paths['/admin/users'].get!.responses['200'],
        ),
      ).toContain('#/components/schemas/AdminUsersResponseDto');
      for (const [path, verb, status] of [
        ['/admin/users/{id}', 'get', '200'],
        ['/admin/users/{id}/role', 'patch', '200'],
        ['/admin/authors', 'post', '201'],
      ] as const) {
        const schema = document.paths[path][verb]!.responses[status];
        expect(JSON.stringify(schema)).toContain(
          '#/components/schemas/AdminUserResponseDto',
        );
      }
    });
  });

  describe('Users and Roles', () => {
    it.each(['anonymous', 'USER', 'AUTHOR'])(
      'denies AUTHOR creation to %s',
      async (role) => {
        const operation = request(app.getHttpServer()).post('/admin/authors');
        if (role !== 'anonymous')
          operation.auth(auth(role), { type: 'bearer' });
        await operation
          .send({
            name: 'New Author',
            email: 'new-author@example.com',
            password: 'AuthorInitial123!',
          })
          .expect(role === 'anonymous' ? 401 : 403);
        expect(persistence.user.create).not.toHaveBeenCalled();
        expect(persistence.role.findUnique).not.toHaveBeenCalled();
      },
    );

    it('rejects invalid AUTHOR fields and reuses the registration password policy', async () => {
      const valid = {
        name: 'New Author',
        email: 'new-author@example.com',
        password: 'AuthorInitial123!',
      };
      for (const input of [
        {},
        { email: valid.email, password: valid.password },
        { ...valid, name: '' },
        { ...valid, name: '   ' },
        { ...valid, name: null },
        { ...valid, name: 42 },
        { ...valid, email: 'invalid' },
        { name: valid.name, email: valid.email },
        ...[
          'Ab1!',
          'abcdefgh!',
          '12345678!',
          'Abcdefg1',
          'Valid 123!',
          'Valid123!\n',
          'رمزValid123!',
          'Valid123!é',
        ].map((password) => ({ ...valid, password })),
        { ...valid, password: null },
        { ...valid, password: 42 },
        { ...valid, role: 'ADMIN' },
        { ...valid, roleId: 'admin-id' },
        { ...valid, username: 'caller-choice' },
        { ...valid, confirmPassword: valid.password },
      ]) {
        const rejected = await request(app.getHttpServer())
          .post('/admin/authors')
          .auth(auth(), { type: 'bearer' })
          .send(input)
          .expect(400);
        expect(JSON.stringify(rejected.body)).not.toContain(valid.password);
      }
      expect(persistence.user.create).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
      expect(persistence.emailVerificationToken.create).not.toHaveBeenCalled();
      // Surrounding whitespace / case in the email is normalized, not
      // rejected, and only the normalized form is persisted.
      await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(auth(), { type: 'bearer' })
        .send({ ...valid, email: '  New-Author@Example.COM ' })
        .expect(201);
      expect(persistence.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'new-author@example.com' }),
        }),
      );
    });

    it('sanitizes AUTHOR persistence failures that could contain credential diagnostics', async () => {
      persistence.user.create.mockRejectedValue(
        new Error('test-only-passwordHash-diagnostic'),
      );
      const failure = await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(auth(), { type: 'bearer' })
        .send({
          name: 'New Author',
          email: 'new-author@example.com',
          password: 'AuthorInitial123!',
        })
        .expect(500);
      expect(failure.body.message).toBe('Author creation failed.');
      expect(JSON.stringify(failure.body)).not.toContain(
        'test-only-passwordHash-diagnostic',
      );
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    });

    it('enforces USER-to-AUTHOR rejection at persistence time after a concurrent role change', async () => {
      // First read is the last-active-ADMIN pre-check (target not ADMIN);
      // the service then reads a concurrently-changed ADMIN role.
      persistence.user.findUnique
        .mockResolvedValueOnce({
          id: 'user-2',
          role: { name: 'AUTHOR' },
          disabledAt: null,
        })
        .mockResolvedValue({
          id: 'user-2',
          role: { name: 'ADMIN' },
        });
      persistence.user.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          'test-only-missing-conditional-update',
          { code: 'P2025', clientVersion: 'test' },
        ),
      );
      await request(app.getHttpServer())
        .patch('/admin/users/user-2/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'AUTHOR' })
        .expect(409);
      expect(persistence.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-2', NOT: { role: { is: { name: 'USER' } } } },
        }),
      );
    });

    it('documents the ADMIN author request, safe response and all requested errors without password examples', async () => {
      const response = await request(app.getHttpServer())
        .get('/api-json')
        .expect(200);
      const document: OpenAPIObject = response.body;
      const operation = document.paths['/admin/authors'].post!;
      expect(operation.security).toEqual([{ 'access-token': [] }]);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining(['201', '400', '401', '403', '409']),
      );
      const dto = document.components!.schemas!.CreateAuthorDto as SchemaObject;
      expect(dto.required).toEqual(
        expect.arrayContaining(['name', 'email', 'password']),
      );
      expect(Object.keys(dto.properties!).sort()).toEqual([
        'email',
        'name',
        'password',
      ]);
      expect(dto.properties!.password).toMatchObject({
        writeOnly: true,
        minLength: 8,
        pattern: expect.any(String),
      });
      expect(dto.properties!.password).not.toHaveProperty('example');
      expect(operation.requestBody).not.toHaveProperty(
        'content.application/json.example',
      );
      expect(operation.responses['201']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/AdminUserResponseDto' },
          },
        },
      });
      const user = document.components!.schemas!
        .UserResponseDto as SchemaObject;
      expect(user.properties).not.toHaveProperty('password');
      expect(user.properties).not.toHaveProperty('passwordHash');
    });

    it('does not promote an existing USER to AUTHOR through role administration', async () => {
      await request(app.getHttpServer())
        .patch('/admin/users/user-2/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'AUTHOR' })
        .expect(409);
      expect(persistence.user.update).not.toHaveBeenCalled();
    });
    it('rejects a case-variant existing email before AUTHOR creation', async () => {
      persistence.user.findFirst.mockResolvedValue({ id: safeUser.id });
      await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(auth(), { type: 'bearer' })
        .send({
          name: 'New Author',
          email: 'READER@example.com',
          password: 'AuthorInitial123!',
        })
        .expect(409);
      expect(persistence.user.create).not.toHaveBeenCalled();
      expect(persistence.user.update).not.toHaveBeenCalled();
    });

    it('rejects duplicate AUTHOR email safely without promoting or overwriting the existing account', async () => {
      persistence.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          'test-only-private-database-detail',
          { code: 'P2002', clientVersion: 'test' },
        ),
      );
      const response = await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(auth(), { type: 'bearer' })
        .send({
          name: 'New Author',
          email: safeUser.email,
          password: 'AuthorInitial123!',
        })
        .expect(409);
      expect(JSON.stringify(response.body)).not.toContain(
        'test-only-private-database-detail',
      );
      expect(persistence.user.update).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
      expect(persistence.emailVerificationToken.create).not.toHaveBeenCalled();
    });

    it('lets ADMIN create an AUTHOR who immediately signs in with the initial password', async () => {
      const initialPassword = 'AuthorInitial123!'; // Test-only credential.
      let stored: { passwordHash: string } | undefined;
      const author = {
        ...safeUser,
        id: 'created-author',
        email: 'author@example.com',
        name: 'New Author',
        role: { name: 'AUTHOR' },
      };
      persistence.user.create.mockImplementation(async (args) => {
        stored = (args as { data: { passwordHash: string } }).data;
        return author;
      });
      const created = await request(app.getHttpServer())
        .post('/admin/authors')
        .auth(auth(), { type: 'bearer' })
        .send({
          name: '  New Author  ',
          email: author.email,
          password: initialPassword,
        })
        .expect(201);
      expect(created.body).toMatchObject({
        id: author.id,
        name: author.name,
        email: author.email,
        role: { name: 'AUTHOR' },
      });
      expect(created.body).not.toHaveProperty('password');
      expect(created.body).not.toHaveProperty('passwordHash');
      expect(created.body).not.toHaveProperty('accessToken');
      expect(created.body).not.toHaveProperty('refreshToken');
      expect(await argon2.verify(stored!.passwordHash, initialPassword)).toBe(
        true,
      );
      expect(persistence.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          select: userAdminSelect,
          data: expect.objectContaining({
            name: author.name,
            email: author.email,
            roleId: 'role-id',
            username: expect.stringMatching(/^user_[a-f0-9]{64}$/),
          }),
        }),
      );
      expect(persistence.role.findUnique).toHaveBeenCalledWith({
        where: { name: 'AUTHOR' },
      });
      expect(persistence.emailVerificationToken.create).not.toHaveBeenCalled();
      expect(mail.sendEmailVerification).not.toHaveBeenCalled();
      expect(mail.sendPasswordReset).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
      persistence.user.findUnique.mockImplementation(async (args) =>
        (args as { select?: unknown }).select
          ? author
          : { ...author, disabledAt: null, passwordHash: stored!.passwordHash },
      );
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: author.email, password: initialPassword })
        .expect(200);
      expect(jwt.verify(login.body.accessToken)).toMatchObject({
        sub: author.id,
        role: 'AUTHOR',
        sid: 'session-1',
      });
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: author.id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: author,
      });
      const me = await request(app.getHttpServer())
        .get('/auth/me')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(200);
      expect(me.body).toMatchObject({
        id: author.id,
        role: { name: 'AUTHOR' },
      });
      expect(me.body).not.toHaveProperty('passwordHash');
    });

    it('keeps user administration private', async () => {
      await request(app.getHttpServer()).get('/admin/users').expect(401);
      await request(app.getHttpServer())
        .get('/admin/users')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(403);
      expect(persistence.user.findMany).not.toHaveBeenCalled();
    });
    it('uses safe projections for user listing and detail', async () => {
      const list = await request(app.getHttpServer())
        .get('/admin/users')
        .auth(auth(), { type: 'bearer' })
        .expect(200);
      const detail = await request(app.getHttpServer())
        .get('/admin/users/user-1')
        .auth(auth(), { type: 'bearer' })
        .expect(200);
      expect(list.body.data[0].passwordHash).toBeUndefined();
      expect(list.body.meta).toMatchObject({ page: 1, limit: 10, total: 1 });
      expect(detail.body.passwordHash).toBeUndefined();
      expect(persistence.user.findMany).toHaveBeenCalledWith({
        where: { AND: [] },
        select: userAdminListSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 0,
        take: 10,
      });
      expect(persistence.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: userAdminSelect,
      });
      expect(userPublicSelect).not.toHaveProperty('passwordHash');
    });
    it('returns 404 for a missing user', async () => {
      persistence.user.findUnique.mockResolvedValue(null);
      await request(app.getHttpServer())
        .get('/admin/users/missing')
        .auth(auth(), { type: 'bearer' })
        .expect(404);
    });
    it('resolves a seeded role and updates only the role reference', async () => {
      await request(app.getHttpServer())
        .patch('/admin/users/user-2/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'ADMIN' })
        .expect(200);
      expect(persistence.role.findUnique).toHaveBeenCalledWith({
        where: { name: 'ADMIN' },
      });
      expect(persistence.user.update).toHaveBeenCalledWith({
        where: { id: 'user-2' },
        data: { roleId: 'role-id' },
        select: userAdminSelect,
      });
    });
    it('does not resolve roles or write for a missing user', async () => {
      persistence.user.findUnique.mockResolvedValue(null);
      await request(app.getHttpServer())
        .patch('/admin/users/missing/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'AUTHOR' })
        .expect(404);
      expect(persistence.role.findUnique).not.toHaveBeenCalled();
      expect(persistence.user.update).not.toHaveBeenCalled();
    });
    it('rejects unsupported roles before persistence', async () => {
      await request(app.getHttpServer())
        .patch('/admin/users/user-1/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'SUPERUSER' })
        .expect(400);
      expect(persistence.user.update).not.toHaveBeenCalled();
    });
    it('reports a missing seeded role as a server configuration error without updating', async () => {
      persistence.role.findUnique.mockResolvedValue(null);
      await request(app.getHttpServer())
        .patch('/admin/users/user-2/role')
        .auth(auth(), { type: 'bearer' })
        .send({ role: 'ADMIN' })
        .expect(500);
      expect(persistence.user.update).not.toHaveBeenCalled();
    });
  });

  describe('Auth and Sessions', () => {
    it('prevents shared caching for case-insensitive auth routes', async () => {
      const login = await request(app.getHttpServer())
        .post('/AUTH/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(200);
      expect(login.headers['cache-control']).toBe('private, no-store');
      const refresh = await request(app.getHttpServer())
        .post('/Auth/refresh')
        .send({ refreshToken: 'invalid' })
        .expect(401);
      expect(refresh.headers['cache-control']).toBe('private, no-store');
    });
    it('invalidates issued access and refresh tokens after logout and rejects disabled login/refresh', async () => {
      let revoked = false;
      let disabled = false;
      let tokenHash = '';
      persistence.user.findUnique.mockImplementation(async (args) => ({
        ...safeUser,
        disabledAt: disabled ? new Date() : null,
        ...((args as { select?: unknown }).select ? {} : { passwordHash }),
      }));
      persistence.refreshToken.create.mockImplementation(async (args) => {
        tokenHash = (args as { data: { tokenHash: string } }).data.tokenHash;
        return { id: 's' };
      });
      persistence.refreshToken.findUnique.mockImplementation(async () => ({
        userId: safeUser.id,
        revokedAt: revoked ? new Date() : null,
        expiresAt: new Date(Date.now() + 60000),
        user: { ...safeUser, disabledAt: disabled ? new Date() : null },
      }));
      persistence.refreshToken.findMany.mockImplementation(async () =>
        revoked ? [] : [{ id: 's', tokenHash }],
      );
      persistence.refreshToken.update.mockImplementation(async () => {
        revoked = true;
        return {};
      });
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(200);
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(200);
      disabled = true;
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(401);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(401);
      disabled = false;
      const refreshed = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(200);
      // Rotation: a replacement refresh token is returned and the
      // presented one is revoked, so logout uses the replacement.
      expect(refreshed.body.refreshToken).toEqual(expect.any(String));
      expect(refreshed.body.refreshToken).not.toBe(login.body.refreshToken);
      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken: refreshed.body.refreshToken })
        .expect(200);
      for (const token of [login.body.accessToken, refreshed.body.accessToken])
        await request(app.getHttpServer())
          .get('/auth/me')
          .auth(token, { type: 'bearer' })
          .expect(401);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: refreshed.body.refreshToken })
        .expect(401);
      // The rotated-away original token is dead too.
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: login.body.refreshToken })
        .expect(401);
      revoked = false;
      persistence.refreshToken.updateMany.mockImplementation(async () => {
        revoked = true;
        return { count: 1 };
      });
      await request(app.getHttpServer())
        .post('/auth/logout-all')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(200);
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(login.body.accessToken, { type: 'bearer' })
        .expect(401);
    });
    it('marks token exchanges and authenticated failures private/no-store and ignores ambient cookies', async () => {
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(200);
      expect(login.headers['cache-control']).toBe('private, no-store');
      const denied = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', `accessToken=${login.body.accessToken}`)
        .expect(401);
      expect(denied.headers['cache-control']).toBe('private, no-store');
      expect(login.headers['set-cookie']).toBeUndefined();
      const first = jwt.verify(login.body.accessToken);
      expect(first.sid).toBe('session-1');
      const second = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(200);
      expect(second.body.refreshToken).not.toBe(login.body.refreshToken);
    });
    it('rejects revoked, disabled and unbound access tokens and authorizes using the current role', async () => {
      const accessToken = jwt.sign({
        sub: 'user-1',
        email: safeUser.email,
        role: 'ADMIN',
        sid: 's',
      });
      for (const session of [
        null,
        {
          userId: 'other-user',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60000),
          user: safeUser,
        },
        {
          userId: safeUser.id,
          revokedAt: null,
          expiresAt: new Date(0),
          user: safeUser,
        },
        {
          userId: safeUser.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60000),
          user: null,
        },
      ]) {
        persistence.refreshToken.findUnique.mockResolvedValue(session);
        await request(app.getHttpServer())
          .get('/auth/me')
          .auth(accessToken, { type: 'bearer' })
          .expect(401);
      }
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60000),
        user: safeUser,
      });
      await request(app.getHttpServer())
        .get('/admin/users')
        .auth(accessToken, { type: 'bearer' })
        .expect(401);
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: { ...safeUser, disabledAt: new Date() },
      });
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(accessToken, { type: 'bearer' })
        .expect(401);
      persistence.refreshToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: { ...safeUser, disabledAt: null },
      });
      await request(app.getHttpServer())
        .get('/admin/users')
        .auth(accessToken, { type: 'bearer' })
        .expect(403);
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(jwt.sign({ sub: 'user-1', role: 'ADMIN' }), { type: 'bearer' })
        .expect(401);
    });
    it('rejects invalid registration passwords, confirmations and role injection before persistence', async () => {
      const valid = { email: 'new@example.com', password: 'Valid123!' };
      for (const input of [
        ...[
          'Ab1!',
          'abcdefgh!',
          '12345678!',
          'Abcdefg1',
          'Valid 123!',
          'Valid123!\n',
          'رمزValid123!',
          'Valid123!é',
        ].map((password) => ({ ...valid, password })),
        { ...valid, confirmPassword: 'Different123!' },
        { ...valid, confirmPassword: null },
        { ...valid, role: 'AUTHOR' },
        { ...valid, roleId: 'admin-id' },
        { ...valid, username: '   ' },
        { ...valid, name: '   ' },
      ]) {
        await request(app.getHttpServer())
          .post('/auth/register')
          .send(input)
          .expect(400);
      }
      expect(persistence.user.create).not.toHaveBeenCalled();
      expect(persistence.emailVerificationToken.create).not.toHaveBeenCalled();
      // Surrounding whitespace / case in the email is normalized, not
      // rejected, and only the normalized form is persisted.
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ ...valid, email: '  New@Example.COM ' })
        .expect(201);
      expect(persistence.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'new@example.com' }),
        }),
      );
    });
    it('reports database uniqueness conflicts without creating verification or session state', async () => {
      persistence.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: 'reader@example.com', password: 'Valid123!' })
        .expect(409);
      expect(persistence.emailVerificationToken.create).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    });
    it('accepts frontend registration without profile fields and requires a separate login', async () => {
      persistence.user.create.mockImplementation(async (args) => ({
        ...safeUser,
        ...(args as { data: object }).data,
        passwordHash: undefined,
      }));
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'new@example.com',
          password: 'Valid123!',
          confirmPassword: 'Valid123!',
        })
        .expect(201);
      expect(response.body.user.username).toMatch(/^user_[a-f0-9]{64}$/);
      expect(response.body.user.name).toBe(response.body.user.username);
      expect(response.body).not.toHaveProperty('accessToken');
      expect(response.body).not.toHaveProperty('refreshToken');
      expect(response.body.message).toContain('Log in');
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
      expect(persistence.role.findUnique).toHaveBeenCalledWith({
        where: { name: 'USER' },
      });
      const stored = (
        persistence.user.create.mock.calls[0][0] as {
          data: { passwordHash: string };
        }
      ).data;
      expect(await argon2.verify(stored.passwordHash, 'Valid123!')).toBe(true);
      persistence.user.findUnique.mockImplementation(async (args) =>
        (args as { select?: unknown }).select
          ? safeUser
          : { ...safeUser, passwordHash: stored.passwordHash },
      );
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'new@example.com', password: 'Valid123!' })
        .expect(200);
    });
    it('registers with a hashed password/default role and hides verification links in production', async () => {
      const previousMode = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const response = await request(app.getHttpServer())
          .post('/auth/register')
          .send({
            email: 'new@example.com',
            username: 'new_reader',
            name: 'New Reader',
            password: 'CorrectPassword123!',
          })
          .expect(201);
        expect(response.body.verificationUrl).toBeUndefined();
        expect(response.body.user.passwordHash).toBeUndefined();
        expect(persistence.user.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              username: 'new_reader',
              name: 'New Reader',
            }),
          }),
        );
        expect(persistence.role.findUnique).toHaveBeenCalledWith({
          where: { name: 'USER' },
        });
        const data = (
          persistence.user.create.mock.calls[0][0] as {
            data: { passwordHash: string; roleId: string };
          }
        ).data;
        expect(data.roleId).toBe('role-id');
        expect(
          await argon2.verify(data.passwordHash, 'CorrectPassword123!'),
        ).toBe(true);
        expect(persistence.user.create).toHaveBeenCalledWith(
          expect.objectContaining({ select: userPublicSelect }),
        );
        // Verification mail is sent through the Apps Script relay,
        // but the link itself never appears in the response.
        const mailCalls = mail.sendEmailVerification.mock.calls as unknown as [
          string,
          string,
        ][];
        expect(mailCalls[mailCalls.length - 1][0]).toBe('reader@example.com');
        expect(mailCalls[mailCalls.length - 1][1]).toMatch(
          /^https:\/\/example\.invalid\/verify-email\?token=[0-9a-f]{64}$/,
        );
      } finally {
        if (previousMode === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousMode;
      }
    });
    it.each([
      'unknown user',
      'no password',
      'wrong password',
      'no role',
      'invalid role',
    ])('rejects %s without creating a session', async (scenario) => {
      if (scenario === 'unknown user')
        persistence.user.findUnique.mockResolvedValue(null);
      else if (scenario === 'no password')
        persistence.user.findUnique.mockResolvedValue({
          ...safeUser,
          passwordHash: null,
        });
      else if (scenario === 'no role')
        persistence.user.findUnique.mockResolvedValue({
          ...safeUser,
          passwordHash,
          role: null,
        });
      else if (scenario === 'invalid role')
        persistence.user.findUnique.mockResolvedValue({
          ...safeUser,
          passwordHash,
          role: { name: 'SUPERUSER' },
        });
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: safeUser.email,
          password:
            scenario === 'wrong password'
              ? 'WrongPassword123!'
              : 'CorrectPassword123!',
        })
        .expect(401);
      expect(response.body.accessToken).toBeUndefined();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    });
    it('logs in with real signing/hashing and stores only a refresh-token hash', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: safeUser.email, password: 'CorrectPassword123!' })
        .expect(200);
      expect(jwt.verify(response.body.accessToken)).toEqual(
        expect.objectContaining({ sub: 'user-1', role: 'USER' }),
      );
      expect(response.body.user.passwordHash).toBeUndefined();
      const data = (
        persistence.refreshToken.create.mock.calls[0][0] as {
          data: { tokenHash: string; userId: string; expiresAt: Date };
        }
      ).data;
      expect(data.userId).toBe('user-1');
      expect(data.tokenHash).not.toBe(response.body.refreshToken);
      expect(
        await argon2.verify(data.tokenHash, response.body.refreshToken),
      ).toBe(true);
      expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
    it('rejects a malformed refresh token before querying sessions', async () => {
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: 'invalid' })
        .expect(401);
      expect(persistence.refreshToken.findMany).not.toHaveBeenCalled();
    });
    it('rejects a signed token that matches no stored session', async () => {
      const refreshToken = jwt.sign(
        { sub: 'user-1' },
        { secret: settings.JWT_REFRESH_SECRET, algorithm: 'HS256', issuer: 'kia-blog', audience: 'kia-blog-refresh' },
      );
      persistence.refreshToken.findMany.mockResolvedValue([
        { id: 'unrelated', tokenHash: passwordHash },
      ]);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(401);
      expect(persistence.user.findUnique).not.toHaveBeenCalled();
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    });
    it('rejects revoked/expired sessions and revokes every session on reuse', async () => {
      const refreshToken = jwt.sign(
        { sub: 'user-1' },
        { secret: settings.JWT_REFRESH_SECRET, algorithm: 'HS256', issuer: 'kia-blog', audience: 'kia-blog-refresh' },
      );
      // The presented token matches an already-revoked (rotated-away)
      // session: reuse, so every session for the account is revoked.
      persistence.refreshToken.findMany.mockResolvedValue([
        {
          id: 'rotated-away',
          tokenHash: await argon2.hash(refreshToken),
          revokedAt: new Date(),
        },
      ]);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(401);
      // Revoked rows are included in the lookup so reuse is detectable.
      expect(persistence.refreshToken.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          expiresAt: { gt: expect.any(Date) },
        },
      });
      expect(persistence.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(persistence.refreshToken.create).not.toHaveBeenCalled();
    });
    it('refreshes using the current database role rather than a stale token role', async () => {
      const refreshToken = jwt.sign(
        { sub: 'user-1', role: 'USER' },
        { secret: settings.JWT_REFRESH_SECRET, algorithm: 'HS256', issuer: 'kia-blog', audience: 'kia-blog-refresh' },
      );
      persistence.refreshToken.findMany.mockResolvedValue([
        { id: 's', tokenHash: await argon2.hash(refreshToken), revokedAt: null },
      ]);
      persistence.user.findUnique.mockResolvedValue({
        ...safeUser,
        role: { name: 'AUTHOR' },
      });
      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(200);
      expect(jwt.verify(response.body.accessToken)).toEqual(
        expect.objectContaining({ role: 'AUTHOR' }),
      );
      // Rotation: presented session claimed, replacement token issued.
      expect(persistence.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 's', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(response.body.refreshToken).toEqual(expect.any(String));
      expect(response.body.refreshToken).not.toBe(refreshToken);
      expect(persistence.refreshToken.create).toHaveBeenCalledTimes(1);
    });
    it('logs out only the matching session', async () => {
      const refreshToken = jwt.sign(
        { sub: 'user-1' },
        { secret: settings.JWT_REFRESH_SECRET, algorithm: 'HS256', issuer: 'kia-blog', audience: 'kia-blog-refresh' },
      );
      persistence.refreshToken.findMany.mockResolvedValue([
        { id: 'other', tokenHash: passwordHash },
        { id: 'matching', tokenHash: await argon2.hash(refreshToken) },
      ]);
      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken })
        .expect(200);
      expect(persistence.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'matching' },
        data: { revokedAt: expect.any(Date) },
      });
    });
    it('requires authentication for logout-all and revokes only current user sessions', async () => {
      await request(app.getHttpServer()).post('/auth/logout-all').expect(401);
      await request(app.getHttpServer())
        .post('/auth/logout-all')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(200);
      expect(persistence.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('Protected interaction routes', () => {
    it.each(['/posts/p/comments', '/posts/p/like', '/posts/p/bookmark'])(
      'rejects anonymous writes to %s',
      async (route) => {
        await request(app.getHttpServer())
          .post(route)
          .send({ content: 'Hello' })
          .expect(401);
      },
    );
    it('validates a media upload before calling Cloudinary', async () => {
      await request(app.getHttpServer())
        .post('/media/images')
        .auth(auth('USER'), { type: 'bearer' })
        .expect(422);
      expect(cloudinary.uploadImage).not.toHaveBeenCalled();
    });
    it('does not expose obsolete /users test routes', async () => {
      await request(app.getHttpServer()).get('/users/test').expect(404);
    });
  });

  describe('security hardening: throttles, docs gate, reset policy and audit logging', () => {
    // Stateful in-memory throttler storage so limits are real but fast.
    const statefulStorage = () => {
      const hits = new Map<string, number>();
      return {
        reset: () => hits.clear(),
        increment: async (key: string, _ttl: number, limit: number) => {
          const total = (hits.get(key) ?? 0) + 1;
          hits.set(key, total);
          return {
            totalHits: total,
            timeToExpire: 60,
            isBlocked: total > limit,
            timeToBlockExpire: 0,
          };
        },
      };
    };
    const allowAll = {
      increment: async () => ({
        totalHits: 1,
        timeToExpire: 60,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    };
    const storage = statefulStorage();
    const buildModule = (storageProvider: unknown) =>
      Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(GITHUB_FETCH)
        .useValue(githubFetch)
        .overrideProvider(GOOGLE_OAUTH_CLIENT)
        .useValue(google)
        .overrideProvider(ConfigService)
        .useValue({
          get: (key: string) => settings[key],
          getOrThrow: (key: string) => {
            if (!(key in settings))
              throw new Error(`Unexpected configuration: ${key}`);
            return settings[key];
          },
        })
        .overrideProvider(PrismaService)
        .useValue(persistence)
        .overrideProvider(MailService)
        .useValue(mail)
        .overrideProvider(CloudinaryService)
        .useValue(cloudinary)
        .overrideProvider(ThrottlerStorage)
        .useValue(storageProvider)
        .compile();

    describe('rate limits', () => {
      let limitedApp: INestApplication;
      let limitedJwt: JwtService;

      beforeAll(async () => {
        const moduleRef = await buildModule(storage);
        limitedApp = moduleRef.createNestApplication();
        limitedApp.useGlobalPipes(
          new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
          }),
        );
        await limitedApp.init();
        limitedJwt = moduleRef.get(JwtService);
      });
      afterAll(async () => {
        await limitedApp?.close();
      });
      beforeEach(() => storage.reset());

      it('limits login to 10 attempts per minute', async () => {
        persistence.user.findUnique.mockResolvedValue(null);
        for (let attempt = 0; attempt < 10; attempt++) {
          await request(limitedApp.getHttpServer())
            .post('/auth/login')
            .send({ email: 'throttled@example.com', password: 'WrongPassword1!' })
            .expect(401);
        }
        await request(limitedApp.getHttpServer())
          .post('/auth/login')
          .send({ email: 'throttled@example.com', password: 'WrongPassword1!' })
          .expect(429);
      });

      it('limits registration to 5 attempts per minute', async () => {
        const body = {
          email: 'throttled@example.com',
          password: 'CorrectPassword123!',
        };
        for (let attempt = 0; attempt < 5; attempt++) {
          await request(limitedApp.getHttpServer())
            .post('/auth/register')
            .send(body);
        }
        await request(limitedApp.getHttpServer())
          .post('/auth/register')
          .send(body)
          .expect(429);
      });

      it('limits comment creation and replies to 10 per minute', async () => {
        persistence.refreshToken.findUnique.mockResolvedValue({
          userId: 'user-1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: { ...safeUser, role: { name: 'USER' } },
        });
        const token = limitedJwt.sign({
          sub: 'user-1',
          email: safeUser.email,
          role: 'USER',
          sid: 'session-1',
        });
        persistence.post.findFirst.mockResolvedValue({ id: 'post-1' });
        persistence.comment.findFirst.mockResolvedValue({
          id: 'parent',
          postId: 'post-1',
        });
        persistence.comment.create.mockResolvedValue({ id: 'comment-created' });

        for (let attempt = 0; attempt < 10; attempt++) {
          await request(limitedApp.getHttpServer())
            .post('/posts/post-1/comments')
            .auth(token, { type: 'bearer' })
            .send({ content: 'hello' })
            .expect(201);
        }
        await request(limitedApp.getHttpServer())
          .post('/posts/post-1/comments')
          .auth(token, { type: 'bearer' })
          .send({ content: 'hello' })
          .expect(429);

        for (let attempt = 0; attempt < 10; attempt++) {
          await request(limitedApp.getHttpServer())
            .post('/comments/parent/replies')
            .auth(token, { type: 'bearer' })
            .send({ content: 'hello' })
            .expect(201);
        }
        await request(limitedApp.getHttpServer())
          .post('/comments/parent/replies')
          .auth(token, { type: 'bearer' })
          .send({ content: 'hello' })
          .expect(429);
      });
    });

    describe('swagger docs gate', () => {
      it('serves /api only when ENABLE_SWAGGER is exactly "true"', async () => {
        const lockedModule = await buildModule(allowAll);
        const lockedApp = lockedModule.createNestApplication();
        lockedApp.useGlobalPipes(
          new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
          }),
        );
        // Fail-closed: no explicit opt-in, no docs, whatever NODE_ENV says.
        setupSwaggerIfEnabled(lockedApp, undefined);
        await lockedApp.init();
        await request(lockedApp.getHttpServer()).get('/api').expect(404);
        await lockedApp.close();

        const openModule = await buildModule(allowAll);
        const openApp = openModule.createNestApplication();
        openApp.useGlobalPipes(
          new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
          }),
        );
        setupSwaggerIfEnabled(openApp, 'true');
        await openApp.init();
        await request(openApp.getHttpServer()).get('/api').expect(200);
        await openApp.close();
      });
    });

    describe('reset password policy', () => {
      it('rejects weak reset passwords with the register policy', async () => {
        const weak = [
          'weakpass', // no digit or symbol
          'NoDigits!', // no digit
          '12345678!', // no letter
          'Has Space1!', // whitespace
          'Sh0rt!', // too short
        ];
        for (const newPassword of weak) {
          await request(app.getHttpServer())
            .post('/auth/reset-password')
            .send({ token: 'valid-looking-token', newPassword })
            .expect(400);
        }
      });
    });

    describe('failed-login audit logging', () => {
      it('emits exactly one warning without credential material', async () => {
        const warn = jest
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        persistence.user.findUnique.mockResolvedValue(null);

        await request(app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'ghost@example.com', password: 'WrongPassword1!' })
          .expect(401);

        expect(warn).toHaveBeenCalledTimes(1);
        const logged = JSON.stringify(warn.mock.calls);
        expect(logged).toContain('auth.login.failed');
        expect(logged).not.toContain('ghost@example.com');
        expect(logged).not.toContain('WrongPassword1!');
        warn.mockRestore();
      });
    });
  });
});
