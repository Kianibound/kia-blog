import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PublishedPosts } from '../published-posts/published-posts';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PostLikesService {
  private readonly logger = new Logger(PostLikesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publishedPosts: PublishedPosts,
  ) {}

  async create(userId: string, postId: string) {
    await this.publishedPosts.requireById(postId);

    // Prevent duplicate likes
    const existingLike = await this.prisma.postLike.findUnique({
      where: {
        userId_postId: {
          userId,
          postId,
        },
      },
    });

    if (existingLike) {
      return existingLike;
    }

    try {
      const created = await this.prisma.postLike.create({
        data: {
          userId,
          postId,
        },
      });
      this.logger.log({
        action: 'post_like.created',
        actor: userId,
        target: created.id,
        post: postId,
      });
      return created;
    } catch (error) {
      // Concurrent duplicate likes race past the check above; the unique
      // (userId, postId) constraint is the arbiter and the loser simply
      // returns the winner's row, so liking stays idempotent.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.prisma.postLike.findUnique({
          where: { userId_postId: { userId, postId } },
        });
        if (winner) return winner;
      }
      throw error;
    }
  }

  async remove(userId: string, postId: string) {
    const like = await this.prisma.postLike.findUnique({
      where: {
        userId_postId: {
          userId,
          postId,
        },
      },
    });

    if (!like) {
      throw new NotFoundException('Like not found.');
    }

    try {
      await this.prisma.postLike.delete({
        where: {
          id: like.id,
        },
      });
    } catch (error: unknown) {
      // A concurrent unlike already removed it: same outcome.
      if (
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        )
      ) {
        throw error;
      }
    }
    this.logger.log({
      action: 'post_like.removed',
      actor: userId,
      target: like.id,
      post: postId,
    });

    return {
      message: 'Like removed successfully.',
    };
  }

  async count(postId: string) {
    await this.publishedPosts.requireById(postId);

    const count = await this.prisma.postLike.count({
      where: {
        postId,
      },
    });

    return {
      postId,
      likes: count,
    };
  }
}
