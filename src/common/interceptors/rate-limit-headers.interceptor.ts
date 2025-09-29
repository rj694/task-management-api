import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { ThrottlerStorageService } from '../services/throttler-storage.service';
import type { Configuration } from '../../config';

/**
 * Rate limit information for headers
 */
interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetTime: Date;
  windowMs: number;
  identifier: string;
}

/**
 * Rate limit headers configuration
 */
interface RateLimitHeadersConfig {
  enabled: boolean;
  includeStandardHeaders: boolean;
  includeExtendedHeaders: boolean;
  skipPaths?: string[];
}

/**
 * Metadata key for rate limit headers configuration
 */
export const RATE_LIMIT_HEADERS_KEY = 'rateLimitHeaders';

/**
 * Rate Limit Headers Interceptor
 *
 * Adds comprehensive rate limiting headers to all API responses.
 * Works in conjunction with the Enhanced Throttler Guard to provide
 * transparent rate limiting information to clients.
 *
 * Features:
 * - Standard rate limit headers (X-RateLimit-*)
 * - Extended headers with additional context
 * - Real-time rate limit status from Redis storage
 * - Per-user and per-IP rate limiting visibility
 * - Configurable header inclusion per endpoint
 * - Monitoring and metrics integration
 * - Support for multiple throttler configurations
 */
