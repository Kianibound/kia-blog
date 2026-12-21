import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ROLE, type RoleName } from '../../roles/constants/role.constants';

export class AdminUsersQueryDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  // The authors screen reads its whole (small) roster through this endpoint
  // with role=AUTHOR, so the cap is higher than the public pagination cap.
  @ApiPropertyOptional({
    type: 'integer',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({ enum: Object.values(ROLE) })
  @IsOptional()
  @IsIn(Object.values(ROLE))
  role?: RoleName;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Case-insensitive match on name, email or username.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
