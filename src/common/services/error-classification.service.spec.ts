import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { Socket } from 'net';
import { ErrorClassificationService } from './error-classification.service';
import {
  ErrorCategory,
  ErrorCode,
  ErrorSeverity,
} from '../interfaces/enhanced-error.interface';

describe('ErrorClassificationService', () => {
  let service: ErrorClassificationService;

  const mockRequest: Partial<Request> = {
    url: '/api/test',
    method: 'POST',
    ip: '127.0.0.1',
    headers: {
      'user-agent': 'test-agent',
      'content-length': '100',
      authorization: 'Bearer test-token',
    },
    query: { param1: 'value1' },
    socket: {
      remoteAddress: '127.0.0.1',
    } as Socket,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ErrorClassificationService],
    }).compile();

    service = module.get<ErrorClassificationService>(
      ErrorClassificationService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('classify', () => {
    describe('HTTP Exception Classification', () => {
      it('should classify bad request as validation error', () => {
        const error = new HttpException('Bad request', HttpStatus.BAD_REQUEST);
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.VALIDATION_FAILED,
          category: ErrorCategory.VALIDATION,
          severity: ErrorSeverity.LOW,
          confidence: 0.9,
          reason: 'HTTP 400 Bad Request indicates validation error',
        });
      });

      it('should classify unauthorized as authentication error', () => {
        const error = new HttpException(
          'Unauthorized',
          HttpStatus.UNAUTHORIZED,
        );
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.AUTHENTICATION_REQUIRED,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'HTTP 401 Unauthorized indicates authentication failure',
        });
      });

      it('should classify forbidden as authorization error', () => {
        const error = new HttpException('Forbidden', HttpStatus.FORBIDDEN);
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.ACCESS_DENIED,
          category: ErrorCategory.AUTHORIZATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'HTTP 403 Forbidden indicates authorization failure',
        });
      });

      it('should classify not found error', () => {
        const error = new HttpException('Not found', HttpStatus.NOT_FOUND);
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.NOT_FOUND,
          category: ErrorCategory.NOT_FOUND,
          severity: ErrorSeverity.LOW,
          confidence: 0.98,
          reason: 'HTTP 404 Not Found indicates resource not found',
        });
      });

      it('should classify conflict as business logic error', () => {
        const error = new HttpException('Conflict', HttpStatus.CONFLICT);
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.CONFLICT,
          category: ErrorCategory.BUSINESS_LOGIC,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.8,
          reason: 'HTTP 409 Conflict indicates business logic conflict',
        });
      });

      it('should classify rate limiting error', () => {
        const error = new HttpException(
          'Too many requests',
          HttpStatus.TOO_MANY_REQUESTS,
        );
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.RATE_LIMIT_EXCEEDED,
          category: ErrorCategory.RATE_LIMIT,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'HTTP 429 Too Many Requests indicates rate limiting',
        });
      });

      it('should classify internal server error as system error', () => {
        const error = new HttpException(
          'Internal server error',
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.HIGH,
          confidence: 0.7,
          reason: 'HTTP 500 Internal Server Error indicates system failure',
        });
      });

      it('should classify service unavailable as external service error', () => {
        const error = new HttpException(
          'Service unavailable',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.SERVICE_UNAVAILABLE,
          category: ErrorCategory.EXTERNAL_SERVICE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.9,
          reason: 'HTTP 503 indicates external service failure',
        });
      });

      it('should handle unknown HTTP status codes', () => {
        const error = new HttpException('Custom error', 418); // I'm a teapot
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.5,
          reason: 'Unhandled HTTP status code: 418',
        });
      });
    });

    describe('Prisma Error Classification', () => {
      it('should classify unique constraint violation', () => {
        const error = {
          name: 'PrismaClientKnownRequestError',
          code: 'P2002',
          message: 'Unique constraint failed',
          meta: { target: ['email'] },
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'Prisma P2002 indicates unique constraint violation',
        });
      });

      it('should classify record not found', () => {
        const error = {
          name: 'PrismaClientKnownRequestError',
          code: 'P2025',
          message: 'Record not found',
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.RECORD_NOT_FOUND,
          category: ErrorCategory.NOT_FOUND,
          severity: ErrorSeverity.LOW,
          confidence: 0.95,
          reason: 'Prisma P2025 indicates record not found',
        });
      });

      it('should classify foreign key constraint violation', () => {
        const error = {
          name: 'PrismaClientKnownRequestError',
          code: 'P2003',
          message: 'Foreign key constraint failed',
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.FOREIGN_KEY_VIOLATION,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'Prisma P2003 indicates foreign key constraint violation',
        });
      });

      it('should classify database timeout', () => {
        const error = {
          name: 'PrismaClientKnownRequestError',
          code: 'P1008',
          message: 'Operations timed out',
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.DATABASE_TIMEOUT,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.9,
          reason: 'Prisma P1008 indicates database timeout',
        });
      });

      it('should classify database connection failure', () => {
        const error = {
          name: 'PrismaClientInitializationError',
          code: 'P1001',
          message: 'Cannot reach database server',
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.DATABASE_CONNECTION_FAILED,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.CRITICAL,
          confidence: 0.95,
          reason: 'Prisma P1001 indicates database connection failure',
        });
      });

      it('should handle unknown Prisma error codes', () => {
        const error = {
          name: 'PrismaClientKnownRequestError',
          code: 'P9999',
          message: 'Unknown Prisma error',
          clientVersion: '4.0.0',
        };
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.DATABASE_CONNECTION_FAILED,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.7,
          reason: 'Unhandled Prisma error code: P9999',
        });
      });
    });

    describe('JWT Error Classification', () => {
      it('should classify token expired error', () => {
        const error = new Error('jwt expired');
        error.name = 'TokenExpiredError';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.TOKEN_EXPIRED,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'JWT token has expired',
        });
      });

      it('should classify invalid JWT error', () => {
        const error = new Error('invalid token');
        error.name = 'JsonWebTokenError';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.TOKEN_INVALID,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.HIGH,
          confidence: 0.95,
          reason: 'JWT token is invalid or malformed',
        });
      });

      it('should classify not before JWT error', () => {
        const error = new Error('jwt not active');
        error.name = 'NotBeforeError';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.TOKEN_INVALID,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.9,
          reason: 'JWT token is not active yet',
        });
      });
    });

    describe('Validation Error Classification', () => {
      it('should classify validation error', () => {
        const error = new Error('Validation failed');
        error.name = 'ValidationError';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.VALIDATION_FAILED,
          category: ErrorCategory.VALIDATION,
          severity: ErrorSeverity.LOW,
          confidence: 0.95,
          reason: 'Input validation failed',
        });
      });
    });

    describe('Rate Limit Error Classification', () => {
      it('should classify rate limit error', () => {
        const error = new Error('Rate limit exceeded');
        error.name = 'RateLimitError';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.RATE_LIMIT_EXCEEDED,
          category: ErrorCategory.RATE_LIMIT,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'Rate limit exceeded',
        });
      });
    });

    describe('System Error Classification', () => {
      it('should classify generic errors as system errors', () => {
        const error = new Error('Something went wrong');
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.HIGH,
          confidence: 0.5,
          reason: 'Unhandled system error',
        });
      });

      it('should handle non-Error objects', () => {
        const error = 'string error';
        const classification = service.classify(error);

        expect(classification).toEqual({
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.HIGH,
          confidence: 0.5,
          reason: 'Unhandled system error',
        });
      });

      it('should handle null errors', () => {
        const classification = service.classify(null);

        expect(classification).toEqual({
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.HIGH,
          confidence: 0.5,
          reason: 'Unhandled system error',
        });
      });
    });
  });

  describe('createErrorContext', () => {
    it('should create comprehensive error context', () => {
      const error = new Error('Test error');
      const timing = { startTime: 1000, errorTime: 2000 };

      const context = service.createErrorContext(
        mockRequest as Request,
        error,
        timing,
      );

      expect(context).toMatchObject({
        path: '/api/test',
        method: 'POST',
        clientIp: '127.0.0.1',
        userAgent: 'test-agent',
        timing: {
          requestStartTime: 1000,
          errorTime: 2000,
          duration: 1000,
        },
        metadata: {
          requestSize: 100,
          queryParamsCount: 1,
          authMethod: 'Bearer',
        },
      });

      expect(context.correlationId).toBeDefined();
      expect(typeof context.correlationId).toBe('string');
    });

    it('should use existing correlation ID', () => {
      const requestWithCorrelationId = {
        ...mockRequest,
        headers: {
          ...mockRequest.headers,
          'x-correlation-id': 'existing-id',
        },
      };

      const context = service.createErrorContext(
        requestWithCorrelationId as Request,
        new Error('Test'),
      );

      expect(context.correlationId).toBe('existing-id');
    });

    it('should handle missing timing information', () => {
      const context = service.createErrorContext(
        mockRequest as Request,
        new Error('Test'),
      );

      expect(context.timing?.duration).toBe(0);
      expect(context.timing?.requestStartTime).toBe(context.timing?.errorTime);
    });

    it('should extract user ID from authenticated request', () => {
      const requestWithUser = {
        ...mockRequest,
        user: { id: 'user-123' },
      } as Request & { user: { id: string } };

      const context = service.createErrorContext(
        requestWithUser,
        new Error('Test'),
      );

      expect(context.userId).toBe('user-123');
    });

    it('should handle requests without IP address', () => {
      const requestWithoutIp = {
        ...mockRequest,
        ip: undefined,
        socket: {},
      };

      const context = service.createErrorContext(
        requestWithoutIp as Request,
        new Error('Test'),
      );

      expect(context.clientIp).toBeUndefined();
    });
  });

  describe('createErrorSource', () => {
    it('should create error source from stack trace', () => {
      const error = new Error('Test error');
      error.stack = `Error: Test error
    at TestService.method (/src/modules/test/services/test.service.ts:42:15)
    at TestController.create (/src/modules/test/controllers/test.controller.ts:18:25)
    at node_modules/some-library/index.js:100:20`;

      const source = service.createErrorSource(error);

      expect(source.module).toBe('test');
      expect(source.function).toBe('TestService.method');
      expect(source.file).toContain(
        '/src/modules/test/services/test.service.ts',
      );
      expect(source.line).toBe(42);
    });

    it('should handle common module detection', () => {
      const error = new Error('Test error');
      error.stack = `Error: Test error
    at CommonService.method (/src/common/services/common.service.ts:10:5)`;

      const source = service.createErrorSource(error);

      expect(source.module).toBe('common');
    });

    it('should handle config module detection', () => {
      const error = new Error('Test error');
      error.stack = `Error: Test error
    at ConfigService.get (/src/config/configuration.ts:5:10)`;

      const source = service.createErrorSource(error);

      expect(source.module).toBe('config');
    });

    it('should handle errors without stack traces', () => {
      const error = new Error('Test error');
      error.stack = undefined;

      const source = service.createErrorSource(error);

      expect(source).toEqual({});
    });

    it('should handle non-Error objects', () => {
      const source = service.createErrorSource('string error');

      expect(source).toEqual({});
    });

    it('should include stack trace in development', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const error = new Error('Test error');
      error.stack = 'Error: Test error\n    at test:1:1';

      const source = service.createErrorSource(error);

      expect(source.stack).toBeDefined();
      expect(Array.isArray(source.stack)).toBe(true);

      process.env.NODE_ENV = originalEnv;
    });

    it('should not include stack trace in production', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const error = new Error('Test error');
      error.stack = 'Error: Test error\n    at test:1:1';

      const source = service.createErrorSource(error);

      expect(source.stack).toBeUndefined();

      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('generateRecoveryActions', () => {
    it('should generate authentication recovery actions for expired token', () => {
      const classification = {
        code: ErrorCode.TOKEN_EXPIRED,
        category: ErrorCategory.AUTHENTICATION,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.98,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'refresh',
        description: 'Please refresh your authentication token',
      });
    });

    it('should generate authentication recovery actions for invalid credentials', () => {
      const classification = {
        code: ErrorCode.INVALID_CREDENTIALS,
        category: ErrorCategory.AUTHENTICATION,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.95,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'redirect',
        description: 'Please log in again',
        url: '/auth/login',
      });
    });

    it('should generate authorization recovery actions', () => {
      const classification = {
        code: ErrorCode.ACCESS_DENIED,
        category: ErrorCategory.AUTHORIZATION,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.95,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'contact_support',
        description: 'Contact your administrator for access permissions',
      });
    });

    it('should generate validation recovery actions', () => {
      const classification = {
        code: ErrorCode.VALIDATION_FAILED,
        category: ErrorCategory.VALIDATION,
        severity: ErrorSeverity.LOW,
        confidence: 0.95,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'manual',
        description: 'Please correct the validation errors and try again',
      });
    });

    it('should generate rate limit recovery actions', () => {
      const classification = {
        code: ErrorCode.RATE_LIMIT_EXCEEDED,
        category: ErrorCategory.RATE_LIMIT,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.98,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'retry',
        description: 'Too many requests. Please wait and try again',
        retryAfter: 60000,
      });
    });

    it('should generate database service recovery actions for high severity', () => {
      const classification = {
        code: ErrorCode.DATABASE_CONNECTION_FAILED,
        category: ErrorCategory.DATABASE,
        severity: ErrorSeverity.HIGH,
        confidence: 0.95,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'contact_support',
        description: 'Service temporarily unavailable. Please contact support',
      });
    });

    it('should generate database service recovery actions for low severity', () => {
      const classification = {
        code: ErrorCode.DATABASE_TIMEOUT,
        category: ErrorCategory.DATABASE,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.9,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'retry',
        description: 'Service temporarily unavailable. Please try again',
        retryAfter: 5000,
      });
    });

    it('should generate system error recovery actions', () => {
      const classification = {
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        category: ErrorCategory.SYSTEM,
        severity: ErrorSeverity.HIGH,
        confidence: 0.7,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'contact_support',
        description: 'An unexpected error occurred. Please contact support',
      });
    });

    it('should generate not found recovery actions', () => {
      const classification = {
        code: ErrorCode.NOT_FOUND,
        category: ErrorCategory.NOT_FOUND,
        severity: ErrorSeverity.LOW,
        confidence: 0.98,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'manual',
        description:
          'The requested resource was not found. Please check the URL',
      });
    });

    it('should generate default recovery actions for unknown categories', () => {
      const classification = {
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        category: 'unknown' as ErrorCategory,
        severity: ErrorSeverity.MEDIUM,
        confidence: 0.5,
      };

      const actions = service.generateRecoveryActions(classification);

      expect(actions).toHaveLength(1);
      expect(actions[0]).toEqual({
        type: 'retry',
        description: 'Please try again',
        retryAfter: 1000,
      });
    });
  });
});
