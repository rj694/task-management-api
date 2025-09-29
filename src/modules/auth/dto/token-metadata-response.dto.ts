import { ApiProperty } from '@nestjs/swagger';

/**
 * Response DTO for token metadata endpoint
 * Provides comprehensive information about the current JWT token
 */
export class TokenMetadataResponseDto {
  @ApiProperty({
    description: 'Whether the token is currently valid',
    example: true,
  })
  isValid!: boolean;

  @ApiProperty({
    description: 'Whether the token has expired',
    example: false,
  })
  isExpired!: boolean;

  @ApiProperty({
    description: 'Time remaining until token expires (in seconds)',
    example: 847,
    nullable: true,
  })
  expiresIn!: number | null;

  @ApiProperty({
    description: 'Token expiry timestamp (ISO string)',
    example: '2024-01-15T10:30:00.000Z',
    nullable: true,
  })
  expiresAt!: string | null;

  @ApiProperty({
    description: 'Human-readable time until expiry',
    example: '14m 7s',
    nullable: true,
  })
  timeUntilExpiry!: string | null;

  @ApiProperty({
    description: 'Whether the token will expire soon (within sliding window)',
    example: false,
  })
  willExpireSoon!: boolean;

  @ApiProperty({
    description: 'User information from token payload',
    type: 'object',
    properties: {
      id: { type: 'string', example: 'user-123' },
      email: { type: 'string', example: 'user@example.com' },
      username: { type: 'string', example: 'johndoe' },
    },
  })
  user!: {
    id: string;
    email: string;
    username?: string;
  };

  @ApiProperty({
    description: 'Token issuer',
    example: 'task-management-api',
  })
  issuer!: string;

  @ApiProperty({
    description: 'Token audience',
    example: 'task-management-app',
  })
  audience!: string;

  @ApiProperty({
    description: 'Sliding session configuration and status',
    type: 'object',
    properties: {
      enabled: { type: 'boolean', example: true },
      windowSeconds: { type: 'number', example: 300 },
      onActivity: { type: 'boolean', example: true },
      eligibleForSliding: { type: 'boolean', example: false },
    },
  })
  slidingSession!: {
    enabled: boolean;
    windowSeconds: number;
    onActivity: boolean;
    eligibleForSliding: boolean;
  };

  @ApiProperty({
    description: 'Token type (always "Bearer" for JWT)',
    example: 'Bearer',
  })
  tokenType!: string;

  @ApiProperty({
    description: 'Additional recommendations for the client',
    type: 'array',
    items: { type: 'string' },
    example: ['Token is healthy', 'No action required'],
  })
  recommendations!: string[];
}
