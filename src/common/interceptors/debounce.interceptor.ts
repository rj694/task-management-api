import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { Request } from 'express';
import Redis from 'ioredis';

import {
  DEBOUNCE_METADATA,
  DebounceOptions,
  DebounceUtils,
} from '../decorators/debounce.decorator';

/**
 * Request Debouncing Interceptor
 *
 * Prevents duplicate requests within a specified time window using Redis.
 * When a request comes in, it checks if a similar request was made recently.
 * If yes, it returns a 429 Too Many Requests error.
 * If no, it allows the request and stores a marker in Redis.
 *
 * Features:
 * - Redis-based request tracking for scalability
 * - Customisable debounce windows per endpoint
 * - Support for different key generation strategies
 * - Configurable error messages and skip conditions
 * - Automatic cleanup of expired keys
 * - Request body and query parameter inclusion options
 */
@Injectable()
export class DebounceInterceptor implements NestInterceptor {
  private readonly logger = new Logger(DebounceInterceptor.name);
  private readonly redis: Redis;

  constructor(private readonly reflector: Reflector) {
    // Initialise Redis connection
    // Using environment variable or default to localhost
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      enableReadyCheck: false,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });

    this.redis.on('error', error => {
      this.logger.error('Redis connection error in DebounceInterceptor', error);
    });

    this.redis.on('connect', () => {
      this.logger.log('Redis connected for DebounceInterceptor');
    });
  }

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<Request>();

    // Get debounce configuration from decorator
    const options = this.reflector.getAllAndOverride<DebounceOptions>(
      DEBOUNCE_METADATA,
      [context.getHandler(), context.getClass()],
    );

    // If no debounce configuration, proceed without debouncing
    if (!options) {
      return next.handle();
    }

    // Check if we should skip debouncing
    if (options.skipIf && options.skipIf(context)) {
      return next.handle();
    }

    try {
      await this.checkDebounce(request, context, options);
      return next.handle();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      // Log Redis errors but don't block requests
      this.logger.warn('Debounce check failed, allowing request', error);
      return next.handle();
    }
  }

  private async checkDebounce(
    request: Request,
    context: ExecutionContext,
    options: DebounceOptions,
  ): Promise<void> {
    // Generate debounce key
    const key = await this.generateDebounceKey(request, context, options);

    // Check if request is within debounce window
    const exists = await this.redis.exists(key);

    if (exists) {
      const ttl = await this.redis.ttl(key);

      this.logger.debug('Request debounced', {
        key,
        ttl,
        endpoint: `${request.method} ${request.url}`,
        userId: DebounceUtils.extractUserId(request as any),
      });

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message:
            options.message ||
            'Request too frequent. Please wait before retrying.',
          error: 'Too Many Requests',
          retryAfter: ttl > 0 ? ttl : Math.ceil(options.windowMs! / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Set debounce marker with expiration
    const windowSeconds = Math.ceil(options.windowMs! / 1000);
    await this.redis.setex(key, windowSeconds, Date.now().toString());

    this.logger.debug('Request debounce marker set', {
      key,
      windowSeconds,
      endpoint: `${request.method} ${request.url}`,
      userId: DebounceUtils.extractUserId(request as any),
    });
  }

  private async generateDebounceKey(
    request: Request,
    context: ExecutionContext,
    options: DebounceOptions,
  ): Promise<string> {
    // Use custom key generator if provided
    if (options.keyGenerator) {
      return options.keyGenerator(context);
    }

    // Generate default key
    const { method } = request;
    const path = DebounceUtils.cleanPath(request.route?.path || request.path);
    const userId = DebounceUtils.extractUserId(request as any);
    const query = options.includeQuery
      ? (request.query as Record<string, unknown>)
      : undefined;
    const body = options.includeBody
      ? (request.body as Record<string, unknown>)
      : undefined;

    return DebounceUtils.generateDefaultKey(
      method,
      path,
      userId,
      query,
      body,
      options,
    );
  }

  /**
   * Manually clear debounce for a specific key
   * Useful for testing or administrative purposes
   */
  async clearDebounce(key: string): Promise<void> {
    await this.redis.del(key);
    this.logger.debug(`Manually cleared debounce key: ${key}`);
  }

  /**
   * Get remaining TTL for a debounce key
   */
  async getDebounceStatus(
    key: string,
  ): Promise<{ active: boolean; ttl?: number }> {
    const ttl = await this.redis.ttl(key);
    return {
      active: ttl > 0,
      ttl: ttl > 0 ? ttl : undefined,
    };
  }

  /**
   * Clean up expired debounce keys (maintenance operation)
   * Note: Redis automatically expires keys, but this can be used for manual cleanup
   */
  async cleanup(): Promise<void> {
    const keys = await this.redis.keys('debounce:*');
    let cleanedCount = 0;

    for (const key of keys) {
      const ttl = await this.redis.ttl(key);
      if (ttl <= 0) {
        await this.redis.del(key);
        cleanedCount++;
      }
    }

    this.logger.log(`Cleaned up ${cleanedCount} expired debounce keys`);
  }
}
