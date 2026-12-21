import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { CommentsService } from './comments.service';
import type { PrismaService } from '../database/prisma.service';
import type { PublishedPosts } from '../published-posts/published-posts';

// Reject + sample-seed cross the public CommentsService interface with only
// persistence replaced.
describe('CommentsService reject and sample seed', () => {
  const comment = {
    updateMany: jest.fn<(args: unknown) => Promise<unknown>>(),
    update: jest.fn<(args: unknown) => Promise<unknown>>(),
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
    findFirst: jest.fn<(args: unknown) => Promise<unknown>>(),
    create: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  const post = {
    findFirst: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  const prisma = {
    comment,
    post,
    $transaction: jest.fn(async (operations: Promise<unknown>[]) =>
      Promise.all(operations),
    ),
  };
  const publishedPosts = {
    where: jest.fn(() => ({ status: 'PUBLISHED' })),
    requireById: jest.fn(async () => undefined),
  };
  const service = new CommentsService(
    prisma as unknown as PrismaService,
    publishedPosts as unknown as PublishedPosts,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      async (operations: Promise<unknown>[]) => Promise.all(operations),
    );
  });

  it('rejects only the exact PENDING revision', async () => {
    comment.updateMany.mockResolvedValue({ count: 1 });
    comment.findUnique.mockResolvedValue({
      id: 'c-1',
      status: 'REJECTED',
      content: 'x',
      version: 2,
      parentId: null,
      author: { id: 'u-1', username: 'u', name: null, avatarUrl: null },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(service.reject('c-1', 1, 'admin-1')).resolves.toMatchObject({
      status: 'REJECTED',
    });
    expect(comment.updateMany).toHaveBeenCalledWith({
      where: { id: 'c-1', status: 'PENDING', deletedAt: null, version: 1 },
      data: { status: 'REJECTED', version: { increment: 1 } },
    });
  });

  it('conflicts when the comment was already decided', async () => {
    comment.updateMany.mockResolvedValue({ count: 0 });
    comment.findUnique.mockResolvedValue({ id: 'c-1', status: 'APPROVED' });
    await expect(service.reject('c-1', 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('seeds three labelled PENDING samples on the latest published post', async () => {
    post.findFirst.mockResolvedValue({ id: 'p-1', title: 'مقاله' });
    comment.create.mockImplementation(async (args: unknown) => {
      const data = (args as { data: Record<string, unknown> }).data;
      return { id: `c-${String(data.content).slice(-20)}`, ...data };
    });
    const result = await service.seedSampleComments('admin-1');
    expect(result.comments).toHaveLength(3);
    expect(comment.create).toHaveBeenCalledTimes(3);
    for (const call of comment.create.mock.calls) {
      const data = (call[0] as { data: Record<string, unknown> }).data;
      expect(data.status).toBe('PENDING');
      expect(data.authorId).toBe('admin-1');
      expect(String(data.content)).toContain('نظر نمونه‌ی تست');
    }
  });

  it('soft-deletes as AUTHOR when the owner deletes, replies included', async () => {
    comment.findUnique.mockResolvedValue({
      id: 'c-1',
      authorId: 'u-1',
      deletedAt: null,
    });
    comment.updateMany.mockResolvedValue({ count: 2 });
    comment.update.mockResolvedValue({ id: 'c-1' });
    await expect(service.remove('c-1', 'u-1', 'USER')).resolves.toEqual({
      message: 'Comment deleted successfully.',
    });
    expect(comment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { parentId: 'c-1', deletedAt: null },
        data: expect.objectContaining({ deletedBy: 'AUTHOR' }),
      }),
    );
    expect(comment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c-1' },
        data: expect.objectContaining({ deletedBy: 'AUTHOR' }),
      }),
    );
  });

  it('soft-deletes as ADMIN when moderating another user', async () => {
    comment.findUnique.mockResolvedValue({
      id: 'c-2',
      authorId: 'u-2',
      deletedAt: null,
    });
    comment.updateMany.mockResolvedValue({ count: 0 });
    comment.update.mockResolvedValue({ id: 'c-2' });
    await service.remove('c-2', 'admin-1', 'ADMIN');
    expect(comment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ deletedBy: 'ADMIN' }),
      }),
    );
  });

  it('conflicts when deleting an already deleted comment', async () => {
    comment.findUnique.mockResolvedValue({
      id: 'c-3',
      authorId: 'u-1',
      deletedAt: new Date(),
    });
    await expect(service.remove('c-3', 'u-1', 'USER')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(comment.update).not.toHaveBeenCalled();
  });

  it('refuses to seed without a published article', async () => {
    post.findFirst.mockResolvedValue(null);
    await expect(service.seedSampleComments('admin-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(comment.create).not.toHaveBeenCalled();
  });

  it('only allows replies to an APPROVED root comment (depth cap)', async () => {
    comment.findFirst.mockResolvedValue({ id: 'c-1', postId: 'p-1' });
    comment.create.mockImplementation(async (args: unknown) => ({
      id: 'c-2',
      ...(args as { data: Record<string, unknown> }).data,
    }));
    await expect(
      service.reply('c-1', 'u-1', 'USER', { content: 'reply' }),
    ).resolves.toMatchObject({ parentId: 'c-1', postId: 'p-1', status: 'PENDING' });
    // The parent lookup itself enforces APPROVED + root + published post.
    expect(comment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'c-1',
          parentId: null,
          status: 'APPROVED',
          deletedAt: null,
        }),
      }),
    );
  });

  it('refuses replies to PENDING/REJECTED or nested parents for users', async () => {
    comment.findFirst.mockResolvedValue(null);
    await expect(
      service.reply('c-pending', 'u-1', 'USER', { content: 'reply' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(comment.create).not.toHaveBeenCalled();
  });

  it('keeps the admin 409 for an existing but unapproved parent', async () => {
    comment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'c-pending' });
    await expect(
      service.reply('c-pending', 'admin-1', 'ADMIN', { content: 'reply' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(comment.create).not.toHaveBeenCalled();
  });
});
