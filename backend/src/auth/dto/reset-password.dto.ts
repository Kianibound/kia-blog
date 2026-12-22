import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';

export class ResetPasswordDto {
  // 32 random bytes, hex-encoded; rejected before token lookup.
  @ApiProperty({ pattern: '^[0-9a-f]{64}$' })
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  token: string;

  @ApiProperty({
    minLength: 8,
    pattern: '^(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9])[!-~]{8,}$',
    description:
      'At least 8 printable ASCII characters, including an English letter, digit and symbol; no whitespace.',
  })
  @IsString()
  @MinLength(8)
  @Matches(/^[\x21-\x7e]+$/, {
    message:
      'newPassword must contain only printable ASCII characters without whitespace',
  })
  @Matches(/[A-Za-z]/, { message: 'newPassword must contain an English letter' })
  @Matches(/[0-9]/, { message: 'newPassword must contain a digit' })
  @Matches(/[^A-Za-z0-9]/, { message: 'newPassword must contain a symbol' })
  newPassword: string;
}
