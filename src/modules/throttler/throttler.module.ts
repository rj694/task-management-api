import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';

import { ThrottlerStorageService } from '../../common/services/throttler-storage.service';
import {
  ThrottlerConfigFactory,
  createThrottlerConfig,
} from '../../common/config/throttler.config';
import { EnhancedThrottlerGuard } from '../../common/guards/enhanced-throttler.guard';
import { RateLimitHeadersInterceptor } from '../../common/interceptors/rate-limit-headers.interceptor';
import type { Configuration } from '../../config';

/**
 * Enhanced Throttler Module
 *
 * Provides comprehensive rate limiting with Redis distributed storage.
 * This module organises all throttler-related components and provides
 * a unified interface for rate limiting across the application.
 *
 * Features:
 * - Redis-backed distributed rate limiting
 * - Enhanced throttler guard with better error handling
 * - Rate limit headers interceptor for transparency
 * - Configurable throttler policies
 * - Fallback to in-memory storage when Redis unavailable
 * - Comprehensive monitoring and metrics
 * - Production-ready error handling and logging
 *
 * Components:
 * - ThrottlerStorageService: Redis storage with fallback
 * - ThrottlerConfigFactory: Configuration management
 * - EnhancedThrottlerGuard: Advanced guard with headers
 * - RateLimitHeadersInterceptor: Transparent rate limit info
 */
@Module({
  imports: [
    ConfigModule, // For accessing application configuration

    // Configure ThrottlerModule with our enhanced Redis storage
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService<Configuration>) => {
        // Create storage service instance
        const storageService = new ThrottlerStorageService(configService);

        // Create configuration using our factory
        const config = createThrottlerConfig(configService);
        // Override storage with our custom Redis storage
        return {
          ...config,
          storage: storageService,
        };
      },
    }),
  ],
  providers: [
    // Core throttler services
    ThrottlerStorageService,
    ThrottlerConfigFactory,

    // Enhanced guard for better rate limiting
    EnhancedThrottlerGuard,

    // Interceptor for rate limit headers
    RateLimitHeadersInterceptor,
  ],
  exports: [
    // Export services for use in other modules
    ThrottlerStorageService,
    ThrottlerConfigFactory,
    EnhancedThrottlerGuard,
    RateLimitHeadersInterceptor,

    // Re-export ThrottlerModule for convenience
    ThrottlerModule,
  ],
})
export class ThrottlerModuleEnhanced {
  /**
   * Static method to configure the throttler module with custom options
   *
   * This allows other modules to import the throttler module with
   * specific configuration overrides.
   *
   * @param options - Custom throttler configuration options
   * @returns Configured dynamic module
   */
  static forRoot(options?: {
    enableExtendedHeaders?: boolean;
    skipPaths?: string[];
    customConfig?: Partial<Configuration>;
  }) {
    return {
      module: ThrottlerModuleEnhanced,
      providers: [
        ThrottlerStorageService,
        ThrottlerConfigFactory,
        EnhancedThrottlerGuard,
        {
          provide: RateLimitHeadersInterceptor,
          useFactory: (
            configService: ConfigService<Configuration>,
            storageService: ThrottlerStorageService,
          ) => {
            // Create interceptor with custom configuration
            const interceptor = new RateLimitHeadersInterceptor(
              null!, // Reflector will be injected
              configService,
              storageService,
            );
            return interceptor;
          },
          inject: [ConfigService, ThrottlerStorageService],
        },
      ],
      exports: [
        ThrottlerStorageService,
        ThrottlerConfigFactory,
        EnhancedThrottlerGuard,
        RateLimitHeadersInterceptor,
        ThrottlerModule,
      ],
    };
  }

  /**
   * Get throttler module health status
   *
   * Provides information about the current status of the throttler
   * module for monitoring and debugging purposes.
   *
   * @param storageService - Throttler storage service instance
   * @returns Health status information
   */
  static getHealthStatus(storageService: ThrottlerStorageService): {
    status: 'healthy' | 'degraded' | 'unhealthy';
    storage: ReturnType<ThrottlerStorageService['getStorageStats']>;
    timestamp: string;
  } {
    const storageStats = storageService.getStorageStats();

    let status: 'healthy' | 'degraded' | 'unhealthy';
    if (storageStats.redisAvailable && storageStats.storageType === 'redis') {
      status = 'healthy';
    } else if (storageStats.storageType === 'fallback') {
      status = 'degraded';
    } else {
      status = 'unhealthy';
    }

    return {
      status,
      storage: storageStats,
      timestamp: new Date().toISOString(),
    };
  }
}
