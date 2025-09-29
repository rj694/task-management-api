import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

/**
 * Request ID Interceptor
 *
 * Generates unique request IDs for correlation logging and tracing.
 * Adds the request ID to both the request object and response headers
 * for end-to-end traceability across the entire request lifecycle.
 */
@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  /**
   * Intercepts incoming requests to generate and attach unique request IDs
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    // Generate unique request ID or use existing one from client
    const requestId = this.getOrGenerateRequestId(request);

    // Attach request ID to the request object for use throughout the request lifecycle
    request.requestId = requestId;
    request.headers['x-request-id'] = requestId;

    // Add request ID to response headers for client correlation
    response.setHeader('X-Request-ID', requestId);

    // Continue with the request processing
    return next.handle().pipe(
      tap({
        next: () => {
          // Request completed successfully
          // Additional correlation logging can be added here if needed
        },
        error: error => {
          // Ensure request ID is available for error logging
          if (error && typeof error === 'object') {
            (error as Record<string, unknown>).requestId = requestId;
          }
        },
      }),
    );
  }

  /**
   * Gets existing request ID from headers or generates a new one
   */
  private getOrGenerateRequestId(request: Request): string {
    // Check for existing request ID in various header formats
    const existingId =
      request.headers['x-request-id'] ||
      request.headers['X-Request-ID'] ||
      request.headers['request-id'] ||
      request.headers['Request-ID'];

    // Use existing ID if valid, otherwise generate new one
    if (
      existingId &&
      typeof existingId === 'string' &&
      this.isValidRequestId(existingId)
    ) {
      return existingId;
    }

    return uuidv4();
  }

  /**
   * Validates if a request ID is properly formatted
   */
  private isValidRequestId(id: string): boolean {
    // Check if it's a valid UUID v4 format
    const uuidv4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    // Allow UUID v4 format or custom alphanumeric format (for client-generated IDs)
    const customIdRegex = /^[a-zA-Z0-9-_]{8,36}$/;

    return uuidv4Regex.test(id) || customIdRegex.test(id);
  }
}

/**
 * Augment Express Request interface to include requestId
 * Using module augmentation instead of global namespace
 */
declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
  }
}
