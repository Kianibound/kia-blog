import { ApiProperty } from '@nestjs/swagger';
import { AuthorResponseDto } from '../../common/dto/response.dto';
import { PaginationMetaResponseDto } from '../../posts/dto/post-response.dto';
import {
  CommentDeletedBy,
  CommentStatus,
} from '../../generated/prisma/client';

export class CommentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty()
  content: string;
  @ApiProperty({
    enum: CommentStatus,
    description:
      'PENDING comments are hidden from public reads; APPROVED are publicly visible.',
  })
  status: CommentStatus;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Soft-delete time; null while the comment is alive. Deleted comments stay in owner/admin lists and are hidden from public reads.',
  })
  deletedAt: Date | null;
  @ApiProperty({
    enum: CommentDeletedBy,
    nullable: true,
    description:
      'Who soft-deleted it: ADMIN (moderating another user) or AUTHOR (the comment author). Null while alive.',
  })
  deletedBy: CommentDeletedBy | null;
  @ApiProperty({
    type: 'integer',
    description:
      'Monotonic revision counter; incremented on content edits and on approval, and used for stale-approval protection.',
  })
  version: number;
  @ApiProperty({ format: 'uuid' })
  postId: string;
  @ApiProperty({ format: 'uuid' })
  authorId: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  parentId: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class CommentAuthorResponseDto extends CommentResponseDto {
  @ApiProperty({ type: AuthorResponseDto })
  author: AuthorResponseDto;
}

export class CommentThreadResponseDto extends CommentAuthorResponseDto {
  @ApiProperty({ type: [CommentAuthorResponseDto] })
  replies: CommentAuthorResponseDto[];
}

// ADMIN dashboard row: moderation fields plus minimal safe author identity.
// Deliberately excludes article/post references.
export class AdminCommentSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty({ enum: CommentStatus })
  status: CommentStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;
  @ApiProperty({ enum: CommentDeletedBy, nullable: true })
  deletedBy: CommentDeletedBy | null;
  @ApiProperty()
  content: string;
  @ApiProperty({
    type: 'integer',
    description: 'Version required by the approval action.',
  })
  version: number;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Parent comment id when this row is a reply; null for roots.',
  })
  parentId: string | null;
  @ApiProperty({ type: AuthorResponseDto })
  author: AuthorResponseDto;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class AdminCommentsResponseDto {
  @ApiProperty({ type: [AdminCommentSummaryResponseDto] })
  data: AdminCommentSummaryResponseDto[];

  @ApiProperty({ type: PaginationMetaResponseDto })
  meta: PaginationMetaResponseDto;
}

// The authenticated user's own comments in every state (PENDING,
// APPROVED, REJECTED and soft-deleted), newest first.
export class MyCommentsResponseDto {
  @ApiProperty({ type: [CommentResponseDto] })
  data: CommentResponseDto[];

  @ApiProperty({ type: PaginationMetaResponseDto })
  meta: PaginationMetaResponseDto;
}
