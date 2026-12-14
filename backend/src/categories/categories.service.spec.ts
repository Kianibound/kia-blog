import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import type { PrismaService } from '../database/prisma.service';

// Explicit English slug + previous-slug bookkeeping.
describe('CategoriesService slug handling', () => {
  const category = {
    create: jest.fn<(args: unknown) => Promise<unknown>>(),
    update: jest.fn<(args: unknown) => Promise<unknown>>(),
    findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
    findFirst: jest.fn<(args: unknown) => Promise<unknown>>(),
  };
  const prisma = { category };
  const service = new CategoriesService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    category.findFirst.mockResolvedValue(null);
    category.create.mockImplementation(async (args: unknown) => ({
      id: 'cat-1',
      ...(args as { data: object }).data,
    }));
    category.update.mockImplementation(async (args: unknown) => ({
      id: 'cat-1',
      ...(args as { data: object }).data,
    }));
  });

  it('uses the explicit English slug on create', async () => {
    await service.create({ name: 'بک‌اند', slug: 'backend' });
    expect(category.create).toHaveBeenCalledWith({
      data: { name: 'بک‌اند', slug: 'backend' },
    });
  });

  it('rejects a non-English slug', async () => {
    await expect(
      service.create({ name: 'بک‌اند', slug: 'بک‌اند' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('conflicts when the slug is another row former slug', async () => {
    category.findFirst.mockResolvedValue({ id: 'other' });
    await expect(
      service.create({ name: 'بک‌اند', slug: 'backend' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('remembers the former slug when the slug changes', async () => {
    category.findUnique.mockResolvedValue({
      id: 'cat-1',
      name: 'بک‌اند',
      slug: 'bk-and',
      previousSlugs: [],
    });
    await service.update('cat-1', { slug: 'backend' });
    expect(category.update).toHaveBeenCalledWith({
      where: { id: 'cat-1' },
      data: { name: undefined, slug: 'backend', previousSlugs: ['bk-and'] },
    });
  });

  it('keeps a custom slug across a rename', async () => {
    category.findUnique.mockResolvedValue({
      id: 'cat-1',
      name: 'بک‌اند',
      slug: 'backend',
      previousSlugs: ['bk-and'],
    });
    await service.update('cat-1', { name: 'توسعه‌ی بک‌اند' });
    expect(category.update).toHaveBeenCalledWith({
      where: { id: 'cat-1' },
      data: {
        name: 'توسعه‌ی بک‌اند',
        slug: undefined,
        previousSlugs: undefined,
      },
    });
  });
});
