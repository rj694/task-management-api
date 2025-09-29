import { SetMetadata, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

/**
 * Cache configuration options
 */
export interface CacheOptions {
  /**
   * Time to live in seconds
   */
  ttl?: number;

  /**
   * Cache key or function to generate cache key
   */
  key?: string | ((context: ExecutionContext) => string);

  /**
   * Whether to cache null/undefined values
   */
  cacheNullValues?: boolean;

  /**
   * Cache condition function
   */
  condition?: (context: ExecutionContext) => boolean;
}

/**
 * HTTP cache header configuration options
 */
export interface CacheHeaderOptions {
  /**
   * Time to live for HTTP cache headers in seconds
   */
  ttl?: number;

  /**
   * Whether to generate ETag header for conditional requests
   */
  etag?: boolean;

  /**
   * Custom cache control directives
   */
  cacheControl?: string;

  /**
   * Whether this endpoint supports conditional requests (If-None-Match)
   */
  conditional?: boolean;

  /**
   * Whether to add Vary header for content negotiation
   */
  vary?: string[];

  /**
   * Custom function to generate cache key for ETag
   */
  etagKeyGenerator?: (context: ExecutionContext) => string;

  /**
   * Condition function to determine if headers should be applied
   */
  condition?: (context: ExecutionContext) => boolean;
}

/**
 * Metadata keys for cache decorators
 */
export const CACHE_KEY_METADATA = 'cache:key';
export const CACHE_TTL_METADATA = 'cache:ttl';
export const CACHE_OPTIONS_METADATA = 'cache:options';
export const CACHE_EVICT_METADATA = 'cache:evict';
export const CACHE_EVICT_ALL_METADATA = 'cache:evict:all';
export const CACHE_HEADERS_METADATA = 'cache:headers';

/**
 * Decorator to cache method results
 *
 * @param options - Cache configuration options
 *
 * @example
 * ```typescript
 * @Cacheable({ ttl: 300 })
 * async findAll() {
 *   return this.projectRepository.findAll();
 * }
 * ```
 */
export const Cacheable = (options: CacheOptions = {}) => {
  return SetMetadata(CACHE_OPTIONS_METADATA, options);
};

/**
 * Decorator to set cache key for a method
 *
 * @param key - Cache key or function to generate key
 *
 * @example
 * ```typescript
 * @CacheKey('projects:all')
 * async findAll() {
 *   return this.projectRepository.findAll();
 * }
 * ```
 */
export const CacheKey = (
  key: string | ((context: ExecutionContext) => string),
) => {
  return SetMetadata(CACHE_KEY_METADATA, key);
};

/**
 * Decorator to set cache TTL for a method
 *
 * @param ttl - Time to live in seconds
 *
 * @example
 * ```typescript
 * @CacheTTL(300)
 * async findAll() {
 *   return this.projectRepository.findAll();
 * }
 * ```
 */
export const CacheTTL = (ttl: number) => {
  return SetMetadata(CACHE_TTL_METADATA, ttl);
};

/**
 * Decorator to evict cache after method execution
 *
 * @param key - Cache key or pattern to evict
 *
 * @example
 * ```typescript
 * @CacheEvict('projects:*')
 * async create(data: CreateProjectDto) {
 *   return this.projectRepository.create(data);
 * }
 * ```
 */
export const CacheEvict = (
  key: string | ((context: ExecutionContext) => string),
) => {
  return SetMetadata(CACHE_EVICT_METADATA, key);
};

/**
 * Decorator to evict all cache entries
 *
 * @example
 * ```typescript
 * @CacheEvictAll()
 * async clearAll() {
 *   // Clear all data
 * }
 * ```
 */
export const CacheEvictAll = () => {
  return SetMetadata(CACHE_EVICT_ALL_METADATA, true);
};

/**
 * Decorator to add HTTP cache headers to responses
 *
 * @param options - HTTP cache header configuration options
 *
 * @example
 * ```typescript
 * @CacheHeaders({ ttl: 300, etag: true })
 * @Get()
 * async findAll() {
 *   return this.projectService.findAll();
 * }
 * ```
 */
export const CacheHeaders = (options: CacheHeaderOptions = {}) => {
  return SetMetadata(CACHE_HEADERS_METADATA, options);
};

/**
 * Helper class to work with cache metadata
 */
export class CacheMetadata {
  constructor(private readonly reflector: Reflector) {}

  /**
   * Get cache options from metadata
   */
  getCacheOptions(context: ExecutionContext): CacheOptions | undefined {
    return this.reflector.getAllAndOverride<CacheOptions>(
      CACHE_OPTIONS_METADATA,
      [context.getHandler(), context.getClass()],
    );
  }

  /**
   * Get cache key from metadata
   */
  getCacheKey(
    context: ExecutionContext,
  ): string | ((context: ExecutionContext) => string) | undefined {
    return this.reflector.getAllAndOverride<
      string | ((context: ExecutionContext) => string)
    >(CACHE_KEY_METADATA, [context.getHandler(), context.getClass()]);
  }

  /**
   * Get cache TTL from metadata
   */
  getCacheTTL(context: ExecutionContext): number | undefined {
    return this.reflector.getAllAndOverride<number>(CACHE_TTL_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  /**
   * Get cache evict key from metadata
   */
  getCacheEvictKey(
    context: ExecutionContext,
  ): string | ((context: ExecutionContext) => string) | undefined {
    return this.reflector.getAllAndOverride<
      string | ((context: ExecutionContext) => string)
    >(CACHE_EVICT_METADATA, [context.getHandler(), context.getClass()]);
  }

  /**
   * Check if should evict all cache
   */
  shouldEvictAll(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(CACHE_EVICT_ALL_METADATA, [
        context.getHandler(),
        context.getClass(),
      ]) || false
    );
  }

  /**
   * Get cache header options from metadata
   */
  getCacheHeaderOptions(
    context: ExecutionContext,
  ): CacheHeaderOptions | undefined {
    return this.reflector.getAllAndOverride<CacheHeaderOptions>(
      CACHE_HEADERS_METADATA,
      [context.getHandler(), context.getClass()],
    );
  }

  /**
   * Generate cache key from context
   */
  static generateKeyFromContext(context: ExecutionContext): string {
    const request = context.switchToHttp().getRequest<Request>();
    const className = context.getClass().name;
    const methodName = context.getHandler().name;

    // Include query parameters in key for GET requests
    const queryParams = request.query ? JSON.stringify(request.query) : '';

    // Include route parameters
    const routeParams = request.params ? JSON.stringify(request.params) : '';

    return `${className}:${methodName}:${routeParams}:${queryParams}`;
  }
}
