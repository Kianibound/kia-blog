import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { slugBase } from '../common/slug';
import { Prisma } from '../generated/prisma/client';
import type { CreateTagDto } from './dto/create-tag.dto';
import type { UpdateTagDto } from './dto/update-tag.dto';
import {
  isUniqueConstraintError,
  normalizeTaxonomyName,
  normalizeTaxonomySlug,
  rethrowTaxonomyDeleteError,
} from '../common/taxonomy-name';

const DUPLICATE_MESSAGE = 'A tag with this name or slug already exists.';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  private slugFor(name: string) {
    return slugBase(name, 'tag');
  }

  // A slug already used as another row's current or former slug would make
  // old-URL redirects ambiguous, so it conflicts (409) like a duplicate.
  private async assertSlugAvailable(slug: string, exceptId?: string) {
    const clash = await this.prisma.tag.findFirst({
      where: {
        ...(exceptId ? { id: { not: exceptId } } : {}),
        OR: [{ slug }, { previousSlugs: { has: slug } }],
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException(DUPLICATE_MESSAGE);
  }

  async create(dto: CreateTagDto) {
    const name = normalizeTaxonomyName(dto.name);
    const slug = normalizeTaxonomySlug(dto.slug) ?? this.slugFor(name);
    await this.assertSlugAvailable(slug);

    try {
      // The unique index stays the final arbiter, so a concurrent create with
      // the same name/slug fails safely instead of producing a duplicate.
      return await this.prisma.tag.create({
        data: {
          name,
          slug,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw new ConflictException(DUPLICATE_MESSAGE);
      throw error;
    }
  }

  async findAll() {
    // Tags are public and can be used for navigation/filtering.
    // The published-post count rides along so the frontend never needs a
    // per-tag feed-total lookup to render counts.
    return this.prisma.tag.findMany({
      orderBy: {
        name: 'asc',
      },
      include: {
        _count: {
          select: {
            posts: { where: { status: 'PUBLISHED' } },
          },
        },
      },
    });
  }

  async update(id: string, dto: UpdateTagDto) {
    const tag = await this.prisma.tag.findUnique({
      where: { id },
    });

    if (!tag) {
      throw new NotFoundException('Tag not found.');
    }

    const name =
      dto.name === undefined ? undefined : normalizeTaxonomyName(dto.name);
    const explicitSlug = normalizeTaxonomySlug(dto.slug);
    // Slug resolution: an explicit English slug wins. On a rename, only an
    // auto-generated slug follows the new name; a custom slug is kept so
    // published URLs never move silently. Either way the former slug is
    // remembered in previousSlugs and its URL redirects to the current one.
    const slugWasAuto = tag.slug === this.slugFor(tag.name);
    const slug =
      explicitSlug ??
      (name !== undefined && slugWasAuto ? this.slugFor(name) : undefined);
    const slugChanges = slug !== undefined && slug !== tag.slug;
    if (slugChanges) await this.assertSlugAvailable(slug, id);
    const previousSlugs = slugChanges
      ? [
          ...new Set([
            ...tag.previousSlugs.filter((entry) => entry !== slug),
            tag.slug,
          ]),
        ]
      : undefined;

    try {
      return await this.prisma.tag.update({
        where: { id },
        data: {
          name,
          slug,
          previousSlugs,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error))
        throw new ConflictException(DUPLICATE_MESSAGE);
      throw error;
    }
  }

  async remove(id: string) {
    const tag = await this.prisma.tag.findUnique({
      where: { id },
    });

    if (!tag) {
      throw new NotFoundException('Tag not found.');
    }

    // Never detach a tag from an article; posts must be re-filed first. The
    // reference count and the delete share one serializable transaction so a
    // concurrent attachment cannot slip between them and be cascade-detached by
    // the implicit join table.
    try {
      await this.prisma.$transaction(
        async (transaction) => {
          const references = await transaction.post.count({
            where: { tags: { some: { id } } },
          });
          if (references > 0) {
            throw new ConflictException(
              'Tag is referenced by articles and cannot be deleted.',
            );
          }
          await transaction.tag.delete({
            where: { id },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      // Preserve the domain conflict thrown inside the transaction unchanged.
      if (error instanceof HttpException) throw error;
      rethrowTaxonomyDeleteError(error, 'Tag');
    }

    return {
      message: 'Tag deleted successfully.',
    };
  }
}
