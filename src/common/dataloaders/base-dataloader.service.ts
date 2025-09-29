import { Injectable, Scope } from '@nestjs/common';
import DataLoader from 'dataloader';
import { Logger } from '@nestjs/common';

/**
 * Base DataLoader service providing common functionality for batch loading
 *
 * This service is request-scoped to ensure DataLoaders are isolated per request,
 * preventing cache pollution between different requests or users.
 *
 * Features:
 * - Request-scoped lifecycle management
 * - Automatic batching of database queries
 * - Per-request caching
 * - Error handling and logging
 * - Performance tracking
 */
@Injectable({ scope: Scope.REQUEST })
export abstract class BaseDataLoaderService<K, V> {
  protected readonly logger: Logger;
  protected dataLoader: DataLoader<K, V>;

  constructor(name: string) {
    this.logger = new Logger(name);
    this.dataLoader = new DataLoader<K, V>(
      this.batchLoadFn.bind(this),
      this.getDataLoaderOptions(),
    );
  }

  /**
   * Abstract method to be implemented by child classes
   * Performs the actual batch loading of entities
   */
  protected abstract batchLoadFn(keys: readonly K[]): Promise<(V | Error)[]>;

  /**
   * Get DataLoader configuration options
   * Can be overridden by child classes for custom configuration
   */
  protected getDataLoaderOptions(): DataLoader.Options<K, V> {
    return {
      // Maximum number of items to batch together
      maxBatchSize: 100,

      // Batch scheduling function - use process.nextTick for immediate batching
      batchScheduleFn: callback => process.nextTick(callback),

      // Cache results within the request lifecycle
      cache: true,

      // Custom cache key function if needed
      cacheKeyFn: (key: K) => String(key) as K,
    };
  }

  /**
   * Load a single item
   */
  async load(key: K): Promise<V> {
    try {
      const startTime = Date.now();
      const result = await this.dataLoader.load(key);
      const duration = Date.now() - startTime;

      if (duration > 100) {
        this.logger.debug(
          `Slow load detected: ${duration}ms for key ${String(key)}`,
        );
      }

      return result;
    } catch (error) {
      this.logger.error(`Error loading key ${String(key)}:`, error);
      throw error;
    }
  }

  /**
   * Load multiple items
   */
  async loadMany(keys: K[]): Promise<(V | Error)[]> {
    try {
      const startTime = Date.now();
      const results = await this.dataLoader.loadMany(keys);
      const duration = Date.now() - startTime;

      if (duration > 200) {
        this.logger.debug(
          `Slow batch load detected: ${duration}ms for ${keys.length} keys`,
        );
      }

      return results;
    } catch (error) {
      this.logger.error(`Error loading ${keys.length} keys:`, error);
      throw error;
    }
  }

  /**
   * Clear a specific item from the cache
   */
  clear(key: K): void {
    this.dataLoader.clear(key);
  }

  /**
   * Clear all items from the cache
   */
  clearAll(): void {
    this.dataLoader.clearAll();
  }

  /**
   * Prime the cache with a specific value
   */
  prime(key: K, value: V): void {
    this.dataLoader.prime(key, value);
  }

  /**
   * Helper method to handle missing entities
   * Returns an Error for missing items to maintain array order
   */
  protected handleMissingEntities<T>(
    keys: readonly K[],
    entities: T[],
    getKey: (entity: T) => K,
  ): (T | Error)[] {
    const entityMap = new Map<K, T>();

    // Build a map of found entities
    for (const entity of entities) {
      entityMap.set(getKey(entity), entity);
    }

    // Return entities in the same order as keys, with Errors for missing items
    return keys.map(key => {
      const entity = entityMap.get(key);
      if (!entity) {
        return new Error(`Entity not found for key: ${String(key)}`);
      }
      return entity;
    });
  }

  /**
   * Helper method to log batch statistics
   */
  protected logBatchStats(keys: readonly K[], results: (V | Error)[]): void {
    const errors = results.filter(r => r instanceof Error);
    if (errors.length > 0) {
      this.logger.debug(
        `Batch load: ${keys.length} requested, ${errors.length} errors`,
      );
    }
  }
}
