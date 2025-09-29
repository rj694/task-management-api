import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  Inject,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import type { ErrorResponse } from './http-exception.filter';
import { SentryService } from '../services/sentry.service';
import {
  isValidationPipeError,
  extractValidationErrors,
} from '../types/validation-error.types';
import type { Configuration } from '@config';

/**
 * Interface for Prisma client errors
 */
interface PrismaError extends Error {
  code?: string;
  meta?: Record<string, unknown>;
  clientVersion?: string;
}

/**
 * Interface for database errors with severity
 */
interface DatabaseError extends Error {
  code?: string;
  severity?: string;
}

/**
 * Interface for validation errors
 */
interface ValidationError extends Error {
  name: 'ValidationError';
  details?: unknown;
}

/**
 * Type guard to check if error has Prisma-specific properties
 */
function isPrismaError(error: unknown): error is PrismaError {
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
 * Type guard to check if error has database-specific properties
 */
function isDatabaseError(error: unknown): error is DatabaseError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'severity' in error
  );
}

/**
 * Type guard to check if error is a validation error
 */
function isValidationError(error: unknown): error is ValidationError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: string }).name === 'ValidationError'
  );
}

/**
 * All Exceptions Filter
 *
 * Catches all unhandled exceptions that are not HTTP exceptions.
 * Ensures no errors are exposed to clients in production and provides
 * consistent error response format across the entire application.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);
  private readonly isDevelopment: boolean;

  constructor(
    @Optional()
    @Inject(ConfigService)
    private readonly configService?: ConfigService<Configuration>,
    @Optional()
    @Inject(SentryService)
    private readonly sentryService?: SentryService,
  ) {
    // Check environment - defaults to false (production behaviour) if ConfigService is not available
    this.isDevelopment =
      this.configService?.get('app.environment', { infer: true }) ===
      'development';
  }

  /**
   * Handles all unhandled exceptions and formats them into consistent error responses
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // If it's an HTTP exception, handle structured validation errors
    if (exception instanceof HttpException) {
      this.handleHttpException(exception, request, response);
      return;
    }

    // Handle database connection errors
    if (this.isDatabaseError(exception)) {
      this.handleDatabaseError(exception, request, response);
      return;
    }

    // Handle validation errors from class-validator
    if (this.isValidationError(exception)) {
      this.handleValidationError(exception, request, response);
      return;
    }

    // Handle generic errors
    this.handleGenericError(exception, request, response);
  }

  /**
   * Checks if the exception is a database-related error
   */
  private isDatabaseError(
    exception: unknown,
  ): exception is PrismaError | DatabaseError {
    // Check for Prisma errors first
    if (isPrismaError(exception)) {
      return true;
    }

    // Check for PostgreSQL errors
    if (isDatabaseError(exception)) {
      return true;
    }

    // Check for connection errors by message
    if (exception instanceof Error) {
      const message = exception.message.toLowerCase();
      return (
        message.includes('connection') ||
        message.includes('database') ||
        message.includes('timeout') ||
        message.includes('constraint')
      );
    }

    return false;
  }

  /**
   * Checks if the exception is a validation error
   */
  private isValidationError(exception: unknown): exception is ValidationError {
    return isValidationError(exception);
  }

  /**
   * Handles database-related errors with appropriate status codes
   */
  private handleDatabaseError(
    exception: PrismaError | DatabaseError | Error,
    request: Request,
    response: Response,
  ): void {
    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Database error occurred';
    let code: string | undefined;
    let meta: Record<string, unknown> | undefined;

    // Handle Prisma errors
    if (isPrismaError(exception)) {
      const { code: exceptionCode, meta: exceptionMeta } = exception;
      code = exceptionCode;
      meta = exceptionMeta;

      if (exceptionCode) {
        switch (exceptionCode) {
          case 'P2002': // Unique constraint violation
            statusCode = HttpStatus.CONFLICT;
            message = 'Resource already exists';
            break;
          case 'P2025': // Record not found
            statusCode = HttpStatus.NOT_FOUND;
            message = 'Resource not found';
            break;
          case 'P2003': // Foreign key constraint violation
            statusCode = HttpStatus.BAD_REQUEST;
            message = 'Invalid reference to related resource';
            break;
          case 'P2014': // Invalid ID
            statusCode = HttpStatus.BAD_REQUEST;
            message = 'Invalid identifier provided';
            break;
          default:
            message = 'Database operation failed';
        }
      }
    } else if (isDatabaseError(exception)) {
      const { code: exceptionCode } = exception;
      code = exceptionCode;
    }

    const errorResponse: ErrorResponse = {
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
      error: 'Database Error',
      requestId: request.headers['x-request-id'] as string,
    };

    // Add details in development
    if (this.isDevelopment) {
      errorResponse.details = {
        code,
        meta,
        originalMessage: exception.message,
      };
    }

    this.logError(exception, request, errorResponse);
    response.status(statusCode).json(errorResponse);
  }

  /**
   * Handles validation errors with detailed field information
   */
  private handleValidationError(
    exception: ValidationError,
    request: Request,
    response: Response,
  ): void {
    const statusCode = HttpStatus.BAD_REQUEST;

    const errorResponse: ErrorResponse = {
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message: 'Validation failed',
      error: 'Validation Error',
      requestId: request.headers['x-request-id'] as string,
    };

    // Add validation details in development
    if (this.isDevelopment) {
      errorResponse.details = exception.details || exception.message;
    }

    this.logError(exception, request, errorResponse);
    response.status(statusCode).json(errorResponse);
  }

  /**
   * Handles generic unhandled errors
   */
  private handleGenericError(
    exception: unknown,
    request: Request,
    response: Response,
  ): void {
    const statusCode = HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse: ErrorResponse = {
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message: 'Internal server error',
      error: 'Internal Server Error',
      requestId: request.headers['x-request-id'] as string,
    };

    // Add error details in development
    if (this.isDevelopment) {
      errorResponse.details = {
        name: exception instanceof Error ? exception.name : 'Unknown',
        message:
          exception instanceof Error ? exception.message : 'Unknown error',
        stack:
          exception instanceof Error
            ? exception.stack?.split('\n').slice(0, 10)
            : undefined,
      };
    }

    this.logError(exception, request, errorResponse);
    response.status(statusCode).json(errorResponse);
  }

  /**
   * Handles HttpException with structured validation error support
   */
  private handleHttpException(
    exception: HttpException,
    request: Request,
    response: Response,
  ): void {
    const status = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    const errorResponse: ErrorResponse = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message: this.extractMessage(exceptionResponse),
      requestId: request.headers['x-request-id'] as string,
    };

    // Handle structured validation errors from ValidationPipe
    if (isValidationPipeError(exceptionResponse)) {
      this.handleStructuredValidationError(exceptionResponse, errorResponse);
    } else {
      this.handleStandardHttpError(exceptionResponse, errorResponse);
    }

    // Include additional details in development
    if (this.isDevelopment) {
      errorResponse.details = this.getHttpErrorDetails(
        exceptionResponse,
        exception,
      );
    }

    // Log for monitoring
    this.logHttpError(exception, request, errorResponse);

    response.status(status).json(errorResponse);
  }

  /**
   * Extracts error message from exception response
   */
  private extractMessage(
    exceptionResponse: string | object,
  ): string | string[] {
    if (typeof exceptionResponse === 'string') {
      return exceptionResponse;
    }

    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const responseObj = exceptionResponse as Record<string, unknown>;
      if (Array.isArray(responseObj.message)) {
        return responseObj.message as string[];
      }
      if (typeof responseObj.message === 'string') {
        return responseObj.message;
      }
    }

    return 'An error occurred';
  }

  /**
   * Handles structured validation errors from ValidationPipe
   */
  private handleStructuredValidationError(
    exceptionResponse: unknown,
    errorResponse: ErrorResponse,
  ): void {
    const validationErrors = extractValidationErrors(exceptionResponse);

    if (validationErrors) {
      // Extract structured validation errors
      errorResponse.validationErrors = validationErrors.details;
      errorResponse.summary = validationErrors.summary;
      errorResponse.error = 'Validation Failed';
      errorResponse.message = 'Request validation failed';

      // Add individual field error messages for backward compatibility
      const fieldMessages = validationErrors.details.map(
        detail => `${detail.field}: ${detail.messages.join(', ')}`,
      );

      if (fieldMessages.length > 0) {
        errorResponse.message = fieldMessages;
      }
    } else {
      this.handleStandardHttpError(exceptionResponse, errorResponse);
    }
  }

  /**
   * Handles standard HTTP errors
   */
  private handleStandardHttpError(
    exceptionResponse: unknown,
    errorResponse: ErrorResponse,
  ): void {
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const responseObj = exceptionResponse as Record<string, unknown>;
      if (typeof responseObj.error === 'string') {
        errorResponse.error = responseObj.error;
      }
    }
  }

  /**
   * Gets additional error details for development environment
   */
  private getHttpErrorDetails(
    exceptionResponse: string | object,
    exception: HttpException,
  ): unknown {
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      return {
        ...exceptionResponse,
        stack: exception.stack?.split('\n').slice(0, 10),
      };
    }

    return {
      originalMessage: exceptionResponse,
      stack: exception.stack?.split('\n').slice(0, 10),
    };
  }

  /**
   * Logs HTTP error information for monitoring and debugging
   */
  private logHttpError(
    exception: HttpException,
    request: Request,
    errorResponse: ErrorResponse,
  ): void {
    const { statusCode, message, path, method, requestId } = errorResponse;

    const logLevel = statusCode >= 500 ? 'error' : 'warn';
    const messageText = Array.isArray(message) ? message.join('; ') : message;
    const logMessage = `${method} ${path} - ${statusCode} - ${messageText}`;
    const context = {
      requestId,
      statusCode,
      path,
      method,
      userAgent: request.headers['user-agent'],
      ip: request.ip,
      exception: exception.name,
    };

    if (logLevel === 'error') {
      this.logger.error(logMessage, exception.stack, context);
    } else {
      this.logger.warn(logMessage, context);
    }
  }

  /**
   * Logs error information for monitoring and debugging
   */
  private logError(
    exception: unknown,
    request: Request,
    errorResponse: ErrorResponse,
  ): void {
    const { statusCode, message, path, method, requestId } = errorResponse;

    const messageText = Array.isArray(message) ? message.join('; ') : message;
    const logMessage = `Unhandled Exception: ${method} ${path} - ${statusCode} - ${messageText}`;
    const context = {
      requestId,
      statusCode,
      path,
      method,
      userAgent: request.headers['user-agent'],
      ip: request.ip,
      errorName: exception instanceof Error ? exception.name : 'Unknown',
      errorCode:
        isPrismaError(exception) || isDatabaseError(exception)
          ? exception.code
          : undefined,
    };

    const stack = exception instanceof Error ? exception.stack : undefined;
    this.logger.error(logMessage, stack, context);

    // Send to Sentry for monitoring
    if (exception instanceof Error && this.sentryService) {
      this.sentryService.captureException(exception, {
        ...context,
        request: {
          method: request.method,
          url: request.url,
          headers: request.headers,
          query: request.query,
          body: request.body as Record<string, unknown>,
        },
      });
    }

    // In production, log critical errors
    if (!this.isDevelopment && statusCode >= 500) {
      this.logger.error('CRITICAL: Unhandled exception in production', {
        error: exception instanceof Error ? exception.message : 'Unknown error',
        stack: exception instanceof Error ? exception.stack : undefined,
        context,
      });
    }
  }
}
