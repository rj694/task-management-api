import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { Request, Response } from 'express';
import { WinstonLoggingService } from '../logging';

/**
 * Interface for authenticated user information
 */
interface AuthenticatedUser {
  id: string;
}

/**
 * Extended request interface with authentication information
 */
interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  requestId?: string;
}

/**
 * Interface for structured request logging
 */
interface RequestLogData {
  requestId: string;
  method: string;
  url: string;
  userAgent?: string;
  ip: string;
  userId?: string;
  timestamp: string;
  body?: unknown;
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Interface for structured response logging
 */
interface ResponseLogData extends RequestLogData {
  statusCode: number;
  duration: number;
  responseSize?: number;
  error?: string;
}

/**
 * Logging Interceptor
 *
 * Provides structured logging for all HTTP requests and responses.
 * Includes request correlation, performance metrics, and error tracking.
 * Respects different log levels for development vs production environments.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(private readonly logger: WinstonLoggingService) {}

  /**
   * Intercepts requests to provide comprehensive logging
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const startTime = Date.now();

    // Extract request information
    const requestData = this.extractRequestData(request);

    // Log incoming request (debug level to avoid spam in production)
    if (this.shouldLogRequest(request)) {
      this.logger.debug(
        `Incoming Request: ${requestData.method} ${requestData.url}`,
        {
          requestId: requestData.requestId,
          method: requestData.method,
          url: requestData.url,
          userAgent: requestData.userAgent,
          ip: requestData.ip,
          userId: requestData.userId,
        },
      );

      // Log request body in development (be careful with sensitive data)
      if (
        process.env.NODE_ENV === 'development' &&
        this.shouldLogBody(request)
      ) {
        this.logger.debug('Request Body:', {
          requestId: requestData.requestId,
          body: this.sanitiseRequestBody(requestData.body),
          query: requestData.query,
          params: requestData.params,
        });
      }
    }

    return next.handle().pipe(
      tap(data => {
        this.logResponse(requestData, response, startTime, data);
      }),
      catchError((error: unknown) => {
        this.logErrorResponse(
          requestData,
          response,
          startTime,
          error instanceof Error ? error : new Error(String(error)),
        );
        // Re-throw the error so it continues to propagate
        return throwError(() => error);
      }),
    );
  }

  /**
   * Extracts structured data from the incoming request
   */
  private extractRequestData(request: Request): RequestLogData {
    const authRequest = request as AuthenticatedRequest;
    return {
      requestId: authRequest.requestId || 'unknown',
      method: request.method,
      url: request.url,
      userAgent: request.headers['user-agent'],
      ip: request.ip || request.socket.remoteAddress || 'unknown',
      userId: authRequest.user?.id,
      timestamp: new Date().toISOString(),
      body: request.body,
      query: request.query,
      params: request.params,
    };
  }

  /**
   * Logs successful responses
   */
  private logResponse(
    requestData: RequestLogData,
    response: Response,
    startTime: number,
    responseBody?: unknown,
  ): void {
    const duration = Date.now() - startTime;
    const { statusCode } = response;

    const responseData: ResponseLogData = {
      ...requestData,
      statusCode,
      duration,
      responseSize: this.getResponseSize(responseBody),
    };

    // Determine log level based on status code and duration
    const logLevel = this.getLogLevel(statusCode, duration);
    const logMessage = `${requestData.method} ${requestData.url} - ${statusCode} - ${duration}ms`;

    switch (logLevel) {
      case 'warn':
        this.logger.warn(logMessage, responseData);
        break;
      case 'error':
        this.logger.error(logMessage, undefined, responseData);
        break;
      default:
        this.logger.log(logMessage, responseData);
    }

    // Log response body in development for debugging
    if (
      process.env.NODE_ENV === 'development' &&
      this.shouldLogResponseBody(statusCode) &&
      responseBody
    ) {
      this.logger.debug('Response Body:', {
        requestId: requestData.requestId,
        body: this.sanitiseResponseBody(responseBody),
      });
    }
  }

