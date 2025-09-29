import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import {
  TokenExpiredException,
  TokenInvalidException,
} from '@common/exceptions';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: jest.Mocked<Reflector>;
  let mockExecutionContext: jest.Mocked<ExecutionContext>;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
      get: jest.fn(),
      getAll: jest.fn(),
      getAllAndMerge: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;

    mockExecutionContext = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
    } as unknown as jest.Mocked<ExecutionContext>;

    guard = new JwtAuthGuard(reflector);
  });

  describe('canActivate', () => {
    it('should allow access to public routes', () => {
      // Arrange
      reflector.getAllAndOverride.mockReturnValue(true);

      // Act
      const result = guard.canActivate(mockExecutionContext);

      // Assert
      expect(result).toBe(true);
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        mockExecutionContext.getHandler(),
        mockExecutionContext.getClass(),
      ]);
    });

    it('should call parent canActivate for non-public routes', () => {
      // Arrange
      reflector.getAllAndOverride.mockReturnValue(false);
      const mockSuperCanActivate = jest.fn().mockReturnValue(true);
      jest
        .spyOn(
          Object.getPrototypeOf(Object.getPrototypeOf(guard)),
          'canActivate',
        )
        .mockImplementation(mockSuperCanActivate);

      // Act
      void guard.canActivate(mockExecutionContext);

      // Assert
      expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
        mockExecutionContext.getHandler(),
        mockExecutionContext.getClass(),
      ]);
      expect(mockSuperCanActivate).toHaveBeenCalledWith(mockExecutionContext);
    });

    it('should call parent canActivate when route is not explicitly public', () => {
      // Arrange
      reflector.getAllAndOverride.mockReturnValue(undefined);
      const mockSuperCanActivate = jest.fn().mockReturnValue(true);
      jest
        .spyOn(
          Object.getPrototypeOf(Object.getPrototypeOf(guard)),
          'canActivate',
        )
        .mockImplementation(mockSuperCanActivate);

      // Act
      void guard.canActivate(mockExecutionContext);

      // Assert
      expect(mockSuperCanActivate).toHaveBeenCalledWith(mockExecutionContext);
    });
  });

  describe('handleRequest', () => {
    it('should return user when authentication succeeds', () => {
      // Arrange
      const mockUser = { id: 'user-123', email: 'test@example.com' };

      // Act
      const result = guard.handleRequest(null, mockUser, null);

      // Assert
      expect(result).toBe(mockUser);
    });

    it('should throw UnauthorizedException when user is null', () => {
      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, null);
      }).toThrow(UnauthorizedException);
      expect(() => {
        guard.handleRequest(null, null, null);
      }).toThrow('Authentication required');
    });

    it('should throw UnauthorizedException when there is an error', () => {
      // Arrange
      const error = new Error('Some authentication error');
      const mockUser = { id: 'user-123' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(error, mockUser, null);
      }).toThrow(UnauthorizedException);
      expect(() => {
        guard.handleRequest(error, mockUser, null);
      }).toThrow('Authentication required');
    });

    it('should throw TokenExpiredException for TokenExpiredError', () => {
      // Arrange
      const info = { name: 'TokenExpiredError', message: 'Token expired' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow(TokenExpiredException);

      // Test the detailed error response
      try {
        guard.handleRequest(null, null, info);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(TokenExpiredException);
        const response = (error as TokenExpiredException).getResponse() as {
          error: string;
          details: {
            canRefresh: boolean;
            refreshEndpoint: string;
            context: string;
          };
        };
        expect(response.error).toBe('TokenExpired');
        expect(response.details.canRefresh).toBe(true);
        expect(response.details.refreshEndpoint).toBe('/api/v1/auth/refresh');
        expect(response.details.context).toContain(
          'JWT access token has expired',
        );
      }
    });

    it('should throw TokenInvalidException for JsonWebTokenError', () => {
      // Arrange
      const info = { name: 'JsonWebTokenError', message: 'Invalid token' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow(TokenInvalidException);

      // Test the detailed error response
      try {
        guard.handleRequest(null, null, info);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(TokenInvalidException);
        const response = (error as TokenInvalidException).getResponse() as {
          error: string;
          details: { canRefresh: boolean; context: string };
        };
        expect(response.error).toBe('TokenInvalid');
        expect(response.details.canRefresh).toBe(false);
        expect(response.details.context).toContain('Token validation failed');
      }
    });

    it('should throw TokenInvalidException for NotBeforeError', () => {
      // Arrange
      const info = { name: 'NotBeforeError', message: 'Token not active' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow(TokenInvalidException);

      // Test the detailed error response
      try {
        guard.handleRequest(null, null, info);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(TokenInvalidException);
        const response = (error as TokenInvalidException).getResponse() as {
          error: string;
          details: { canRefresh: boolean; context: string };
        };
        expect(response.error).toBe('TokenInvalid');
        expect(response.details.canRefresh).toBe(false);
        expect(response.details.context).toContain('not yet valid');
      }
    });

    it('should throw generic error for unknown JWT error types', () => {
      // Arrange
      const info = { name: 'UnknownError', message: 'Unknown error' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow(UnauthorizedException);
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow('Authentication required');
    });

    it('should handle error with user present', () => {
      // Arrange
      const error = new Error('Auth error');
      const mockUser = { id: 'user-123' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(error, mockUser, null);
      }).toThrow(UnauthorizedException);
    });

    it('should handle info without name property', () => {
      // Arrange
      const info = { message: 'Some error' };

      // Act & Assert
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow(UnauthorizedException);
      expect(() => {
        guard.handleRequest(null, null, info);
      }).toThrow('Authentication required');
    });
  });
});
