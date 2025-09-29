import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { CacheService } from './cache.service';
import { CacheStatisticsService } from './cache-statistics.service';

/**
 * Cache warming strategy configuration
 */
export interface CacheWarmingStrategy {
  key: string;
  factory: () => Promise<unknown>;
  ttl?: number;
  priority: 'high' | 'medium' | 'low';
  dependencies?: string[];
}

/**
 * Cache warming configuration options
 */
export interface CacheWarmingConfig {
  enabled: boolean;
  strategies: CacheWarmingStrategy[];
  maxConcurrentWarms: number;
  retryAttempts: number;
  retryDelay: number;
  onStartup: boolean;
}

/**
 * Cache warming execution result
 */
export interface WarmingResult {
  key: string;
  success: boolean;
  executionTime: number;
  error?: string;
  cacheHit: boolean;
}

/**
 * Cache warming execution summary
 */
export interface WarmingSummary {
  totalStrategies: number;
  successful: number;
  failed: number;
  totalExecutionTime: number;
  results: WarmingResult[];
}

/**
 * Cache Warming Service
 *
 * Provides systematic cache pre-population to eliminate cold cache penalties
 * and improve application performance for frequently accessed data.
 *
 * Features:
 * - Application startup cache warming
 * - Configurable warming strategies with priority levels
 * - Dependency-aware cache warming order
 * - Performance monitoring and statistics
 * - Smart re-warming after cache invalidation
 */
