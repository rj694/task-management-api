import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

/**
 * Cache statistics tracking interface
 */
export interface CacheStatistics {
  hitCount: number;
  missCount: number;
  hitRate: number;
  totalRequests: number;
  averageResponseTime: number;
  keyCount: number;
  memoryUsage?: {
    used: number;
    peak: number;
    limit?: number;
  };
  connectionStatus: 'connected' | 'disconnected' | 'error';
  uptime: number;
}

/**
 * Cache key statistics interface
 */
export interface CacheKeyStats {
  key: string;
  hitCount: number;
  lastAccessed: Date;
  ttl: number;
  size?: number;
}

/**
 * Cache Statistics Service
 *
 * Provides cache performance monitoring and statistics tracking
 * for admin endpoints and operational monitoring.
 */
@Injectable()
export class CacheStatisticsService {
  private readonly logger = new Logger(CacheStatisticsService.name);
  private stats: CacheStatistics = {
    hitCount: 0,
    missCount: 0,
    hitRate: 0,
    totalRequests: 0,
    averageResponseTime: 0,
    keyCount: 0,
    connectionStatus: 'connected',
    uptime: Date.now(),
  };

  private readonly keyStats = new Map<string, CacheKeyStats>();
  private responseTimes: number[] = [];

  constructor(
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager: Cache | null,
  ) {
    void this.initializeStatistics();
  }

  /**
   * Initialise statistics tracking
   */
  private async initializeStatistics(): Promise<void> {
    try {
      // Test connection and get initial key count
      await this.updateKeyCount();
      this.stats.connectionStatus = 'connected';
      this.logger.log('Cache statistics service initialised');
    } catch (error) {
      this.stats.connectionStatus = 'error';
      this.logger.error('Failed to initialise cache statistics:', error);
    }
  }

  /**
   * Record a cache hit
   */
  recordHit(key: string, responseTime: number): void {
    this.stats.hitCount++;
    this.stats.totalRequests++;
    this.updateHitRate();
    this.recordResponseTime(responseTime);
    this.updateKeyStats(key, true);
  }

  /**
   * Record a cache miss
   */
  recordMiss(key: string, responseTime: number): void {
    this.stats.missCount++;
    this.stats.totalRequests++;
    this.updateHitRate();
    this.recordResponseTime(responseTime);
    this.updateKeyStats(key, false);
  }

  /**
   * Get current cache statistics
   */
  async getStatistics(): Promise<CacheStatistics> {
    await this.updateKeyCount();
    await this.updateMemoryUsage();

    return {
      ...this.stats,
      uptime: Date.now() - this.stats.uptime,
    };
  }

  /**
   * Get detailed key statistics
   */
  getKeyStatistics(limit = 50): CacheKeyStats[] {
    return Array.from(this.keyStats.values())
      .sort((a, b) => b.hitCount - a.hitCount)
      .slice(0, limit);
  }

  /**
   * Reset statistics
   */
  resetStatistics(): void {
    this.stats = {
      hitCount: 0,
      missCount: 0,
      hitRate: 0,
      totalRequests: 0,
      averageResponseTime: 0,
      keyCount: this.stats.keyCount,
      connectionStatus: this.stats.connectionStatus,
      uptime: Date.now(),
    };
    this.keyStats.clear();
    this.responseTimes = [];
    this.logger.log('Cache statistics reset');
  }

  /**
   * Check cache health
   */
  async checkCacheHealth(): Promise<{
    status: 'healthy' | 'unhealthy';
    responseTime: number;
    error?: string;
  }> {
    const start = Date.now();

    try {
      if (!this.cacheManager) {
        this.stats.connectionStatus = 'disconnected';
        return {
          status: 'unhealthy',
          responseTime: Date.now() - start,
          error: 'Cache manager not available',
        };
      }

      // Test cache operations
      const testKey = `health-check-${Date.now()}`;
      await this.cacheManager.set(testKey, 'test-value', 1);
      const value = await this.cacheManager.get(testKey);
      await this.cacheManager.del(testKey);

      const responseTime = Date.now() - start;

      if (value === 'test-value') {
        this.stats.connectionStatus = 'connected';
        return { status: 'healthy', responseTime };
      } else {
        throw new Error('Cache health check failed: value mismatch');
      }
    } catch (error) {
      this.stats.connectionStatus = 'error';
      return {
        status: 'unhealthy',
        responseTime: Date.now() - start,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Update hit rate calculation
   */
  private updateHitRate(): void {
    if (this.stats.totalRequests > 0) {
      this.stats.hitRate =
        (this.stats.hitCount / this.stats.totalRequests) * 100;
    }
  }

  /**
   * Record response time and update average
   */
  private recordResponseTime(responseTime: number): void {
    this.responseTimes.push(responseTime);

    // Keep only last 1000 response times for memory efficiency
    if (this.responseTimes.length > 1000) {
      this.responseTimes = this.responseTimes.slice(-500);
    }

    // Calculate rolling average
    const sum = this.responseTimes.reduce((acc, time) => acc + time, 0);
    this.stats.averageResponseTime = sum / this.responseTimes.length;
  }

  /**
   * Update key-specific statistics
   */
  private updateKeyStats(key: string, hit: boolean): void {
    const existing = this.keyStats.get(key);

    if (existing) {
      if (hit) {
        existing.hitCount++;
      }
      existing.lastAccessed = new Date();
    } else {
      this.keyStats.set(key, {
        key,
        hitCount: hit ? 1 : 0,
        lastAccessed: new Date(),
        ttl: -1, // TTL will be updated when we can query it
      });
    }
  }

  /**
   * Update current key count from cache
   */
  private async updateKeyCount(): Promise<void> {
    try {
      if (!this.cacheManager) {
        return;
      }
      const { stores } = this.cacheManager;
      if (stores && stores.length > 0) {
        const store = stores[0] as {
          keys?: () => Promise<string[]>;
        };

        if (store.keys) {
          const keys = await store.keys();
          this.stats.keyCount = keys.length;
        }
      }
    } catch (error) {
      this.logger.warn('Failed to update key count:', error);
    }
  }

  /**
   * Update memory usage statistics (if supported by cache store)
   */
  private async updateMemoryUsage(): Promise<void> {
    try {
      if (!this.cacheManager) {
        return;
      }
      const { stores } = this.cacheManager;
      if (stores && stores.length > 0) {
        const store = stores[0] as {
          store?: {
            memoryUsage?: () => Promise<{
              used: number;
              peak: number;
              limit?: number;
            }>;
          };
        };

        if (store.store?.memoryUsage) {
          this.stats.memoryUsage = await store.store.memoryUsage();
        }
      }
    } catch (_error) {
      // Memory usage not supported by this cache store
      this.logger.debug('Memory usage statistics not available');
    }
  }
}
