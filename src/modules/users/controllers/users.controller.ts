import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Query,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpCode,
  HttpStatus,
  Res,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiBody,
  ApiConsumes,
  ApiParam,
} from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';

import { CurrentUser } from '@common/decorators';
import { Cacheable, CacheEvict } from '@common/decorators/cache.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { User } from '@prisma/client';
import { normalizeError } from '@common/utils/error-handling.util';

import {
  UsersService,
  AvatarService,
  type UserSearchResult,
} from '../services';
import {
  UserResponseDto,
  UpdateProfileDto,
  ChangePasswordDto,
  UserSearchDto,
  UpdateNotificationPreferencesDto,
  NotificationPreferencesResponseDto,
  UploadAvatarDto,
  AvatarUploadResponseDto,
} from '../dto';

/**
 * Users controller handling all user-related HTTP endpoints
 *
 * Provides RESTful API for user profile management, password changes,
 * and user search functionality with comprehensive authentication
 * and validation.
 */
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  private readonly logger = new Logger(UsersController.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly avatarService: AvatarService,
  ) {}

  /**
   * Get current authenticated user profile
   *
   * Returns the complete profile information for the currently
   * authenticated user, excluding sensitive data like password.
   */
  @Get('me')
  @Cacheable({ ttl: 600 }) // Cache for 10 minutes (user profile changes infrequently)
  @ApiOperation({
    summary: 'Get current user profile',
    description:
      'Retrieves the complete profile information for the authenticated user. ' +
      'Sensitive information such as password and tokens are never included in the response.',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile retrieved successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found or account is inactive',
  })
  async getCurrentUser(@CurrentUser() user: User): Promise<UserResponseDto> {
    return this.usersService.getCurrentUser(user.id);
  }

  /**
   * Update user profile information
   *
   * Allows partial updates of user profile data including username,
   * first name, last name, and avatar URL. All fields are optional
   * and only provided fields will be updated.
   */
  @Patch('me')
  @CacheEvict(() => 'UsersController:getCurrentUser:*') // Evict user profile caches
  @ApiOperation({
    summary: 'Update user profile',
    description:
      'Updates the authenticated user profile information. ' +
      'All fields are optional and only provided fields will be updated. ' +
      'Username uniqueness is validated if username is being changed.',
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: 200,
    description: 'Profile updated successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid profile data provided',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found or account is inactive',
  })
  @ApiResponse({
    status: 409,
    description: 'Username is already taken',
  })
  async updateProfile(
    @CurrentUser() user: User,
    @Body() updateProfileDto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateProfile(user.id, updateProfileDto);
  }

  /**
   * Change user password
   *
   * Allows users to change their password by providing their current
   * password for verification and a new password meeting strength requirements.
   */
  @Patch('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Change user password',
    description:
      'Changes the authenticated user password. ' +
      'Requires the current password for security verification. ' +
      'New password must meet the same strength requirements as registration.',
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 204,
    description: 'Password changed successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid password data or new password is same as current',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required or current password is incorrect',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found or account is inactive',
  })
  async changePassword(
    @CurrentUser() user: User,
    @Body() changePasswordDto: ChangePasswordDto,
  ): Promise<void> {
    await this.usersService.changePassword(user.id, changePasswordDto);
  }

  /**
   * Search users with pagination
   *
   * Searches for users by email or username with cursor-based pagination.
   * Only returns active, verified users for privacy and security.
   */
  @Get('search')
  @Cacheable({ ttl: 300 }) // Cache for 5 minutes (search results change moderately)
  @ApiOperation({
    summary: 'Search users',
    description:
      'Searches for users by email or username with cursor-based pagination. ' +
      'Only active and verified users are returned in search results. ' +
      'Useful for finding users to add to projects or collaborate with.',
  })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Search query to match against email or username',
    example: 'john',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of users to return (1-50)',
    example: 20,
    type: Number,
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'Cursor for pagination (user ID to start from)',
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    description: 'Sort order for results',
    example: 'asc',
    enum: ['asc', 'desc'],
  })
  @ApiResponse({
    status: 200,
    description: 'User search results retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          items: { $ref: '#/components/schemas/UserResponseDto' },
        },
        totalCount: { type: 'number', example: 156 },
        hasNextPage: { type: 'boolean', example: true },
        nextCursor: {
          type: 'string',
          example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid search parameters',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  async searchUsers(
    @Query() searchDto: UserSearchDto,
  ): Promise<UserSearchResult> {
    return this.usersService.searchUsers(searchDto);
  }

  /**
   * Delete user account (soft deletion)
   *
   * Soft deletes the user account by marking it as inactive rather than
   * hard deletion to preserve data integrity for existing projects and tasks.
   */
  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete user account',
    description:
      'Soft deletes the authenticated user account by marking it as inactive. ' +
      'This preserves data integrity for existing projects and tasks whilst ' +
      'preventing the user from logging in or appearing in searches.',
  })
  @ApiResponse({
    status: 204,
    description: 'Account deleted successfully',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found or account is already inactive',
  })
  async deleteAccount(@CurrentUser() user: User): Promise<void> {
    await this.usersService.deleteAccount(user.id);
  }

  /**
   * Get user notification preferences
   *
   * Returns the current notification settings for the authenticated user,
   * including email preferences, frequency settings, and instant notification options.
   */
  @Get('me/notifications')
  @Cacheable({ ttl: 600 }) // Cache for 10 minutes (notification preferences change infrequently)
  @ApiOperation({
    summary: 'Get notification preferences',
    description:
      'Retrieve current notification settings for the authenticated user',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification preferences retrieved successfully',
    type: NotificationPreferencesResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found or account is inactive',
  })
  async getNotificationPreferences(
    @CurrentUser() user: User,
  ): Promise<NotificationPreferencesResponseDto> {
    try {
      this.logger.debug(`Getting notification preferences for user ${user.id}`);

      const userWithPreferences =
        await this.usersService.getNotificationPreferences(user.id);

      // Log the raw user data for debugging
      this.logger.debug('User notification data retrieved', {
        userId: user.id,
        hasEmailNotifications:
          userWithPreferences.email_notifications_enabled !== null,
        hasFrequency: userWithPreferences.notification_frequency !== null,
        hasReminderHours: userWithPreferences.reminder_hours_before !== null,
        hasDailySummaryTime: userWithPreferences.daily_summary_time !== null,
      });

      const responseDto = new NotificationPreferencesResponseDto(
        userWithPreferences,
      );
      this.logger.debug(
        `Successfully created notification preferences DTO for user ${user.id}`,
      );

      return responseDto;
    } catch (error: unknown) {
      const { message, stack } = normalizeError(error);
      this.logger.error('Failed to get notification preferences', {
        userId: user.id,
        error: message,
        stack,
      });
      throw new InternalServerErrorException(
        'Failed to retrieve notification preferences',
      );
    }
  }

  /**
   * Update user notification preferences
   *
   * Allows users to configure their notification settings including:
   * - Email notification enablement
   * - Notification frequency (instant, daily, weekly, never)
   * - Task reminder timing
   * - Daily summary time
   * - Individual instant notification types
   */
  @Patch('me/notifications')
  @CacheEvict(() => 'UsersController:getNotificationPreferences:*') // Evict notification preference caches
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update notification preferences',
    description: 'Update notification settings for the authenticated user',
  })
  @ApiBody({
    type: UpdateNotificationPreferencesDto,
    description: 'Notification preferences to update',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification preferences updated successfully',
    type: NotificationPreferencesResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid notification preferences data',
  })
  async updateNotificationPreferences(
    @CurrentUser() user: User,
    @Body() updateDto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesResponseDto> {
    try {
      this.logger.debug(
        `Updating notification preferences for user ${user.id}`,
        {
          updateFields: Object.keys(updateDto),
        },
      );

      const updatedUser = await this.usersService.updateNotificationPreferences(
        user.id,
        updateDto,
      );

      // Log the updated user data for debugging
      this.logger.debug('User notification preferences updated', {
        userId: user.id,
        hasEmailNotifications: updatedUser.email_notifications_enabled !== null,
        hasFrequency: updatedUser.notification_frequency !== null,
        hasReminderHours: updatedUser.reminder_hours_before !== null,
        hasDailySummaryTime: updatedUser.daily_summary_time !== null,
      });

      const responseDto = new NotificationPreferencesResponseDto(updatedUser);
      this.logger.debug(
        `Successfully updated notification preferences for user ${user.id}`,
      );

      return responseDto;
    } catch (error: unknown) {
      const { message, stack } = normalizeError(error);
      this.logger.error('Failed to update notification preferences', {
        userId: user.id,
        updateDto,
        error: message,
        stack,
      });
      throw new InternalServerErrorException(
        'Failed to update notification preferences',
      );
    }
  }

  /**
   * Upload user avatar
   *
   * Allows users to upload a new avatar image. Automatically replaces
   * any existing avatar and validates file type and size.
   */
  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file'))
  @CacheEvict(() => 'UsersController:getCurrentUser:*') // Evict user profile caches
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload user avatar',
    description:
      'Upload a new avatar image for the authenticated user. ' +
      'Automatically replaces any existing avatar. ' +
      'Supports JPEG, PNG, GIF, and WebP formats with a maximum size of 2MB.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'Avatar image file',
    type: UploadAvatarDto,
  })
  @ApiResponse({
    status: 201,
    description: 'Avatar uploaded successfully',
    type: AvatarUploadResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid file or file validation failed',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ): Promise<AvatarUploadResponseDto> {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const fileMetadata = {
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    };

    const result = await this.usersService.uploadAvatar(user.id, fileMetadata);

    return plainToInstance(AvatarUploadResponseDto, {
      avatar_url: result.avatarUrl,
      file_size: result.fileSize,
      mime_type: result.mimeType,
      message: 'Avatar uploaded successfully',
    });
  }

  /**
   * Get user avatar
   *
   * Serves the avatar image for a specific user.
   */
  @Get(':userId/avatar')
  @ApiOperation({
    summary: 'Get user avatar',
    description: 'Retrieve the avatar image for a specific user',
  })
  @ApiParam({
    name: 'userId',
    description: 'User ID to retrieve avatar for',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Avatar image returned',
    schema: {
      type: 'string',
      format: 'binary',
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Avatar not found',
  })
  async getAvatar(
    @Param('userId') userId: string,
    @Res() res: Response,
  ): Promise<void> {
    // Get user to find their avatar filename
    const user = await this.usersService.getCurrentUser(userId);

    if (!user.avatarUrl) {
      res.status(404).json({ message: 'Avatar not found' });
      return;
    }

    const filename = user.avatarUrl.split('/').pop();
    if (!filename) {
      res.status(404).json({ message: 'Invalid avatar URL' });
      return;
    }

    try {
      const avatarData = await this.avatarService.getAvatar(filename);

      res.setHeader('Content-Type', avatarData.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
      res.send(avatarData.buffer);
    } catch {
      res.status(404).json({ message: 'Avatar not found' });
    }
  }
}
