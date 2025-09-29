/**
 * Type-safe DTO mappers for transforming database models to response DTOs
 *
 * These utilities handle the mapping between snake_case database fields
 * and camelCase DTO fields while maintaining type safety.
 */

import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { AuthUserDto } from '@modules/auth/dto/auth-response.dto';

/**
 * Transform database user to DTO user
 * Handles field name transformation and null coercion
 */
export function mapUserToDto(user: AuthenticatedUser): AuthUserDto {
  const dto = new AuthUserDto();

  dto.id = user.id;
  dto.email = user.email;
  dto.username = user.username ?? undefined;
  // Transform snake_case to camelCase - these will be handled by class-transformer
  dto.isVerified = user.is_verified;
  dto.isActive = user.is_active;
  dto.createdAt = user.created_at;
  dto.updatedAt = user.updated_at;

  return dto;
}

/**
 * Create a partial user for JWT payload
 * Only includes essential fields needed for authentication
 */
export function mapUserToJwtPayload(user: AuthenticatedUser): {
  sub: string;
  email: string;
  username?: string;
} {
  return {
    sub: user.id,
    email: user.email,
    username: user.username ?? undefined,
  };
}

/**
 * Type guard to check if an object has database user structure
 */
export function isDatabaseUser(obj: unknown): obj is AuthenticatedUser {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'id' in obj &&
    'email' in obj &&
    'is_verified' in obj &&
    'is_active' in obj &&
    'created_at' in obj &&
    'updated_at' in obj
  );
}

/**
 * Transform any user-like object to AuthenticatedUser format
 * Handles both database and DTO formats
 */
export function normalizeUserToDatabase(
  user: Partial<AuthenticatedUser> & {
    firstName?: string;
    lastName?: string;
    isVerified?: boolean;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
    avatarUrl?: string;
  },
): Partial<AuthenticatedUser> {
  return {
    id: user.id,
    email: user.email,
    username: user.username ?? null,
    first_name: user.first_name ?? user.firstName ?? null,
    last_name: user.last_name ?? user.lastName ?? null,
    avatar_url: user.avatar_url ?? user.avatarUrl ?? null,
    is_verified: user.is_verified ?? user.isVerified ?? false,
    is_active: user.is_active ?? user.isActive ?? true,
    created_at: user.created_at ?? user.createdAt ?? new Date(),
    updated_at: user.updated_at ?? user.updatedAt ?? new Date(),
    email_notifications_enabled: user.email_notifications_enabled ?? true,
    notification_frequency: user.notification_frequency ?? 'DAILY',
    reminder_hours_before: user.reminder_hours_before ?? 24,
    daily_summary_time: user.daily_summary_time ?? '09:00',
    instant_task_assigned: user.instant_task_assigned ?? true,
    instant_task_completed: user.instant_task_completed ?? false,
    instant_project_invitation: user.instant_project_invitation ?? true,
    instant_task_comment: user.instant_task_comment ?? true,
  };
}
