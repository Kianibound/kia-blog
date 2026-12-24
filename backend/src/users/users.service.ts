import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  userAdminListSelect,
  userAdminSelect,
  userPublicSelect,
} from './user.select';
import { UserResponseDto } from './dto/user-response.dto';
import { RolesService } from '../roles/roles.service';
import { RoleName } from '../roles/constants/role.constants';
import { createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client';
import type {
  AdminAuthorPostStatsResponseDto,
  AdminUserListItemResponseDto,
  AdminUserResponseDto,
} from '../admin/dto/admin-user-response.dto';

// Legacy rows may have no role (roleId null); they are regular users
// end to end: the USER filter includes them and block/unblock/delete
// accept them (never self, never ADMIN/AUTHOR).
const regularUserWhere: Prisma.UserWhereInput = {
  OR: [{ role: { is: { name: 'USER' } } }, { roleId: null }],
};

function isRegularUser(roleName: string | null | undefined): boolean {
  return roleName === 'USER' || roleName == null;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rolesService: RolesService,
  ) {}

  async deactivateAuthor(id: string): Promise<AdminUserResponseDto> {
    return this.prisma.$transaction(async (transaction) => {
      const now = new Date();
      // Conditional write preserves the first disabled timestamp on repeats and
      // prevents a concurrent role change from disabling a non-AUTHOR.
      await transaction.user.updateMany({
        where: { id, role: { is: { name: 'AUTHOR' } }, disabledAt: null },
        data: { disabledAt: now },
      });
      const user = await transaction.user.findUnique({
        where: { id },
        select: userAdminSelect,
      });
      if (!user) throw new NotFoundException('User not found.');
      if (user.role?.name !== 'AUTHOR')
        throw new ConflictException('Only AUTHOR accounts can be deactivated.');
      if (!user.disabledAt)
        throw new ConflictException('Account changed; retry deactivation.');
      // Same RefreshToken revocation contract as logout-all/password reset,
      // committed atomically with deactivation. No User or content is deleted.
      await transaction.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      return user;
    });
  }

  // Mirror of deactivateAuthor: idempotent, AUTHOR only, and a concurrent
  // role change can never reactivate a non-AUTHOR. Sessions revoked at
  // deactivation stay revoked; the author simply logs in again.
  async activateAuthor(id: string): Promise<AdminUserResponseDto> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.user.updateMany({
        where: {
          id,
          role: { is: { name: 'AUTHOR' } },
          disabledAt: { not: null },
        },
        data: { disabledAt: null },
      });
      const user = await transaction.user.findUnique({
        where: { id },
        select: userAdminSelect,
      });
      if (!user) throw new NotFoundException('User not found.');
      if (user.role?.name !== 'AUTHOR')
        throw new ConflictException('Only AUTHOR accounts can be activated.');
      if (user.disabledAt)
        throw new ConflictException('Account changed; retry activation.');
      return user;
    });
  }


  // Replies received: replies by others on the given users' comments.
  // They cascade away when those comments are deleted, so the delete
  // confirmation must count them. One grouped query plus one
  // parent-author lookup for the self-reply check.
  private async repliesReceivedFor(
    client: { comment: PrismaService['comment'] },
    ids: string[],
  ): Promise<Map<string, number>> {
    const repliesReceived = new Map<string, number>();
    if (ids.length === 0) return repliesReceived;
    const grouped = await client.comment.groupBy({
      by: ['parentId', 'authorId'],
      where: {
        parentId: { not: null },
        parent: { authorId: { in: ids } },
      },
      _count: { _all: true },
    });
    const parentIds = [
      ...new Set(
        grouped
          .map((entry) => entry.parentId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const parents =
      parentIds.length > 0
        ? await client.comment.findMany({
            where: { id: { in: parentIds } },
            select: { id: true, authorId: true },
          })
        : [];
    const parentAuthor = new Map(parents.map((row) => [row.id, row.authorId]));
    for (const entry of grouped) {
      if (!entry.parentId) continue;
      const owner = parentAuthor.get(entry.parentId);
      if (!owner || owner === entry.authorId) continue;
      repliesReceived.set(
        owner,
        (repliesReceived.get(owner) ?? 0) + entry._count._all,
      );
    }
    return repliesReceived;
  }

  private async withRepliesReceived<
    T extends { id: string; _count: Record<string, number> },
  >(
    client: { comment: PrismaService['comment'] },
    row: T,
  ): Promise<T & { _count: T['_count'] & { repliesReceived: number } }> {
    const counts = await this.repliesReceivedFor(client, [row.id]);
    return {
      ...row,
      _count: { ...row._count, repliesReceived: counts.get(row.id) ?? 0 },
    };
  }

  // Article stats for the ADMIN authors card (الف۱): totals by status
  // plus the most recently touched article, for a page of user ids in
  // two queries (grouped counts + one latest-per-author read).
  private async postStatsFor(
    ids: string[],
  ): Promise<Map<string, AdminAuthorPostStatsResponseDto>> {
    const stats = new Map<string, AdminAuthorPostStatsResponseDto>();
    if (ids.length === 0) return stats;
    for (const id of ids)
      stats.set(id, { total: 0, published: 0, drafts: 0, latestPost: null });
    const [grouped, latest] = await Promise.all([
      this.prisma.post.groupBy({
        by: ['authorId', 'status'],
        where: { authorId: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.post.findMany({
        where: { authorId: { in: ids } },
        // DISTINCT ON (authorId) keeps the first row per author, so the
        // updatedAt-desc order makes it the latest article.
        distinct: ['authorId'],
        orderBy: [{ authorId: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
        select: {
          authorId: true,
          title: true,
          slug: true,
          status: true,
          updatedAt: true,
        },
      }),
    ]);
    for (const entry of grouped) {
      const row = stats.get(entry.authorId);
      if (!row) continue;
      row.total += entry._count._all;
      if (entry.status === 'PUBLISHED') row.published += entry._count._all;
      if (entry.status === 'DRAFT') row.drafts += entry._count._all;
    }
    for (const post of latest) {
      const row = stats.get(post.authorId);
      if (!row) continue;
      row.latestPost = {
        title: post.title,
        slug: post.slug,
        status: post.status,
        updatedAt: post.updatedAt,
      };
    }
    return stats;
  }

  // ADMIN users tab: paginated, optionally filtered by role and a
  // case-insensitive name/email/username search. Rows carry content counts
  // for the delete confirmation.
  async findAdminUsers(query: {
    page: number;
    limit: number;
    role?: RoleName;
    search?: string;
  }): Promise<{
    data: AdminUserListItemResponseDto[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const { page, limit, role, search } = query;
    const term = search?.trim();
    const where: Prisma.UserWhereInput = {
      AND: [
        ...(role
          ? [
              role === 'USER'
                ? regularUserWhere
                : { role: { is: { name: role } } },
            ]
          : []),
        ...(term
          ? [
              {
                OR: [
                  { name: { contains: term, mode: 'insensitive' as const } },
                  { email: { contains: term, mode: 'insensitive' as const } },
                  {
                    username: {
                      contains: term,
                      mode: 'insensitive' as const,
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: userAdminListSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    const rowIds = rows.map((row) => row.id);
    const [repliesReceived, postStats] = await Promise.all([
      this.repliesReceivedFor(this.prisma, rowIds),
      this.postStatsFor(rowIds),
    ]);
    const data = rows.map((row) => ({
      ...row,
      _count: {
        ...row._count,
        repliesReceived: repliesReceived.get(row.id) ?? 0,
      },
      postStats: postStats.get(row.id) ?? {
        total: 0,
        published: 0,
        drafts: 0,
        latestPost: null,
      },
    }));
    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // Block a regular USER: same disabledAt + session-revocation contract as
  // author deactivation. ADMIN/AUTHOR targets and self-blocks are refused;
  // repeats preserve the first blocked timestamp.
  async blockUser(
    id: string,
    actorId: string,
  ): Promise<AdminUserListItemResponseDto> {
    if (id === actorId)
      throw new ConflictException('You cannot block your own account.');
    return this.prisma.$transaction(async (transaction) => {
      const now = new Date();
      await transaction.user.updateMany({
        where: { id, ...regularUserWhere, disabledAt: null },
        data: { disabledAt: now },
      });
      const user = await transaction.user.findUnique({
        where: { id },
        select: userAdminListSelect,
      });
      if (!user) throw new NotFoundException('User not found.');
      if (!isRegularUser(user.role?.name))
        throw new ConflictException('Only USER accounts can be blocked.');
      if (!user.disabledAt)
        throw new ConflictException('Account changed; retry blocking.');
      await transaction.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      return this.withRepliesReceived(transaction, user);
    });
  }

  async unblockUser(
    id: string,
    actorId: string,
  ): Promise<AdminUserListItemResponseDto> {
    if (id === actorId)
      throw new ConflictException('You cannot unblock your own account.');
    return this.prisma.$transaction(async (transaction) => {
      await transaction.user.updateMany({
        where: { id, ...regularUserWhere, disabledAt: { not: null } },
        data: { disabledAt: null },
      });
      const user = await transaction.user.findUnique({
        where: { id },
        select: userAdminListSelect,
      });
      if (!user) throw new NotFoundException('User not found.');
      if (!isRegularUser(user.role?.name))
        throw new ConflictException('Only USER accounts can be unblocked.');
      if (user.disabledAt)
        throw new ConflictException('Account changed; retry unblocking.');
      return this.withRepliesReceived(transaction, user);
    });
  }

  // Hard delete of a regular USER (null role counts as USER). Comments,
  // bookmarks, likes, sessions and OAuth identities cascade at the
  // database level. Race-safe: one conditional deleteMany carries the
  // role guard in the write itself, so a concurrent role change can
  // never delete an ADMIN/AUTHOR; count 0 is disambiguated into
  // 404 (gone) vs 409 (not a regular user). Media the user owns that
  // is still referenced as a post cover / body image is Restrict at
  // the FK level: that surfaces as a clear 409, never a raw 500.
  async deleteUser(id: string, actorId: string): Promise<{ id: string }> {
    if (id === actorId)
      throw new ConflictException('You cannot delete your own account.');
    try {
      const result = await this.prisma.user.deleteMany({
        where: { id, ...regularUserWhere },
      });
      if (result.count === 0) {
        const existing = await this.prisma.user.findUnique({
          where: { id },
          select: { id: true },
        });
        if (!existing) throw new NotFoundException('User not found.');
        throw new ConflictException('Only USER accounts can be deleted.');
      }
      return { id };
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'This user owns media that is still used by articles; remove or reassign that media before deleting the account.',
        );
      }
      throw error;
    }
  }

  // Self-service display-name edit (profile tab). The name is what the
  // navbar, author box and comment list show, so it is trimmed, length
  // bounded and stripped of control characters before it is stored.
  async updateDisplayName(
    id: string,
    rawName: unknown,
  ): Promise<UserResponseDto> {
    if (typeof rawName !== 'string')
      throw new BadRequestException('Display name must be a string.');
    const name = rawName.replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 60)
      throw new BadRequestException(
        'Display name must be between 2 and 60 characters.',
      );
    if ([...name].some((char) => { const code = char.codePointAt(0) ?? 0; return code < 32 || code === 127; }))
      throw new BadRequestException(
        'Display name cannot contain control characters.',
      );
    const existing = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('User not found.');
    return this.prisma.user.update({
      where: { id },
      data: { name },
      select: userPublicSelect,
    });
  }

  async findById(id: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userPublicSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    return user;
  }

  async findAdminById(id: string): Promise<AdminUserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userAdminSelect,
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async create(data: {
    email: string;
    username: string;
    name: string;
    passwordHash: string;
    roleId: string;
  }): Promise<UserResponseDto> {
    return this.prisma.user.create({
      data,
      select: userPublicSelect,
    });
  }

  async createAuthor(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<AdminUserResponseDto> {
    const existing = await this.prisma.user.findFirst({
      where: { email: { equals: input.email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException(
        'An account with this email or username already exists.',
      );
    const role = await this.rolesService.findRequiredByName('AUTHOR');
    const passwordHash = await argon2.hash(input.password);
    return this.prisma.user
      .create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          roleId: role.id,
          username: `user_${createHash('sha256').update(input.email).digest('hex')}`,
        },
        select: userAdminSelect,
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            'An account with this email or username already exists.',
          );
        }
        // Persistence diagnostics may contain the hash. Do not log or attach them.
        throw new InternalServerErrorException('Author creation failed.');
      });
  }

  // Auth-only lookup by id for change-password: carries the hash, so
  // it must never be returned from a controller.
  async findByIdForAuth(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, disabledAt: true, passwordHash: true },
    });
  }

  async hasPassword(id: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { passwordHash: true },
    });
    return Boolean(user?.passwordHash);
  }

  /**
   * Password replacement committed atomically with session revocation:
   * every other refresh-token session dies, outstanding reset and
   * verification links are spent, and only the session that proved
   * the current password (keepSessionId) stays alive.
   */
  async replacePasswordAndRevokeOtherSessions(
    id: string,
    passwordHash: string,
    keepSessionId: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null, id: { not: keepSessionId } },
        data: { revokedAt: now },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: id, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.emailVerificationToken.updateMany({
        where: { userId: id, usedAt: null },
        data: { usedAt: now },
      }),
    ]);
  }

  async findByEmailForAuth(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: {
        role: {
          select: {
            name: true,
          },
        },
      },
    });
  }

  async updateRole(
    userId: string,
    roleName: RoleName,
  ): Promise<AdminUserResponseDto> {
    // Make sure the target user exists
    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        role: { select: { name: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (roleName === 'AUTHOR' && user.role?.name === 'USER') {
      throw new ConflictException(
        'Existing USER accounts cannot become AUTHOR.',
      );
    }

    // System roles are seeded and resolved by RolesService
    const role = await this.rolesService.findRequiredByName(roleName);

    return this.prisma.user
      .update({
        where: {
          id: userId,
          // Enforce the same rule at write time if the stored role changes concurrently.
          ...(roleName === 'AUTHOR' && {
            NOT: { role: { is: { name: 'USER' } } },
          }),
        },
        data: {
          roleId: role.id,
        },
        select: userAdminSelect,
      })
      .catch((error: unknown) => {
        if (
          roleName === 'AUTHOR' &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        ) {
          throw new ConflictException(
            'Account changed; existing USER accounts cannot become AUTHOR.',
          );
        }
        throw error;
      });
  }
}
