import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  Logger,
  Inject,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import {
  type EnhancedErrorResponse,
  type ValidationErrorDetail,
  isValidationPipeError,
  extractValidationErrors,
} from '../types/validation-error.types';
import type { Configuration } from '@config';

/**
 * Interface for standardised error response structure
 *
 * Extended to support structured validation errors whilst maintaining
 * backward compatibility with existing clients.
 */
export interface ErrorResponse extends EnhancedErrorResponse {
  statusCode: number;
  timestamp: string;
  path: string;
  method: string;
  message: string | string[];
  error?: string;
  details?: unknown;
  requestId?: string;
  validationErrors?: readonly ValidationErrorDetail[];
  summary?: string;
}

/**
 * Interface for HTTP exception response objects
 */
interface ExceptionResponseObject {
  error?: string;
  message?: string | string[];
}

/**
 * Interface for class-validator error objects
 */
interface ClassValidatorError {
  constraints?: Record<string, string>;
}

/**
 * Interface for validation error response
 */
interface ValidationErrorResponse {
  message?: string | string[];
  error?: ClassValidatorError[];
}

/**
 * Type guard to check if response is an exception response object
 */
function isExceptionResponseObject(
  response: unknown,
): response is ExceptionResponseObject {
  return (
    typeof response === 'object' &&
    response !== null &&
    ('error' in response || 'message' in response)
  );
}

/**
 * Type guard to check if response has validation errors
 */
function isValidationErrorResponse(
  response: unknown,
): response is ValidationErrorResponse {
  return (
    typeof response === 'object' &&
    response !== null &&
    'error' in response &&
    Array.isArray((response as ValidationErrorResponse).error)
  );
}

/**
 * HTTP Exception Filter
 *
 * Catches and formats HTTP exceptions with consistent error responses.
 * Provides detailed error information in development and sanitised responses in production.
 */
@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);
  private readonly isDevelopment: boolean;

  constructor(
    @Optional()
    @Inject(ConfigService)
    private readonly configService?: ConfigService<Configuration>,
  ) {
    // Check environment - defaults to false (production behaviour) if ConfigService is not available
    this.isDevelopment =
      this.configService?.get('app.environment', { infer: true }) ===
      'development';
  }

  /**
   * Handles HTTP exceptions and formats them into consistent error responses
   *
   * Enhanced to detect and preserve structured validation errors from ValidationPipe
   * whilst maintaining backward compatibility with existing error response formats.
   */
  catch(exception: HttpException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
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
      // Handle legacy validation errors and standard exceptions
      this.handleStandardError(exceptionResponse, errorResponse);
    }

    // Include additional details in development
    if (this.isDevelopment) {
      errorResponse.details = this.getErrorDetails(
        exceptionResponse,
        exception,
      );
    }

    // Log the error for monitoring
    this.logError(exception, request, errorResponse);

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
      // Handle validation errors with class-validator structure
      if (isValidationErrorResponse(exceptionResponse)) {
        return (
          exceptionResponse.error
            ?.map((err: ClassValidatorError) => {
              // Handle both legacy format {constraints: {}} and new format {messages: {}}
              const messages = err.constraints || {};
              return Object.values(messages).join(', ');
            })
            .filter(Boolean) ?? []
        );
      }

      // Handle standard exception response objects
      if (isExceptionResponseObject(exceptionResponse)) {
        // Handle validation errors with multiple messages
        if (Array.isArray(exceptionResponse.message)) {
          return exceptionResponse.message;
        }

        // Handle single message
        if (exceptionResponse.message) {
          return exceptionResponse.message;
        }
      }
    }

    return 'An error occurred';
  }

  /**
   * Handles structured validation errors from ValidationPipe
   *
   * Enhanced to extract validation errors from potentially wrapped exception responses.
   * Preserves the field-level error details and constraint information
   * created by the ValidationPipe's exceptionFactory.
   */
  private handleStructuredValidationError(
    exceptionResponse: unknown,
    errorResponse: ErrorResponse,
  ): void {
    console.log(
      '🔧 [HttpExceptionFilter] Processing structured validation error',
    );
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

      // Update main message to include field-specific details
      if (fieldMessages.length > 0) {
        errorResponse.message = fieldMessages;
      } else {
      }
    } else {
      // Fallback to standard error handling
      this.handleStandardError(exceptionResponse, errorResponse);
    }
  }

  /**
   * Handles standard errors and legacy validation error formats
   *
   * Maintains existing behaviour for non-structured validation errors
   * and other HTTP exceptions.
   */
  private handleStandardError(
    exceptionResponse: unknown,
    errorResponse: ErrorResponse,
  ): void {
    // Add error name for client reference
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const responseObj = exceptionResponse as ExceptionResponseObject;
      if (responseObj.error) {
        errorResponse.error = responseObj.error;
      }
    }
  }

  /**
   * Gets additional error details for development environment
   */
  private getErrorDetails(
    exceptionResponse: string | object,
    exception: HttpException,
  ): unknown {
    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      return {
        ...exceptionResponse,
        stack: exception.stack?.split('\n').slice(0, 10), // Limit stack trace
      };
    }

    return {
      originalMessage: exceptionResponse,
      stack: exception.stack?.split('\n').slice(0, 10),
    };
  }

  /**
   * Logs error information for monitoring and debugging
   */
  private logError(
    exception: HttpException,
    request: Request,
    errorResponse: ErrorResponse,
  ): void {
    const { statusCode, message, path, method, requestId } = errorResponse;

    // Determine log level based on status code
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
}
