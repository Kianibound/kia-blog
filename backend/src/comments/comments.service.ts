import { PrismaService } from '../database/prisma.service';
import type { CreateCommentDto } from './dto/create-comment.dto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { ROLE } from '../roles/constants/role.constants';
import type { RoleName } from '../roles/constants/role.constants';
import type { UpdateCommentDto } from './dto/update-comment.dto';
import { PublishedPosts } from '../published-posts/published-posts';
import {
  CommentDeletedBy,
  CommentStatus,
} from '../generated/prisma/client';

// Comment content is trimmed; blank or whitespace-only input is rejected before
// any write, and the stored value is the trimmed text.
function normalizeCommentContent(content: unknown): string {
  if (typeof content !== 'string')
    throw new BadRequestException('Comment content must be a string.');
  const trimmed = content.trim();
  if (trimmed.length > 5000)
    throw new BadRequestException('Comment content is too long.');
  if (!trimmed)
    throw new BadRequestException('Comment content cannot be blank.');
  return trimmed;
}

const adminCommentSelect = {
  id: true,
  status: true,
  deletedAt: true,
  deletedBy: true,
  content: true,
  version: true,
  parentId: true,
  author: {
    select: {
      id: true,
      username: true,
      name: true,
      avatarUrl: true,
    },
  },
  createdAt: true,
  updatedAt: true,
} as const;

