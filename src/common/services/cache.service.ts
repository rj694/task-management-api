import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

/**
 * Cache service providing a wrapper around cache-manager
 *
 * Features:
 * - Type-safe cache operations
 * - Automatic key prefixing
 * - Error handling with fallback
 * - TTL management
 * - Cache invalidation patterns
 * - Graceful degradation when cache is unavailable
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly isAvailable: boolean;

  constructor(
    @Optional() @Inject(CACHE_MANAGER) private readonly cacheManager?: Cache,
  ) {
    this.isAvailable = !!cacheManager;

    if (!this.isAvailable) {
      this.logger.warn(
        'Cache manager not available - cache operations will be no-ops. ' +
          'This may impact performance but the application will continue to function.',
      );
    } else {
      this.logger.log('Cache service initialised successfully');
    }
  }

  /**
   * Check if cache is available and configured
   */
  get available(): boolean {
    return this.isAvailable;
  }

  /**
   * Get a value from cache
   *
   * @param key - Cache key
   * @returns Cached value or undefined if not found
   */
  async get<T>(key: string): Promise<T | undefined> {
    if (!this.isAvailable || !this.cacheManager) {
      return undefined; // Return undefined when cache is not available
    }

    try {
      const value = await this.cacheManager.get<T>(key);
      if (value !== undefined) {
        this.logger.debug(`Cache hit for key: ${key}`);
      }
      return value;
    } catch (error) {
      this.logger.error(`Error getting cache key ${key}:`, error);
      return undefined;
    }
  }

  /**
   * Set a value in cache
   *
   * @param key - Cache key
   * @param value - Value to cache
   * @param ttl - Time to live in seconds (optional)
   */
  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    if (!this.isAvailable || !this.cacheManager) {
      return; // Silently return when cache is not available
    }

    try {
      await this.cacheManager.set(key, value, ttl ? ttl * 1000 : undefined);
      this.logger.debug(`Cache set for key: ${key}, TTL: ${ttl || 'default'}`);
    } catch (error) {
      this.logger.error(`Error setting cache key ${key}:`, error);
    }
  }

  /**
   * Delete a value from cache
   *
   * @param key - Cache key to delete
   */
  async del(key: string): Promise<void> {
    if (!this.isAvailable || !this.cacheManager) {
      return; // Silently return when cache is not available
    }

    try {
      await this.cacheManager.del(key);
      this.logger.debug(`Cache deleted for key: ${key}`);
    } catch (error) {
      this.logger.error(`Error deleting cache key ${key}:`, error);
    }
  }

  /**
   * Delete multiple keys matching a pattern
   *
   * @param pattern - Pattern to match keys (e.g., 'user:*')
   */
  async delByPattern(pattern: string): Promise<void> {
    if (!this.isAvailable || !this.cacheManager) {
      return; // Silently return when cache is not available
    }

    try {
      const { stores } = this.cacheManager;
      if (stores && stores.length > 0) {
        const store = stores[0] as {
          keys?: (pattern: string) => Promise<string[]>;
        };
        const keys = await store.keys?.(`${pattern}*`);
        if (keys && keys.length > 0) {
          await Promise.all(keys.map(key => this.del(key)));
          this.logger.debug(
            `Deleted ${keys.length} cache keys matching pattern: ${pattern}`,
          );
        }
      }
    } catch (error) {
      this.logger.error(`Error deleting cache pattern ${pattern}:`, error);
    }
  }

  /**
   * Clear all cache
   */
  async reset(): Promise<void> {
    if (!this.isAvailable || !this.cacheManager) {
      return; // Silently return when cache is not available
    }

    try {
      // Type guard to ensure reset method exists
      if (
        'reset' in this.cacheManager &&
        typeof this.cacheManager.reset === 'function'
      ) {
        await (
          this.cacheManager as Cache & { reset: () => Promise<void> }
        ).reset();
        this.logger.debug('Cache reset successfully');
      } else {
        this.logger.warn('Cache manager does not support reset operation');
      }
    } catch (error: unknown) {
      this.logger.error('Error resetting cache:', error);
    }
  }

  /**
   * Get or set cache value with callback
   *
   * @param key - Cache key
   * @param factory - Function to generate value if not cached
   * @param ttl - Time to live in seconds
   * @returns Cached or generated value
   */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttl?: number,
  ): Promise<T> {
    try {
      // Try to get from cache first
      const cached = await this.get<T>(key);
      if (cached !== undefined) {
        return cached;
      }

      // Generate value and cache it
      const value = await factory();
      await this.set(key, value, ttl);
      return value;
    } catch (error) {
      this.logger.error(`Error in getOrSet for key ${key}:`, error);
      // Fallback to factory function on error
      return factory();
    }
  }

  /**
   * Wrap a function with caching
   *
   * @param fn - Function to wrap
   * @param keyGenerator - Function to generate cache key from arguments
   * @param ttl - Time to live in seconds
   * @returns Wrapped function with caching
   */
  wrap<TArgs extends unknown[], TResult>(
    fn: (...args: TArgs) => Promise<TResult>,
    keyGenerator: (...args: TArgs) => string,
    ttl?: number,
  ): (...args: TArgs) => Promise<TResult> {
    return async (...args: TArgs): Promise<TResult> => {
      const key = keyGenerator(...args);
      return this.getOrSet(key, () => fn(...args), ttl);
    };
  }

  /**
   * Generate cache key for entities
   *
   * @param entityType - Type of entity (e.g., 'user', 'project')
   * @param id - Entity ID
   * @param suffix - Optional suffix for specific data
   * @returns Formatted cache key
   */
  static generateKey(entityType: string, id: string, suffix?: string): string {
    const parts = [entityType, id];
    if (suffix) {
      parts.push(suffix);
    }
    return parts.join(':');
  }

  /**
   * Generate cache key for list queries
   *
   * @param entityType - Type of entity
   * @param params - Query parameters
   * @returns Formatted cache key
   */
  static generateListKey(
    entityType: string,
    params: Record<string, unknown>,
  ): string {
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => `${key}=${String(params[key])}`)
      .join('&');
    return `${entityType}:list:${sortedParams}`;
  }
}
