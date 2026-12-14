import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 60,
    description:
      'Display name shown in the navbar, author box and comments; surrounding whitespace is trimmed.',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name: string;
}
