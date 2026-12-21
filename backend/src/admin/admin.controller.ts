import { ErrorResponseDto } from '../common/dto/response.dto';
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { CreateAuthorDto } from './dto/create-author.dto';
import {
  AdminUserDeletedResponseDto,
  AdminUserListItemResponseDto,
  AdminUserResponseDto,
  AdminUsersResponseDto,
} from './dto/admin-user-response.dto';
import { AdminUsersQueryDto } from './dto/admin-users-query.dto';

import { JwtAuthGuard } from '../access-control/guards/jwt-auth.guard';
import { RolesGuard } from '../access-control/guards/roles.guard';
import { Roles } from '../access-control/decorators/roles.decorator';
import { CurrentUser } from '../access-control/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../access-control/types/access-token-payload.type';

import { ROLE } from '../roles/constants/role.constants';
import { UsersService } from '../users/users.service';

import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('Admin')
@ApiBearerAuth('access-token')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(ROLE.ADMIN)
export class AdminController {
  // Admin actions are audited with actor and target identifiers only.
  private readonly logger = new Logger(AdminController.name);

  constructor(private readonly usersService: UsersService) {}

  // Lockout guards, checked before delegating. The users service also
  // refuses ADMIN targets for block/delete/deactivate; these checks add
  // the acting-admin and last-active-ADMIN rules at the boundary.
  // (A fully race-proof version belongs in a users-service transaction;
  // this pre-check closes the ordinary sequential path.)
  private async assertNotLastActiveAdmin(id: string) {
    const target = await this.usersService.findAdminById(id);
    if (target.role?.name !== ROLE.ADMIN || target.disabledAt) return;
    const admins = await this.usersService.findAdminUsers({
      page: 1,
      limit: 100,
      role: ROLE.ADMIN,
    });
    const activeAdmins = admins.data.filter((row) => !row.disabledAt);
    if (admins.meta.total <= 100 && activeAdmins.length <= 1) {
      throw new ConflictException(
        'The last active ADMIN cannot be demoted, deactivated or deleted.',
      );
    }
  }

  private assertNotSelf(
    id: string,
    admin: AccessTokenPayload,
    action: string,
  ) {
    if (id === admin.sub) {
      throw new ConflictException(`You cannot ${action} your own account.`);
    }
  }

