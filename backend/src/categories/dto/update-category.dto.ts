import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdateCategoryDto {
  @ApiPropertyOptional({
    minLength: 1,
    description:
      'Category name; surrounding whitespace is trimmed and blank values are rejected.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    maxLength: 80,
    description:
      'Optional English URL slug (lowercase letters, digits and single hyphens). When omitted, a slug is generated from the name; when changed, the old slug keeps redirecting.',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== '')
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase English letters, digits and hyphens.',
  })
  @MaxLength(80)
  slug?: string;
}
