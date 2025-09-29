import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { Response } from 'express';

/**
 * JSON Response Validation Interceptor
 *
 * Ensures all API responses are valid JSON and have consistent formatting.
 * This interceptor validates response data before sending to prevent
 * JSON parsing issues on the client side.
 *
 * Industry best practices implemented:
 * - Response validation before sending
 * - Consistent content-type headers
 * - Error logging for debugging
 * - Graceful fallback for invalid responses
 */
@Injectable()
export class JsonValidationInterceptor implements NestInterceptor {
  private readonly logger = new Logger(JsonValidationInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    const request = context.switchToHttp().getRequest();

    return next.handle().pipe(
      map((data: unknown) => {
        try {
          // Skip validation for non-JSON responses (e.g., file downloads, streams)
          const contentType = response.getHeader('content-type') as string;
          if (contentType && !contentType.includes('application/json')) {
            return data;
          }

          // Set proper JSON content type if not already set
          if (!response.getHeader('content-type')) {
            response.setHeader(
              'content-type',
              'application/json; charset=utf-8',
            );
          }

          // Handle undefined values specially as they are not valid JSON
          if (data === undefined) {
            // Convert undefined to null for valid JSON serialisation
            return null;
          }

          // Validate that the response can be serialized to JSON
          const jsonString = JSON.stringify(data);

          // Validate that the JSON can be parsed back
          const parsedData = JSON.parse(jsonString);

          // Ensure the parsed data matches the original structure
          if (typeof parsedData !== typeof data) {
            throw new Error('JSON serialization changed data type');
          }

          // For objects, perform a deeper validation
          if (typeof data === 'object' && data !== null) {
            this.validateObjectStructure(data, parsedData);
          }

          // Log validation success in development
          if (process.env.NODE_ENV === 'development') {
            this.logger.debug(
              `JSON validation passed for ${request.method} ${request.url}`,
              {
                responseType: typeof data,
                contentLength: jsonString.length,
              },
            );
          }

          return data;
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : String(error);

          this.logger.error(
            `JSON validation failed for ${request.method} ${request.url}`,
            {
              error: errorMessage,
              responseData: this.safeStringify(data),
              stack: error instanceof Error ? error.stack : undefined,
            },
          );

          // In production, return a safe fallback response
          if (process.env.NODE_ENV === 'production') {
            return {
              statusCode: 500,
              message: 'Internal server error - response format issue',
              timestamp: new Date().toISOString(),
              path: request.url,
            };
          }

          // In development, throw the error for debugging
          throw new InternalServerErrorException(
            `Response validation failed: ${errorMessage}`,
          );
        }
      }),
    );
  }

  /**
   * Validates that object structures match after JSON serialization
   */
  private validateObjectStructure(original: unknown, parsed: unknown): void {
    if (Array.isArray(original)) {
      if (!Array.isArray(parsed)) {
        throw new Error('Array became non-array after JSON serialization');
      }
      if (original.length !== parsed.length) {
        throw new Error('Array length changed after JSON serialization');
      }
    }

    if (original && typeof original === 'object') {
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Object became non-object after JSON serialization');
      }

      const originalKeys = Object.keys(original);
      const parsedKeys = Object.keys(parsed);

      // Check for missing keys (this catches undefined values that get dropped)
      const missingKeys = originalKeys.filter(key => !parsedKeys.includes(key));
      if (missingKeys.length > 0) {
        this.logger.warn(
          `Keys lost during JSON serialization: ${missingKeys.join(', ')}`,
          {
            originalKeys,
            parsedKeys,
          },
        );
      }
    }
  }

  /**
   * Safely stringify data for logging (prevents circular reference errors)
   */
  private safeStringify(data: unknown): string {
    try {
      return JSON.stringify(data, this.replacer, 2);
    } catch {
      return '[Unable to stringify - circular reference or other issue]';
    }
  }

  /**
   * JSON replacer function to handle problematic values
   */
  private readonly replacer = (key: string, value: unknown): unknown => {
    // Handle circular references
    if (typeof value === 'object' && value !== null) {
      if (this.seen.has(value)) {
        return '[Circular Reference]';
      }
      this.seen.add(value);
    }

    // Handle functions and undefined values
    if (typeof value === 'function') {
      return '[Function]';
    }
    if (value === undefined) {
      return '[Undefined]';
    }

    return value;
  };

  private readonly seen = new WeakSet();
}
