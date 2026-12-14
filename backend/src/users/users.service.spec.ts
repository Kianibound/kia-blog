import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import type { PrismaService } from '../database/prisma.service';
import type { RolesService } from '../roles/roles.service';
import { Prisma } from '../generated/prisma/client';

// Admin account guards (activate / block / unblock / delete) cross the public
// UsersService interface with only persistence replaced.
describe('UsersService admin account guards', () => {
  const row = (
    role: string | null,
    disabledAt: Date | null = null,
  ): Record<string, unknown> => ({
    id: 'target-1',
    email: 'target@example.test',
    username: 'target',
    name: 'Target',
    avatarUrl: null,
    emailVerified: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    disabledAt,
    role: role ? { name: role } : null,
    _count: { comments: 2, bookmarks: 3, posts: 0, postLikes: 5, media: 1 },
  });

  const user = {
    updateMany: jest.fn<(args: unknown) => Promise<unknown>>(),
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
    findMany: jest.fn<(args: unknown) => Promise<unknown[]>>(),
    count: jest.fn<(args: unknown) => Promise<number>>(),
    delete: jest.fn<(args: unknown) => Promise<unknown>>(),
    deleteMany: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  const comment = {
    groupBy: jest.fn<(args: unknown) => Promise<unknown[]>>(),
    findMany: jest.fn<(args: unknown) => Promise<unknown[]>>(),
  };
  const refreshToken = {
    updateMany: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  const post = {
    groupBy: jest.fn<(args: unknown) => Promise<unknown[]>>(),
    findMany: jest.fn<(args: unknown) => Promise<unknown[]>>(),
  };
  const prisma = {
    user,
    refreshToken,
    comment,
    post,
    $transaction: jest.fn(
      async (run: (tx: unknown) => Promise<unknown>) =>
        run({ user, refreshToken, comment }),
    ),
  };
  const service = new UsersService(
    prisma as unknown as PrismaService,
    {} as RolesService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      async (run: (tx: unknown) => Promise<unknown>) =>
        run({ user, refreshToken, comment }),
    );
    user.updateMany.mockResolvedValue({ count: 1 });
    refreshToken.updateMany.mockResolvedValue({ count: 1 });
    user.delete.mockResolvedValue(row('USER'));
    user.deleteMany.mockResolvedValue({ count: 1 });
    comment.groupBy.mockResolvedValue([]);
    comment.findMany.mockResolvedValue([]);
    post.groupBy.mockResolvedValue([]);
    post.findMany.mockResolvedValue([]);
  });

  describe('activateAuthor', () => {
    it('clears disabledAt for a deactivated AUTHOR', async () => {
      user.findUnique.mockResolvedValue(row('AUTHOR'));
      await expect(service.activateAuthor('target-1')).resolves.toMatchObject({
        disabledAt: null,
      });
      expect(user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'target-1',
          role: { is: { name: 'AUTHOR' } },
          disabledAt: { not: null },
        },
        data: { disabledAt: null },
      });
    });

    it('is idempotent for an already-active AUTHOR', async () => {
      user.updateMany.mockResolvedValue({ count: 0 });
      user.findUnique.mockResolvedValue(row('AUTHOR'));
      await expect(service.activateAuthor('target-1')).resolves.toMatchObject({
        disabledAt: null,
      });
    });

    it.each(['USER', 'ADMIN', null])(
      'refuses a %s target with 409',
      async (role) => {
        user.findUnique.mockResolvedValue(row(role));
        await expect(service.activateAuthor('target-1')).rejects.toThrow(
          ConflictException,
        );
      },
    );

    it('404s a missing user', async () => {
      user.findUnique.mockResolvedValue(null);
      await expect(service.activateAuthor('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findAdminUsers', () => {
    it('paginates with role and search filters and returns meta', async () => {
      user.findMany.mockResolvedValue([row('USER')]);
      user.count.mockResolvedValue(21);
      const result = await service.findAdminUsers({
        page: 2,
        limit: 10,
        role: 'USER',
        search: ' tar ',
      });
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        total: 21,
        totalPages: 3,
      });
      // USER filter includes null-role legacy rows (regular users).
      expect(user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
          where: {
            AND: [
              {
                OR: [{ role: { is: { name: 'USER' } } }, { roleId: null }],
              },
              {
                OR: [
                  { name: { contains: 'tar', mode: 'insensitive' } },
                  { email: { contains: 'tar', mode: 'insensitive' } },
                  { username: { contains: 'tar', mode: 'insensitive' } },
                ],
              },
            ],
          },
        }),
      );
      expect(result.data[0]._count).toMatchObject({
        postLikes: 5,
        media: 1,
        repliesReceived: 0,
      });
      expect(user.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.anything() }),
      );
      // No articles: zeroed stats, no latest post.
      expect(result.data[0].postStats).toEqual({
        total: 0,
        published: 0,
        drafts: 0,
        latestPost: null,
      });
    });

    it('adds per-author article stats and the latest article', async () => {
      user.findMany.mockResolvedValue([row('AUTHOR')]);
      user.count.mockResolvedValue(1);
      post.groupBy.mockResolvedValue([
        { authorId: 'target-1', status: 'PUBLISHED', _count: { _all: 9 } },
        { authorId: 'target-1', status: 'DRAFT', _count: { _all: 3 } },
        { authorId: 'target-1', status: 'DEPRECATED', _count: { _all: 1 } },
      ]);
      const updatedAt = new Date('2026-12-10T10:00:00.000Z');
      post.findMany.mockResolvedValue([
        {
          authorId: 'target-1',
          title: 'آخرین مقاله',
          slug: 'latest-post',
          status: 'DRAFT',
          updatedAt,
        },
      ]);
      const result = await service.findAdminUsers({
        page: 1,
        limit: 100,
        role: 'AUTHOR',
      });
      expect(result.data[0].postStats).toEqual({
        total: 13,
        published: 9,
        drafts: 3,
        latestPost: {
          title: 'آخرین مقاله',
          slug: 'latest-post',
          status: 'DRAFT',
          updatedAt,
        },
      });
      expect(post.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['authorId', 'status'],
          where: { authorId: { in: ['target-1'] } },
        }),
      );
      expect(post.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          distinct: ['authorId'],
          where: { authorId: { in: ['target-1'] } },
        }),
      );
    });
  });

  describe('blockUser / unblockUser', () => {
    it('blocks a USER and revokes refresh tokens', async () => {
      user.findUnique.mockResolvedValue(row('USER', new Date()));
      await expect(
        service.blockUser('target-1', 'admin-1'),
      ).resolves.toMatchObject({ role: { name: 'USER' } });
      expect(refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'target-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('is idempotent when already blocked', async () => {
      user.updateMany.mockResolvedValue({ count: 0 });
      user.findUnique.mockResolvedValue(row('USER', new Date('2026-02-01')));
      const result = await service.blockUser('target-1', 'admin-1');
      expect(result.disabledAt).toEqual(new Date('2026-02-01'));
    });

    it('unblocks a USER and is idempotent when already active', async () => {
      user.findUnique.mockResolvedValue(row('USER'));
      await expect(
        service.unblockUser('target-1', 'admin-1'),
      ).resolves.toMatchObject({ disabledAt: null });
      expect(refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it.each(['AUTHOR', 'ADMIN'])(
      'refuses to block or unblock a %s target with 409',
      async (role) => {
        user.findUnique.mockResolvedValue(row(role, new Date()));
        await expect(service.blockUser('target-1', 'admin-1')).rejects.toThrow(
          ConflictException,
        );
        await expect(
          service.unblockUser('target-1', 'admin-1'),
        ).rejects.toThrow(ConflictException);
        expect(refreshToken.updateMany).not.toHaveBeenCalled();
      },
    );

    it('refuses self block/unblock before touching persistence', async () => {
      await expect(service.blockUser('admin-1', 'admin-1')).rejects.toThrow(
        ConflictException,
      );
      await expect(service.unblockUser('admin-1', 'admin-1')).rejects.toThrow(
        ConflictException,
      );
      expect(user.updateMany).not.toHaveBeenCalled();
    });

    it('404s a missing user', async () => {
      user.findUnique.mockResolvedValue(null);
      await expect(service.blockUser('missing', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.unblockUser('missing', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deleteUser', () => {
    it('hard-deletes a USER with one conditional deleteMany (race-safe)', async () => {
      await expect(service.deleteUser('target-1', 'admin-1')).resolves.toEqual({
        id: 'target-1',
      });
      expect(user.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'target-1',
          OR: [{ role: { is: { name: 'USER' } } }, { roleId: null }],
        },
      });
      expect(user.delete).not.toHaveBeenCalled();
    });

    it('409s when the conditional delete matches nothing but the user exists (ADMIN/AUTHOR)', async () => {
      user.deleteMany.mockResolvedValue({ count: 0 });
      user.findUnique.mockResolvedValue({ id: 'target-1' });
      await expect(service.deleteUser('target-1', 'admin-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('refuses self-delete before touching persistence', async () => {
      await expect(service.deleteUser('admin-1', 'admin-1')).rejects.toThrow(
        ConflictException,
      );
      expect(user.deleteMany).not.toHaveBeenCalled();
    });

    it('404s a missing user', async () => {
      user.deleteMany.mockResolvedValue({ count: 0 });
      user.findUnique.mockResolvedValue(null);
      await expect(service.deleteUser('missing', 'admin-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('maps a Restrict FK failure (media still in use) to a clear 409', async () => {
      user.deleteMany.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('FK constraint failed', {
          code: 'P2003',
          clientVersion: 'test',
        }),
      );
      await expect(service.deleteUser('target-1', 'admin-1')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('null-role regular users', () => {
    it('blocks and unblocks a null-role user', async () => {
      user.findUnique.mockResolvedValue(row(null, new Date()));
      await expect(
        service.blockUser('target-1', 'admin-1'),
      ).resolves.toMatchObject({ role: null });
      user.findUnique.mockResolvedValue(row(null));
      await expect(
        service.unblockUser('target-1', 'admin-1'),
      ).resolves.toMatchObject({ role: null, disabledAt: null });
    });
  });
});
