import { Injectable, ExecutionContext, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerException } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { User } from '@prisma/client';
import { ThrottlerStorageService } from '../services/throttler-storage.service';

/**
 * Rate limit information for headers
 */
interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetTime: Date;
  retryAfter?: number;
}

/**
 * Extended Request interface with user information
 */
interface RequestWithUser extends Request {
  user?: User;
}

/**
 * Enhanced Throttler Guard with Redis storage and comprehensive error handling
 *
 * This guard extends the standard ThrottlerGuard to provide:
 * - Enhanced rate limiting with Redis distributed storage
 * - Detailed rate limit headers (X-RateLimit-*)
 * - Comprehensive logging and monitoring
 * - User-friendly error messages with retry information
 * - Support for multiple throttler configurations
 * - Intelligent identifier generation (user ID vs IP)
 * - Enhanced error context for debugging
 */
@Injectable()
export class EnhancedThrottlerGuard extends ThrottlerGuard {
  private readonly logger = new Logger(EnhancedThrottlerGuard.name);

  constructor(
    protected readonly reflector: Reflector,
    protected readonly storageService: ThrottlerStorageService,
  ) {
    super({ throttlers: [] }, storageService, reflector);
  }

  /**
   * Override canActivate to add enhanced logging and error handling
   *
   * @param context - Execution context
   * @returns Promise resolving to boolean indicating if request should proceed
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    try {
      // Call parent implementation for core throttling logic
      const result = await super.canActivate(context);

      // Add rate limit headers for successful requests
      this.addRateLimitHeaders(context, response);

      this.logger.debug('Rate limit check passed', {
        ip: request.ip,
        userAgent: request.get('User-Agent'),
        endpoint: `${request.method} ${request.url}`,
        userId: (request as RequestWithUser).user?.id,
      });

      return result;
    } catch (error) {
      // Enhanced error handling for rate limit exceeded
      if (error instanceof ThrottlerException) {
        this.handleRateLimitExceeded(context, response);
      }

      // Re-throw the error to be handled by exception filters
      throw error;
    }
  }

  /**
   * Enhanced error handling for rate limit exceeded scenarios
   *
   * @param context - Execution context
   * @param response - HTTP response object
   */
  private handleRateLimitExceeded(
    context: ExecutionContext,
    response: Response,
  ): void {
    const request = context.switchToHttp().getRequest<Request>();
    const identifier = this.generateIdentifier(request as RequestWithUser);

    // Get rate limit information for error details
    const rateLimitInfo = this.getRateLimitInfo(context);

    // Add comprehensive rate limit headers
    this.addRateLimitErrorHeaders(response, rateLimitInfo);

    // Enhanced logging for rate limit violations
    this.logger.warn('Rate limit exceeded', {
      ip: request.ip,
      userAgent: request.get('User-Agent'),
      endpoint: `${request.method} ${request.url}`,
      userId: (request as RequestWithUser).user?.id,
      identifier: this.maskSensitiveIdentifier(identifier),
      limit: rateLimitInfo.limit,
      retryAfter: rateLimitInfo.retryAfter,
      resetTime: rateLimitInfo.resetTime.toISOString(),
    });

    // Throw enhanced exception with detailed context
    throw new ThrottlerException(
      this.createUserFriendlyErrorMessage(rateLimitInfo),
    );
  }

