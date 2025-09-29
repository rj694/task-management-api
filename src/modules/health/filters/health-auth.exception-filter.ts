import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  UnauthorizedException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Enhanced error response for health endpoint authentication failures
 */
interface HealthAuthErrorResponse {
  readonly statusCode: number;
  readonly timestamp: string;
  readonly path: string;
  readonly method: string;
  readonly message: string;
  readonly publicAlternatives: {
    readonly basicHealth: string;
    readonly publicDetailedHealth: string;
    readonly livenessProbe: string;
    readonly readinessProbe: string;
    readonly configurationStatus: string;
  };
  readonly documentation: string;
  readonly requestId?: string;
}

/**
 * Custom exception filter for health endpoints that require authentication
 *
 * Provides helpful guidance to users trying to access protected health endpoints
 * by directing them to appropriate public alternatives suitable for monitoring tools.
 *
 * **Industry Best Practice**: Monitoring tools should use public health endpoints
 * rather than authenticated endpoints to avoid authentication complexity in ops pipelines.
 */
@Catch(UnauthorizedException)
export class HealthAuthExceptionFilter implements ExceptionFilter {
  /**
   * Handle unauthorized exceptions for health endpoints with helpful guidance
   *
   * @param exception - The unauthorized exception thrown
   * @param host - Execution context with request/response objects
   */
  catch(exception: UnauthorizedException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // Check if this is a health endpoint request
    if (this.isHealthEndpoint(request.url)) {
      const errorResponse: HealthAuthErrorResponse = {
        statusCode: HttpStatus.UNAUTHORIZED,
        timestamp: new Date().toISOString(),
        path: request.url,
        method: request.method,
        message: 'Authentication required for detailed health information',
        publicAlternatives: {
          basicHealth: '/health',
          publicDetailedHealth: '/health/status',
          livenessProbe: '/health/live',
          readinessProbe: '/health/ready',
          configurationStatus: '/health/config/status',
        },
        documentation:
          'Use /health/status for monitoring tools (no authentication required)',
        // Include request ID if available for correlation
        ...(request.headers['x-request-id'] && {
          requestId: request.headers['x-request-id'] as string,
        }),
      };

      response.status(HttpStatus.UNAUTHORIZED).json(errorResponse);
      return;
    }

    // For non-health endpoints, use default unauthorised response
    const standardResponse = {
      statusCode: HttpStatus.UNAUTHORIZED,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message: exception.message || 'Unauthorized',
      ...(request.headers['x-request-id'] && {
        requestId: request.headers['x-request-id'] as string,
      }),
    };

    response.status(HttpStatus.UNAUTHORIZED).json(standardResponse);
  }

  /**
   * Determine if the request URL is for a health endpoint
   *
   * @param url - The request URL to check
   * @returns true if this is a health endpoint that requires authentication
   */
  private isHealthEndpoint(url: string): boolean {
    // Match health endpoints that require authentication
    // All health endpoints are now consistently under /health/* (no API prefix)
    const protectedHealthPatterns = [
      '/health/detailed',
      '/health/metrics',
      '/health/cache',
      '/health/dependencies',
      '/health/modules',
      '/health/config/validation',
    ];

    return protectedHealthPatterns.some(pattern => url.includes(pattern));
  }
}
