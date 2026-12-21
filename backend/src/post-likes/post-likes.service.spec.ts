import { jest } from '@jest/globals';

import type { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import type { PublishedPosts } from '../published-posts/published-posts';
import { PostLikesService } from './post-likes.service';

const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('constraint', {
    code,
    clientVersion: 'test',
  });

// Liking is idempotent even when two requests race past the existence
// check: the unique-constraint loser returns the winner's row.
describe('PostLikesService', () => {
  const createFixture = () => {
    const prisma = {
      postLike: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
    };
    const publishedPosts = { requireById: jest.fn(async () => undefined) };
    const service = new PostLikesService(
      prisma as unknown as PrismaService,
      publishedPosts as unknown as PublishedPosts,
    );
    return { prisma, service };
  };

  it('returns the existing like without creating a duplicate', async () => {
    const { prisma, service } = createFixture();
    prisma.postLike.findUnique.mockResolvedValue({ id: 'like-1' });
    await expect(service.create('user-1', 'post-1')).resolves.toEqual({
      id: 'like-1',
    });
    expect(prisma.postLike.create).not.toHaveBeenCalled();
  });

  it('returns the winner row when a concurrent like hits P2002', async () => {
    const { prisma, service } = createFixture();
    prisma.postLike.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'like-winner' });
    prisma.postLike.create.mockRejectedValue(knownError('P2002'));
    await expect(service.create('user-1', 'post-1')).resolves.toEqual({
      id: 'like-winner',
    });
  });

  it('rethrows non-constraint create errors', async () => {
    const { prisma, service } = createFixture();
    prisma.postLike.findUnique.mockResolvedValue(null);
    prisma.postLike.create.mockRejectedValue(new Error('db down'));
    await expect(service.create('user-1', 'post-1')).rejects.toThrow(
      'db down',
    );
  });

  it('treats a concurrent unlike (P2025) as already removed', async () => {
    const { prisma, service } = createFixture();
    prisma.postLike.findUnique.mockResolvedValue({ id: 'like-1' });
    prisma.postLike.delete.mockRejectedValue(knownError('P2025'));
    await expect(service.remove('user-1', 'post-1')).resolves.toEqual({
      message: 'Like removed successfully.',
    });
  });
});