@Injectable()
export class RateLimitHeadersInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RateLimitHeadersInterceptor.name);
  private readonly defaultConfig: RateLimitHeadersConfig;

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService<Configuration>,
    private readonly throttlerStorage: ThrottlerStorageService,
  ) {
    this.defaultConfig = {
      enabled: true,
      includeStandardHeaders: true,
      includeExtendedHeaders: false,
      skipPaths: ['/health', '/metrics', '/docs', '/swagger'],
    };
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    // Get configuration for this endpoint
    const config = this.getRateLimitHeadersConfig(context);

    // Skip if disabled or path should be skipped
    if (!config.enabled || this.shouldSkipPath(request.url, config)) {
      return next.handle();
    }

    return next.handle().pipe(
      tap(async () => {
        try {
          // Add rate limit headers to response
          await this.addRateLimitHeaders(request, response, config);
        } catch (error) {
          this.logger.warn('Failed to add rate limit headers', {
            error: error instanceof Error ? error.message : 'Unknown error',
            url: request.url,
            method: request.method,
          });
        }
      }),
    );
  }

  /**
   * Add rate limit headers to the response
   *
   * @param request - HTTP request object
   * @param response - HTTP response object
   * @param config - Rate limit headers configuration
   */
  private async addRateLimitHeaders(
    request: Request,
    response: Response,
    config: RateLimitHeadersConfig,
  ): Promise<void> {
    // Get rate limit information
    const rateLimitInfo = await this.getRateLimitInfo(request);

    if (!rateLimitInfo) {
      this.logger.debug('No rate limit information available', {
        url: request.url,
        method: request.method,
      });
      return;
    }

    // Add standard rate limit headers
    if (config.includeStandardHeaders) {
      this.addStandardHeaders(response, rateLimitInfo);
    }

    // Add extended headers with additional context
    if (config.includeExtendedHeaders) {
      this.addExtendedHeaders(response, rateLimitInfo);
    }

    this.logger.debug('Rate limit headers added', {
      limit: rateLimitInfo.limit,
      remaining: rateLimitInfo.remaining,
      resetTime: rateLimitInfo.resetTime.toISOString(),
      identifier: this.maskIdentifier(rateLimitInfo.identifier),
      url: request.url,
    });
  }

  /**
   * Add standard rate limit headers (RFC 6585 compliant)
   *
   * @param response - HTTP response object
   * @param info - Rate limit information
   */
  private addStandardHeaders(response: Response, info: RateLimitInfo): void {
    const resetTimeSeconds = Math.ceil(info.resetTime.getTime() / 1000);

    response.set({
      'X-RateLimit-Limit': info.limit.toString(),
      'X-RateLimit-Remaining': Math.max(0, info.remaining).toString(),
      'X-RateLimit-Reset': resetTimeSeconds.toString(),
    });

    // Add Retry-After header if rate limit exceeded
    if (info.remaining <= 0) {
      const retryAfter = Math.ceil(
        (info.resetTime.getTime() - Date.now()) / 1000,
      );
      response.set('Retry-After', Math.max(0, retryAfter).toString());
    }
  }

  /**
   * Add extended rate limit headers with additional context
   *
   * @param response - HTTP response object
   * @param info - Rate limit information
   */
  private addExtendedHeaders(response: Response, info: RateLimitInfo): void {
    const now = new Date();
    const windowStart = new Date(info.resetTime.getTime() - info.windowMs);

    response.set({
      'X-RateLimit-Reset-Date': info.resetTime.toISOString(),
      'X-RateLimit-Window': info.windowMs.toString(),
      'X-RateLimit-Window-Start': windowStart.toISOString(),
      'X-RateLimit-Policy': `${info.limit};w=${Math.floor(info.windowMs / 1000)}`,
      'X-RateLimit-Scope': this.getRateLimitScope(info.identifier),
    });

    // Add rate limit usage percentage
    const usagePercent = Math.round(
      ((info.limit - info.remaining) / info.limit) * 100,
    );
    response.set('X-RateLimit-Usage', `${usagePercent}%`);

    // Add storage information for debugging
    const storageStats = this.throttlerStorage.getStorageStats();
    response.set('X-RateLimit-Storage', storageStats.storageType);
  }

  /**
   * Get rate limit information for the current request
   *
   * @param request - HTTP request object
   * @returns Rate limit information or null if not available
   */
  private async getRateLimitInfo(
    request: Request,
  ): Promise<RateLimitInfo | null> {
    try {
      const identifier = this.generateIdentifier(request);
      const key = `throttle:default:${identifier}`;

      // Get current count from storage
      const currentCount = await this.throttlerStorage.get(key);

      // Get configuration
      const appConfig = this.configService.get('app', { infer: true })!;
      const limit = appConfig.rateLimitMaxRequests;
      const windowMs = appConfig.rateLimitWindowMs;

      // Calculate remaining requests
      const remaining = Math.max(0, limit - currentCount);

      // Calculate reset time (approximation based on window)
      const now = new Date();
      const resetTime = new Date(now.getTime() + windowMs);

      return {
        limit,
        remaining,
        resetTime,
        windowMs,
        identifier,
      };
    } catch (error) {
      this.logger.warn('Failed to get rate limit information', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Generate unique identifier for rate limiting
   *
   * @param request - HTTP request object
   * @returns Unique identifier
   */
  private generateIdentifier(request: Request): string {
    // Use user ID for authenticated requests
    const { user } = request as any;
    if (user?.id) {
      return `user:${user.id}`;
    }

    // Fall back to IP address for anonymous requests
    return `ip:${request.ip}`;
  }

  /**
   * Get rate limit scope description
   *
   * @param identifier - Rate limit identifier
   * @returns Scope description
   */
  private getRateLimitScope(identifier: string): string {
    if (identifier.startsWith('user:')) {
      return 'user';
    }
    if (identifier.startsWith('ip:')) {
      return 'ip';
    }
    return 'global';
  }

  /**
   * Mask sensitive identifier for logging
   *
   * @param identifier - Original identifier
   * @returns Masked identifier
   */
  private maskIdentifier(identifier: string): string {
    if (identifier.startsWith('user:')) {
      const userId = identifier.split(':')[1];
      if (userId && userId.length >= 12) {
        return `user:${userId.slice(0, 8)}...${userId.slice(-4)}`;
      }
      return `user:${userId || 'unknown'}`;
    }

    if (identifier.startsWith('ip:')) {
      const ip = identifier.split(':')[1];
      if (ip) {
        const parts = ip.split('.');
        if (parts.length === 4) {
          return `ip:${parts[0]}.${parts[1]}.xxx.xxx`;
        }
      }
    }

    return identifier;
  }

  /**
   * Get rate limit headers configuration for the current context
   *
   * @param context - Execution context
   * @returns Rate limit headers configuration
   */
  private getRateLimitHeadersConfig(
    context: ExecutionContext,
  ): RateLimitHeadersConfig {
    // Check for explicit configuration from decorator
    const explicitConfig =
      this.reflector.getAllAndOverride<RateLimitHeadersConfig>(
        RATE_LIMIT_HEADERS_KEY,
        [context.getHandler(), context.getClass()],
      );

    if (explicitConfig) {
      return { ...this.defaultConfig, ...explicitConfig };
    }

    return this.defaultConfig;
  }

  /**
   * Check if path should be skipped for rate limit headers
   *
   * @param path - Request path
   * @param config - Configuration
   * @returns True if path should be skipped
   */
  private shouldSkipPath(
    path: string,
    config: RateLimitHeadersConfig,
  ): boolean {
    if (!config.skipPaths || !path) {
      return false;
    }

    return config.skipPaths.some(skipPath => path.startsWith(skipPath));
  }

  /**
   * Get current rate limit statistics for monitoring
   *
   * @returns Rate limit statistics
   */
  getStatistics(): {
    storageStats: ReturnType<ThrottlerStorageService['getStorageStats']>;
    defaultConfig: RateLimitHeadersConfig;
  } {
    return {
      storageStats: this.throttlerStorage.getStorageStats(),
      defaultConfig: this.defaultConfig,
    };
  }
}

/**
 * Decorator to configure rate limit headers for specific endpoints
 *
 * @param config - Rate limit headers configuration
 * @returns Method decorator
 */
export function RateLimitHeaders(
  config: Partial<RateLimitHeadersConfig>,
): MethodDecorator {
  return (target, key, descriptor) => {
    if (descriptor.value) {
      Reflect.defineMetadata(RATE_LIMIT_HEADERS_KEY, config, descriptor.value);
    }
    return descriptor;
  };
}