  @Patch('authors/:id/deactivate')
  @ApiOperation({
    summary: 'Deactivate an AUTHOR (admin only)',
    description:
      'Atomically disables the AUTHOR and revokes sessions. Repeats preserve the disabled timestamp. Does not delete the User, posts, comments, media or ownership. Reactivation is PATCH /admin/authors/:id/activate.',
  })
  @ApiResponse({
    status: 200,
    type: AdminUserResponseDto,
    description:
      'Disabled AUTHOR account with its current disabledAt timestamp.',
  })
  @ApiResponse({
    status: 401,
    type: ErrorResponseDto,
    description: 'Valid authenticated session required.',
  })
  @ApiResponse({
    status: 403,
    type: ErrorResponseDto,
    description: 'ADMIN required.',
  })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'User not found.',
  })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Target is not AUTHOR or changed concurrently.',
  })
  async deactivateAuthor(
    @Param('id') id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    this.assertNotSelf(id, admin, 'deactivate');
    await this.assertNotLastActiveAdmin(id);
    const result = await this.usersService.deactivateAuthor(id);
    this.logger.log({
      action: 'admin.author.deactivated',
      actor: admin.sub,
      target: id,
    });
    return result;
  }


  @Patch('authors/:id/activate')
  @ApiOperation({
    summary: 'Reactivate a deactivated AUTHOR (admin only)',
    description:
      'Clears the AUTHOR disabled timestamp so the account can log in again. Idempotent for already-active authors; sessions revoked at deactivation stay revoked.',
  })
  @ApiResponse({
    status: 200,
    type: AdminUserResponseDto,
    description: 'Enabled AUTHOR account with disabledAt null.',
  })
  @ApiResponse({
    status: 401,
    type: ErrorResponseDto,
    description: 'Valid authenticated session required.',
  })
  @ApiResponse({
    status: 403,
    type: ErrorResponseDto,
    description: 'ADMIN required.',
  })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'User not found.',
  })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Target is not AUTHOR or changed concurrently.',
  })
  async activateAuthor(
    @Param('id') id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    const result = await this.usersService.activateAuthor(id);
    this.logger.log({
      action: 'admin.author.activated',
      actor: admin.sub,
      target: id,
    });
    return result;
  }

  @Post('authors')
  @ApiOperation({
    summary: 'Create an AUTHOR (admin only)',
    description:
      'Creates a new AUTHOR with name, email and initial password. No invitation, email, activation, reset or session is created. The AUTHOR can immediately use POST /auth/login. Existing accounts are never promoted by this endpoint.',
  })
  @ApiBody({ type: CreateAuthorDto })
  @ApiResponse({
    status: 201,
    type: AdminUserResponseDto,
    description:
      'AUTHOR created; safe account fields only, no credentials or tokens.',
  })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid name/email/password or undeclared fields.',
  })
  @ApiResponse({
    status: 401,
    type: ErrorResponseDto,
    description: 'Valid authenticated session required.',
  })
  @ApiResponse({
    status: 403,
    type: ErrorResponseDto,
    description: 'ADMIN required.',
  })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description:
      'Email or generated username already exists; existing account is unchanged.',
  })
  async createAuthor(
    @Body() dto: CreateAuthorDto,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    const result = await this.usersService.createAuthor(dto);
    this.logger.log({
      action: 'admin.author.created',
      actor: admin.sub,
      target: result?.id ?? 'unknown',
    });
    return result;
  }

  @ApiOperation({
    summary: 'List users (admin only)',
    description:
      'Paginated account inventory, newest first. Optional role filter and case-insensitive name/email/username search. Rows carry comment/bookmark/post counts for the delete confirmation.',
  })
  @ApiResponse({
    type: AdminUsersResponseDto,
    status: 200,
    description: 'Paginated users returned successfully.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 400,
    description: 'Invalid pagination, role or unsupported query fields.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 403,
    description: 'Admin access required.',
  })
  @Get('users')
  findUsers(@Query() query: AdminUsersQueryDto) {
    return this.usersService.findAdminUsers(query);
  }

  @Patch('users/:id/block')
  @ApiOperation({
    summary: 'Block a regular USER (admin only)',
    description:
      'Sets disabledAt and revokes sessions atomically. ADMIN/AUTHOR targets and the acting admin are refused. Idempotent; repeats preserve the first blocked timestamp.',
  })
  @ApiResponse({
    status: 200,
    type: AdminUserListItemResponseDto,
    description: 'Blocked USER account.',
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'ADMIN required.' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'User not found.' })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Target is not a USER, is the acting admin, or changed concurrently.',
  })
  async blockUser(
    @Param('id') id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    this.assertNotSelf(id, admin, 'block');
    await this.assertNotLastActiveAdmin(id);
    const result = await this.usersService.blockUser(id, admin.sub);
    this.logger.log({
      action: 'admin.user.blocked',
      actor: admin.sub,
      target: id,
    });
    return result;
  }

  @Patch('users/:id/unblock')
  @ApiOperation({
    summary: 'Unblock a regular USER (admin only)',
    description:
      'Clears disabledAt so the account can log in again. Idempotent for already-active users.',
  })
  @ApiResponse({
    status: 200,
    type: AdminUserListItemResponseDto,
    description: 'Unblocked USER account.',
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'ADMIN required.' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'User not found.' })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Target is not a USER, is the acting admin, or changed concurrently.',
  })
  async unblockUser(
    @Param('id') id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    const result = await this.usersService.unblockUser(id, admin.sub);
    this.logger.log({
      action: 'admin.user.unblocked',
      actor: admin.sub,
      target: id,
    });
    return result;
  }

  @Delete('users/:id')
  @ApiOperation({
    summary: 'Delete a regular USER (admin only)',
    description:
      'Transactional hard delete. Comments, bookmarks, likes, sessions and OAuth identities cascade. ADMIN/AUTHOR targets and the acting admin are refused.',
  })
  @ApiResponse({
    status: 200,
    type: AdminUserDeletedResponseDto,
    description: 'The deleted user id.',
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'ADMIN required.' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'User not found.' })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Target is not a USER or is the acting admin.',
  })
  async deleteUser(
    @Param('id') id: string,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    this.assertNotSelf(id, admin, 'delete');
    await this.assertNotLastActiveAdmin(id);
    const result = await this.usersService.deleteUser(id, admin.sub);
    this.logger.log({
      action: 'admin.user.deleted',
      actor: admin.sub,
      target: id,
    });
    return result;
  }

  @ApiOperation({
    summary: 'Change a user role (admin only)',
    description:
      'Existing USER accounts cannot become AUTHOR. Create new authors through POST /admin/authors.',
  })
  @ApiBody({
    type: UpdateUserRoleDto,
    examples: {
      default: {
        value: {
          role: 'ADMIN',
        },
      },
    },
  })
  @ApiResponse({
    type: AdminUserResponseDto,
    status: 200,
    description: 'User role updated successfully.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 403,
    description: 'Admin access required.',
  })
  @Patch('users/:id/role')
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description:
      'Existing USER-to-AUTHOR promotion is prohibited or the account changed concurrently.',
  })
  async updateUserRole(
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() admin: AccessTokenPayload,
  ) {
    this.assertNotSelf(id, admin, 'change the role of');
    if (dto.role !== ROLE.ADMIN) {
      await this.assertNotLastActiveAdmin(id);
    }
    const result = await this.usersService.updateRole(id, dto.role);
    this.logger.log({
      action: 'admin.user.role_changed',
      actor: admin.sub,
      target: id,
      role: dto.role,
    });
    return result;
  }

  @ApiOperation({ summary: 'Get a user by ID (admin only)' })
  @ApiResponse({
    type: AdminUserResponseDto,
    status: 200,
    description: 'User returned successfully.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 404,
    description: 'User not found.',
  })
  @Get('users/:id')
  findUserById(@Param('id') id: string) {
    return this.usersService.findAdminById(id);
  }
}
