import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

/**
 * Data Transfer Object for user profile response
 *
 * This DTO transforms database entities to API-friendly JSON responses, converting
 * SQL naming conventions (snake_case) to JavaScript conventions (camelCase).
 *
 * **Field Transformations (Database → API):**
 * - `first_name` → `firstName`
 * - `last_name` → `lastName`
 * - `avatar_url` → `avatarUrl`
 * - `is_verified` → `isVerified`
 * - `is_active` → `isActive`
 * - `created_at` → `createdAt`
 * - `updated_at` → `updatedAt`
 *
 * **Security Features:**
 * - Ensures sensitive data (passwords, tokens) is never exposed in API responses
 * - Uses @Expose decorators for explicit field serialisation control
 * - Provides static factory method for consistent transformation
 *
 * @see {@link User} database entity for the source snake_case field definitions
 */
export class UserResponseDto {
  @Expose()
  @ApiProperty({
    description: 'Unique user identifier',
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    format: 'uuid',
  })
  id!: string;

  @Expose()
  @ApiProperty({
    description: 'User email address',
    example: 'john.doe@example.com',
    format: 'email',
  })
  email!: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'Username for display purposes',
    example: 'john_doe',
  })
  username?: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'User first name (transformed from first_name in database)',
    example: 'John',
  })
  firstName?: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'User last name (transformed from last_name in database)',
    example: 'Doe',
  })
  lastName?: string;

  @Expose()
  @ApiPropertyOptional({
    description: 'User avatar URL (transformed from avatar_url in database)',
    example: 'https://example.com/avatars/john.jpg',
    format: 'url',
  })
  avatarUrl?: string;

  @Expose()
  @ApiProperty({
    description:
      'Whether the user email is verified (transformed from is_verified in database)',
    example: true,
  })
  isVerified!: boolean;

  @Expose()
  @ApiProperty({
    description:
      'Whether the user account is active (transformed from is_active in database)',
    example: true,
  })
  isActive!: boolean;

  @Expose()
  @ApiProperty({
    description:
      'Account creation timestamp (transformed from created_at in database)',
    example: '2024-01-15T10:30:00Z',
    format: 'date-time',
  })
  createdAt!: Date;

  @Expose()
  @ApiProperty({
    description:
      'Account last updated timestamp (transformed from updated_at in database)',
    example: '2024-01-20T15:45:00Z',
    format: 'date-time',
  })
  updatedAt!: Date;

  /**
   * Creates a UserResponseDto from a Prisma User entity
   *
   * @param user - The user entity from the database
   * @returns Formatted user response DTO
   */
  static fromPrismaUser(user: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
    avatar_url: string | null;
    is_verified: boolean;
    is_active: boolean;
    created_at: Date;
    updated_at: Date;
  }): UserResponseDto {
    const response = new UserResponseDto();
    response.id = user.id;
    response.email = user.email;
    response.username = user.username || undefined;
    response.firstName = user.first_name || undefined;
    response.lastName = user.last_name || undefined;
    response.avatarUrl = user.avatar_url || undefined;
    response.isVerified = user.is_verified;
    response.isActive = user.is_active;
    response.createdAt = user.created_at;
    response.updatedAt = user.updated_at;
    return response;
  }
}
