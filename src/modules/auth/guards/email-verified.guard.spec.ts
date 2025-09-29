import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EmailVerifiedGuard } from './email-verified.guard';
import type { AuthUserDto } from '../dto';

describe('EmailVerifiedGuard', () => {
  let guard: EmailVerifiedGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new EmailVerifiedGuard(reflector);
  });

  const createMockExecutionContext = (
    user?: Partial<AuthUserDto>,
    skipVerification = false,
  ): ExecutionContext => {
    const mockContext = {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue({ user }),
      }),
      getHandler: jest.fn(),
      getClass: jest.fn(),
    } as unknown as ExecutionContext;

    // Mock reflector to return skipVerification value
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockReturnValue(skipVerification);

    return mockContext;
  };

  describe('canActivate', () => {
    it('should allow access for verified users', () => {
      // Arrange
      const verifiedUser: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        isVerified: true,
      };
      const context = createMockExecutionContext(verifiedUser);

      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(result).toBe(true);
    });

    it('should deny access for unverified users', () => {
      // Arrange
      const unverifiedUser: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        isVerified: false,
      };
      const context = createMockExecutionContext(unverifiedUser);

      // Act & Assert
      expect(() => guard.canActivate(context)).toThrow(
        new ForbiddenException(
          'Email verification required. Please verify your email address to access this resource.',
        ),
      );
    });

    it('should allow access when skipEmailVerification is true', () => {
      // Arrange
      const unverifiedUser: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        isVerified: false,
      };
      const context = createMockExecutionContext(unverifiedUser, true);

      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(result).toBe(true);
    });

    it('should allow access when no user is present (unauthenticated)', () => {
      // Arrange
      const context = createMockExecutionContext(undefined);

      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(result).toBe(true); // Let JWT guard handle authentication
    });

    it('should check reflector for skip metadata', () => {
      // Arrange
      const verifiedUser: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        isVerified: true,
      };
      const context = createMockExecutionContext(verifiedUser);
      const reflectorSpy = jest.spyOn(reflector, 'getAllAndOverride');

      // Act
      guard.canActivate(context);

      // Assert
      expect(reflectorSpy).toHaveBeenCalledWith('skipEmailVerification', [
        context.getHandler(),
        context.getClass(),
      ]);
    });

    it('should handle users with undefined isVerified field', () => {
      // Arrange
      const userWithoutVerificationField: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        // isVerified is undefined
      };
      const context = createMockExecutionContext(userWithoutVerificationField);

      // Act & Assert
      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('should handle null user object gracefully', () => {
      // Arrange
      const context = createMockExecutionContext(null as any);

      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(result).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle context without HTTP request', () => {
      // Arrange
      const mockContext = {
        switchToHttp: jest.fn().mockReturnValue({
          getRequest: jest.fn().mockReturnValue(null),
        }),
        getHandler: jest.fn(),
        getClass: jest.fn(),
      } as unknown as ExecutionContext;

      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      // Act
      const result = guard.canActivate(mockContext);

      // Assert
      expect(result).toBe(true);
    });

    it('should properly format error message', () => {
      // Arrange
      const unverifiedUser: Partial<AuthUserDto> = {
        id: 'user-123',
        email: 'test@example.com',
        isVerified: false,
      };
      const context = createMockExecutionContext(unverifiedUser);

      // Act & Assert
      try {
        guard.canActivate(context);
      } catch (error) {
        expect(error).toBeInstanceOf(ForbiddenException);
        expect((error as ForbiddenException).message).toBe(
          'Email verification required. Please verify your email address to access this resource.',
        );
      }
    });
  });
});
