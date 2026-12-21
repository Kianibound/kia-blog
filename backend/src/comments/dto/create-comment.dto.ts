import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateCommentDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 5000,
    description:
      'Comment text; surrounding whitespace is trimmed and blank values are rejected.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  content: string;
}
