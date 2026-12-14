import { jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import { CommentsService } from './comments.service';
import type { PrismaService } from '../database/prisma.service';
import type { PublishedPosts } from '../published-posts/published-posts';

// Reject + sample-seed cross the public CommentsService interface with only
// persistence replaced.
describe('CommentsService reject and sample seed', () => {
  const comment = {
    updateMany: jest.fn<(args: unknown) => Promise<unknown>>(),
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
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
  const service = new CommentsService(
    prisma as unknown as PrismaService,
    {} as PublishedPosts,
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
      where: { id: 'c-1', status: 'PENDING', version: 1 },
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

  it('refuses to seed without a published article', async () => {
    post.findFirst.mockResolvedValue(null);
    await expect(service.seedSampleComments('admin-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(comment.create).not.toHaveBeenCalled();
  });
});
