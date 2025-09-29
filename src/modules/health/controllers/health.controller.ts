import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  HttpException,
  UseFilters,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';

import { CacheHeaders, Public } from '@common/decorators';
import { HealthService, MetricsService } from '../services';
import {
  CacheStatisticsService,
  StartupHealthService,
  ModuleLoadingService,
} from '@common/services';
import { HealthAuthExceptionFilter } from '../filters';
import { MetricsTimeWindow } from '../interfaces/health.interface';
import type {
  HealthCheckResponse,
  DetailedHealthCheckResponse,
  LivenessResponse,
  ReadinessResponse,
  ServiceMetricsResponse,
  MetricsSummaryResponse,
  PublicDetailedHealthResponse,
} from '../interfaces/health.interface';

/**
 * Health check controller for monitoring application status and performance metrics
 *
 * **Public Endpoints (No Authentication Required):**
 * - `/health` - Basic health status for load balancers
 * - `/health/live` - Kubernetes liveness probe
 * - `/health/ready` - Kubernetes readiness probe
 * - `/health/status` - **Recommended for monitoring systems** - Detailed health without sensitive data
 * - `/health/config/status` - Configuration status for operational visibility
 *
 * **Protected Endpoints (Authentication Required):**
 * - `/health/detailed` - Comprehensive health with sensitive information (connection strings, etc.)
 * - `/health/metrics/*` - Performance metrics and analytics
 * - `/health/cache/*` - Cache statistics and diagnostics
 * - `/health/dependencies` - External dependency health checks
 * - `/health/modules/*` - Module loading status and recovery
 * - `/health/config/validation` - Complete configuration validation
 *
 * **For Monitoring Systems:**
 * Use `/health/status` endpoint - it provides comprehensive health information
 * without exposing sensitive data like connection strings or internal metrics.
 * This endpoint is public and suitable for external monitoring tools.
 */
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly healthService: HealthService,
    private readonly metricsService: MetricsService,
    private readonly cacheStatsService: CacheStatisticsService,
    private readonly startupHealthService: StartupHealthService,
    private readonly moduleLoadingService: ModuleLoadingService,
  ) {}

  /**
   * Basic health check endpoint
   * Public endpoint for basic application status
   */
  @Get()
  @Public()
  @CacheHeaders({ ttl: 600, etag: false, conditional: false }) // 10 minute cache for health status
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Basic health check',
    description:
      'Returns basic application health status. Ideal for simple load balancer health checks and basic uptime monitoring. For detailed component status, use /health/status.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Application is healthy',
    type: Object,
  })
  getHealth(): HealthCheckResponse {
    return this.healthService.getBasicHealth();
  }

  /**
   * Kubernetes liveness probe
   * Indicates whether the application is running
   */
  @Get('live')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kubernetes liveness probe',
    description: 'Checks if the application is alive and running',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Application is alive',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Application is not responding',
  })
  getLiveness(): LivenessResponse {
    const result = this.healthService.getLiveness();

    // Return 503 if not alive
    if (result.status === 'error') {
      throw new Error('Service unavailable');
    }

    return result;
  }

  /**
   * Kubernetes readiness probe
   * Indicates whether the application is ready to receive traffic
   */
  @Get('ready')
  @Public()
  @ApiOperation({
    summary: 'Kubernetes readiness probe',
    description: 'Checks if the application is ready to handle requests',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Application is ready',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Application is not ready',
  })
  async getReadiness(): Promise<ReadinessResponse> {
    const result = await this.healthService.getReadiness();

    // Return 503 if not ready - proper HTTP exception for monitoring tools
    if (result.status === 'not_ready') {
      throw new HttpException(
        {
          status: 'not_ready',
          timestamp: result.timestamp,
          checks: result.checks,
          message: 'Service is not ready to handle requests',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return result;
  }

  /**
   * Public detailed health check endpoint - **RECOMMENDED FOR MONITORING SYSTEMS**
   *
   * This endpoint provides comprehensive health information without exposing sensitive data
   * such as connection strings, internal metrics, or configuration details. It's specifically
   * designed for external monitoring tools and is the preferred alternative to `/health/detailed`
   * for systems that cannot provide authentication.
   *
   * **Monitoring Tools:** Use this endpoint instead of `/health/detailed`
   */
  @Get('status')
  @Public()
  @HttpCode(HttpStatus.OK)
  @CacheHeaders({ ttl: 30, etag: false, conditional: false }) // 30 second cache
  @ApiOperation({
    summary: 'Public detailed health status - RECOMMENDED FOR MONITORING',
    description:
      'Returns comprehensive component health status without sensitive information. This is the recommended endpoint for external monitoring systems like Prometheus, Datadog, Kubernetes probes, and load balancers. No authentication required.',
    externalDocs: {
      description: 'Monitoring Best Practices',
      url: 'https://docs.example.com/health-monitoring',
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Comprehensive health information suitable for monitoring systems',
    type: Object,
  })
  async getPublicDetailedHealth(): Promise<PublicDetailedHealthResponse> {
    return this.healthService.getPublicDetailedHealth();
  }

  /**
   * Detailed health check endpoint with sensitive information
   *
   * **Protected endpoint** - Contains sensitive data such as database connection strings,
   * internal configuration details, and system metrics. Requires authentication for security.
   *
   * **When to use:**
   * - Internal debugging and troubleshooting
   * - Authenticated administrative tools
   * - Development and staging environments
   *
   * **For monitoring systems:** Use `/health/status` instead (public, no sensitive data)
   */
  @Get('detailed')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Internal detailed health check (protected)',
    description:
      'Returns comprehensive health status including sensitive information such as connection strings and internal metrics. Use /health/status for monitoring systems.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comprehensive health information including sensitive data',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description:
      'Authentication required - use /health/status for public monitoring',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 401 },
        timestamp: { type: 'string', format: 'date-time' },
        path: { type: 'string', example: '/health/detailed' },
        method: { type: 'string', example: 'GET' },
        message: {
          type: 'string',
          example: 'Authentication required for detailed health information',
        },
        publicAlternatives: {
          type: 'object',
          properties: {
            basicHealth: { type: 'string', example: '/health' },
            publicDetailedHealth: {
              type: 'string',
              example: '/health/status',
            },
            livenessProbe: { type: 'string', example: '/health/live' },
            readinessProbe: { type: 'string', example: '/health/ready' },
            configurationStatus: {
              type: 'string',
              example: '/health/config/status',
            },
          },
        },
        documentation: {
          type: 'string',
          example:
            'Use /health/status for monitoring tools (no authentication required)',
        },
        requestId: { type: 'string', example: 'req-123456' },
      },
    },
  })
  async getDetailedHealth(): Promise<DetailedHealthCheckResponse> {
    return this.healthService.getDetailedHealth();
  }

  /**
   * Comprehensive metrics endpoint
   * Protected endpoint with detailed performance metrics and analytics
   */
  @Get('metrics')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Comprehensive service metrics',
    description:
      'Returns detailed performance metrics including response times, system resources, and analytics (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Comprehensive service metrics',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getServiceMetrics(): Promise<ServiceMetricsResponse> {
    return this.metricsService.getServiceMetrics();
  }

  /**
   * Metrics summary endpoint
   * Protected endpoint with key performance indicators
   */
  @Get('metrics/summary')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Key performance metrics summary',
    description:
      'Returns essential KPIs and performance summary with alerts (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Key performance metrics and alerts',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getMetricsSummary(): Promise<MetricsSummaryResponse> {
    return this.metricsService.getMetricsSummary();
  }

  /**
   * Historical metrics endpoint
   * Protected endpoint with time-series metrics data
   */
  @Get('metrics/history/:timeWindow')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiParam({
    name: 'timeWindow',
    description: 'Time window for metrics history',
    enum: MetricsTimeWindow,
    example: '1h',
  })
  @ApiOperation({
    summary: 'Historical metrics data',
    description:
      'Returns time-series metrics data for specified time window (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Historical metrics data',
    type: Object,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid time window parameter',
  })
  async getHistoricalMetrics(
    @Param('timeWindow') timeWindow: MetricsTimeWindow,
  ): Promise<ServiceMetricsResponse> {
    return this.metricsService.getServiceMetrics(timeWindow);
  }

  /**
   * Cache statistics endpoint
   * Protected endpoint with cache performance metrics
   */
  @Get('cache/stats')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @CacheHeaders({ ttl: 30, etag: false, conditional: false }) // 30 second cache for stats
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cache performance statistics',
    description:
      'Returns cache hit/miss ratios, performance metrics, and connection status (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cache statistics data',
    schema: {
      type: 'object',
      properties: {
        hitCount: { type: 'number', example: 1250 },
        missCount: { type: 'number', example: 89 },
        hitRate: { type: 'number', example: 93.35 },
        totalRequests: { type: 'number', example: 1339 },
        averageResponseTime: { type: 'number', example: 2.4 },
        keyCount: { type: 'number', example: 156 },
        memoryUsage: {
          type: 'object',
          properties: {
            used: { type: 'number', example: 2048576 },
            peak: { type: 'number', example: 3145728 },
            limit: { type: 'number', example: 134217728 },
          },
        },
        connectionStatus: { type: 'string', example: 'connected' },
        uptime: { type: 'number', example: 3600000 },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getCacheStatistics() {
    return this.cacheStatsService.getStatistics();
  }

  /**
   * Cache key statistics endpoint
   * Protected endpoint with detailed key-level performance data
   */
  @Get('cache/keys')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @CacheHeaders({ ttl: 60, etag: false, conditional: false }) // 1 minute cache for key stats
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cache key performance statistics',
    description:
      'Returns detailed statistics for most active cache keys (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cache key statistics',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string', example: 'projects:user-123' },
          hitCount: { type: 'number', example: 45 },
          lastAccessed: { type: 'string', example: '2023-12-08T10:30:00.000Z' },
          ttl: { type: 'number', example: 300 },
          size: { type: 'number', example: 1024 },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  getCacheKeyStatistics() {
    return this.cacheStatsService.getKeyStatistics();
  }

  /**
   * Cache health check endpoint
   * Protected endpoint for detailed cache connectivity testing
   */
  @Get('cache/health')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cache health check',
    description:
      'Performs cache connectivity and performance test (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cache health status',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'healthy' },
        responseTime: { type: 'number', example: 1.2 },
        error: { type: 'string', example: 'Connection timeout' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getCacheHealth() {
    return this.cacheStatsService.checkCacheHealth();
  }

  /**
   * Startup dependency validation endpoint
   * Protected endpoint for validating external service connectivity
   */
  @Get('dependencies')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Startup dependency health check',
    description:
      'Validates external dependencies (database, Redis, email configuration) with detailed error reporting (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Dependency validation results',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', example: 'PostgreSQL Database' },
          type: { type: 'string', example: 'database' },
          status: { type: 'string', example: 'UP' },
          responseTimeMs: { type: 'number', example: 25 },
          connectionString: {
            type: 'string',
            example: 'postgresql://***:***@localhost:5432/taskdb',
          },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'CONNECTION_REFUSED' },
              message: { type: 'string', example: 'Connection failed' },
              retryable: { type: 'boolean', example: true },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getDependencyHealth() {
    const correlationId = this.startupHealthService.generateCorrelationId();
    return this.startupHealthService.validateDependencies(15000, correlationId);
  }

  /**
   * Module loading status endpoint
   * Protected endpoint for monitoring application module loading state
   */
  @Get('modules/status')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Module loading status',
    description:
      'Returns current status of application modules and their loading state (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Module loading status',
    schema: {
      type: 'object',
      properties: {
        total: { type: 'number', example: 10 },
        loaded: { type: 'number', example: 8 },
        failed: { type: 'number', example: 1 },
        pending: { type: 'number', example: 1 },
        modules: {
          type: 'object',
          additionalProperties: {
            type: 'string',
            example: 'LOADED',
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  getModuleLoadingStatus() {
    return this.moduleLoadingService.getModuleLoadingStatus();
  }

  /**
   * Module recovery strategies endpoint
   * Protected endpoint providing recovery suggestions for failed modules
   */
  @Get('modules/recovery')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Module recovery strategies',
    description:
      'Returns recovery strategies and suggestions for failed modules (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Module recovery strategies',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          moduleName: { type: 'string', example: 'DatabaseModule' },
          strategy: { type: 'string', example: 'retry' },
          maxRetries: { type: 'number', example: 3 },
          retryDelay: { type: 'number', example: 2000 },
          recoverySuggestions: {
            type: 'array',
            items: { type: 'string' },
            example: [
              'Check database connection string',
              'Verify database is running',
            ],
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  getModuleRecoveryStrategies() {
    const correlationId = this.startupHealthService.generateCorrelationId();
    return this.moduleLoadingService.getRecoveryStrategies(correlationId);
  }

  /**
   * Configuration validation endpoint
   * Protected endpoint for validating application configuration completeness
   */
  @Get('config/validation')
  @UseFilters(HealthAuthExceptionFilter)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Configuration validation',
    description:
      'Validates application configuration and environment variables (requires authentication)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Configuration validation results',
    schema: {
      type: 'object',
      properties: {
        isValid: { type: 'boolean', example: true },
        requiredVariables: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', example: 'DATABASE_URL' },
              isSet: { type: 'boolean', example: true },
              isRequired: { type: 'boolean', example: true },
            },
          },
        },
        validationErrors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              field: { type: 'string', example: 'NODE_ENV' },
              message: {
                type: 'string',
                example:
                  'NODE_ENV must be one of: development, production, test',
              },
              value: { type: 'string', example: 'invalid_env' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorised',
  })
  async getConfigurationValidation() {
    const correlationId = this.startupHealthService.generateCorrelationId();
    return this.startupHealthService.validateConfiguration(correlationId);
  }

  /**
   * Public configuration status endpoint
   * Shows status of optional services and configurations without sensitive data
   */
  @Get('config/status')
  @Public()
  @HttpCode(HttpStatus.OK)
  @CacheHeaders({ ttl: 300, etag: false, conditional: false }) // 5 minute cache for config status
  @ApiOperation({
    summary: 'Configuration status check',
    description:
      'Returns status of optional services (email, monitoring) and configuration completeness without exposing sensitive data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Configuration status information',
    schema: {
      type: 'object',
      properties: {
        timestamp: { type: 'string', format: 'date-time' },
        services: {
          type: 'object',
          properties: {
            email: {
              type: 'object',
              properties: {
                enabled: { type: 'boolean', example: false },
                configured: { type: 'boolean', example: false },
                status: { type: 'string', example: 'disabled' },
                message: {
                  type: 'string',
                  example: 'Email service is disabled',
                },
              },
            },
            monitoring: {
              type: 'object',
              properties: {
                sentry: {
                  type: 'object',
                  properties: {
                    enabled: { type: 'boolean', example: false },
                    configured: { type: 'boolean', example: false },
                    status: { type: 'string', example: 'disabled' },
                  },
                },
              },
            },
            oauth: {
              type: 'object',
              properties: {
                google: { type: 'boolean', example: false },
                github: { type: 'boolean', example: false },
              },
            },
          },
        },
        configuration: {
          type: 'object',
          properties: {
            required: {
              type: 'object',
              properties: {
                complete: { type: 'boolean', example: true },
                missing: {
                  type: 'array',
                  items: { type: 'string' },
                  example: [],
                },
              },
            },
            optional: {
              type: 'object',
              properties: {
                emailService: { type: 'boolean', example: false },
                errorTracking: { type: 'boolean', example: false },
                oauthProviders: { type: 'number', example: 0 },
              },
            },
          },
        },
        recommendations: {
          type: 'array',
          items: { type: 'string' },
          example: [
            'Enable email service for user notifications',
            'Set up Sentry for error tracking in production',
          ],
        },
      },
    },
  })
  getConfigurationStatus() {
    // Environment variables status
    const emailEnabled = process.env.EMAIL_ENABLED === 'true';
    const emailConfigured = !!(
      process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.EMAIL_FROM
    );

    const sentryEnabled =
      process.env.SENTRY_ENABLED === 'true' ||
      process.env.NODE_ENV === 'production';
    const sentryConfigured = !!process.env.SENTRY_DSN;

    const googleOAuth = !!(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    );
    const githubOAuth = !!(
      process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
    );

    // Required variables check
    const requiredVars = [
      'NODE_ENV',
      'DATABASE_URL',
      'REDIS_URL',
      'JWT_SECRET',
      'JWT_REFRESH_SECRET',
    ];
    const missingRequired = requiredVars.filter(
      varName => !process.env[varName],
    );

    // Generate recommendations
    const recommendations: string[] = [];
    if (!emailEnabled && !emailConfigured) {
      recommendations.push(
        'Configure email service for user registration and notifications',
      );
      recommendations.push(
        'See DEVELOPMENT_SETUP.md for email configuration options',
      );
    } else if (emailEnabled && !emailConfigured) {
      recommendations.push(
        'Complete email configuration (SMTP_HOST, SMTP_PORT, EMAIL_FROM)',
      );
    }

    if (process.env.NODE_ENV === 'production' && !sentryConfigured) {
      recommendations.push(
        'Set up Sentry error tracking for production monitoring',
      );
    } else if (
      (process.env.NODE_ENV === 'development' ||
        process.env.NODE_ENV === 'test') &&
      !sentryConfigured
    ) {
      recommendations.push(
        'Consider setting up Sentry for development error tracking',
      );
    }

    if (!googleOAuth && !githubOAuth) {
      recommendations.push(
        'Configure OAuth providers for enhanced user authentication',
      );
    }

    return {
      timestamp: new Date().toISOString(),
      services: {
        email: {
          enabled: emailEnabled,
          configured: emailConfigured,
          status: emailEnabled
            ? emailConfigured
              ? 'active'
              : 'enabled_but_incomplete'
            : 'disabled',
          message: emailEnabled
            ? emailConfigured
              ? 'Email service is active and configured'
              : 'Email service is enabled but missing configuration'
            : 'Email service is disabled',
        },
        monitoring: {
          sentry: {
            enabled: sentryEnabled,
            configured: sentryConfigured,
            status: sentryEnabled
              ? sentryConfigured
                ? 'active'
                : 'enabled_but_incomplete'
              : 'disabled',
          },
        },
        oauth: {
          google: googleOAuth,
          github: githubOAuth,
        },
      },
      configuration: {
        required: {
          complete: missingRequired.length === 0,
          missing: missingRequired,
        },
        optional: {
          emailService: emailEnabled && emailConfigured,
          errorTracking: sentryEnabled && sentryConfigured,
          oauthProviders: (googleOAuth ? 1 : 0) + (githubOAuth ? 1 : 0),
        },
      },
      recommendations,
    };
  }
}
