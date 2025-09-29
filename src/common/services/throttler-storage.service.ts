import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Redis } from 'ioredis';
import type { Configuration, RedisConfiguration } from '../../config';

/**
 * Redis-backed storage service for NestJS Throttler
 *
 * Provides distributed rate limiting across multiple application instances
 * using Redis as the shared storage backend.
 *
 * Features:
 * - Shared rate limiting across multiple server instances
 * - Automatic key expiration to prevent memory leaks
 * - Graceful fallback to in-memory storage if Redis unavailable
 * - Connection pooling and resilience handling
 * - Proper cleanup on module destruction
 */
@Injectable()
export class ThrottlerStorageService
  implements ThrottlerStorage, OnModuleDestroy
{
  private readonly logger = new Logger(ThrottlerStorageService.name);
  private redis: Redis | null = null;
  private readonly keyPrefix: string;
  private readonly fallbackStorage = new Map<string, number>();
  private readonly isRedisAvailable: boolean = false;

  constructor(private readonly configService: ConfigService<Configuration>) {
    const redisConfig = this.configService.get('redis', { infer: true })!;
    this.keyPrefix = `${redisConfig.keyPrefix}throttle:`;

    this.initializeRedisConnection(redisConfig);
  }

  /**
   * Initialise Redis connection with error handling and fallback
   */
  private initializeRedisConnection(redisConfig: RedisConfiguration): void {
    try {
      this.redis = new Redis({
        host: redisConfig.host,
        port: redisConfig.port,
        password: redisConfig.password,
        db: Number(redisConfig.db ?? 0), // Use default DB for throttling (separate from queues)

        // Connection settings optimised for rate limiting
        connectTimeout: 5000, // 5 second connection timeout
        commandTimeout: 3000, // 3 second command timeout
        maxRetriesPerRequest: 3,
        lazyConnect: true, // Don't block startup on Redis connection
        enableReadyCheck: false,

        // Keep-alive settings
        family: 4,
        keepAlive: 30000,

        // Logging and error handling
        showFriendlyErrorStack: process.env.NODE_ENV === 'development',

        // Retry strategy for throttler operations (more aggressive than queues)
        retryStrategy: (times: number) => {
          if (times > 3) {
            this.logger.warn(
              'Redis connection failed for throttler, falling back to in-memory storage',
              { attempt: times, maxAttempts: 3 },
            );
            return null; // Give up and use in-memory fallback
          }

          const delay = Math.min(times * 100, 1000); // Max 1 second delay
          this.logger.warn('Redis throttler connection retry', {
            attempt: times,
            delayMs: delay,
          });
          return delay;
        },
      });

      // Redis event handlers
      this.redis.on('connect', () => {
        (this as any).isRedisAvailable = true;
        this.logger.log('Redis throttler storage connected successfully');

        // Clear fallback storage on successful connection
        this.fallbackStorage.clear();
      });

      this.redis.on('error', (error: Error) => {
        (this as any).isRedisAvailable = false;
        this.logger.warn('Redis throttler storage connection error', {
          error: error.message,
          errorType: error.name,
          fallbackActive: true,
        });
      });

      this.redis.on('close', () => {
        (this as any).isRedisAvailable = false;
        this.logger.warn(
          'Redis throttler storage connection closed, using fallback',
        );
      });
    } catch (error) {
      this.logger.error('Failed to initialise Redis for throttler storage', {
        error: error instanceof Error ? error.message : 'Unknown error',
        fallbackActive: true,
      });
    }
  }

  /**
   * Increment the counter for a given key and return the current count
   *
   * @param key - The throttling key (usually IP address or user ID)
   * @param ttl - Time-to-live in seconds
   * @returns Promise resolving to the current count for the key
   */
  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<{
    totalHits: number;
    timeToExpire: number;
    isBlocked: boolean;
    timeToBlockExpire: number;
  }> {
    const fullKey = `${this.keyPrefix}${key}`;

    if (this.redis && this.isRedisAvailable) {
      try {
        // Use Redis pipeline for atomic operations
        const pipeline = this.redis.pipeline();
        pipeline.incr(fullKey);
        pipeline.expire(fullKey, ttl);

        const results = await pipeline.exec();

        if (results && results[0] && results[0][1]) {
          const count = results[0][1] as number;
          const isBlocked = count > limit;

          this.logger.debug('Redis throttler increment', {
            key: fullKey,
            count,
            ttl,
            limit,
            isBlocked,
          });

          return {
            totalHits: count,
            timeToExpire: ttl * 1000, // Convert to milliseconds
            isBlocked,
            timeToBlockExpire: isBlocked ? ttl * 1000 : 0,
          };
        }
      } catch (error) {
        this.logger.warn('Redis throttler increment failed, using fallback', {
          key: fullKey,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Fallback to in-memory storage
    const count = this.incrementFallback(fullKey, ttl);
    const isBlocked = count > limit;

    return {
      totalHits: count,
      timeToExpire: ttl * 1000, // Convert to milliseconds
      isBlocked,
      timeToBlockExpire: isBlocked ? ttl * 1000 : 0,
    };
  }

  /**
   * Get the current count for a given key
   *
   * @param key - The throttling key
   * @returns Promise resolving to the current count (0 if key doesn't exist)
   */
  async get(key: string): Promise<number> {
    const fullKey = `${this.keyPrefix}${key}`;

    if (this.redis && this.isRedisAvailable) {
      try {
        const count = await this.redis.get(fullKey);
        const result = count ? parseInt(count, 10) : 0;

        this.logger.debug('Redis throttler get', {
          key: fullKey,
          count: result,
        });

        return result;
      } catch (error) {
        this.logger.warn('Redis throttler get failed, using fallback', {
          key: fullKey,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Fallback to in-memory storage
    return this.fallbackStorage.get(fullKey) || 0;
  }

  /**
   * Reset/delete the counter for a given key
   *
   * @param key - The throttling key to reset
   */
  async reset(key: string): Promise<void> {
    const fullKey = `${this.keyPrefix}${key}`;

    if (this.redis && this.isRedisAvailable) {
      try {
        await this.redis.del(fullKey);

        this.logger.debug('Redis throttler reset', {
          key: fullKey,
        });

        return;
      } catch (error) {
        this.logger.warn('Redis throttler reset failed, using fallback', {
          key: fullKey,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Fallback to in-memory storage
    this.fallbackStorage.delete(fullKey);
  }

  /**
   * Fallback increment implementation using in-memory Map
   */
  private incrementFallback(key: string, ttl: number): number {
    const current = this.fallbackStorage.get(key) || 0;
    const newCount = current + 1;

    this.fallbackStorage.set(key, newCount);

    // Set timeout to clean up expired keys
    setTimeout(() => {
      this.fallbackStorage.delete(key);
    }, ttl * 1000);

    this.logger.debug('Fallback throttler increment', {
      key,
      count: newCount,
      ttl,
      storageSize: this.fallbackStorage.size,
    });

    return newCount;
  }

  /**
   * Get storage statistics for monitoring
   */
  getStorageStats(): {
    redisAvailable: boolean;
    fallbackKeysCount: number;
    storageType: 'redis' | 'fallback';
  } {
    return {
      redisAvailable: this.isRedisAvailable,
      fallbackKeysCount: this.fallbackStorage.size,
      storageType: this.isRedisAvailable ? 'redis' : 'fallback',
    };
  }

  /**
   * Clean up Redis connection on module destruction
   */
  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
        this.logger.log('Redis throttler storage connection closed gracefully');
      } catch (error) {
        this.logger.warn('Error closing Redis throttler storage connection', {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Clear fallback storage
    this.fallbackStorage.clear();
  }
}
