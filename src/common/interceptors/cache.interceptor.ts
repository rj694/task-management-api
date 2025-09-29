import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { CacheService } from '../services/cache.service';
import { CacheMetadata } from '../decorators/cache.decorator';

/**
 * Interceptor for automatic caching of HTTP responses
 *
 * Features:
 * - Automatic cache key generation
 * - TTL configuration per endpoint
 * - Cache eviction support
 * - Conditional caching
 * - Request-based cache keys
 */
@Injectable()
export class CacheInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CacheInterceptor.name);
  private readonly cacheMetadata: CacheMetadata;

  constructor(
    private readonly cacheService: CacheService,
    private readonly reflector: Reflector,
  ) {
    this.cacheMetadata = new CacheMetadata(reflector);
  }

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    // Check if caching is enabled for this handler
    const cacheOptions = this.cacheMetadata.getCacheOptions(context);
    const cacheKey = this.cacheMetadata.getCacheKey(context);
    const cacheTTL = this.cacheMetadata.getCacheTTL(context);
    const evictKey = this.cacheMetadata.getCacheEvictKey(context);
    const shouldEvictAll = this.cacheMetadata.shouldEvictAll(context);

    // Handle cache eviction
    if (shouldEvictAll) {
      await this.cacheService.reset();
      this.logger.debug('Evicted all cache entries');
    } else if (evictKey) {
      const key = typeof evictKey === 'function' ? evictKey(context) : evictKey;
      if (key.includes('*')) {
        await this.cacheService.delByPattern(key.replace('*', ''));
      } else {
        await this.cacheService.del(key);
      }
      this.logger.debug(`Evicted cache for key/pattern: ${key}`);
    }

    // If no cache options, proceed without caching
    if (!cacheOptions && !cacheKey && !cacheTTL) {
      return next.handle();
    }

    // Check cache condition
    if (cacheOptions?.condition && !cacheOptions.condition(context)) {
      return next.handle();
    }

    // Generate cache key
    const finalCacheKey = this.generateCacheKey(context, cacheKey);

    // Try to get from cache
    const cachedValue = await this.cacheService.get(finalCacheKey);
    if (cachedValue !== undefined) {
      this.logger.debug(`Cache hit for key: ${finalCacheKey}`);
      return of(cachedValue);
    }

    // Get TTL from options or metadata
    const ttl = cacheOptions?.ttl || cacheTTL;

    // Execute handler and cache result
    return next.handle().pipe(
      tap(response => {
        // Check if we should cache null/undefined values
        if (response === null || response === undefined) {
          if (!cacheOptions?.cacheNullValues) {
            return;
          }
        }

        // Cache the response
        void this.cacheService.set(finalCacheKey, response, ttl);
        this.logger.debug(
          `Cached response for key: ${finalCacheKey}, TTL: ${ttl || 'default'}`,
        );
      }),
    );
  }

  /**
   * Generate cache key based on context and configuration
   */
  private generateCacheKey(
    context: ExecutionContext,
    keyConfig?: string | ((context: ExecutionContext) => string),
  ): string {
    if (keyConfig) {
      return typeof keyConfig === 'function' ? keyConfig(context) : keyConfig;
    }

    // Default key generation
    return CacheMetadata.generateKeyFromContext(context);
  }
}
