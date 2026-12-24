import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Change password for the signed-in account. The new-password policy
 * mirrors register/reset exactly (printable ASCII, English letter,
 * digit and symbol, no whitespace) so one policy governs every path
 * that sets a password. The current password is only length-capped:
 * it must verify against the stored hash whatever policy era set it.
 */
export class ChangePasswordDto {
  @ApiProperty({ maxLength: 256 })
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  currentPassword: string;

  @ApiProperty({
    minLength: 8,
    pattern: '^(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9])[!-~]{8,}$',
    description:
      'At least 8 printable ASCII characters, including an English letter, digit and symbol; no whitespace.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  @Matches(/^[\x21-\x7e]+$/, {
    message:
      'newPassword must contain only printable ASCII characters without whitespace',
  })
  @Matches(/[A-Za-z]/, { message: 'newPassword must contain an English letter' })
  @Matches(/[0-9]/, { message: 'newPassword must contain a digit' })
  @Matches(/[^A-Za-z0-9]/, { message: 'newPassword must contain a symbol' })
  newPassword: string;
}
