import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';

import type { Configuration } from '@config';
import { validateDatabaseConnection } from '../utils/database-connection.util';
import {
  type StartupCorrelationId,
  type DependencyHealthCheck,
  type ConfigurationValidationResult,
  type StartupOptions,
  type StartupMetrics,
  type StartupError,
  StartupPhase,
  HealthStatus,
} from '@modules/health/interfaces';

/**
 * Service for validating external dependencies and startup health checks
 *
 * Provides comprehensive validation of database, Redis, and configuration
 * during application startup with detailed error reporting and recovery suggestions.
 */
@Injectable()
export class StartupHealthService {
  private readonly logger = new Logger(StartupHealthService.name);
  private readonly defaultTimeout = 10000; // 10 seconds
  private readonly startupMetrics: StartupMetrics | null = null;

  constructor(private readonly configService: ConfigService<Configuration>) {}

  /**
   * Generate a unique correlation ID for startup tracking
   */
  generateCorrelationId(): StartupCorrelationId {
    return `startup-${uuidv4().substring(0, 8)}-${Date.now().toString(36)}` as StartupCorrelationId;
  }

  /**
   * Validate all external dependencies with timeout and detailed error reporting
   *
   * @param timeoutMs - Timeout for dependency checks in milliseconds
   * @param correlationId - Startup correlation ID for tracking
   * @returns Array of dependency health check results
   */
  async validateDependencies(
    timeoutMs: number = this.defaultTimeout,
    correlationId: StartupCorrelationId,
  ): Promise<DependencyHealthCheck[]> {
    const startTime = Date.now();
    this.logger.log(
      `🔍 [${correlationId}] Starting dependency validation with ${timeoutMs}ms timeout`,
    );

    const dependencies: DependencyHealthCheck[] = [];

    // Validate dependencies in parallel for better performance
    const validationPromises = [
      this.validateDatabase(timeoutMs, correlationId),
      this.validateRedis(timeoutMs, correlationId),
      this.validateEmailConfiguration(correlationId),
    ];

    try {
      const results = await Promise.allSettled(validationPromises);

      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          dependencies.push(result.value);
        } else {
          // Handle rejected promises with appropriate error mapping
          const dependencyNames = ['Database', 'Redis', 'Email'];
          dependencies.push({
            name: dependencyNames[index] || 'Unknown',
            type: 'external',
            status: HealthStatus.DOWN,
            error: {
              code: 'VALIDATION_ERROR',
              message: result.reason?.message || 'Unknown validation error',
              retryable: true,
            },
            lastChecked: Date.now(),
          });
        }
      });

      const duration = Date.now() - startTime;
      this.logger.log(
        `✅ [${correlationId}] Dependency validation completed in ${duration}ms`,
      );

      return dependencies;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error(
        `❌ [${correlationId}] Dependency validation failed after ${duration}ms`,
        error instanceof Error ? error.stack : String(error),
      );

      throw new Error(
        `Dependency validation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Validate database connection with detailed error reporting
   *
   * Uses standalone database connection validation that doesn't depend on
   * the Prisma service or NestJS dependency injection container.
   */
  private async validateDatabase(
    timeoutMs: number,
    correlationId: StartupCorrelationId,
  ): Promise<DependencyHealthCheck> {
    const dependencyName = 'PostgreSQL Database';

    try {
      this.logger.debug(
        `🔍 [${correlationId}] Validating database connection...`,
      );

      const databaseUrl = this.configService.get('database', {
        infer: true,
      })?.url;
      if (!databaseUrl) {
        throw new Error('Database URL not configured');
      }

      // Use standalone database connection validator
      const result = await validateDatabaseConnection(databaseUrl, {
        timeoutMs,
        retryAttempts: 1, // No retries for startup validation
      });

      if (result.success) {
        this.logger.debug(
          `✅ [${correlationId}] Database validation successful (${result.responseTimeMs}ms)`,
        );

        return {
          name: dependencyName,
          type: 'database',
          status: HealthStatus.UP,
          responseTimeMs: result.responseTimeMs,
          connectionString: result.connectionString,
          lastChecked: Date.now(),
        };
      } else {
        this.logger.error(
          `❌ [${correlationId}] Database validation failed (${result.responseTimeMs}ms): ${result.error?.message}`,
        );

        return {
          name: dependencyName,
          type: 'database',
          status: HealthStatus.DOWN,
          responseTimeMs: result.responseTimeMs,
          connectionString: result.connectionString,
          error: {
            code: result.error?.code || 'DB_UNKNOWN_ERROR',
            message: result.error?.message || 'Unknown database error',
            retryable: result.error?.retryable || false,
          },
          lastChecked: Date.now(),
        };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      this.logger.error(
        `❌ [${correlationId}] Database validation failed: ${errorMessage}`,
      );

      return {
        name: dependencyName,
        type: 'database',
        status: HealthStatus.DOWN,
        responseTimeMs: 0,
        connectionString: this.sanitiseConnectionString(
          this.configService.get('database', { infer: true })?.url || '',
        ),
        error: {
          code: this.classifyDatabaseError(errorMessage),
          message: errorMessage,
          retryable: this.isDatabaseErrorRetryable(errorMessage),
        },
        lastChecked: Date.now(),
      };
    }
  }

  /**
   * Validate Redis connection with detailed error reporting
   */
  private async validateRedis(
    timeoutMs: number,
    correlationId: StartupCorrelationId,
  ): Promise<DependencyHealthCheck> {
    const startTime = Date.now();
    const dependencyName = 'Redis Cache';
    let redisClient: Redis | null = null;

    try {
      this.logger.debug(`🔍 [${correlationId}] Validating Redis connection...`);

      const redisUrl = this.configService.get('redis', { infer: true })?.url;
      if (!redisUrl) {
        throw new Error('Redis URL not configured');
      }

      // Create Redis client with timeout configuration
      redisClient = new Redis(redisUrl, {
        connectTimeout: timeoutMs,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      });

      // Test connection with ping
      await redisClient.ping();

      const responseTime = Date.now() - startTime;
      this.logger.debug(
        `✅ [${correlationId}] Redis validation successful (${responseTime}ms)`,
      );

      return {
        name: dependencyName,
        type: 'redis',
        status: HealthStatus.UP,
        responseTimeMs: responseTime,
        connectionString: this.sanitiseConnectionString(redisUrl),
        lastChecked: Date.now(),
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      this.logger.error(
        `❌ [${correlationId}] Redis validation failed (${responseTime}ms): ${errorMessage}`,
      );

      return {
        name: dependencyName,
        type: 'redis',
        status: HealthStatus.DOWN,
        responseTimeMs: responseTime,
        connectionString: this.sanitiseConnectionString(
          this.configService.get('redis', { infer: true })?.url || '',
        ),
        error: {
          code: this.classifyRedisError(errorMessage),
          message: errorMessage,
          retryable: this.isRedisErrorRetryable(errorMessage),
        },
        lastChecked: Date.now(),
      };
    } finally {
      // Ensure Redis client is properly closed
      if (redisClient) {
        try {
          await redisClient.quit();
        } catch (disconnectError) {
          this.logger.warn(
            `[${correlationId}] Redis client disconnect warning: ${disconnectError}`,
          );
        }
      }
    }
  }

  /**
   * Validate email configuration (doesn't test SMTP connection, just config presence)
   */
  private async validateEmailConfiguration(
    correlationId: StartupCorrelationId,
  ): Promise<DependencyHealthCheck> {
    const dependencyName = 'Email Configuration';

    try {
      this.logger.debug(
        `🔍 [${correlationId}] Validating email configuration...`,
      );

      const emailConfig = this.configService.get('email', { infer: true });
      const requiredFields = ['from', 'smtp.host', 'smtp.port'];
      const missingFields: string[] = [];

      // Check for required email configuration fields
      requiredFields.forEach(field => {
        const fieldParts = field.split('.');
        let value: unknown = emailConfig;

        for (const part of fieldParts) {
          value = value?.[part as keyof typeof value];
        }

        if (!value) {
          missingFields.push(field);
        }
      });

      if (missingFields.length > 0) {
        this.logger.warn(
          `⚠️ [${correlationId}] Email configuration incomplete: missing ${missingFields.join(', ')}`,
        );

        return {
          name: dependencyName,
          type: 'email',
          status: HealthStatus.DEGRADED,
          error: {
            code: 'CONFIG_INCOMPLETE',
            message: `Missing email configuration: ${missingFields.join(', ')}`,
            retryable: false,
          },
          lastChecked: Date.now(),
        };
      }

      this.logger.debug(
        `✅ [${correlationId}] Email configuration validation successful`,
      );

      return {
        name: dependencyName,
        type: 'email',
        status: HealthStatus.UP,
        lastChecked: Date.now(),
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      this.logger.error(
        `❌ [${correlationId}] Email configuration validation failed: ${errorMessage}`,
      );

      return {
        name: dependencyName,
        type: 'email',
        status: HealthStatus.DOWN,
        error: {
          code: 'CONFIG_ERROR',
          message: errorMessage,
          retryable: false,
        },
        lastChecked: Date.now(),
      };
    }
  }

  /**
   * Validate startup configuration completeness
   */
  async validateConfiguration(
    correlationId: StartupCorrelationId,
  ): Promise<ConfigurationValidationResult> {
    this.logger.debug(
      `🔍 [${correlationId}] Validating startup configuration...`,
    );

    const requiredVariables = [
      { name: 'NODE_ENV', isRequired: true },
      { name: 'DATABASE_URL', isRequired: true },
      { name: 'REDIS_URL', isRequired: true },
      { name: 'JWT_SECRET', isRequired: true },
      { name: 'JWT_REFRESH_SECRET', isRequired: true },
      { name: 'PORT', isRequired: false },
      { name: 'API_PREFIX', isRequired: false },
      { name: 'CORS_ORIGINS', isRequired: false },
      { name: 'EMAIL_FROM', isRequired: false },
      { name: 'SMTP_HOST', isRequired: false },
      { name: 'SENTRY_DSN', isRequired: false },
    ];

    const validationResult: ConfigurationValidationResult = {
      isValid: true,
      requiredVariables: [],
      validationErrors: [],
    };

    requiredVariables.forEach(({ name, isRequired }) => {
      const value = process.env[name];
      const isSet = Boolean(value);

      validationResult.requiredVariables.push({
        name,
        isSet,
        isRequired,
      });

      if (isRequired && !isSet) {
        validationResult.isValid = false;
        validationResult.validationErrors.push({
          field: name,
          message: `Required environment variable ${name} is not set`,
        });
      }
    });

    // Additional validation rules
    if (
      process.env.NODE_ENV &&
      !['development', 'production', 'test'].includes(process.env.NODE_ENV)
    ) {
      validationResult.isValid = false;
      validationResult.validationErrors.push({
        field: 'NODE_ENV',
        message: 'NODE_ENV must be one of: development, production, test',
        value: process.env.NODE_ENV,
      });
    }

    const portValue = process.env.PORT;
    if (
      portValue &&
      (isNaN(Number(portValue)) ||
        Number(portValue) < 1 ||
        Number(portValue) > 65535)
    ) {
      validationResult.isValid = false;
      validationResult.validationErrors.push({
        field: 'PORT',
        message: 'PORT must be a valid number between 1 and 65535',
        value: portValue,
      });
    }

    if (validationResult.isValid) {
      this.logger.debug(
        `✅ [${correlationId}] Configuration validation successful`,
      );
    } else {
      this.logger.error(
        `❌ [${correlationId}] Configuration validation failed: ${validationResult.validationErrors.length} errors`,
      );
    }

    return validationResult;
  }

  /**
   * Sanitise connection string for logging (remove credentials)
   */
  private sanitiseConnectionString(connectionString: string): string {
    try {
      const url = new URL(connectionString);
      if (url.password) {
        url.password = '***';
      }
      if (url.username) {
        url.username = `${url.username.substring(0, 3)}***`;
      }
      return url.toString();
    } catch {
      return '[invalid_url]';
    }
  }

  /**
   * Classify database error for better error handling
   */
  private classifyDatabaseError(errorMessage: string): string {
    if (errorMessage.includes('timeout')) return 'DB_TIMEOUT';
    if (errorMessage.includes('connection refused'))
      return 'DB_CONNECTION_REFUSED';
    if (errorMessage.includes('authentication failed')) return 'DB_AUTH_FAILED';
    if (
      errorMessage.includes('database') &&
      errorMessage.includes('does not exist')
    )
      return 'DB_NOT_FOUND';
    if (errorMessage.includes('too many connections'))
      return 'DB_CONNECTION_LIMIT';
    return 'DB_UNKNOWN_ERROR';
  }

  /**
   * Classify Redis error for better error handling
   */
  private classifyRedisError(errorMessage: string): string {
    if (errorMessage.includes('timeout')) return 'REDIS_TIMEOUT';
    if (errorMessage.includes('connection refused'))
      return 'REDIS_CONNECTION_REFUSED';
    if (errorMessage.includes('authentication')) return 'REDIS_AUTH_FAILED';
    if (errorMessage.includes('readonly')) return 'REDIS_READONLY';
    return 'REDIS_UNKNOWN_ERROR';
  }

  /**
   * Determine if database error is retryable
   */
  private isDatabaseErrorRetryable(errorMessage: string): boolean {
    const retryableErrors = [
      'timeout',
      'connection refused',
      'too many connections',
    ];
    return retryableErrors.some(error =>
      errorMessage.toLowerCase().includes(error),
    );
  }

  /**
   * Determine if Redis error is retryable
   */
  private isRedisErrorRetryable(errorMessage: string): boolean {
    const retryableErrors = ['timeout', 'connection refused'];
    return retryableErrors.some(error =>
      errorMessage.toLowerCase().includes(error),
    );
  }

  /**
   * Create startup error with recovery suggestions
   */
  createStartupError(
    correlationId: StartupCorrelationId,
    phase: StartupPhase,
    error: Error,
    moduleName?: string,
  ): StartupError {
    const recoverySuggestions = this.generateRecoverySuggestions(
      error,
      phase,
      moduleName,
    );

    return {
      correlationId,
      phase,
      moduleName,
      errorCode: this.classifyStartupError(error),
      message: error.message,
      stack: error.stack,
      context: {
        timestamp: new Date().toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        memoryUsage: process.memoryUsage(),
      },
      recoverySuggestions,
      retryable: this.isStartupErrorRetryable(error),
      timestamp: Date.now(),
    };
  }

  /**
   * Generate recovery suggestions based on error type
   */
  private generateRecoverySuggestions(
    error: Error,
    phase: StartupPhase,
    moduleName?: string,
  ): string[] {
    const suggestions: string[] = [];

    // Phase-specific suggestions
    switch (phase) {
      case StartupPhase.DEPENDENCY_VALIDATION:
        suggestions.push(
          'Check that all external services (PostgreSQL, Redis) are running',
        );
        suggestions.push('Verify network connectivity to external services');
        suggestions.push(
          'Check environment variables for correct connection strings',
        );
        break;

      case StartupPhase.MODULE_CREATION:
      case StartupPhase.MODULE_INITIALISATION:
        suggestions.push(
          `Check module configuration for ${moduleName || 'the failing module'}`,
        );
        suggestions.push(
          'Verify all required dependencies are properly installed',
        );
        suggestions.push('Check for circular dependencies between modules');
        break;

      default:
        suggestions.push(
          'Check application logs for detailed error information',
        );
    }

    // Error-specific suggestions
    if (error.message.includes('timeout')) {
      suggestions.push('Increase timeout values in configuration');
      suggestions.push('Check for network connectivity issues');
    }

    if (
      error.message.includes('port') ||
      error.message.includes('EADDRINUSE')
    ) {
      suggestions.push(
        'Check if the port is already in use by another process',
      );
      suggestions.push('Try using a different port number');
    }

    return suggestions;
  }

  /**
   * Classify startup error type
   */
  private classifyStartupError(error: Error): string {
    if (error.message.includes('timeout')) return 'STARTUP_TIMEOUT';
    if (error.message.includes('EADDRINUSE')) return 'PORT_IN_USE';
    if (error.message.includes('ECONNREFUSED')) return 'CONNECTION_REFUSED';
    if (error.message.includes('MODULE_NOT_FOUND')) return 'MODULE_NOT_FOUND';
    return 'STARTUP_UNKNOWN_ERROR';
  }

  /**
   * Determine if startup error is retryable
   */
  private isStartupErrorRetryable(error: Error): boolean {
    const retryableErrors = ['timeout', 'ECONNREFUSED', 'ENOTFOUND'];
    return retryableErrors.some(retryableError =>
      error.message.toLowerCase().includes(retryableError.toLowerCase()),
    );
  }
}