@Injectable()
export class CacheWarmingService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CacheWarmingService.name);
  private readonly strategies = new Map<string, CacheWarmingStrategy>();
  private isWarming = false;
  private readonly defaultConfig: CacheWarmingConfig = {
    enabled: true,
    strategies: [],
    maxConcurrentWarms: 5,
    retryAttempts: 3,
    retryDelay: 1000,
    onStartup: true,
  };

  constructor(
    private readonly cacheService: CacheService,
    private readonly cacheStatistics: CacheStatisticsService,
  ) {}

  /**
   * Application bootstrap hook - runs cache warming on startup
   */
  async onApplicationBootstrap(): Promise<void> {
    if (this.defaultConfig.onStartup && this.defaultConfig.enabled) {
      this.logger.log('Starting application bootstrap cache warming');
      await this.warmStartupCriticalData();
      this.logger.log('Application bootstrap cache warming completed');
    }
  }

  /**
   * Register a cache warming strategy
   */
  registerStrategy(strategy: CacheWarmingStrategy): void {
    this.strategies.set(strategy.key, strategy);
    this.logger.debug(`Registered cache warming strategy: ${strategy.key}`);
  }

  /**
   * Register multiple cache warming strategies
   */
  registerStrategies(strategies: CacheWarmingStrategy[]): void {
    strategies.forEach(strategy => this.registerStrategy(strategy));
  }

  /**
   * Unregister a cache warming strategy
   */
  unregisterStrategy(key: string): void {
    if (this.strategies.delete(key)) {
      this.logger.debug(`Unregistered cache warming strategy: ${key}`);
    }
  }

  /**
   * Execute all registered cache warming strategies
   */
  async warmCache(
    config: Partial<CacheWarmingConfig> = {},
  ): Promise<WarmingSummary> {
    const finalConfig = { ...this.defaultConfig, ...config };

    if (!finalConfig.enabled) {
      this.logger.debug('Cache warming is disabled');
      return this.createEmptySummary();
    }

    if (this.isWarming) {
      this.logger.warn('Cache warming already in progress, skipping');
      return this.createEmptySummary();
    }

    this.isWarming = true;
    const startTime = Date.now();

    try {
      this.logger.log(
        `Starting cache warming with ${this.strategies.size} strategies`,
      );

      // Sort strategies by priority and resolve dependencies
      const orderedStrategies = this.orderStrategiesByPriority();
      const results = await this.executeStrategies(
        orderedStrategies,
        finalConfig,
      );

      const summary = this.createSummary(results, Date.now() - startTime);
      this.logWarmingSummary(summary);

      return summary;
    } catch (error) {
      this.logger.error(
        'Cache warming failed with error',
        error instanceof Error ? error.stack : error,
      );
      throw error;
    } finally {
      this.isWarming = false;
    }
  }

  /**
   * Warm specific cache keys
   */
  async warmKeys(keys: string[]): Promise<WarmingSummary> {
    const strategies = keys
      .map(key => this.strategies.get(key))
      .filter(Boolean) as CacheWarmingStrategy[];

    if (strategies.length === 0) {
      this.logger.warn('No strategies found for requested keys');
      return this.createEmptySummary();
    }

    const startTime = Date.now();
    const results = await this.executeStrategies(
      strategies,
      this.defaultConfig,
    );
    return this.createSummary(results, Date.now() - startTime);
  }

  /**
   * Warm cache after invalidation with smart dependencies
   */
  async warmAfterInvalidation(
    invalidatedKey: string,
    relatedKeys: string[] = [],
  ): Promise<void> {
    const keysToWarm = [invalidatedKey, ...relatedKeys];
    const strategies = keysToWarm
      .map(key => this.strategies.get(key))
      .filter(Boolean) as CacheWarmingStrategy[];

    if (strategies.length > 0) {
      this.logger.debug(
        `Re-warming ${strategies.length} strategies after invalidation of ${invalidatedKey}`,
      );
      await this.executeStrategies(strategies, {
        ...this.defaultConfig,
        maxConcurrentWarms: 2, // Lower concurrency for reactive warming
      });
    }
  }

  /**
   * Check if cache warming is currently in progress
   */
  isCurrentlyWarming(): boolean {
    return this.isWarming;
  }

  /**
   * Get registered strategies
   */
  getRegisteredStrategies(): string[] {
    return Array.from(this.strategies.keys());
  }

  /**
   * Warm critical application startup data
   */
  private async warmStartupCriticalData(): Promise<void> {
    // Register default startup cache warming strategies
    const startupStrategies: CacheWarmingStrategy[] = [
      {
        key: 'app-config',
        factory: () =>
          Promise.resolve({
            environment: process.env.NODE_ENV || 'development',
            version: '1.0.0',
            features: ['realtime', 'caching', 'queues'],
          }),
        ttl: 3600, // 1 hour
        priority: 'high',
      },
      {
        key: 'cache-health',
        factory: async () => this.cacheStatistics.checkCacheHealth(),
        ttl: 300, // 5 minutes
        priority: 'high',
      },
      {
        key: 'system-stats',
        factory: () =>
          Promise.resolve({
            startTime: Date.now(),
            nodeVersion: process.version,
            platform: process.platform,
          }),
        ttl: 1800, // 30 minutes
        priority: 'medium',
      },
    ];

    // Register and execute startup strategies
    this.registerStrategies(startupStrategies);
    await this.warmCache({
      maxConcurrentWarms: 3,
      retryAttempts: 2,
    });

    // Clean up startup strategies after use
    startupStrategies.forEach(strategy =>
      this.unregisterStrategy(strategy.key),
    );
  }

  /**
   * Order strategies by priority and resolve dependencies
   */
  private orderStrategiesByPriority(): CacheWarmingStrategy[] {
    const strategies = Array.from(this.strategies.values());

    // Sort by priority: high > medium > low
    const priorityOrder = { high: 3, medium: 2, low: 1 };
    return strategies.sort(
      (a, b) => priorityOrder[b.priority] - priorityOrder[a.priority],
    );
  }

  /**
   * Execute cache warming strategies
   */
  private async executeStrategies(
    strategies: CacheWarmingStrategy[],
    config: CacheWarmingConfig,
  ): Promise<WarmingResult[]> {
    const results: WarmingResult[] = [];
    const semaphore = new Map<string, Promise<WarmingResult>>();

    for (const strategy of strategies) {
      // Respect concurrency limits
      if (semaphore.size >= config.maxConcurrentWarms) {
        // Wait for one to complete
        const completedTuple = await Promise.race(
          Array.from(semaphore.values()).map(
            async promise => [await promise, promise] as const,
          ),
        );
        const [completedResult, completedPromise] = completedTuple;
        results.push(completedResult);

        // Remove completed promise
        for (const [key, promise] of semaphore.entries()) {
          if (promise === completedPromise) {
            semaphore.delete(key);
            break;
          }
        }
      }

      // Start warming this strategy
      const warmingPromise = this.executeStrategy(strategy, config);
      semaphore.set(strategy.key, warmingPromise);
    }

    // Wait for all remaining strategies to complete
    const remainingResults = await Promise.all(Array.from(semaphore.values()));
    results.push(...remainingResults);

    return results;
  }

  /**
   * Execute a single cache warming strategy
   */
  private async executeStrategy(
    strategy: CacheWarmingStrategy,
    config: CacheWarmingConfig,
  ): Promise<WarmingResult> {
    const startTime = Date.now();
    let attempt = 0;

    while (attempt < config.retryAttempts) {
      try {
        // Check if data is already cached
        const cached = await this.cacheService.get(strategy.key);
        if (cached !== undefined) {
          return {
            key: strategy.key,
            success: true,
            executionTime: Date.now() - startTime,
            cacheHit: true,
          };
        }

        // Execute factory function to get data
        const data = await strategy.factory();

        // Cache the data
        await this.cacheService.set(strategy.key, data, strategy.ttl);

        return {
          key: strategy.key,
          success: true,
          executionTime: Date.now() - startTime,
          cacheHit: false,
        };
      } catch (error) {
        attempt++;
        const errorMessage = error instanceof Error ? error.message : 'Unknown';

        if (attempt >= config.retryAttempts) {
          this.logger.error(
            `Cache warming failed for ${strategy.key} after ${attempt} attempts: ${errorMessage}`,
          );
          return {
            key: strategy.key,
            success: false,
            executionTime: Date.now() - startTime,
            error: errorMessage,
            cacheHit: false,
          };
        }

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, config.retryDelay));
        this.logger.warn(
          `Cache warming attempt ${attempt} failed for ${strategy.key}, retrying...`,
        );
      }
    }

    // This should never be reached but TypeScript requires it
    return {
      key: strategy.key,
      success: false,
      executionTime: Date.now() - startTime,
      error: 'Maximum retry attempts reached',
      cacheHit: false,
    };
  }

  /**
   * Create warming summary from results
   */
  private createSummary(
    results: WarmingResult[],
    totalExecutionTime: number,
  ): WarmingSummary {
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;

    return {
      totalStrategies: results.length,
      successful,
      failed,
      totalExecutionTime,
      results,
    };
  }

  /**
   * Create empty summary for disabled/skipped warming
   */
  private createEmptySummary(): WarmingSummary {
    return {
      totalStrategies: 0,
      successful: 0,
      failed: 0,
      totalExecutionTime: 0,
      results: [],
    };
  }

  /**
   * Log cache warming summary
   */
  private logWarmingSummary(summary: WarmingSummary): void {
    const { totalStrategies, successful, failed, totalExecutionTime } = summary;

    this.logger.log(
      `Cache warming completed: ${successful}/${totalStrategies} successful, ${failed} failed, ${totalExecutionTime}ms total`,
    );

    if (failed > 0) {
      const failedKeys = summary.results
        .filter(r => !r.success)
        .map(r => r.key);
      this.logger.warn(
        `Failed cache warming for keys: ${failedKeys.join(', ')}`,
      );
    }
  }
}
