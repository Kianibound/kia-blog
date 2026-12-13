import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { RoleName } from '../roles/constants/role.constants';
import { PublishedPosts } from '../published-posts/published-posts';
import { assertPostAccess } from './post-access.policy';
import type { PostStatus, Prisma } from '../generated/prisma/client';

const authorProjection = {
  select: { id: true, username: true, name: true, avatarUrl: true },
} as const;
const taxonomyProjection = {
  select: { id: true, name: true, slug: true },
} as const;
const detailProjection = {
  author: authorProjection,
  categories: taxonomyProjection,
  tags: taxonomyProjection,
} satisfies Prisma.PostInclude;

// Card/list projection: never select content, contentDocument or body media.
// Lists only render title/cover/author/taxonomy/date; the full body is
// detail-only (findBySlug/findById/findMineById). coverMediaId/coverAlt are
// consumed by the cover presenter and stripped before the response.
export const feedProjection = {
  id: true,
  title: true,
  slug: true,
  description: true,
  status: true,
  publishedAt: true,
  authorId: true,
  coverMediaId: true,
  coverAlt: true,
  createdAt: true,
  updatedAt: true,
  author: authorProjection,
  categories: taxonomyProjection,
  tags: taxonomyProjection,
} satisfies Prisma.PostSelect;

const mineProjection = {
  id: true,
  title: true,
  slug: true,
  description: true,
  status: true,
  publishedAt: true,
  authorId: true,
  coverMediaId: true,
  coverAlt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PostSelect;

const inventoryProjection = {
  id: true,
  title: true,
  slug: true,
  status: true,
  authorId: true,
  author: authorProjection,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PostSelect;

export type PostFeedQuery = {
  page: number;
  limit: number;
  search?: string;
  sort?: 'newest' | 'oldest';
  author?: string;
  category?: string;
  tag?: string;
};

// Internal to PostsModule: reads own visibility, filters, pagination, and projections.
@Injectable()
export class PostQueries {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publishedPosts: PublishedPosts,
  ) {}

  async findAdminInventory(page: number, limit: number, status?: PostStatus) {
    const where = { ...(status ? { status } : {}) };
    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        // No owner predicate: ADMIN sees every stored Post.
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: inventoryProjection,
      }),
      this.prisma.post.count({ where }),
    ]);
    return {
      data: posts,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findAll({
    page,
    limit,
    search,
    sort = 'newest',
    author,
    category,
    tag,
  }: PostFeedQuery) {
    const skip = (page - 1) * limit;

    // Build filters for public posts
    const where = {
      ...this.publishedPosts.where(),

      // Filter by author username
      ...(author
        ? {
            author: {
              username: {
                equals: author,
                mode: 'insensitive' as const,
              },
            },
          }
        : {}),

      // Filter by category slug
      ...(category
        ? {
            categories: {
              some: {
                slug: category,
              },
            },
          }
        : {}),

      // Filter by tag slug
      ...(tag
        ? {
            tags: {
              some: {
                slug: tag,
              },
            },
          }
        : {}),

      // Search in title or content
      ...(search
        ? {
            OR: [
              {
                title: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                content: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    // Build sorting based on query input
    const orderBy = {
      publishedAt: sort === 'oldest' ? 'asc' : 'desc',
    } as const;

    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: feedProjection,
      }),

      this.prisma.post.count({
        where,
      }),
    ]);

    return {
      data: posts,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string) {
    // Find a post by its database id
    const post = await this.prisma.post.findUnique({
      where: {
        id,
      },
      include: detailProjection,
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    return post;
  }

  async findMine(
    authorId: string,
    page: number,
    limit: number,
    status?: PostStatus,
  ) {
    const skip = (page - 1) * limit;
    const where = { authorId, ...(status ? { status } : {}) };

    // Get the author's posts and total count in parallel
    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
        select: mineProjection,
      }),

      this.prisma.post.count({
        where,
      }),
    ]);

    return {
      data: posts,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findMineById(
    postId: string,
    currentUserId: string,
    currentUserRole: RoleName,
  ) {
    // Load the post for the authenticated author's edit/detail page
    const post = await this.prisma.post.findUnique({
      where: {
        id: postId,
      },
      include: detailProjection,
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    // Authors can only access their own private posts.
    // Admins may access any post.
    assertPostAccess(post.authorId, currentUserId, currentUserRole, 'access');

    return post;
  }

  async findBySlug(slug: string) {
    // Public post pages should only expose published posts
    const post = await this.prisma.post.findFirst({
      where: {
        slug,
        ...this.publishedPosts.where(),
      },
      include: detailProjection,
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    return post;
  }
}
