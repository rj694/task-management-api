import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { Request, Response } from 'express';

import { MetricsService } from '@modules/health/services/metrics.service';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';

/**
 * Extended Express route interface with proper typing
 */
interface RouteInfo {
  path?: string;
}

/**
 * Interface for endpoint identification
 */
interface EndpointIdentifier {
  method: string;
  endpoint: string;
  isApiEndpoint: boolean;
}

/**
 * Extended Request interface with user property
 */
interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
  requestId?: string;
}

/**
 * Interface for request metadata tracking
 */
interface RequestMetadata {
  userAgent?: string;
  clientIp?: string;
  userId?: string;
  requestId?: string;
  userEmail?: string;
}

/**
 * Metrics Interceptor
 *
 * Tracks response times, error rates, and performance metrics for API endpoints.
 * Integrates with MetricsService to provide real-time performance monitoring.
 *
 * Features:
 * - Response time tracking with percentiles
 * - Error rate monitoring by endpoint
 * - Automatic endpoint pattern normalisation
 * - Minimal performance overhead
 * - Configurable endpoint filtering
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  private readonly logger = new Logger(MetricsInterceptor.name);

  constructor(private readonly metricsService: MetricsService) {}

  /**
   * Intercepts requests to collect performance metrics
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const response = context.switchToHttp().getResponse<Response>();
    const startTime = Date.now();

    // Extract endpoint information
    const endpointInfo = this.extractEndpointInfo(request);

    // Extract request metadata for enhanced tracking
    const requestMetadata = this.extractRequestMetadata(request);

    // Skip tracking for non-API endpoints or health checks
    if (!this.shouldTrackMetrics(endpointInfo, request)) {
      return next.handle();
    }

    return next.handle().pipe(
      tap(data => {
        this.recordSuccessMetrics(
          endpointInfo,
          startTime,
          response,
          data,
          requestMetadata,
        );
      }),
      catchError((error: unknown) => {
        this.recordErrorMetrics(
          endpointInfo,
          startTime,
          response,
          error,
          requestMetadata,
        );
        // Re-throw the error so it continues to propagate
        return throwError(() => error);
      }),
    );
  }

  /**
   * Extracts request metadata for enhanced tracking
   */
  private extractRequestMetadata(request: RequestWithUser): RequestMetadata {
    try {
      // Get client IP address (accounting for proxies)
      const clientIp =
        (request.headers?.['x-forwarded-for'] as string)
          ?.split(',')[0]
          ?.trim() ||
        (request.headers?.['x-real-ip'] as string) ||
        request.connection?.remoteAddress ||
        request.socket?.remoteAddress ||
        undefined;

      // Get user agent
      const userAgent = request.headers?.['user-agent'];

      // Get request ID (set by RequestIdInterceptor)
      const requestId =
        request.requestId || (request.headers?.['x-request-id'] as string);

      // Get authenticated user information if available
      const userId = request.user?.id;
      const userEmail = request.user?.email;

      return {
        userAgent,
        clientIp,
        userId,
        requestId,
        userEmail,
      };
    } catch {
      // Safely handle any errors in metadata extraction
      return {
        userAgent: undefined,
        clientIp: undefined,
        userId: request.user?.id,
        requestId: request.requestId,
        userEmail: request.user?.email,
      };
    }
  }

  /**
   * Extracts and normalises endpoint information from the request
   */
  private extractEndpointInfo(request: RequestWithUser): EndpointIdentifier {
    const { method } = request;
    const route = request.route as RouteInfo | undefined;
    let endpoint = route?.path || request.url;

    // Normalise endpoint by replacing dynamic segments with placeholders
    endpoint = this.normaliseEndpoint(endpoint);

    // Determine if this is an API endpoint worth tracking
    const isApiEndpoint = this.isApiEndpoint(endpoint);

    return {
      method,
      endpoint,
      isApiEndpoint,
    };
  }

  /**
   * Normalises endpoint paths by replacing dynamic segments with placeholders
   * e.g., /api/v1/tasks/123 -> /api/v1/tasks/:id
   */
  private normaliseEndpoint(path: string): string {
    return (
      path
        // Replace UUIDs with :id placeholder
        .replace(
          /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
          '/:id',
        )
        // Replace numeric IDs with :id placeholder
        .replace(/\/\d+/g, '/:id')
        // Replace other dynamic segments that look like IDs
        .replace(/\/[a-zA-Z0-9_-]{20,}/g, '/:id')
        // Clean up multiple consecutive slashes
        .replace(/\/+/g, '/')
        // Remove trailing slash
        .replace(/\/$/, '') || '/'
    );
  }

  /**
   * Determines if an endpoint should be considered an API endpoint
   */
  private isApiEndpoint(endpoint: string): boolean {
    // Track API endpoints (those starting with /api/ or matching RESTful patterns)
    const apiPatterns = [
      /^\/api\//,
      /^\/auth\//,
      /^\/users/,
      /^\/projects/,
      /^\/tasks/,
      /^\/notifications/,
    ];

    return apiPatterns.some(pattern => pattern.test(endpoint));
  }

  /**
   * Determines if metrics should be tracked for this request
   */
  private shouldTrackMetrics(
    endpointInfo: EndpointIdentifier,
    request: RequestWithUser,
  ): boolean {
    // Skip non-API endpoints
    if (!endpointInfo.isApiEndpoint) {
      return false;
    }

    // Skip certain paths to reduce noise and overhead
    const skipPaths = [
      '/health',
      '/health/live',
      '/health/ready',
      '/health/detailed',
      '/health/metrics',
      '/metrics',
      '/favicon.ico',
      '/robots.txt',
      '/docs',
    ];

    return !skipPaths.some(path => request.url.startsWith(path));
  }

  /**
   * Records metrics for successful responses
   */
  private recordSuccessMetrics(
    endpointInfo: EndpointIdentifier,
    startTime: number,
    response: Response,
    responseBody?: unknown,
    metadata?: RequestMetadata,
  ): void {
    const responseTime = Date.now() - startTime;
    const { statusCode } = response;

    try {
      // Record metrics through the metrics service
      this.metricsService.recordEndpointMetrics(
        endpointInfo.method,
        endpointInfo.endpoint,
        responseTime,
        false, // Not an error
      );

      // Log slow requests for monitoring with enhanced metadata
      if (responseTime > 1000) {
        this.logger.warn(
          `Slow response detected: ${endpointInfo.method} ${endpointInfo.endpoint} - ${responseTime}ms`,
          {
            method: endpointInfo.method,
            endpoint: endpointInfo.endpoint,
            responseTime,
            statusCode,
            responseSize: this.calculateResponseSize(responseBody),
            requestId: metadata?.requestId,
            userId: metadata?.userId,
            userEmail: metadata?.userEmail,
            clientIp: metadata?.clientIp,
            userAgent: metadata?.userAgent,
          },
        );
      }

      // Log response time patterns in debug mode for development with metadata
      if (process.env.NODE_ENV === 'development') {
        this.logger.debug(
          `Metrics recorded: ${endpointInfo.method} ${endpointInfo.endpoint} - ${responseTime}ms`,
          {
            requestId: metadata?.requestId,
            userId: metadata?.userId,
            clientIp: metadata?.clientIp,
          },
        );
      }
    } catch (error) {
      // Don't let metrics collection errors affect the application
      this.logger.error('Failed to record success metrics:', error);
    }
  }

  /**
   * Records metrics for error responses
   */
  private recordErrorMetrics(
    endpointInfo: EndpointIdentifier,
    startTime: number,
    response: Response,
    error: unknown,
    metadata?: RequestMetadata,
  ): void {
    const responseTime = Date.now() - startTime;
    const statusCode = response.statusCode || 500;

    try {
      // Record metrics through the metrics service
      this.metricsService.recordEndpointMetrics(
        endpointInfo.method,
        endpointInfo.endpoint,
        responseTime,
        true, // This is an error
      );

      // Log error response times for monitoring with enhanced metadata
      this.logger.warn(
        `Error response: ${endpointInfo.method} ${endpointInfo.endpoint} - ${statusCode} - ${responseTime}ms`,
        {
          method: endpointInfo.method,
          endpoint: endpointInfo.endpoint,
          responseTime,
          statusCode,
          errorMessage: error instanceof Error ? error.message : String(error),
          requestId: metadata?.requestId,
          userId: metadata?.userId,
          userEmail: metadata?.userEmail,
          clientIp: metadata?.clientIp,
          userAgent: metadata?.userAgent,
        },
      );
    } catch (metricsError) {
      // Don't let metrics collection errors affect the application
      this.logger.error('Failed to record error metrics:', metricsError);
    }
  }

  /**
   * Calculates approximate response size in bytes
   */
  private calculateResponseSize(responseBody: unknown): number | undefined {
    if (!responseBody) return undefined;

    try {
      if (typeof responseBody === 'string') {
        return Buffer.byteLength(responseBody, 'utf8');
      }

      if (typeof responseBody === 'object') {
        return Buffer.byteLength(JSON.stringify(responseBody), 'utf8');
      }

      return undefined;
    } catch {
      return undefined;
    }
  }
}
