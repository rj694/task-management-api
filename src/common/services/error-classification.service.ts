import { Injectable, Logger } from '@nestjs/common';
import { HttpException, HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import {
  ErrorCategory,
  ErrorCode,
  ErrorSeverity,
  ErrorClassification,
  ErrorContext,
  ErrorSource,
  RecoveryAction,
} from '../interfaces/enhanced-error.interface';
import { v4 as uuidv4 } from 'uuid';

/**
 * Interface for Prisma client errors
 */
interface PrismaError extends Error {
  code?: string;
  meta?: Record<string, unknown>;
  clientVersion?: string;
}

/**
 * Interface for validation errors from class-validator
 */
interface ValidationError extends Error {
  name: 'ValidationError';
  details?: unknown;
}

/**
 * Interface for JWT authentication errors
 */
interface JWTError extends Error {
  name: 'JsonWebTokenError' | 'TokenExpiredError' | 'NotBeforeError';
}

/**
 * Interface for rate limiting errors
 */
interface RateLimitError extends Error {
  name: 'RateLimitError';
  limit?: number;
  remaining?: number;
  resetTime?: Date;
}

/**
 * Error Classification Service
 *
 * Provides intelligent error classification, categorisation, and context enrichment
 * for consistent error handling across the application. Automatically determines
 * error severity, category, and appropriate recovery actions.
 */
@Injectable()
export class ErrorClassificationService {
  private readonly logger = new Logger(ErrorClassificationService.name);

  /**
   * Classifies an error and returns comprehensive classification information
   */
  classify(error: unknown, _request?: Request): ErrorClassification {
    // HTTP exceptions have explicit status codes
    if (error instanceof HttpException) {
      return this.classifyHttpException(error);
    }

    // Prisma database errors
    if (this.isPrismaError(error)) {
      return this.classifyPrismaError(error);
    }

    // JWT authentication errors
    if (this.isJWTError(error)) {
      return this.classifyJWTError(error);
    }

    // Validation errors
    if (this.isValidationError(error)) {
      return this.classifyValidationError(error);
    }

    // Rate limiting errors
    if (this.isRateLimitError(error)) {
      return this.classifyRateLimitError(error);
    }

    // System errors (fallback)
    return this.classifySystemError(error);
  }

  /**
   * Creates enriched error context for debugging and monitoring
   */
  createErrorContext(
    request: Request,
    error: unknown,
    timing?: { startTime: number; errorTime: number },
  ): ErrorContext {
    const now = Date.now();
    const correlationId = this.getCorrelationId(request);

    return {
      correlationId,
      userId: this.extractUserId(request),
      path: request.url,
      method: request.method,
      clientIp: request.ip || request.socket?.remoteAddress,
      userAgent: request.headers['user-agent'],
      metadata: this.extractMetadata(request, error),
      timing: timing
        ? {
            requestStartTime: timing.startTime,
            errorTime: timing.errorTime,
            duration: timing.errorTime - timing.startTime,
          }
        : {
            requestStartTime: now,
            errorTime: now,
            duration: 0,
          },
    };
  }

  /**
   * Creates error source information for debugging
   */
  createErrorSource(error: unknown): ErrorSource {
    if (!(error instanceof Error)) {
      return {};
    }

    const source: ErrorSource = {};

    // Extract module from stack trace
    if (error.stack) {
      const stackLines = error.stack.split('\n');
      const firstAppLine = stackLines.find(
        line => line.includes('/src/') && !line.includes('node_modules'),
      );

      if (firstAppLine) {
        const match = firstAppLine.match(/at\s+(.+?)\s+\((.+?):(\d+):\d+\)/);
        if (match && match[3]) {
          source.function = match[1];
          source.file = match[2];
          source.line = parseInt(match[3], 10);
        }
      }

      // Extract module from file path
      if (source.file) {
        const moduleMatch = source.file.match(/\/src\/modules\/([^/]+)/);
        if (moduleMatch) {
          source.module = moduleMatch[1];
        } else if (source.file.includes('/src/common/')) {
          source.module = 'common';
        } else if (source.file.includes('/src/config/')) {
          source.module = 'config';
        }
      }

      // Only include stack trace in development
      if (process.env.NODE_ENV === 'development') {
        source.stack = stackLines.slice(0, 10);
      }
    }

    return source;
  }

  /**
   * Generates recovery actions for clients based on error type
   */
  generateRecoveryActions(
    classification: ErrorClassification,
  ): RecoveryAction[] {
    const actions: RecoveryAction[] = [];

    switch (classification.category) {
      case ErrorCategory.AUTHENTICATION:
        if (classification.code === ErrorCode.TOKEN_EXPIRED) {
          actions.push({
            type: 'refresh',
            description: 'Please refresh your authentication token',
          });
        } else {
          actions.push({
            type: 'redirect',
            description: 'Please log in again',
            url: '/auth/login',
          });
        }
        break;

      case ErrorCategory.AUTHORIZATION:
        actions.push({
          type: 'contact_support',
          description: 'Contact your administrator for access permissions',
        });
        break;

      case ErrorCategory.VALIDATION:
        actions.push({
          type: 'manual',
          description: 'Please correct the validation errors and try again',
        });
        break;

      case ErrorCategory.RATE_LIMIT:
        actions.push({
          type: 'retry',
          description: 'Too many requests. Please wait and try again',
          retryAfter: 60000, // 1 minute
        });
        break;

      case ErrorCategory.EXTERNAL_SERVICE:
      case ErrorCategory.DATABASE:
        if (
          classification.severity === ErrorSeverity.HIGH ||
          classification.severity === ErrorSeverity.CRITICAL
        ) {
          actions.push({
            type: 'contact_support',
            description:
              'Service temporarily unavailable. Please contact support',
          });
        } else {
          actions.push({
            type: 'retry',
            description: 'Service temporarily unavailable. Please try again',
            retryAfter: 5000, // 5 seconds
          });
        }
        break;

      case ErrorCategory.SYSTEM:
        actions.push({
          type: 'contact_support',
          description: 'An unexpected error occurred. Please contact support',
        });
        break;

      case ErrorCategory.NOT_FOUND:
        actions.push({
          type: 'manual',
          description:
            'The requested resource was not found. Please check the URL',
        });
        break;

      default:
        actions.push({
          type: 'retry',
          description: 'Please try again',
          retryAfter: 1000, // 1 second
        });
    }

    return actions;
  }

  /**
   * Classifies HTTP exceptions
   */
  private classifyHttpException(error: HttpException): ErrorClassification {
    const status = error.getStatus() as HttpStatus;

    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return {
          code: ErrorCode.VALIDATION_FAILED,
          category: ErrorCategory.VALIDATION,
          severity: ErrorSeverity.LOW,
          confidence: 0.9,
          reason: 'HTTP 400 Bad Request indicates validation error',
        };

      case HttpStatus.UNAUTHORIZED:
        return {
          code: ErrorCode.AUTHENTICATION_REQUIRED,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'HTTP 401 Unauthorized indicates authentication failure',
        };

      case HttpStatus.FORBIDDEN:
        return {
          code: ErrorCode.ACCESS_DENIED,
          category: ErrorCategory.AUTHORIZATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'HTTP 403 Forbidden indicates authorization failure',
        };

      case HttpStatus.NOT_FOUND:
        return {
          code: ErrorCode.NOT_FOUND,
          category: ErrorCategory.NOT_FOUND,
          severity: ErrorSeverity.LOW,
          confidence: 0.98,
          reason: 'HTTP 404 Not Found indicates resource not found',
        };

      case HttpStatus.CONFLICT:
        return {
          code: ErrorCode.CONFLICT,
          category: ErrorCategory.BUSINESS_LOGIC,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.8,
          reason: 'HTTP 409 Conflict indicates business logic conflict',
        };

      case HttpStatus.TOO_MANY_REQUESTS:
        return {
          code: ErrorCode.RATE_LIMIT_EXCEEDED,
          category: ErrorCategory.RATE_LIMIT,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'HTTP 429 Too Many Requests indicates rate limiting',
        };

      case HttpStatus.INTERNAL_SERVER_ERROR:
        return {
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity: ErrorSeverity.HIGH,
          confidence: 0.7,
          reason: 'HTTP 500 Internal Server Error indicates system failure',
        };

      case HttpStatus.BAD_GATEWAY:
      case HttpStatus.SERVICE_UNAVAILABLE:
      case HttpStatus.GATEWAY_TIMEOUT:
        return {
          code: ErrorCode.SERVICE_UNAVAILABLE,
          category: ErrorCategory.EXTERNAL_SERVICE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.9,
          reason: `HTTP ${status} indicates external service failure`,
        };

      default:
        return {
          code: ErrorCode.INTERNAL_SERVER_ERROR,
          category: ErrorCategory.SYSTEM,
          severity:
            status >= HttpStatus.INTERNAL_SERVER_ERROR
              ? ErrorSeverity.HIGH
              : ErrorSeverity.MEDIUM,
          confidence: 0.5,
          reason: `Unhandled HTTP status code: ${status}`,
        };
    }
  }

  /**
   * Classifies Prisma database errors
   */
  private classifyPrismaError(error: PrismaError): ErrorClassification {
    const { code } = error;

    switch (code) {
      case 'P2002': // Unique constraint violation
        return {
          code: ErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'Prisma P2002 indicates unique constraint violation',
        };

      case 'P2025': // Record not found
        return {
          code: ErrorCode.RECORD_NOT_FOUND,
          category: ErrorCategory.NOT_FOUND,
          severity: ErrorSeverity.LOW,
          confidence: 0.95,
          reason: 'Prisma P2025 indicates record not found',
        };

      case 'P2003': // Foreign key constraint violation
        return {
          code: ErrorCode.FOREIGN_KEY_VIOLATION,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.95,
          reason: 'Prisma P2003 indicates foreign key constraint violation',
        };

      case 'P1008': // Database timeout
        return {
          code: ErrorCode.DATABASE_TIMEOUT,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.9,
          reason: 'Prisma P1008 indicates database timeout',
        };

      case 'P1001': // Database connection error
        return {
          code: ErrorCode.DATABASE_CONNECTION_FAILED,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.CRITICAL,
          confidence: 0.95,
          reason: 'Prisma P1001 indicates database connection failure',
        };

      default:
        return {
          code: ErrorCode.DATABASE_CONNECTION_FAILED,
          category: ErrorCategory.DATABASE,
          severity: ErrorSeverity.HIGH,
          confidence: 0.7,
          reason: `Unhandled Prisma error code: ${code}`,
        };
    }
  }

  /**
   * Classifies JWT authentication errors
   */
  private classifyJWTError(error: JWTError): ErrorClassification {
    switch (error.name) {
      case 'TokenExpiredError':
        return {
          code: ErrorCode.TOKEN_EXPIRED,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.98,
          reason: 'JWT token has expired',
        };

      case 'JsonWebTokenError':
        return {
          code: ErrorCode.TOKEN_INVALID,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.HIGH,
          confidence: 0.95,
          reason: 'JWT token is invalid or malformed',
        };

      case 'NotBeforeError':
        return {
          code: ErrorCode.TOKEN_INVALID,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.9,
          reason: 'JWT token is not active yet',
        };

      default:
        return {
          code: ErrorCode.AUTHENTICATION_REQUIRED,
          category: ErrorCategory.AUTHENTICATION,
          severity: ErrorSeverity.MEDIUM,
          confidence: 0.7,
          reason: 'JWT authentication error',
        };
    }
  }

  /**
   * Classifies validation errors
   */
  private classifyValidationError(
    _error: ValidationError,
  ): ErrorClassification {
    return {
      code: ErrorCode.VALIDATION_FAILED,
      category: ErrorCategory.VALIDATION,
      severity: ErrorSeverity.LOW,
      confidence: 0.95,
      reason: 'Input validation failed',
    };
  }

  /**
   * Classifies rate limiting errors
   */
  private classifyRateLimitError(_error: RateLimitError): ErrorClassification {
    return {
      code: ErrorCode.RATE_LIMIT_EXCEEDED,
      category: ErrorCategory.RATE_LIMIT,
      severity: ErrorSeverity.MEDIUM,
      confidence: 0.98,
      reason: 'Rate limit exceeded',
    };
  }

  /**
   * Classifies generic system errors
   */
  private classifySystemError(_error: unknown): ErrorClassification {
    return {
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      category: ErrorCategory.SYSTEM,
      severity: ErrorSeverity.HIGH,
      confidence: 0.5,
      reason: 'Unhandled system error',
    };
  }

  /**
   * Type guard for Prisma errors
   */
  private isPrismaError(error: unknown): error is PrismaError {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof (error as { code?: string }).code === 'string' &&
      ((error as { code?: string }).code?.startsWith('P') ||
        'clientVersion' in error)
    );
  }

  /**
   * Type guard for JWT errors
   */
  private isJWTError(error: unknown): error is JWTError {
    return (
      error instanceof Error &&
      ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(
        error.name,
      )
    );
  }

  /**
   * Type guard for validation errors
   */
  private isValidationError(error: unknown): error is ValidationError {
    return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name: string }).name === 'ValidationError'
    );
  }

  /**
   * Type guard for rate limit errors
   */
  private isRateLimitError(error: unknown): error is RateLimitError {
    return error instanceof Error && error.name === 'RateLimitError';
  }

  /**
   * Extracts correlation ID from request
   */
  private getCorrelationId(request: Request): string {
    const existingId = request.headers['x-correlation-id'] as string;
    if (existingId) {
      return existingId;
    }

    // Generate new correlation ID if none exists
    const correlationId = uuidv4();
    request.headers['x-correlation-id'] = correlationId;
    return correlationId;
  }

  /**
   * Extracts user ID from authenticated request
   */
  private extractUserId(request: Request): string | undefined {
    // Check for authenticated user in request context
    const { user } = request as { user?: { id?: string; userId?: string } };
    return user?.id || user?.userId;
  }

  /**
   * Extracts additional metadata from request and error
   */
  private extractMetadata(
    request: Request,
    error: unknown,
  ): Record<string, unknown> {
    const metadata: Record<string, unknown> = {};

    // Add request size information
    const contentLength = request.headers['content-length'];
    if (contentLength) {
      metadata.requestSize = parseInt(contentLength, 10);
    }

    // Add error-specific metadata
    if (this.isPrismaError(error) && error.meta) {
      metadata.prismaErrorMeta = error.meta;
    }

    // Add query parameters count
    if (request.query && Object.keys(request.query).length > 0) {
      metadata.queryParamsCount = Object.keys(request.query).length;
    }

    // Add authentication method if available
    const authHeader = request.headers.authorization;
    if (authHeader) {
      metadata.authMethod = authHeader.split(' ')[0]; // Bearer, Basic, etc.
    }

    return metadata;
  }
}
