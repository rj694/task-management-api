/**
 * Test utilities for User model mapping and mock creation
 *
 * Handles the mapping between database snake_case fields and DTO camelCase fields
 * to ensure proper type safety in tests
 */

import { User } from '@prisma/client';

/**
 * Create a properly typed mock User object with all required fields
 */
export function createMockUser(overrides?: Partial<User>): User {
  const now = new Date();

  return {
    id: 'test-user-id',
    email: 'test@example.com',
    username: 'testuser',
    first_name: null,
    last_name: null,
    password: '$argon2id$v=19$m=65536,t=3,p=4$hashed',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: now,
    updated_at: now,
    // Notification preferences
    email_notifications_enabled: true,
    notification_frequency: 'DAILY',
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
    ...overrides,
  };
}

/**
 * Map database User model to AuthUserDto format
 */
export function mapUserToAuthDto(user: User): {
  id: string;
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  isVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
} {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.first_name,
    lastName: user.last_name,
    isVerified: user.is_verified,
    isActive: user.is_active,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

/**
 * Map database User model to UserResponseDto format
 */
export function mapUserToResponseDto(user: User): {
  id: string;
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  emailNotificationsEnabled: boolean;
  notificationFrequency: string;
  reminderHoursBefore: number;
  dailySummaryTime: string;
  instantTaskAssigned: boolean;
  instantTaskCompleted: boolean;
  instantProjectInvitation: boolean;
  instantTaskComment: boolean;
} {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.first_name,
    lastName: user.last_name,
    avatarUrl: user.avatar_url,
    isVerified: user.is_verified,
    isActive: user.is_active,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
    emailNotificationsEnabled: user.email_notifications_enabled,
    notificationFrequency: user.notification_frequency,
    reminderHoursBefore: user.reminder_hours_before,
    dailySummaryTime: user.daily_summary_time,
    instantTaskAssigned: user.instant_task_assigned,
    instantTaskCompleted: user.instant_task_completed,
    instantProjectInvitation: user.instant_project_invitation,
    instantTaskComment: user.instant_task_comment,
  };
}

/**
 * Create a mock AuthResponseDto with proper structure
 */
export function createMockAuthResponse(userOverrides?: Partial<User>) {
  const user = createMockUser(userOverrides);
  const authUserDto = mapUserToAuthDto(user);

  return {
    user: authUserDto,
    accessToken: 'mock-jwt-token',
    refreshToken: 'mock-refresh-token',
    expiresAt: Math.floor(Date.now() / 1000) + 900, // 15 minutes from now
    tokenType: 'Bearer' as const,
  };
}

/**
 * Convert a test object using firstName/lastName to database format
 */
export function convertNamesToDatabaseFormat(obj: any): any {
  if (!obj) return obj;

  const result = { ...obj };

  // Convert firstName to first_name
  if ('firstName' in result) {
    result.first_name = result.firstName;
    delete result.firstName;
  }

  // Convert lastName to last_name
  if ('lastName' in result) {
    result.last_name = result.lastName;
    delete result.lastName;
  }

  // Convert nested user objects
  if (result.user && typeof result.user === 'object') {
    result.user = convertNamesToDatabaseFormat(result.user);
  }

  return result;
}

/**
 * Convert database format to DTO format for test assertions
 */
export function convertDatabaseFormatToDto(obj: any): any {
  if (!obj) return obj;

  const result = { ...obj };

  // Convert first_name to firstName
  if ('first_name' in result) {
    result.firstName = result.first_name;
    delete result.first_name;
  }

  // Convert last_name to lastName
  if ('last_name' in result) {
    result.lastName = result.last_name;
    delete result.last_name;
  }

  // Convert nested user objects
  if (result.user && typeof result.user === 'object') {
    result.user = convertDatabaseFormatToDto(result.user);
  }

  return result;
}

/**
 * Create a minimal valid User for tests that don't care about all fields
 */
export function createMinimalMockUser(email = 'test@example.com'): User {
  return createMockUser({ email });
}

/**
 * Create multiple mock users with sequential emails
 */
export function createMockUsers(count: number): User[] {
  return Array.from({ length: count }, (_, i) =>
    createMockUser({
      id: `user-${i + 1}`,
      email: `user${i + 1}@example.com`,
      username: `user${i + 1}`,
    }),
  );
}
