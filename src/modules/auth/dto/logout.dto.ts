import { IsString, IsOptional, MinLength, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class LogoutDto {
  @ApiPropertyOptional({
    description:
      'Refresh token to invalidate (optional - recommended to omit for robust logout that invalidates all user tokens)',
    example: '2e1e4ef9-7804-4224-9c89-34a463f498c5',
    minLength: 36,
    maxLength: 36,
  })
  @Transform(({ value }): string | undefined => {
    // Handle empty strings by converting to undefined (which makes validation pass as optional)
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? undefined : trimmed;
    }
    return value as string | undefined;
  })
  @IsOptional()
  @IsString({ message: 'Refresh token must be a string' })
  @IsUUID(4, {
    message: 'Refresh token must be a valid UUID format',
  })
  @MinLength(36, {
    message: 'Refresh token must be exactly 36 characters (UUID format)',
  })
  refreshToken?: string;
}
