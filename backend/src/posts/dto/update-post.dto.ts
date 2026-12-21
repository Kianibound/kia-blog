import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Validate,
  ValidateIf,
} from 'class-validator';

import { PostStatus } from '../../generated/prisma/client';
import { RichDocumentConstraint } from '../rich-document';
import { TiptapDocumentDto } from './tiptap-document.dto';

export class UpdatePostDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 300 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  title?: string;

  @ApiPropertyOptional({ minLength: 1 })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  content?: string;

  @ApiPropertyOptional({
    type: TiptapDocumentDto,
    description:
      'Canonical Tiptap document; mutually exclusive with content. A legacy content update clears it; omission preserves it.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Validate(RichDocumentConstraint)
  contentDocument?: unknown;

  @ApiPropertyOptional({
    maxLength: 200,
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    description:
      'Optional public URL slug. Omit to auto-generate from the title. A supplied slug is never silently renumbered: a conflict is a 409. Locked while the article is PUBLISHED.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'slug must contain only lowercase letters, digits and single hyphens',
  })
  slug?: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: 320,
    nullable: true,
    description:
      'Optional meta description for search engines (about 150-160 characters recommended). Null clears it.',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(320)
  description?: string | null;

  @ApiPropertyOptional({ enum: PostStatus })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Optional cover image Media id; requires coverAlt. Null removes the cover. Omission preserves it.',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID('4')
  coverMediaId?: string | null;

  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'Required nonblank alt text when coverMediaId is set; rejected when coverMediaId is null.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  coverAlt?: string;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  tagIds?: string[];
}
