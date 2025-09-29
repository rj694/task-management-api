import { ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

import type { AuthenticatedUser } from './current-user.decorator';

/**
 * Interface representing the extended request with user property
 */
interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

describe('CurrentUser Decorators', () => {
  let mockExecutionContext: ExecutionContext;
  let mockRequest: RequestWithUser;

  const mockUser: AuthenticatedUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    email_notifications_enabled: true,
    notification_frequency: 'DAILY',
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,

    instant_task_completed: false,

    instant_project_invitation: true,

    instant_task_comment: true,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    mockRequest = {
      user: mockUser,
    } as RequestWithUser;

    mockExecutionContext = {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue(mockRequest),
      }),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    };
  });

  // Test the CurrentUser decorator logic directly
  describe('CurrentUser Logic', () => {
    const currentUserLogic = (
      data: keyof AuthenticatedUser | undefined,
      ctx: ExecutionContext,
    ): unknown => {
      const request = ctx.switchToHttp().getRequest<RequestWithUser>();
      const { user } = request;

      if (!user) {
        throw new Error(
          'CurrentUser decorator used but no user found in request context. ' +
            'Ensure JWT authentication guard is applied to this route.',
        );
      }

      if (data) {
        return user[data];
      }

      return user;
    };

    it('should return the entire user object when no property is specified', () => {
      const result = currentUserLogic(undefined, mockExecutionContext);
      expect(result).toEqual(mockUser);
    });

    it('should return specific user property when property key is provided', () => {
      const result = currentUserLogic('id', mockExecutionContext);
      expect(result).toBe(mockUser.id);
    });

    it('should return user email when email property is requested', () => {
      const result = currentUserLogic('email', mockExecutionContext);
      expect(result).toBe(mockUser.email);
    });

    it('should return username when username property is requested', () => {
      const result = currentUserLogic('username', mockExecutionContext);
      expect(result).toBe(mockUser.username);
    });

    it('should throw error when no user is found in request context', () => {
      mockRequest.user = undefined;

      expect(() => currentUserLogic(undefined, mockExecutionContext)).toThrow(
        'CurrentUser decorator used but no user found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    });

    it('should throw error when user is null in request context', () => {
      mockRequest.user = null as unknown as AuthenticatedUser;

      expect(() => currentUserLogic(undefined, mockExecutionContext)).toThrow(
        'CurrentUser decorator used but no user found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    });
  });

  // Test the UserId decorator logic directly
  describe('UserId Logic', () => {
    const userIdLogic = (_data: unknown, ctx: ExecutionContext): string => {
      const request = ctx.switchToHttp().getRequest<RequestWithUser>();
      const { user } = request;

      if (!user?.id) {
        throw new Error(
          'UserId decorator used but no user ID found in request context. ' +
            'Ensure JWT authentication guard is applied to this route.',
        );
      }

      return user.id;
    };

    it('should return the user ID', () => {
      const result = userIdLogic(undefined, mockExecutionContext);
      expect(result).toBe(mockUser.id);
    });

    it('should throw error when no user is found in request context', () => {
      mockRequest.user = undefined;

      expect(() => userIdLogic(undefined, mockExecutionContext)).toThrow(
        'UserId decorator used but no user ID found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    });

    it('should throw error when user exists but has no ID', () => {
      mockRequest.user = {
        ...mockUser,
        id: undefined,
      } as unknown as AuthenticatedUser;

      expect(() => userIdLogic(undefined, mockExecutionContext)).toThrow(
        'UserId decorator used but no user ID found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    });

    it('should throw error when user is null', () => {
      mockRequest.user = null as unknown as AuthenticatedUser;

      expect(() => userIdLogic(undefined, mockExecutionContext)).toThrow(
        'UserId decorator used but no user ID found in request context. ' +
          'Ensure JWT authentication guard is applied to this route.',
      );
    });
  });

  // Test the OptionalUser decorator logic directly
  describe('OptionalUser Logic', () => {
    const optionalUserLogic = (
      data: keyof AuthenticatedUser | undefined,
      ctx: ExecutionContext,
    ): unknown => {
      const request = ctx.switchToHttp().getRequest<RequestWithUser>();
      const { user } = request;

      if (!user) {
        return undefined;
      }

      if (data) {
        return user[data];
      }

      return user;
    };

    it('should return the entire user object when no property is specified', () => {
      const result = optionalUserLogic(undefined, mockExecutionContext);
      expect(result).toEqual(mockUser);
    });

    it('should return specific user property when property key is provided', () => {
      const result = optionalUserLogic('id', mockExecutionContext);
      expect(result).toBe(mockUser.id);
    });

    it('should return user email when email property is requested', () => {
      const result = optionalUserLogic('email', mockExecutionContext);
      expect(result).toBe(mockUser.email);
    });

    it('should return undefined when no user is found in request context', () => {
      mockRequest.user = undefined;

      const result = optionalUserLogic(undefined, mockExecutionContext);
      expect(result).toBeUndefined();
    });

    it('should return undefined when user is null in request context', () => {
      mockRequest.user = null as unknown as AuthenticatedUser;

      const result = optionalUserLogic(undefined, mockExecutionContext);
      expect(result).toBeUndefined();
    });

    it('should return undefined when requesting property but no user exists', () => {
      mockRequest.user = undefined;

      const result = optionalUserLogic('id', mockExecutionContext);
      expect(result).toBeUndefined();
    });
  });
});
