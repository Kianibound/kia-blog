import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { RoleName } from '../roles/constants/role.constants';
import { PostStatus } from '../generated/prisma/client';
import { assertPostAccess } from './post-access.policy';
import type { CreatePostDto } from './dto/create-post.dto';
import type { UpdatePostDto } from './dto/update-post.dto';
import { preparePostContent } from './rich-document';
import { slugBase } from '../common/slug';
import { isUniqueConstraintError } from '../common/taxonomy-name';
import {
  documentMediaIds,
  resolveDocumentMedia,
  resolveCoverImage,
  rethrowMediaReferenceError,
} from '../media/body-image';
import { ROLE } from '../roles/constants/role.constants';

// A PUBLISHED article always carries at least one ADMIN-managed category: the
// resulting state is checked on creation and every update, including removing
// the last category while staying published. The sole exception is a legacy
// post that was already PUBLISHED without categories before this rule existed:
// it stays editable so existing data is preserved, but any real publication
// transition still requires a category.
export function assertPublishedCategories(
  resultingStatus: PostStatus,
  resultingCategoryIds: readonly string[],
  legacyCategorylessPublished = false,
): void {
  if (resultingStatus !== PostStatus.PUBLISHED) return;
  if (resultingCategoryIds.length) return;
  if (legacyCategorylessPublished) return;
  throw new BadRequestException(
    'A published article requires at least one category.',
  );
}

