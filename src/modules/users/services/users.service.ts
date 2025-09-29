import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import type { User } from '@prisma/client';
import type { FileUploadMetadata } from '@common/services/file-validation.service';
import type {
  UpdateProfileDto,
  ChangePasswordDto,
  UserSearchDto,
  UpdateNotificationPreferencesDto,
} from '../dto';
import { UserResponseDto } from '../dto';
import { AvatarService } from './avatar.service';
import type { AvatarUploadResult } from './avatar.service';

/**
 * User search result with pagination metadata
 */
export interface UserSearchResult {
  users: UserResponseDto[];
  totalCount: number;
  hasNextPage: boolean;
  nextCursor?: string;
}

/**
 * Users service handling all user-related business logic
 *
 * Provides comprehensive user profile management operations including:
 * - Profile retrieval and updates
 * - Password management with security verification
 * - User search with cursor-based pagination
 * - Account management (soft deletion)
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLoggingService: ActivityLoggingService,
    private readonly avatarService: AvatarService,
  ) {}

  /**
   * Get current user profile by ID
   *
   * @param userId - ID of the user to retrieve
   * @returns User profile information
   * @throws NotFoundException if user doesn't exist or is inactive
   */
  async getCurrentUser(userId: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        is_active: true, // Only return active users
      },
    });

    if (!user) {
      throw new NotFoundException('User not found or account is inactive');
    }

    return UserResponseDto.fromPrismaUser(user);
  }

  /**
   * Update user profile information
   *
   * Supports partial updates - only provided fields will be updated.
   * Validates username uniqueness if username is being changed.
   *
   * @param userId - ID of the user to update
   * @param updateProfileDto - Profile update data
   * @returns Updated user profile
   * @throws NotFoundException if user doesn't exist
   * @throws ConflictException if username is already taken
   */
  async updateProfile(
    userId: string,
    updateProfileDto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    const { username, firstName, lastName, avatarUrl } = updateProfileDto;

    // Check if user exists and is active
    const existingUser = await this.prisma.user.findFirst({
      where: {
        id: userId,
        is_active: true,
      },
    });

    if (!existingUser) {
      throw new NotFoundException('User not found or account is inactive');
    }

    // Check username uniqueness if username is being updated
    if (username && username !== existingUser.username) {
      const usernameExists = await this.prisma.user.findUnique({
        where: { username },
      });

      if (usernameExists) {
        throw new ConflictException('Username is already taken');
      }
    }

    // Prepare update data, only including defined fields
    const updateData: Partial<User> = {};
    if (username !== undefined) updateData.username = username;
    if (firstName !== undefined) updateData.first_name = firstName;
    if (lastName !== undefined) updateData.last_name = lastName;
    if (avatarUrl !== undefined) updateData.avatar_url = avatarUrl;

    // Update user profile
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    // Log profile update activity
    await this.activityLoggingService.logActivity({
      userId,
      type: 'USER_LOGIN', // Using existing activity type - could add USER_PROFILE_UPDATED
      description: 'Updated user profile',
      metadata: {
        updatedFields: Object.keys(updateData),
        username: updatedUser.username,
      },
    });

    return UserResponseDto.fromPrismaUser(updatedUser);
  }

  /**
   * Change user password with current password verification
   *
   * Verifies the current password before allowing the change for security.
   * Uses Argon2 for secure password hashing with transaction safety.
   *
   * @param userId - ID of the user changing password
   * @param changePasswordDto - Current and new password data
   * @throws NotFoundException if user doesn't exist
   * @throws UnauthorizedException if current password is incorrect
   * @throws BadRequestException if new password is same as current
   */
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<void> {
    const { currentPassword, newPassword } = changePasswordDto;

    // Use database transaction to ensure atomicity
    await this.prisma.$transaction(async prisma => {
      // Retrieve user with password for verification
      const user = await prisma.user.findFirst({
        where: {
          id: userId,
          is_active: true,
        },
      });

      if (!user) {
        throw new NotFoundException('User not found or account is inactive');
      }

      // Check if user has a password (OAuth users might not)
      if (!user.password) {
        throw new BadRequestException(
          'Password change not available for OAuth accounts',
        );
      }

      // Verify current password
      const isCurrentPasswordValid = await this.verifyPassword(
        currentPassword,
        user.password,
      );

      if (!isCurrentPasswordValid) {
        throw new UnauthorizedException('Current password is incorrect');
      }

      // Prevent setting the same password
      const isSamePassword = await this.verifyPassword(
        newPassword,
        user.password,
      );
      if (isSamePassword) {
        throw new BadRequestException(
          'New password must be different from current password',
        );
      }

      // Hash new password
      const hashedNewPassword = await this.hashPassword(newPassword);

      // Validate that the hash was created successfully
      if (!hashedNewPassword || hashedNewPassword.length < 10) {
        throw new Error('Failed to hash new password');
      }

      // Update password in database within transaction
      const updateResult = await prisma.user.update({
        where: { id: userId },
        data: { password: hashedNewPassword },
      });

      // Verify the update was successful
      if (!updateResult || updateResult.id !== userId) {
        throw new Error('Failed to update user password in database');
      }

      // Verify the password was actually updated by checking it exists and is different
      if (!updateResult.password || updateResult.password === user.password) {
        throw new Error('Password update verification failed');
      }

      // Log password change activity within the same transaction
      await this.activityLoggingService.logActivity({
        userId,
        type: 'USER_LOGIN', // Using existing activity type - could add USER_PASSWORD_CHANGED
        description: 'Changed password',
        metadata: {
          action: 'password_change',
          timestamp: new Date().toISOString(),
          passwordHashLength: hashedNewPassword.length,
        },
      });
    });
  }

  /**
   * Search users by email or username with pagination
   *
   * Uses cursor-based pagination for better performance with large datasets.
   * Only returns active, verified users for privacy and security.
   *
   * @param searchDto - Search parameters and pagination options
   * @returns Paginated user search results
   */
  async searchUsers(searchDto: UserSearchDto): Promise<UserSearchResult> {
    const { q, limit = 20, cursor, sort = 'asc' } = searchDto;

    // Build where conditions
    const whereConditions = {
      is_active: true,
      is_verified: true, // Only show verified users in search
      ...(q && {
        OR: [
          { email: { contains: q, mode: 'insensitive' as const } },
          { username: { contains: q, mode: 'insensitive' as const } },
        ],
      }),
      ...(cursor && {
        id: {
          [sort === 'asc' ? 'gt' : 'lt']: cursor,
        },
      }),
    };

    // Execute search query
    const users = await this.prisma.user.findMany({
      where: whereConditions,
      orderBy: { id: sort },
      take: limit + 1, // Get one extra to check if there's a next page
      select: {
        id: true,
        email: true,
        username: true,
        first_name: true,
        last_name: true,
        avatar_url: true,
        is_verified: true,
        is_active: true,
        created_at: true,
        updated_at: true,
      },
    });

    // Get total count for metadata (optional for better UX)
    const totalCount = await this.prisma.user.count({
      where: {
        is_active: true,
        is_verified: true,
        ...(q && {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { username: { contains: q, mode: 'insensitive' } },
          ],
        }),
      },
    });

    // Determine if there's a next page
    const hasNextPage = users.length > limit;
    const resultUsers = hasNextPage ? users.slice(0, limit) : users;
    const nextCursor = hasNextPage
      ? resultUsers[resultUsers.length - 1]?.id
      : undefined;

    return {
      users: resultUsers.map(user => UserResponseDto.fromPrismaUser(user)),
      totalCount,
      hasNextPage,
      nextCursor,
    };
  }

  /**
   * Soft delete user account
   *
   * Marks the user as inactive rather than hard deletion to preserve
   * data integrity for existing projects and tasks.
   *
   * @param userId - ID of the user to deactivate
   * @throws NotFoundException if user doesn't exist or is already inactive
   */
  async deleteAccount(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        is_active: true,
      },
    });

    if (!user) {
      throw new NotFoundException(
        'User not found or account is already inactive',
      );
    }

    // Soft delete by marking as inactive
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        is_active: false,
        // Optionally anonymise email to prevent future conflicts
        email: `deleted_${userId}@deleted.local`,
        username: null,
      },
    });

    // Log account deletion activity
    await this.activityLoggingService.logActivity({
      userId,
      type: 'USER_LOGIN', // Using existing activity type - could add USER_ACCOUNT_DELETED
      description: 'Account deleted (soft deletion)',
      metadata: {
        action: 'account_deletion',
        originalEmail: user.email,
        deletedAt: new Date().toISOString(),
      },
    });
  }

  /**
   * Hash password using Argon2
   *
   * @param password - Plain text password
   * @returns Hashed password
   */
  private async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id, // Use Argon2id variant
      memoryCost: 2 ** 16, // 64 MB memory cost
      timeCost: 3, // 3 iterations
      parallelism: 1, // Single thread
    });
  }

  /**
   * Verify password against hash using Argon2
   *
   * @param password - Plain text password
   * @param hash - Hashed password to compare against
   * @returns Whether password is valid
   */
  private async verifyPassword(
    password: string,
    hash: string,
  ): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /**
   * Get user notification preferences
   *
   * Retrieves the complete notification settings for a user including
   * email preferences, frequency settings, and instant notification options.
   * Automatically populates any missing notification fields with default values.
   *
   * @param userId - ID of the user to retrieve preferences for
   * @returns User with notification preferences
   * @throws NotFoundException if user doesn't exist or is inactive
   */
  async getNotificationPreferences(userId: string): Promise<User> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        is_active: true, // Only return active users
      },
    });

    if (!user) {
      throw new NotFoundException('User not found or account is inactive');
    }

    // Check if any notification preference fields are null and update them with defaults
    const hasNullFields =
      user.email_notifications_enabled === null ||
      user.notification_frequency === null ||
      user.reminder_hours_before === null ||
      user.daily_summary_time === null ||
      user.instant_task_assigned === null ||
      user.instant_task_completed === null ||
      user.instant_project_invitation === null ||
      user.instant_task_comment === null;

    if (hasNullFields) {
      // Update user with default values for any null fields
      const updatedUser = await this.prisma.user.update({
        where: { id: userId },
        data: {
          email_notifications_enabled: user.email_notifications_enabled ?? true,
          notification_frequency: user.notification_frequency ?? 'DAILY',
          reminder_hours_before: user.reminder_hours_before ?? 24,
          daily_summary_time: user.daily_summary_time ?? '09:00',
          instant_task_assigned: user.instant_task_assigned ?? true,
          instant_task_completed: user.instant_task_completed ?? false,
          instant_project_invitation: user.instant_project_invitation ?? true,
          instant_task_comment: user.instant_task_comment ?? true,
        },
      });

      // Log the automatic field population for debugging
      await this.activityLoggingService.logActivity({
        userId,
        type: 'USER_UPDATED',
        description: 'Auto-populated missing notification preference defaults',
        metadata: {
          action: 'notification_defaults_populated',
          fieldsUpdated: Object.keys({
            email_notifications_enabled:
              user.email_notifications_enabled === null,
            notification_frequency: user.notification_frequency === null,
            reminder_hours_before: user.reminder_hours_before === null,
            daily_summary_time: user.daily_summary_time === null,
            instant_task_assigned: user.instant_task_assigned === null,
            instant_task_completed: user.instant_task_completed === null,
            instant_project_invitation:
              user.instant_project_invitation === null,
            instant_task_comment: user.instant_task_comment === null,
          }).filter(key => user[key as keyof User] === null),
        },
      });

      return updatedUser;
    }

    return user;
  }

  /**
   * Update user notification preferences
   *
   * Updates specified notification preferences and ensures all notification
   * fields have proper values by populating defaults for any null fields.
   *
   * @param userId - ID of the user to update
   * @param updateDto - Notification preferences to update
   * @returns Updated user with new preferences
   * @throws NotFoundException if user doesn't exist
   */
  async updateNotificationPreferences(
    userId: string,
    updateDto: UpdateNotificationPreferencesDto,
  ): Promise<User> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
    });

    if (!user) {
      throw new NotFoundException('User not found or account is inactive');
    }

    const updateData: Record<string, unknown> = {};

    // Update only the fields provided in the DTO
    if (updateDto.emailNotificationsEnabled !== undefined) {
      updateData.email_notifications_enabled =
        updateDto.emailNotificationsEnabled;
    }

    if (updateDto.notificationFrequency !== undefined) {
      updateData.notification_frequency = updateDto.notificationFrequency;
    }

    if (updateDto.reminderHoursBefore !== undefined) {
      updateData.reminder_hours_before = updateDto.reminderHoursBefore;
    }

    if (updateDto.dailySummaryTime !== undefined) {
      updateData.daily_summary_time = updateDto.dailySummaryTime;
    }

    if (updateDto.instantTaskAssigned !== undefined) {
      updateData.instant_task_assigned = updateDto.instantTaskAssigned;
    }

    if (updateDto.instantTaskCompleted !== undefined) {
      updateData.instant_task_completed = updateDto.instantTaskCompleted;
    }

    if (updateDto.instantProjectInvitation !== undefined) {
      updateData.instant_project_invitation =
        updateDto.instantProjectInvitation;
    }

    if (updateDto.instantTaskComment !== undefined) {
      updateData.instant_task_comment = updateDto.instantTaskComment;
    }

    // Ensure any null notification fields are populated with defaults
    // This handles cases where the user might have null values in their existing record
    if (
      user.email_notifications_enabled === null &&
      updateData.email_notifications_enabled === undefined
    ) {
      updateData.email_notifications_enabled = true;
    }
    if (
      user.notification_frequency === null &&
      updateData.notification_frequency === undefined
    ) {
      updateData.notification_frequency = 'DAILY';
    }
    if (
      user.reminder_hours_before === null &&
      updateData.reminder_hours_before === undefined
    ) {
      updateData.reminder_hours_before = 24;
    }
    if (
      user.daily_summary_time === null &&
      updateData.daily_summary_time === undefined
    ) {
      updateData.daily_summary_time = '09:00';
    }
    if (
      user.instant_task_assigned === null &&
      updateData.instant_task_assigned === undefined
    ) {
      updateData.instant_task_assigned = true;
    }
    if (
      user.instant_task_completed === null &&
      updateData.instant_task_completed === undefined
    ) {
      updateData.instant_task_completed = false;
    }
    if (
      user.instant_project_invitation === null &&
      updateData.instant_project_invitation === undefined
    ) {
      updateData.instant_project_invitation = true;
    }
    if (
      user.instant_task_comment === null &&
      updateData.instant_task_comment === undefined
    ) {
      updateData.instant_task_comment = true;
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    await this.activityLoggingService.logActivity({
      userId,
      type: 'USER_UPDATED',
      description: 'Updated notification preferences',
      metadata: {
        updatedFields: Object.keys(updateData),
        userProvidedFields: Object.keys(updateDto),
      },
    });

    return updatedUser;
  }

  /**
   * Upload avatar for user
   *
   * Handles avatar upload with automatic cleanup of old avatars
   * and validation of image files.
   *
   * @param userId - ID of the user uploading avatar
   * @param file - Avatar image file
   * @returns Upload result with avatar URL
   * @throws NotFoundException if user doesn't exist
   * @throws BadRequestException if file validation fails
   */
  async uploadAvatar(
    userId: string,
    file: FileUploadMetadata,
  ): Promise<AvatarUploadResult> {
    // Verify user exists and is active
    const user = await this.prisma.user.findUnique({
      where: { id: userId, is_active: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Upload new avatar and delete old one if it exists
    const result = await this.avatarService.replaceAvatar(
      user.avatar_url,
      file,
      userId,
    );

    // Update user's avatar URL in database
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar_url: result.avatarUrl },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      userId,
      type: 'USER_UPDATED',
      description: 'Updated profile avatar',
      metadata: {
        avatarUrl: result.avatarUrl,
        fileSize: result.fileSize,
        mimeType: result.mimeType,
      },
    });

    return result;
  }
}
