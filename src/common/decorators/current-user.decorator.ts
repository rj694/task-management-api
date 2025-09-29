import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

/**
 * Interface representing the authenticated user from database
 * This matches the Prisma User entity structure exactly
 */
export interface AuthenticatedUser {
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
  // Notification preferences from database
  email_notifications_enabled: boolean;
  notification_frequency: string;
  reminder_hours_before: number;
  daily_summary_time: string;
  instant_task_assigned: boolean;
  instant_task_completed: boolean;
  instant_project_invitation: boolean;
  instant_task_comment: boolean;
}

/**
 * Extended request interface with user property
 */
interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

/**
 * Current User Decorator
 *
 * Extracts the currently authenticated user from the request context.
 * This decorator should be used after JWT authentication has been performed
 * and the user has been attached to the request object.
 *
 * @example
 * ```typescript
 * @Get('profile')
 * @UseGuards(JwtAuthGuard)
 * async getProfile(@CurrentUser() user: AuthenticatedUser) {
 *   return user;
 * }
 * ```
 *
 * @example With optional user property extraction
 * ```typescript
 * @Get('profile')
 * @UseGuards(JwtAuthGuard)
 * async getUserId(@CurrentUser('id') userId: string) {
 *   return { userId };
 * }
 * ```
 */
export const CurrentUser = createParamDecorator(
  (
    data: keyof AuthenticatedUser | undefined,
    ctx: ExecutionContext,
  ): unknown => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const { user } = request;

    if (!user) {
      // This should not happen if JWT guard is properly configured
      throw new Error(
        'CurrentUser decorator used but no user found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    }

    // Return specific property if requested
    if (data) {
      return user[data];
    }

    // Return the entire user object
    return user;
  },
);

/**
 * User ID Decorator
 *
 * Convenience decorator that extracts only the user ID from the request context.
 * Equivalent to @CurrentUser('id').
 *
 * @example
 * ```typescript
 * @Get('my-tasks')
 * @UseGuards(JwtAuthGuard)
 * async getMyTasks(@UserId() userId: string) {
 *   return this.tasksService.findByUserId(userId);
 * }
 * ```
 */
export const UserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const { user } = request;

    if (!user?.id) {
      throw new Error(
        'UserId decorator used but no user ID found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    }

    return user.id;
  },
);

/**
 * Optional User Decorator
 *
 * Similar to CurrentUser but returns undefined if no user is authenticated.
 * Useful for routes that work with both authenticated and unauthenticated users.
 *
 * @example
 * ```typescript
 * @Get('public-content')
 * async getContent(@OptionalUser() user?: AuthenticatedUser) {
 *   if (user) {
 *     return this.getPersonalisedContent(user.id);
 *   }
 *   return this.getPublicContent();
 * }
 * ```
 */
export const OptionalUser = createParamDecorator(
  (
    data: keyof AuthenticatedUser | undefined,
    ctx: ExecutionContext,
  ): unknown => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const { user } = request;

    if (!user) {
      return undefined;
    }

    // Return specific property if requested
    if (data) {
      return user[data];
    }

    // Return the entire user object
    return user;
  },
);