// Internal to PostsModule: writes own lifecycle, relation changes, and slug allocation.
@Injectable()
export class PostCommands {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    authorId: string,
    dto: CreatePostDto,
    role: RoleName = ROLE.AUTHOR,
  ) {
    const contentFields = preparePostContent(dto);
    if (!contentFields)
      throw new BadRequestException('Supply content or contentDocument.');
    const media = await resolveDocumentMedia(this.prisma, dto.contentDocument, {
      authorId,
      role,
    });
    const cover = await this.prepareCover(dto, { authorId, role });
    assertPublishedCategories(
      dto.status ?? PostStatus.DRAFT,
      dto.categoryIds ?? [],
    );
    // A user-supplied slug is used exactly as given (409 on conflict, never
    // silently renumbered); otherwise generate a unique one from the title.
    const slug = dto.slug
      ? await this.assertSlugAvailable(dto.slug)
      : await this.generateUniqueSlug(dto.title);

    // Set publication time only when the post starts as published
    const publishedAt = dto.status === PostStatus.PUBLISHED ? new Date() : null;

    return this.prisma.post
      .create({
        data: {
          title: dto.title,
          slug,
          description: dto.description?.trim() ? dto.description.trim() : null,
          ...contentFields,
          status: dto.status,
          publishedAt,
          authorId,
          ...cover,
          ...(media.length
            ? {
                bodyMedia: { create: media.map(({ id }) => ({ mediaId: id })) },
              }
            : {}),

          // Connect existing categories by id
          categories: dto.categoryIds
            ? {
                connect: dto.categoryIds.map((id) => ({
                  id,
                })),
              }
            : undefined,

          // Connect existing tags by id
          tags: dto.tagIds
            ? {
                connect: dto.tagIds.map((id) => ({
                  id,
                })),
              }
            : undefined,
        },

        // Return attached categories and tags in the response
        include: {
          categories: true,
          tags: true,
        },
      })
      .catch((error: unknown) => {
        if (dto.slug && isUniqueConstraintError(error))
          throw new ConflictException(
            `Slug "${dto.slug}" is already used by another article.`,
          );
        if (media.length || cover.coverMediaId) rethrowMediaReferenceError(error);
        throw error;
      });
  }

  async update(
    postId: string,
    currentUserId: string,
    currentUserRole: RoleName,
    dto: UpdatePostDto,
  ) {
    // Load the post first so we can verify ownership and the resulting state
    const post = await this.prisma.post.findUnique({
      where: {
        id: postId,
      },
      include: {
        categories: { select: { id: true } },
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    // Authors can only update their own posts.
    // Admins are allowed to update any post.
    assertPostAccess(post.authorId, currentUserId, currentUserRole, 'update');

    // Keep publishedAt synchronized with status changes
    let publishedAt = post.publishedAt;

    // Separate relation ids from regular post fields
    const {
      categoryIds,
      tagIds,
      slug: requestedSlug,
      description: requestedDescription,
      content: _content,
      contentDocument: _document,
      coverMediaId: _coverMediaId,
      coverAlt: _coverAlt,
      ...postData
    } = dto;
    // The slug of a PUBLISHED article is locked: changing it would break
    // every existing link and search result. Unpublish first to rename.
    let slugChange: { slug: string } | undefined;
    if (requestedSlug !== undefined && requestedSlug !== post.slug) {
      if (post.status === PostStatus.PUBLISHED)
        throw new ConflictException(
          'The slug of a published article cannot be changed. Unpublish it first.',
        );
      await this.assertSlugAvailable(requestedSlug, postId);
      slugChange = { slug: requestedSlug };
    }
    const descriptionChange =
      requestedDescription === undefined
        ? undefined
        : {
            description: requestedDescription?.trim()
              ? requestedDescription.trim()
              : null,
          };
    const contentFields = preparePostContent(dto);
    if (contentFields)
      await resolveDocumentMedia(this.prisma, dto.contentDocument, {
        authorId: post.authorId,
        role: currentUserRole,
      });
    const cover = await this.prepareCover(dto, {
      authorId: post.authorId,
      role: currentUserRole,
    });
    assertPublishedCategories(
      dto.status ?? post.status,
      categoryIds ?? post.categories.map(({ id }) => id),
      post.status === PostStatus.PUBLISHED && post.categories.length === 0,
    );

    if (
      dto.status === PostStatus.PUBLISHED &&
      post.status !== PostStatus.PUBLISHED
    ) {
      // The post is being published now
      publishedAt = new Date();
    }

    if (dto.status === PostStatus.DRAFT) {
      // A draft should not have an active publication date
      publishedAt = null;
    }

    // Update only the fields provided by the client
    return this.prisma.post
      .update({
        where: {
          id: postId,
        },
        data: {
          ...postData,
          ...slugChange,
          ...descriptionChange,
          ...contentFields,
          ...cover,
          ...(contentFields
            ? {
                bodyMedia: {
                  deleteMany: {},
                  create: documentMediaIds(dto.contentDocument).map(
                    (mediaId) => ({ mediaId }),
                  ),
                },
              }
            : {}),
          publishedAt,

          // Replace categories only when categoryIds is provided
          categories:
            categoryIds !== undefined
              ? {
                  set: categoryIds.map((id) => ({
                    id,
                  })),
                }
              : undefined,

          // Replace tags only when tagIds is provided
          tags:
            tagIds !== undefined
              ? {
                  set: tagIds.map((id) => ({
                    id,
                  })),
                }
              : undefined,
        },

        // Return updated relations in the response
        include: {
          categories: true,
          tags: true,
        },
      })
      .catch((error: unknown) => {
        if (slugChange && isUniqueConstraintError(error))
          throw new ConflictException(
            `Slug "${slugChange.slug}" is already used by another article.`,
          );
        if (
          documentMediaIds(dto.contentDocument).length ||
          cover.coverMediaId
        )
          rethrowMediaReferenceError(error);
        throw error;
      });
  }

  private async assertSlugAvailable(
    slug: string,
    exceptPostId?: string,
  ): Promise<string> {
    const existing = await this.prisma.post.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing && existing.id !== exceptPostId)
      throw new ConflictException(
        `Slug "${slug}" is already used by another article.`,
      );
    return slug;
  }

  private async generateUniqueSlug(title: string): Promise<string> {
    // Auto slug uses Latin title words only; a Persian-only title gets a
    // clean deterministic fallback (post-<hash>), never broken Finglish.
    const baseSlug = slugBase(title, 'post');

    let slug = baseSlug;
    let counter = 2;

    // Keep trying until we find an unused slug
    while (
      await this.prisma.post.findUnique({
        where: { slug },
        select: { id: true },
      })
    ) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    return slug;
  }

  private async prepareCover(
    dto: { coverMediaId?: string | null; coverAlt?: string },
    authorization: { authorId: string; role: RoleName },
  ): Promise<{ coverMediaId?: string | null; coverAlt?: string | null }> {
    const { coverMediaId, coverAlt } = dto;
    if (coverMediaId === undefined) {
      if (coverAlt !== undefined)
        throw new BadRequestException('coverAlt requires coverMediaId.');
      return {};
    }
    if (coverMediaId === null) {
      if (coverAlt !== undefined)
        throw new BadRequestException(
          'coverAlt cannot accompany cover removal.',
        );
      return { coverMediaId: null, coverAlt: null };
    }
    if (!coverAlt || !coverAlt.trim())
      throw new BadRequestException('coverAlt is required with coverMediaId.');
    await resolveCoverImage(this.prisma, coverMediaId, authorization);
    return { coverMediaId, coverAlt };
  }

  async remove(
    postId: string,
    currentUserId: string,
    currentUserRole: RoleName,
  ) {
    // Load the post first so we can verify ownership
    const post = await this.prisma.post.findUnique({
      where: {
        id: postId,
      },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    // Permanent deletion is ADMIN-only; authors unpublish their own posts instead.
    if (currentUserRole !== ROLE.ADMIN) {
      throw new ForbiddenException(
        'Only administrators can permanently delete posts.',
      );
    }

    // Delete the post after authorization checks pass
    await this.prisma.post.delete({
      where: {
        id: postId,
      },
    });

    return {
      message: 'Post deleted successfully.',
    };
  }
}
