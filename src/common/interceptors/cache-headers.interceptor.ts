import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import * as crypto from 'crypto';

import {
  CacheMetadata,
  CacheHeaderOptions,
} from '../decorators/cache.decorator';

/**
 * Cache Headers Interceptor
 *
 * Automatically adds HTTP cache headers to responses based on method decorators.
 * Provides ETag generation, conditional request handling, and browser/CDN caching.
 *
 * Features:
 * - Automatic ETag generation from response data
 * - If-None-Match conditional request support with 304 responses
 * - Configurable Cache-Control headers per endpoint
 * - Vary header support for content negotiation
 * - Only applies to GET requests for safety
 */
@Injectable()
export class CacheHeadersInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CacheHeadersInterceptor.name);
  private readonly cacheMetadata: CacheMetadata;

  /**
   * Default cache configuration by endpoint type
   */
  private readonly defaultCacheConfig: Record<string, CacheHeaderOptions> = {
    // Project-related endpoints - moderate caching
    projects: { ttl: 300, etag: true, conditional: true }, // 5 minutes

    // Task-related endpoints - shorter cache due to frequent updates
    tasks: { ttl: 120, etag: true, conditional: true }, // 2 minutes

    // User-related endpoints - longer cache for stable data
    users: { ttl: 600, etag: true, conditional: true }, // 10 minutes

    // Public/static data - longest cache
    health: { ttl: 3600, etag: false, conditional: false }, // 1 hour
  };

  constructor(private readonly reflector: Reflector) {
    this.cacheMetadata = new CacheMetadata(reflector);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    // Only apply cache headers to GET requests
    if (request.method !== 'GET') {
      return next.handle();
    }

    // Get cache header configuration from decorator or defaults
    const cacheOptions = this.getCacheHeaderConfiguration(context);

    // If no cache configuration, proceed without caching
    if (!cacheOptions) {
      return next.handle();
    }

    // Check cache condition if specified
    if (cacheOptions.condition && !cacheOptions.condition(context)) {
      return next.handle();
    }

    // Handle conditional requests before processing
    if (cacheOptions.conditional && cacheOptions.etag) {
      const ifNoneMatch = request.headers['if-none-match'];
      if (ifNoneMatch) {
        // For conditional requests, we need to process the request to generate ETag
        // Then compare with client's ETag
        return next.handle().pipe(
          tap(responseData => {
            const etag = this.generateETag(responseData, context, cacheOptions);

            // Check if client's ETag matches current ETag
            if (this.isETagMatch(ifNoneMatch, etag)) {
              // Send 304 Not Modified
              response.status(304);
              response.setHeader('ETag', etag);
              this.addCacheHeaders(response, cacheOptions);
              response.end();
              return;
            }

            // ETags don't match, send full response with headers
            this.addResponseHeaders(response, cacheOptions, etag, responseData);
          }),
        );
      }
    }

    // Normal request processing with cache headers
    return next.handle().pipe(
      tap(responseData => {
        const etag = cacheOptions.etag
          ? this.generateETag(responseData, context, cacheOptions)
          : undefined;

        this.addResponseHeaders(response, cacheOptions, etag, responseData);
      }),
    );
  }

  /**
   * Get cache header configuration for the current context
   */
  private getCacheHeaderConfiguration(
    context: ExecutionContext,
  ): CacheHeaderOptions | null {
    // First, check for explicit decorator configuration
    const explicitConfig = this.cacheMetadata.getCacheHeaderOptions(context);
    if (explicitConfig) {
      return explicitConfig;
    }

    // Fall back to default configuration based on controller/method
    const controllerName = context.getClass().name.toLowerCase();
    const methodName = context.getHandler().name.toLowerCase();

    // Try to match controller name patterns
    for (const [pattern, config] of Object.entries(this.defaultCacheConfig)) {
      if (controllerName.includes(pattern) || methodName.includes(pattern)) {
        return config;
      }
    }

    // No configuration found
    return null;
  }

  /**
   * Generate ETag from response data
   */
  private generateETag(
    responseData: unknown,
    context: ExecutionContext,
    options: CacheHeaderOptions,
  ): string {
    let dataToHash: string;

    if (options.etagKeyGenerator) {
      // Use custom ETag key generator
      dataToHash = options.etagKeyGenerator(context);
    } else {
      // Default: hash the response data
      dataToHash =
        typeof responseData === 'string'
          ? responseData
          : JSON.stringify(responseData);
    }

    // Generate strong ETag using SHA-256
    const hash = crypto
      .createHash('sha256')
      .update(dataToHash)
      .digest('hex')
      .substring(0, 16); // Use first 16 characters for performance

    return `"${hash}"`;
  }

  /**
   * Check if client ETag matches current ETag
   */
  private isETagMatch(clientETag: string, serverETag: string): boolean {
    // Handle multiple ETags (comma-separated)
    const clientETags = clientETag.split(',').map(tag => tag.trim());

    // Check for exact match or wildcard
    return clientETags.includes(serverETag) || clientETags.includes('*');
  }

  /**
   * Add all cache-related headers to response
   */
  private addResponseHeaders(
    response: Response,
    options: CacheHeaderOptions,
    etag?: string,
    _responseData?: unknown,
  ): void {
    // Add ETag header
    if (etag) {
      response.setHeader('ETag', etag);
    }

    // Add main cache headers
    this.addCacheHeaders(response, options);

    // Add Vary header for content negotiation
    if (options.vary && options.vary.length > 0) {
      response.setHeader('Vary', options.vary.join(', '));
    }

    this.logger.debug('Cache headers added', {
      etag,
      ttl: options.ttl,
      cacheControl: options.cacheControl,
      vary: options.vary,
    });
  }

  /**
   * Add Cache-Control and related headers
   */
  private addCacheHeaders(
    response: Response,
    options: CacheHeaderOptions,
  ): void {
    if (options.cacheControl) {
      // Use custom cache control
      response.setHeader('Cache-Control', options.cacheControl);
    } else if (options.ttl) {
      // Generate cache control from TTL
      const cacheControl = [
        'public', // Allow caching by browsers and CDNs
        `max-age=${options.ttl}`,
      ];

      // Add conditional caching directive if supported
      if (options.conditional) {
        cacheControl.push('must-revalidate');
      }

      response.setHeader('Cache-Control', cacheControl.join(', '));
    }

    // Add Last-Modified header (current time as fallback)
    if (!response.getHeader('Last-Modified')) {
      response.setHeader('Last-Modified', new Date().toUTCString());
    }
  }
}
