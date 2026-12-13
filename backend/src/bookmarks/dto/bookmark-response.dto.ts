import { ApiProperty } from '@nestjs/swagger';
import { PostSummaryResponseDto } from '../../posts/dto/post-response.dto';

export class BookmarkResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty({ format: 'uuid' })
  userId: string;
  @ApiProperty({ format: 'uuid' })
  postId: string;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

// Saved-article cards use the slim summary projection (no article body);
// author/categories/tags already come with PostSummaryResponseDto.
export class BookmarkedPostResponseDto extends PostSummaryResponseDto {}

export class BookmarkDetailResponseDto extends BookmarkResponseDto {
  @ApiProperty({ type: BookmarkedPostResponseDto })
  post: BookmarkedPostResponseDto;
}