// Explicit safe projection for the owner's personal comment list.
const myCommentSelect = {
  id: true,
  content: true,
  status: true,
  deletedAt: true,
  deletedBy: true,
  version: true,
  postId: true,
  authorId: true,
  parentId: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class CommentsService {
  // Moderation events carry identifiers only; comment content is never logged.
  private readonly logger = new Logger(CommentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publishedPosts: PublishedPosts,
  ) {}

  async create(postId: string, authorId: string, dto: CreateCommentDto) {
    await this.publishedPosts.requireById(postId);
    const content = normalizeCommentContent(dto.content);

    // Create a top-level comment.
    // parentId stays null because this is not a reply.
    const created = await this.prisma.comment.create({
      data: {
        content,
        postId,
        authorId,
        // New comments stay hidden from public reads until approved.
        status: CommentStatus.PENDING,
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
    });
    this.logger.log({
      action: 'comment.created',
      actor: authorId,
      target: created.id,
      post: postId,
    });
    return created;
  }

  async findByPost(postId: string) {
    await this.publishedPosts.requireById(postId);

    // Return only APPROVED top-level comments with their APPROVED direct replies
    return this.prisma.comment.findMany({
      where: {
        postId,
        parentId: null,
        status: CommentStatus.APPROVED,
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'asc',
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            name: true,
            avatarUrl: true,
          },
        },

        // Load approved direct replies for each parent comment
        replies: {
          where: {
            status: CommentStatus.APPROVED,
            deletedAt: null,
          },
          orderBy: {
            createdAt: 'asc',
          },
          include: {
            author: {
              select: {
                id: true,
                username: true,
                name: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
  }

  // ADMIN dashboard inventory: moderation fields plus minimal safe author
  // identity, without article references.
  async findAdminInventory(page: number, limit: number) {
    const [comments, total] = await Promise.all([
      this.prisma.comment.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: adminCommentSelect,
      }),
      this.prisma.comment.count(),
    ]);

    return {
      data: comments,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async approve(commentId: string, version: number, actorId?: string) {
    // One atomic conditional update: only the revision the ADMIN loaded can be
    // approved while it is still PENDING. A concurrent content edit bumps the
    // version (and resets to PENDING), so a stale approval changes nothing.
    const result = await this.prisma.comment.updateMany({
      where: {
        id: commentId,
        status: CommentStatus.PENDING,
        deletedAt: null,
        version,
      },
      data: {
        status: CommentStatus.APPROVED,
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const existing = await this.prisma.comment.findUnique({
        where: { id: commentId },
        select: { id: true, status: true },
      });
      if (!existing) throw new NotFoundException('Comment not found.');
      throw new ConflictException(
        'Comment changed since it was loaded; reload and retry.',
      );
    }

    const approved = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: adminCommentSelect,
    });
    if (!approved) throw new NotFoundException('Comment not found.');
    this.logger.log({
      action: 'comment.approved',
      actor: actorId ?? 'unknown',
      target: commentId,
    });
    return approved;
  }

  async reject(commentId: string, version: number, actorId?: string) {
    // Mirror of approve(): one atomic conditional update, so only the exact
    // PENDING revision the ADMIN loaded can be rejected; a concurrent edit
    // (version bump) or an already-decided comment returns 409 unchanged.
    const result = await this.prisma.comment.updateMany({
      where: {
        id: commentId,
        status: CommentStatus.PENDING,
        deletedAt: null,
        version,
      },
      data: {
        status: CommentStatus.REJECTED,
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const existing = await this.prisma.comment.findUnique({
        where: { id: commentId },
        select: { id: true, status: true },
      });
      if (!existing) throw new NotFoundException('Comment not found.');
      throw new ConflictException(
        'Comment changed since it was loaded; reload and retry.',
      );
    }

    const rejected = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: adminCommentSelect,
    });
    if (!rejected) throw new NotFoundException('Comment not found.');
    this.logger.log({
      action: 'comment.rejected',
      actor: actorId ?? 'unknown',
      target: commentId,
    });
    return rejected;
  }

  // Admin-only test seed: three clearly-labelled PENDING sample comments on
  // the latest published article, authored by the acting admin, so the
  // moderation actions (approve / reject / delete) can be exercised without
  // fabricating reader comments. They stay hidden until approved and are
  // removable through the ordinary admin delete.
  async seedSampleComments(adminId: string) {
    const post = await this.prisma.post.findFirst({
      where: { status: 'PUBLISHED' },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, title: true },
    });
    if (!post)
      throw new ConflictException(
        'No published article exists to attach sample comments to.',
      );
    const samples = [
      'نظر نمونه‌ی تست ۱: این نظر فقط برای تست تأیید و رد کردن ساخته شده است.',
      'نظر نمونه‌ی تست ۲: این نظر فقط برای تست تأیید و رد کردن ساخته شده است.',
      'نظر نمونه‌ی تست ۳: این نظر فقط برای تست تأیید و رد کردن ساخته شده است.',
    ];
    const created = await this.prisma.$transaction(
      samples.map((content) =>
        this.prisma.comment.create({
          data: {
            content,
            postId: post.id,
            authorId: adminId,
            status: CommentStatus.PENDING,
          },
          select: adminCommentSelect,
        }),
      ),
    );
    this.logger.log({
      action: 'comment.sample_seeded',
      actor: adminId,
      target: post.id,
      count: created.length,
    });
    return { postTitle: post.title, comments: created };
  }

  // The authenticated user's own comments, in every status, newest first.
  async findMine(userId: string, page: number, limit: number) {
    const where = { authorId: userId };
    const [comments, total] = await Promise.all([
      this.prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: myCommentSelect,
      }),
      this.prisma.comment.count({ where }),
    ]);

    return {
      data: comments,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async reply(
    parentCommentId: string,
    authorId: string,
    authorRole: RoleName,
    dto: CreateCommentDto,
  ) {
    // The parent must be a root, already-APPROVED comment on a published
    // post, whoever is replying: replying under PENDING/REJECTED text
    // would attach a reply to hidden content, and replying to a reply
    // creates a nested row public reads never show (depth is capped at
    // one reply level, matching the public thread shape). The reply
    // inherits the parent's postId, so it always lands on the same post.
    const isAdmin = authorRole === ROLE.ADMIN;
    const parentComment = await this.prisma.comment.findFirst({
      where: {
        id: parentCommentId,
        deletedAt: null,
        parentId: null,
        status: CommentStatus.APPROVED,
        post: this.publishedPosts.where(),
      },
      select: {
        id: true,
        postId: true,
      },
    });

    if (!parentComment) {
      if (isAdmin) {
        const existing = await this.prisma.comment.findFirst({
          where: {
            id: parentCommentId,
            post: this.publishedPosts.where(),
          },
          select: { id: true },
        });
        if (existing)
          throw new ConflictException(
            'Approve the top-level comment before replying to it; replies to replies are not supported.',
          );
      }
      throw new NotFoundException('Parent comment not found.');
    }

    const content = normalizeCommentContent(dto.content);

    // Create a reply using the same Comment model
    const created = await this.prisma.comment.create({
      data: {
        content,
        authorId,
        postId: parentComment.postId,

        // This makes the comment a reply
        parentId: parentComment.id,

        // Regular replies are moderated like top-level comments; an ADMIN
        // reply is the moderation decision itself, so it is born APPROVED.
        status:
          authorRole === ROLE.ADMIN
            ? CommentStatus.APPROVED
            : CommentStatus.PENDING,
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            name: true,
            avatarUrl: true,
          },
        },
      },
    });
    this.logger.log({
      action: 'comment.reply_created',
      actor: authorId,
      target: created.id,
      parent: parentComment.id,
      post: parentComment.postId,
    });
    return created;
  }

  async update(
    commentId: string,
    currentUserId: string,
    currentUserRole: RoleName,
    dto: UpdateCommentDto,
  ) {
    // Load the comment first so we can check ownership
    const comment = await this.prisma.comment.findUnique({
      where: {
        id: commentId,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    if (comment.deletedAt)
      throw new ConflictException('A deleted comment cannot be edited.');

    const isOwner = comment.authorId === currentUserId;
    const isAdmin = currentUserRole === ROLE.ADMIN;

    // Users can only update their own comments.
    // Admins can update any comment.
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException(
        'You do not have permission to update this comment.',
      );
    }

    // Editing content atomically returns the comment to PENDING, so revised text
    // stays hidden until it is reviewed again. The version bump invalidates any
    // approval prepared against the previous revision.
    const data =
      dto.content === undefined
        ? {}
        : {
            content: normalizeCommentContent(dto.content),
            status: CommentStatus.PENDING,
            version: { increment: 1 },
          };

    return this.prisma.comment.update({
      where: {
        id: commentId,
      },
      data,
    });
  }

  async remove(
    commentId: string,
    currentUserId: string,
    currentUserRole: RoleName,
  ) {
    // Load the comment first so we can check ownership
    const comment = await this.prisma.comment.findUnique({
      where: {
        id: commentId,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found.');
    }

    const isOwner = comment.authorId === currentUserId;
    const isAdmin = currentUserRole === ROLE.ADMIN;

    // Users can only delete their own comments.
    // Admins can delete any comment.
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException(
        'You do not have permission to delete this comment.',
      );
    }

    if (comment.deletedAt)
      throw new ConflictException('Comment is already deleted.');

    // Soft delete: the row stays so the owner/admin lists can show
    // who deleted it (ADMIN moderating another's comment, or the
    // comment's own author); public reads filter deletedAt out.
    // Replies are soft-deleted with it, mirroring the old cascade,
    // so no approved reply survives under a deleted parent.
    const deletedBy =
      isAdmin && !isOwner ? CommentDeletedBy.ADMIN : CommentDeletedBy.AUTHOR;
    const deletedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.comment.updateMany({
        where: { parentId: commentId, deletedAt: null },
        data: { deletedAt, deletedBy, version: { increment: 1 } },
      }),
      this.prisma.comment.update({
        where: { id: commentId },
        data: { deletedAt, deletedBy, version: { increment: 1 } },
      }),
    ]);

    this.logger.log({
      action: 'comment.deleted',
      actor: currentUserId,
      target: commentId,
      moderation: isAdmin && !isOwner,
    });

    return {
      message: 'Comment deleted successfully.',
    };
  }
}
