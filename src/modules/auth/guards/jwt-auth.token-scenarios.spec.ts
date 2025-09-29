/**
 * JWT Auth Guard Token Scenarios Tests
 *
 * Comprehensive tests for various token validation scenarios,
 * including edge cases and security considerations that were
 * identified during API testing.
 */

import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  TokenExpiredException,
  TokenInvalidException,
} from '@common/exceptions';

// Mock the Reflector
const mockReflector = {
  get: jest.fn(),
  getAll: jest.fn(),
  getAllAndMerge: jest.fn(),
  getAllAndOverride: jest.fn(),
} as jest.Mocked<Reflector>;

// Mock execution context
const createMockContext = (authHeader?: string): ExecutionContext => ({
  switchToHttp: () => ({
    getRequest: () =>
      ({
        headers: {
          authorization: authHeader,
        },
      }) as any,
    getResponse: jest.fn(),
    getNext: jest.fn(),
  }),
  getHandler: jest.fn(),
  getClass: jest.fn(),
  getArgs: jest.fn(),
  getArgByIndex: jest.fn(),
  switchToRpc: jest.fn(),
  switchToWs: jest.fn(),
  getType: jest.fn(),
});

describe('JwtAuthGuard - Token Scenarios', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new JwtAuthGuard(mockReflector);
  });

  describe('Authorization Header Format Validation', () => {
    it('should reject missing authorization header', () => {
      const context = createMockContext();
      mockReflector.getAllAndOverride.mockReturnValue(false); // Not public route

      expect(() => {
        guard.handleRequest(null, null, null, context);
      }).toThrow(UnauthorizedException);

      expect(() => {
        guard.handleRequest(null, null, null, context);
      }).toThrow('Authorization header is required');
    });

    it('should reject authorization header without Bearer prefix', () => {
      const testCases = [
        'invalid-token-format',
        'Basic dXNlcjpwYXNzd29yZA==',
        'Token eyJhbGciOiJIUzI1NiI...',
        'bearer lowercase-bearer', // Wrong case
        'Bearer', // Just "Bearer" without token
        ' Bearer token', // Leading space
      ];

      for (const invalidHeader of testCases) {
        const context = createMockContext(invalidHeader);
        mockReflector.getAllAndOverride.mockReturnValue(false);

        expect(() => {
          guard.handleRequest(null, null, null, context);
        }).toThrow(TokenInvalidException);

        expect(() => {
          guard.handleRequest(null, null, null, context);
        }).toThrow('Authorization header format is invalid');
      }
    });

    it('should accept properly formatted Bearer tokens', () => {
      const validHeaders = [
        'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
        'Bearer valid-token-123',
        'Bearer token_with_underscores',
        'Bearer token-with-dashes',
      ];

      // Mock a valid user to prevent other validation errors
      const mockUser = { id: '123', email: 'test@example.com' };

      for (const validHeader of validHeaders) {
        const context = createMockContext(validHeader);
        mockReflector.getAllAndOverride.mockReturnValue(false);

        // Should not throw for properly formatted headers
        const result = guard.handleRequest(null, mockUser, null, context);
        expect(result).toBe(mockUser);
      }
    });
  });

  describe('JWT-specific Error Handling', () => {
    it('should handle token expiry with proper error details', () => {
      const context = createMockContext('Bearer expired-token');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      const tokenExpiredInfo = {
        name: 'TokenExpiredError',
        message: 'jwt expired',
      };

      expect(() => {
        guard.handleRequest(null, null, tokenExpiredInfo, context);
      }).toThrow(TokenExpiredException);

      try {
        guard.handleRequest(null, null, tokenExpiredInfo, context);
      } catch (error) {
        expect(error).toBeInstanceOf(TokenExpiredException);
        if (error instanceof TokenExpiredException) {
          expect(error.details?.canRefresh).toBe(true);
          expect(error.details?.refreshEndpoint).toBe('/api/v1/auth/refresh');
        }
      }
    });

    it('should handle malformed JWT tokens', () => {
      const context = createMockContext('Bearer malformed-token');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      const malformedTokenInfo = {
        name: 'JsonWebTokenError',
        message: 'invalid token',
      };

      expect(() => {
        guard.handleRequest(null, null, malformedTokenInfo, context);
      }).toThrow(TokenInvalidException);

      try {
        guard.handleRequest(null, null, malformedTokenInfo, context);
      } catch (error) {
        expect(error).toBeInstanceOf(TokenInvalidException);
        if (error instanceof TokenInvalidException) {
          expect(error.details?.canRefresh).toBe(false);
          expect(error.details?.context).toContain('invalid');
        }
      }
    });

    it('should handle signature verification failures', () => {
      const context = createMockContext('Bearer tampered-token');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      const signatureErrorInfo = {
        name: 'JsonWebTokenError',
        message: 'invalid signature',
      };

      expect(() => {
        guard.handleRequest(null, null, signatureErrorInfo, context);
      }).toThrow(TokenInvalidException);

      try {
        guard.handleRequest(null, null, signatureErrorInfo, context);
      } catch (error) {
        expect(error).toBeInstanceOf(TokenInvalidException);
        if (error instanceof TokenInvalidException) {
          expect(error.details?.context).toContain(
            'signature verification failed',
          );
        }
      }
    });

    it('should handle not-before errors', () => {
      const context = createMockContext('Bearer future-token');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      const notBeforeInfo = {
        name: 'NotBeforeError',
        message: 'jwt not active',
      };

      expect(() => {
        guard.handleRequest(null, null, notBeforeInfo, context);
      }).toThrow(TokenInvalidException);

      try {
        guard.handleRequest(null, null, notBeforeInfo, context);
      } catch (error) {
        expect(error).toBeInstanceOf(TokenInvalidException);
        if (error instanceof TokenInvalidException) {
          expect(error.details?.context).toContain('not yet valid');
        }
      }
    });
  });

  describe('Public Route Handling', () => {
    it('should allow public routes without authentication', () => {
      const context = createMockContext(); // No auth header
      mockReflector.getAllAndOverride.mockReturnValue(true); // Public route

      // canActivate should return true for public routes
      const result = guard.canActivate(context);
      expect(result).toBe(true);
    });

    it('should allow public routes even with invalid tokens', () => {
      const context = createMockContext('Invalid Token Format');
      mockReflector.getAllAndOverride.mockReturnValue(true); // Public route

      const result = guard.canActivate(context);
      expect(result).toBe(true);
    });
  });

  describe('Edge Cases and Security', () => {
    it('should handle empty Bearer tokens', () => {
      const context = createMockContext('Bearer ');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      // This should be handled by JWT validation, not format validation
      const mockUser = null; // No user returned from JWT validation

      expect(() => {
        guard.handleRequest(null, mockUser, null, context);
      }).toThrow(UnauthorizedException);
    });

    it('should handle Bearer tokens with only spaces', () => {
      const context = createMockContext('Bearer    ');
      mockReflector.getAllAndOverride.mockReturnValue(false);

      const mockUser = null;

      expect(() => {
        guard.handleRequest(null, mockUser, null, context);
      }).toThrow(UnauthorizedException);
    });

    it('should provide detailed error context for debugging', () => {
      const testScenarios = [
        {
          info: { name: 'JsonWebTokenError', message: 'malformed token' },
          expectedContext: 'malformed',
        },
        {
          info: { name: 'JsonWebTokenError', message: 'invalid signature' },
          expectedContext: 'signature verification failed',
        },
        {
          info: { name: 'JsonWebTokenError', message: 'some other error' },
          expectedContext: 'Token validation failed: some other error',
        },
      ];

      for (const scenario of testScenarios) {
        const context = createMockContext('Bearer test-token');
        mockReflector.getAllAndOverride.mockReturnValue(false);

        try {
          guard.handleRequest(null, null, scenario.info, context);
        } catch (error) {
          expect(error).toBeInstanceOf(TokenInvalidException);
          if (error instanceof TokenInvalidException) {
            expect(error.details?.context).toContain(scenario.expectedContext);
          }
        }
      }
    });

    it('should handle missing context gracefully', () => {
      // This tests the edge case where context is not provided
      expect(() => {
        guard.handleRequest(null, null, null);
      }).toThrow(UnauthorizedException);
    });
  });

  describe('Error Message Consistency', () => {
    it('should provide consistent error structure', () => {
      const context = createMockContext();
      mockReflector.getAllAndOverride.mockReturnValue(false);

      try {
        guard.handleRequest(null, null, null, context);
      } catch (error) {
        expect(error).toBeInstanceOf(UnauthorizedException);
        if (error instanceof UnauthorizedException) {
          const response = error.getResponse();
          if (typeof response === 'object' && response !== null) {
            expect(response).toHaveProperty('error');
            expect(response).toHaveProperty('message');
            expect(response).toHaveProperty('details');
            expect((response as any).details).toHaveProperty('canRefresh');
            expect((response as any).details).toHaveProperty('context');
          }
        }
      }
    });

    it('should indicate whether token can be refreshed', () => {
      const testCases = [
        { info: { name: 'TokenExpiredError' }, canRefresh: true },
        { info: { name: 'JsonWebTokenError' }, canRefresh: false },
        { info: { name: 'NotBeforeError' }, canRefresh: false },
      ];

      for (const testCase of testCases) {
        const context = createMockContext('Bearer test-token');
        mockReflector.getAllAndOverride.mockReturnValue(false);

        try {
          guard.handleRequest(null, null, testCase.info, context);
        } catch (error) {
          if (
            error instanceof TokenExpiredException ||
            error instanceof TokenInvalidException
          ) {
            expect(error.details?.canRefresh).toBe(testCase.canRefresh);
          }
        }
      }
    });
  });
});
