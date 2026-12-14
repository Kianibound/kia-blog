import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { slugBase } from '../common/slug';
import { Prisma } from '../generated/prisma/client';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';
import {
  isUniqueConstraintError,
  normalizeTaxonomyName,
  normalizeTaxonomySlug,
  rethrowTaxonomyDeleteError,
} from '../common/taxonomy-name';

const DUPLICATE_MESSAGE =
  'A category with this name or slug already exists.';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  private slugFor(name: string) {
    return slugBase(name, 'category');
  }

  // A slug already used as another row's current or former slug would make
  // old-URL redirects ambiguous, so it conflicts (409) like a duplicate.
  private async assertSlugAvailable(slug: string, exceptId?: string) {
    const clash = await this.prisma.category.findFirst({
      where: {
        ...(exceptId ? { id: { not: exceptId } } : {}),
        OR: [{ slug }, { previousSlugs: { has: slug } }],
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException(DUPLICATE_MESSAGE);
  }

  async create(dto: CreateCategoryDto) {
    const name = normalizeTaxonomyName(dto.name);
    const slug = normalizeTaxonomySlug(dto.slug) ?? this.slugFor(name);
    await this.assertSlugAvailable(slug);

    try {
      // The unique index stays the final arbiter, so a concurrent create with
      // the same name/slug fails safely instead of producing a duplicate.
      return await this.prisma.category.create({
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
    // Categories are public and can be used for navigation/filtering.
    // The published-post count rides along so the frontend never needs a
    // per-category feed-total lookup to render counts.
    return this.prisma.category.findMany({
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

  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException('Category not found.');
    }

    const name =
      dto.name === undefined ? undefined : normalizeTaxonomyName(dto.name);
    const explicitSlug = normalizeTaxonomySlug(dto.slug);
    // Slug resolution: an explicit English slug wins. On a rename, only an
    // auto-generated slug follows the new name; a custom slug is kept so
    // published URLs never move silently. Either way the former slug is
    // remembered in previousSlugs and its URL redirects to the current one.
    const slugWasAuto = category.slug === this.slugFor(category.name);
    const slug =
      explicitSlug ??
      (name !== undefined && slugWasAuto ? this.slugFor(name) : undefined);
    const slugChanges = slug !== undefined && slug !== category.slug;
    if (slugChanges) await this.assertSlugAvailable(slug, id);
    const previousSlugs = slugChanges
      ? [
          ...new Set([
            ...category.previousSlugs.filter((entry) => entry !== slug),
            category.slug,
          ]),
        ]
      : undefined;

    try {
      return await this.prisma.category.update({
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
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException('Category not found.');
    }

    // Never detach a category from an article: drafts and published posts alike
    // must be re-filed first. This also protects the PUBLISHED last-category
    // invariant, because a published post's category can never be removed here.
    // The reference count and the delete share one serializable transaction so a
    // concurrent attachment cannot slip between them and be cascade-detached by
    // the implicit join table.
    try {
      await this.prisma.$transaction(
        async (transaction) => {
          const references = await transaction.post.count({
            where: { categories: { some: { id } } },
          });
          if (references > 0) {
            throw new ConflictException(
              'Category is referenced by articles and cannot be deleted.',
            );
          }
          await transaction.category.delete({
            where: { id },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      // Preserve the domain conflict thrown inside the transaction unchanged.
      if (error instanceof HttpException) throw error;
      rethrowTaxonomyDeleteError(error, 'Category');
    }

    return {
      message: 'Category deleted successfully.',
    };
  }
}
