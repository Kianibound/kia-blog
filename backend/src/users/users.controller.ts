import { Body, Controller, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../access-control/guards/jwt-auth.guard';
import { CurrentUser } from '../access-control/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../access-control/types/access-token-payload.type';
import { ErrorResponseDto } from '../common/dto/response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Update my display name',
    description:
      'Sets the signed-in user display name shown in the navbar, author box and comments. Trimmed, 2-60 characters.',
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    type: UserResponseDto,
    status: 200,
    description: 'Updated profile.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 400,
    description: 'Invalid display name.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 401,
    description: 'Valid authenticated session required.',
  })
  @Patch('me/profile')
  @UseGuards(JwtAuthGuard)
  updateMyProfile(
    @CurrentUser() user: AccessTokenPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateDisplayName(user.sub, dto.name);
  }
}
