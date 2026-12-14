import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from '../../users/dto/user-response.dto';
import { PaginationMetaResponseDto } from '../../posts/dto/post-response.dto';

export class AdminUserResponseDto extends UserResponseDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Null for enabled accounts; the deactivation timestamp for disabled accounts.',
  })
  disabledAt: Date | null;
}

export class AdminUserCountsResponseDto {
  @ApiProperty({ type: 'integer' })
  comments: number;
  @ApiProperty({ type: 'integer' })
  bookmarks: number;
  @ApiProperty({ type: 'integer' })
  posts: number;
  @ApiProperty({ type: 'integer' })
  postLikes: number;
  @ApiProperty({ type: 'integer' })
  media: number;
  @ApiProperty({
    type: 'integer',
    description:
      'Replies other users left on the comments of this user; they cascade away with those comments on delete.',
  })
  repliesReceived: number;
}

// ADMIN users-tab row: admin fields plus the counts a hard delete cascades to.
export class AdminUserListItemResponseDto extends AdminUserResponseDto {
  @ApiProperty({ type: AdminUserCountsResponseDto })
  _count: AdminUserCountsResponseDto;
}

export class AdminUsersResponseDto {
  @ApiProperty({ type: [AdminUserListItemResponseDto] })
  data: AdminUserListItemResponseDto[];

  @ApiProperty({ type: PaginationMetaResponseDto })
  meta: PaginationMetaResponseDto;
}

export class AdminUserDeletedResponseDto {
  @ApiProperty({ format: 'uuid', description: 'The deleted user id.' })
  id: string;
}