  /**
   * Logs error responses
   */
  private logErrorResponse(
    requestData: RequestLogData,
    response: Response,
    startTime: number,
    error: Error,
  ): void {
    const duration = Date.now() - startTime;
    const statusCode = response.statusCode || 500;

    const responseData: ResponseLogData = {
      ...requestData,
      statusCode,
      duration,
      error: error instanceof Error ? error.message : 'Unknown error',
    };

    const logMessage = `${requestData.method} ${requestData.url} - ${statusCode} - ${duration}ms - ERROR`;

    // Build error log data - only include sensitive error details in development
    const errorLogData: Record<string, unknown> = {
      ...responseData,
    };

    // Only add error details in development for security reasons
    if (process.env.NODE_ENV === 'development') {
      if (error instanceof Error && error.stack) {
        errorLogData.errorStack = error.stack;
      }
      errorLogData.errorDetails = error;
    }

    this.logger.error(logMessage, error, errorLogData);
  }

  /**
   * Determines if the request should be logged
   */
  private shouldLogRequest(request: Request): boolean {
    // Skip logging for certain paths to reduce noise
    const skipPaths = ['/health', '/metrics', '/favicon.ico'];
    return !skipPaths.some(path => request.url.startsWith(path));
  }

  /**
   * Determines if request body should be logged
   */
  private shouldLogBody(request: Request): boolean {
    // Skip body logging for certain content types or large payloads
    const contentType = request.headers['content-type'];

    // Don't log file uploads or binary data
    if (
      contentType?.includes('multipart') ||
      contentType?.includes('application/octet-stream')
    ) {
      return false;
    }

    // Check body size (approximate)
    if (request.body && JSON.stringify(request.body).length > 1000) {
      return false;
    }

    return true;
  }

  /**
   * Determines if response body should be logged
   */
  private shouldLogResponseBody(statusCode: number): boolean {
    // Only log response bodies for errors in development
    return statusCode >= 400;
  }

  /**
   * Determines appropriate log level based on response characteristics
   */
  private getLogLevel(
    statusCode: number,
    duration: number,
  ): 'log' | 'warn' | 'error' {
    if (statusCode >= 500) {
      return 'error';
    }

    if (statusCode >= 400 || duration > 5000) {
      return 'warn';
    }

    return 'log';
  }

  /**
   * Calculates approximate response size
   */
  private getResponseSize(responseBody: unknown): number | undefined {
    if (!responseBody) return undefined;

    try {
      return JSON.stringify(responseBody).length;
    } catch {
      return undefined;
    }
  }

  /**
   * Sanitises request body to remove sensitive information
   */
  private sanitiseRequestBody(body: unknown): unknown {
    if (!body || typeof body !== 'object') return body;

    const sanitised = { ...(body as Record<string, unknown>) };
    const sensitiveFields = [
      'password',
      'token',
      'secret',
      'key',
      'authorization',
    ];

    for (const field of sensitiveFields) {
      if (sanitised[field]) {
        sanitised[field] = '[REDACTED]';
      }
    }

    return sanitised;
  }

  /**
   * Sanitises response body to remove sensitive information
   */
  private sanitiseResponseBody(body: unknown): unknown {
    if (!body || typeof body !== 'object') return body;

    const sanitised = { ...(body as Record<string, unknown>) };
    const sensitiveFields = ['password', 'token', 'secret', 'key'];

    // Recursively sanitise nested objects
    const sanitiseRecursive = (obj: unknown): unknown => {
      if (Array.isArray(obj)) {
        return obj.map(sanitiseRecursive);
      }

      if (typeof obj === 'object' && obj !== null) {
        const result = { ...(obj as Record<string, unknown>) };
        for (const [key, value] of Object.entries(result)) {
          if (
            sensitiveFields.some(field => key.toLowerCase().includes(field))
          ) {
            result[key] = '[REDACTED]';
          } else if (typeof value === 'object') {
            result[key] = sanitiseRecursive(value);
          }
        }
        return result;
      }

      return obj;
    };

    return sanitiseRecursive(sanitised);
  }
}