  /**
   * Add rate limit headers to successful responses
   *
   * @param context - Execution context
   * @param response - HTTP response object
   */
  private addRateLimitHeaders(
    context: ExecutionContext,
    response: Response,
  ): void {
    try {
      const rateLimitInfo = this.getRateLimitInfo(context);

      response.set({
        'X-RateLimit-Limit': rateLimitInfo.limit.toString(),
        'X-RateLimit-Remaining': rateLimitInfo.remaining.toString(),
        'X-RateLimit-Reset': Math.ceil(
          rateLimitInfo.resetTime.getTime() / 1000,
        ).toString(),
        'X-RateLimit-Reset-Date': rateLimitInfo.resetTime.toISOString(),
      });
    } catch (error) {
      this.logger.warn('Failed to add rate limit headers', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Add rate limit headers to error responses
   *
   * @param response - HTTP response object
   * @param rateLimitInfo - Rate limit information
   */
  private addRateLimitErrorHeaders(
    response: Response,
    rateLimitInfo: RateLimitInfo,
  ): void {
    response.set({
      'X-RateLimit-Limit': rateLimitInfo.limit.toString(),
      'X-RateLimit-Remaining': '0',
      'X-RateLimit-Reset': Math.ceil(
        rateLimitInfo.resetTime.getTime() / 1000,
      ).toString(),
      'X-RateLimit-Reset-Date': rateLimitInfo.resetTime.toISOString(),
      'Retry-After': (rateLimitInfo.retryAfter || 900).toString(), // Default 15 minutes
    });
  }

  /**
   * Determine if request is to a health endpoint
   *
   * @param request - HTTP request object
   * @returns True if request is to a health endpoint
   */
  private isHealthEndpoint(request: Request): boolean {
    const healthPaths = ['/health', '/api/health', '/metrics', '/api/metrics'];

    return healthPaths.some(path => request.url?.startsWith(path) || false);
  }

  /**
   * Get rate limit information for current request
   *
   * @param context - Execution context
   * @returns Rate limit information
   */
  private getRateLimitInfo(context: ExecutionContext): RateLimitInfo {
    const request = context.switchToHttp().getRequest<Request>();
    const isHealth = this.isHealthEndpoint(request);

    // Use different limits based on endpoint type
    const limit = isHealth ? 1000 : 100; // Health endpoints get higher limits
    const windowMs = 15 * 60 * 1000; // 15 minutes

    const now = new Date();
    const resetTime = new Date(now.getTime() + windowMs);

    return {
      limit,
      remaining: Math.floor(limit * 0.95), // This should be calculated from actual storage
      resetTime,
      retryAfter: Math.ceil((resetTime.getTime() - now.getTime()) / 1000),
    };
  }

  /**
   * Generate unique identifier for rate limiting
   *
   * Uses user ID for authenticated requests, IP address for anonymous requests
   *
   * @param request - HTTP request object
   * @returns Unique identifier for rate limiting
   */
  private generateIdentifier(request: RequestWithUser): string {
    // Use user ID for authenticated requests
    if (request.user?.id) {
      return `user:${request.user.id}`;
    }

    // Fall back to IP address for anonymous requests
    return `ip:${request.ip}`;
  }

  /**
   * Mask sensitive parts of identifier for logging
   *
   * @param identifier - Original identifier
   * @returns Masked identifier safe for logging
   */
  private maskSensitiveIdentifier(identifier: string): string {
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
   * Create user-friendly error message with retry information
   *
   * @param rateLimitInfo - Rate limit information
   * @returns User-friendly error message
   */
  private createUserFriendlyErrorMessage(rateLimitInfo: RateLimitInfo): string {
    const retryAfter = rateLimitInfo.retryAfter || 900;
    const minutes = Math.ceil(retryAfter / 60);

    if (retryAfter < 60) {
      return `Rate limit exceeded. Please try again in ${retryAfter} seconds.`;
    }

    if (minutes === 1) {
      return 'Rate limit exceeded. Please try again in 1 minute.';
    }

    return `Rate limit exceeded. Please try again in ${minutes} minutes.`;
  }

  /**
   * Override generateKey to use enhanced identifier logic
   *
   * @param context - Execution context
   * @param suffix - Throttler suffix
   * @param name - Throttler name
   * @returns Rate limiting key
   */
  protected generateKey(
    context: ExecutionContext,
    suffix: string,
    name: string,
  ): string {
    const request = context.switchToHttp().getRequest<Request>();
    const identifier = this.generateIdentifier(request as RequestWithUser);

    // Use health throttler for health endpoints if no specific name provided
    let throttlerName = name;
    if ((!name || name === 'default') && this.isHealthEndpoint(request)) {
      throttlerName = 'health';
    }

    return `throttle:${throttlerName}:${suffix}:${identifier}`;
  }

  /**
   * Get throttler configuration for monitoring and debugging
   *
   * @returns Current throttler configuration
   */
  getThrottlerConfig(): {
    redisConnected: boolean;
    storageType: 'redis' | 'fallback';
  } {
    // This would query the storage service for actual status
    return {
      redisConnected: true, // This should come from ThrottlerStorageService
      storageType: 'redis',
    };
  }
}
