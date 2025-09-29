import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';

/**
 * OAuth Provider Types
 */
export enum OAuthProvider {
  GOOGLE = 'google',
  GITHUB = 'github',
}

/**
 * Standardised OAuth profile data from any provider
 *
 * This DTO represents the normalised user profile information
 * returned by OAuth providers after successful authentication.
 */
export class OAuthProfileDto {
  @ApiProperty({
    description: 'Unique identifier from the OAuth provider',
    example: '123456789',
  })
  @IsNotEmpty()
  @IsString()
  id!: string;

  @ApiProperty({
    description: 'OAuth provider name',
    enum: OAuthProvider,
    example: OAuthProvider.GOOGLE,
  })
  @IsNotEmpty()
  provider!: OAuthProvider;

  @ApiProperty({
    description: 'User email address from OAuth provider',
    example: 'john.doe@example.com',
  })
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiPropertyOptional({
    description: 'User display name from OAuth provider',
    example: 'John Doe',
  })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({
    description: 'User first name from OAuth provider',
    example: 'John',
  })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiPropertyOptional({
    description: 'User last name from OAuth provider',
    example: 'Doe',
  })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiPropertyOptional({
    description: 'Username from OAuth provider',
    example: 'johndoe',
  })
  @IsOptional()
  @IsString()
  username?: string;

  @ApiPropertyOptional({
    description: 'Profile picture URL from OAuth provider',
    example: 'https://example.com/avatar.jpg',
  })
  @IsOptional()
  @IsUrl()
  avatarUrl?: string;

  @ApiPropertyOptional({
    description: 'OAuth access token (for API calls to provider)',
    example: 'ya29.a0ARrdaM...',
  })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiPropertyOptional({
    description: 'OAuth refresh token (for refreshing access token)',
    example: '1//0gBXXXXXXXXXXXXX',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

/**
 * OAuth callback query parameters
 */
export class OAuthCallbackDto {
  @ApiProperty({
    description: 'Authorization code from OAuth provider',
    example: '4/0AX4XfWi...',
  })
  @IsNotEmpty()
  @IsString()
  code!: string;

  @ApiProperty({
    description: 'State parameter for CSRF protection',
    example: 'random-state-string',
  })
  @IsNotEmpty()
  @IsString()
  state!: string;

  @ApiPropertyOptional({
    description: 'Error from OAuth provider if authentication failed',
    example: 'access_denied',
  })
  @IsOptional()
  @IsString()
  error?: string;

  @ApiPropertyOptional({
    description: 'Error description from OAuth provider',
    example: 'The user denied your request',
  })
  @IsOptional()
  @IsString()
  error_description?: string;
}

/**
 * Link OAuth account to existing user
 */
export class LinkOAuthDto {
  @ApiProperty({
    description: 'OAuth provider to link',
    enum: OAuthProvider,
    example: OAuthProvider.GOOGLE,
  })
  @IsNotEmpty()
  provider!: OAuthProvider;

  @ApiProperty({
    description: 'Authorization code from OAuth provider',
    example: '4/0AX4XfWi...',
  })
  @IsNotEmpty()
  @IsString()
  code!: string;

  @ApiProperty({
    description: 'State parameter for CSRF protection',
    example: 'random-state-string',
  })
  @IsNotEmpty()
  @IsString()
  state!: string;
}
