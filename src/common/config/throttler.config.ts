import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions, ThrottlerOptions } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { Configuration } from '../../config';

/**
 * Type for the object variant of ThrottlerModuleOptions
 * Extracts the object type from the union to ensure proper typing
 */
type ThrottlerConfigObject = Extract<
  ThrottlerModuleOptions,
  { throttlers: ThrottlerOptions[] }
>;

/**
 * Type guard to determine if ThrottlerModuleOptions is an array variant
 *
 * The ThrottlerModuleOptions type is a union that can be either:
 * - Array<ThrottlerOptions> (direct array)
 * - Object with throttlers property (plus other optional properties)
 *
 * @param options - The throttler options to check
 * @returns True if options is the array variant, false if it's the object variant
 */
function isThrottlerOptionsArray(
  options: ThrottlerModuleOptions,
): options is Array<ThrottlerOptions> {
  return Array.isArray(options);
}

/**
 * Safely extracts throttler options array from either union variant
 *
 * Handles both possible types in the ThrottlerModuleOptions union:
 * - If array variant: returns the array directly
 * - If object variant: returns the throttlers property array
 *
 * @param options - The throttler module options
 * @returns Array of throttler options, or empty array if none found
 */
function extractThrottlerOptions(
  options: ThrottlerModuleOptions,
): Array<ThrottlerOptions> {
  if (isThrottlerOptionsArray(options)) {
    return options;
  }
  return options.throttlers || [];
}

/**
 * Enhanced throttler configuration factory
 *
 * Provides distributed rate limiting with Redis storage using the
 * official @nest-lab/throttler-storage-redis package.
 *
 * Features:
 * - Redis-backed distributed storage
 * - Multiple rate limit configurations (standard, strict, burst)
 * - Path-based skip logic for health checks and monitoring
 * - Comprehensive logging and monitoring
 * - Production-ready error handling
 */
@Injectable()
export class ThrottlerConfigFactory {
  private readonly logger = new Logger(ThrottlerConfigFactory.name);

  constructor(private readonly configService: ConfigService<Configuration>) {}

  /**
   * Create throttler configuration with Redis storage
   *
   * @returns Throttler module configuration with distributed storage
   */
  createThrottlerConfig(): ThrottlerConfigObject {
    const appConfig = this.configService.get('app', { infer: true })!;
    const redisConfig = this.configService.get('redis', { infer: true })!;

    this.logger.log('Configuring throttler with Redis storage', {
      rateLimitWindow: appConfig.rateLimitWindowMs,
      rateLimitRequests: appConfig.rateLimitMaxRequests,
      redisHost: redisConfig.host,
      redisPort: redisConfig.port,
      redisKeyPrefix: redisConfig.keyPrefix,
    });

    // Create Redis storage instance
    const storage = new ThrottlerStorageRedisService({
      host: redisConfig.host,
      port: redisConfig.port,
      password: redisConfig.password,
      db: redisConfig.db,
      keyPrefix: `${redisConfig.keyPrefix}throttle:`,
    });

    // Multiple throttler configurations for different scenarios
    const throttlers: ThrottlerOptions[] = [
      // Standard API throttling (existing configuration)
      {
        name: 'default',
        ttl: appConfig.rateLimitWindowMs,
        limit: appConfig.rateLimitMaxRequests,
      },
      // Stricter limits for authentication endpoints
      {
        name: 'auth',
        ttl: 15 * 60 * 1000, // 15 minutes
        limit: 20, // Lower limit for auth endpoints
      },
      // Burst protection for high-frequency operations
      {
        name: 'burst',
        ttl: 60 * 1000, // 1 minute window
        limit: 10, // Short burst limit
      },
      // Generous limits for health and monitoring endpoints
      {
        name: 'health',
        ttl: appConfig.healthRateLimitWindowMs,
        limit: appConfig.healthRateLimitMaxRequests,
      },
    ];

    return {
      storage,
      throttlers,

      // Enhanced skip logic with logging
      skipIf: context => {
        const request = context.switchToHttp().getRequest<{
          url: string;
          method: string;
          ip: string;
        }>();

        // Only skip documentation endpoints in development
        // Health endpoints now use the health throttler instead of being skipped
        const skipPaths = ['/swagger', '/docs', '/favicon.ico'];

        const shouldSkip = skipPaths.some(
          path => request.url?.startsWith(path) || false,
        );

        if (shouldSkip) {
          this.logger.debug(
            'Skipping rate limiting for documentation endpoint',
            {
              url: request.url,
              method: request.method,
              ip: request.ip,
            },
          );
        }

        return shouldSkip;
      },

      // Advanced configuration options
      errorMessage: 'Rate limit exceeded. Please try again later.',

      // Custom key generator for more granular control
      generateKey: (context, suffix, name) => {
        const request = context.switchToHttp().getRequest<{
          ip: string;
          user?: { id: string };
          url: string;
        }>();

        // Determine appropriate throttler based on endpoint
        let trackerName = name || 'default';

        // Use health throttler for health endpoints
        const healthPaths = [
          '/health',
          '/api/health',
          '/metrics',
          '/api/metrics',
        ];

        const isHealthEndpoint = healthPaths.some(
          path => request.url?.startsWith(path) || false,
        );

        if (isHealthEndpoint && (!name || name === 'default')) {
          trackerName = 'health';
        }

        // Use user ID for authenticated requests, IP for anonymous
        const identifier = request.user?.id || request.ip;

        return `throttle:${trackerName}:${identifier}:${suffix}`;
      },
    };
  }

  /**
   * Create context-aware throttler configuration
   *
   * Allows different throttler configurations based on request context
   * or environment settings.
   *
   * @param context - Optional context for configuration customisation
   * @returns Context-specific throttler configuration
   */
  createContextualConfig(context?: {
    environment?: string;
    feature?: string;
  }): ThrottlerConfigObject {
    const baseConfig = this.createThrottlerConfig();
    const appConfig = this.configService.get('app', { infer: true })!;

    // Adjust configuration based on environment
    if (context?.environment === 'test') {
      // More lenient limits for testing
      return {
        ...baseConfig,
        throttlers: [
          {
            name: 'test',
            ttl: 60 * 1000, // 1 minute
            limit: 1000, // High limit for tests
          },
        ],
      };
    } else if (context?.environment === 'production') {
      // Stricter limits for production
      return {
        ...baseConfig,
        throttlers: [
          {
            name: 'production',
            ttl: appConfig.rateLimitWindowMs,
            limit: Math.floor(appConfig.rateLimitMaxRequests * 0.8), // 20% stricter
          },
        ],
      };
    }

    // Extract throttler options safely from the union type
    const throttlerOptions = extractThrottlerOptions(baseConfig);

    this.logger.log('Created contextual throttler configuration', {
      context,
      throttlerCount: throttlerOptions.length,
      throttlerNames: throttlerOptions.map(option => option.name || 'unnamed'),
    });

    return baseConfig;
  }
}

/**
 * Factory function for creating throttler configuration
 *
 * Used in module configuration to inject dependencies and create
 * the throttler configuration with proper dependency injection.
 *
 * @param configService - NestJS configuration service
 * @returns Throttler module configuration
 */
export function createThrottlerConfig(
  configService: ConfigService<Configuration>,
): ThrottlerConfigObject {
  const factory = new ThrottlerConfigFactory(configService);
  return factory.createThrottlerConfig();
}
