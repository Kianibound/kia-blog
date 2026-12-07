import { ErrorResponseDto } from '../common/dto/response.dto';
import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { CreateAuthorDto } from './dto/create-author.dto';
import { AdminUserResponseDto } from './dto/admin-user-response.dto';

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

  @Patch('authors/:id/deactivate')
  @ApiOperation({
    summary: 'Deactivate an AUTHOR (admin only)',
    description:
      'Atomically disables the AUTHOR and revokes sessions. Repeats preserve the disabled timestamp. Does not delete the User, posts, comments, media or ownership. No reactivation is provided.',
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
    const result = await this.usersService.deactivateAuthor(id);
    this.logger.log({
      action: 'admin.author.deactivated',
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

  @ApiOperation({ summary: 'Get all users (admin only)' })
  @ApiResponse({
    type: [AdminUserResponseDto],
    status: 200,
    description: 'Users returned successfully.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 403,
    description: 'Admin access required.',
  })
  @Get('users')
  findUsers() {
    return this.usersService.findAll();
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
