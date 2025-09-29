import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Expose, Transform } from 'class-transformer';

/**
 * User information included in authentication response
 */
export class AuthUserDto {
  @ApiProperty({
    description: 'User ID (UUID)',
    example: '123e4567-e89b-12d3-a456-426614174000',
    format: 'uuid',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'User email address',
    example: 'john.doe@example.com',
    format: 'email',
  })
  @Expose()
  email!: string;

  @ApiPropertyOptional({
    description: 'Username',
    example: 'john_doe',
  })
  @Expose()
  username?: string;

  @ApiPropertyOptional({
    description: 'First name',
    example: 'John',
  })
  @Transform(({ obj }) => obj.first_name)
  @Expose()
  firstName?: string;

  @ApiPropertyOptional({
    description: 'Last name',
    example: 'Doe',
  })
  @Transform(({ obj }) => obj.last_name)
  @Expose()
  lastName?: string;

  @ApiPropertyOptional({
    description: 'Avatar URL',
    example: 'https://example.com/avatars/john_doe.jpg',
    format: 'url',
  })
  @Transform(({ obj }) => obj.avatar_url)
  @Expose()
  avatarUrl?: string;

  @ApiProperty({
    description: 'Whether the user email is verified',
    example: true,
  })
  @Transform(({ obj }) => obj.is_verified)
  @Expose()
  isVerified!: boolean;

  @ApiProperty({
    description: 'Whether the user account is active',
    example: true,
  })
  @Transform(({ obj }) => obj.is_active)
  @Expose()
  isActive!: boolean;

  @ApiProperty({
    description: 'Account creation timestamp',
    example: '2023-01-15T10:30:00.000Z',
    format: 'date-time',
  })
  @Transform(({ obj }) => obj.created_at)
  @Expose()
  createdAt!: Date;

  @ApiProperty({
    description: 'Account last update timestamp',
    example: '2023-01-15T10:30:00.000Z',
    format: 'date-time',
  })
  @Transform(({ obj }) => obj.updated_at)
  @Expose()
  updatedAt!: Date;
}

/**
 * Authentication response containing tokens and user information
 *
 * Returned on successful login/registration and token refresh operations.
 * Contains both access token (short-lived) and refresh token (long-lived).
 */
export class AuthResponseDto {
  @ApiProperty({
    description: 'JWT access token (15 minutes expiry)',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  @Expose()
  accessToken!: string;

  @ApiProperty({
    description: 'JWT refresh token (7 days expiry)',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  @Expose()
  refreshToken!: string;

  @ApiProperty({
    description: 'Access token expiry time (Unix timestamp)',
    example: 1640995200,
  })
  @Expose()
  expiresAt!: number;

  @ApiProperty({
    description: 'Token type',
    example: 'Bearer',
    default: 'Bearer',
  })
  @Expose()
  tokenType: string = 'Bearer';

  @ApiProperty({
    description: 'User information',
    type: AuthUserDto,
  })
  @Type(() => AuthUserDto)
  @Expose()
  user!: AuthUserDto;
}
