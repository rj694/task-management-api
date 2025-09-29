import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import type { Configuration } from '../config';
import {
  getDatabaseConfig,
  getPrismaConfig,
  getConnectionPoolConfig,
  validateConnectionPoolConfig,
} from '../config';
import { ConnectionManagerService } from '../common/services';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly connectionManager: ConnectionManagerService,
  ) {
    console.log('[PrismaService] Constructor started');

    // Get the configuration properties individually before calling super
    console.log('[PrismaService] Gathering configuration...');
    const config: Configuration = {
      app: configService.get('app')!,
      database: configService.get('database')!,
      jwt: configService.get('jwt')!,
      redis: configService.get('redis')!,
      security: configService.get('security')!,
      email: configService.get('email')!,
      fileUpload: configService.get('fileUpload')!,
      sentry: configService.get('sentry')!,
      oauth: configService.get('oauth')!,
      cache: configService.get('cache')!,
    };
    console.log('[PrismaService] Configuration gathered successfully');

    console.log('[PrismaService] Getting Prisma configuration...');
    const prismaConfig = getPrismaConfig(config);
    console.log('[PrismaService] Calling super() with Prisma config...');
    super(prismaConfig);
    console.log('[PrismaService] Super() completed successfully');

    // Set up logging event handlers
    const dbConfig = getDatabaseConfig(config);

    if (dbConfig.logQueries) {
      // Type-safe event handlers - disabled due to mocking issues in tests
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
      (this.$on as any)('query', (e: any) => {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        this.logger.debug(`Query: ${e.query}`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        this.logger.debug(`Params: ${e.params}`);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        this.logger.debug(`Duration: ${e.duration}ms`);
      });

      // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
      (this.$on as any)('info', (e: any) => {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        this.logger.log(`Database info: ${e.message}`);
      });

      // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
      (this.$on as any)('warn', (e: any) => {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        this.logger.warn(`Database warning: ${e.message}`);
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
    (this.$on as any)('error', (e: any) => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      this.logger.error(`Database error: ${e.message}`);
    });

    console.log('[PrismaService] Constructor completed successfully');
  }

  async onModuleInit() {
    try {
      // Validate connection pool configuration before connecting
      const validation = this.validateConnectionPool();
      if (!validation.isValid) {
        throw new Error(
          `Invalid connection pool configuration: ${validation.errors?.join(', ')}`,
        );
      }

      // Log connection pool information
      this.logConnectionPoolInfo();

      this.logger.log(
        'Attempting database connection with timeout protection...',
      );

      // Use connection manager with timeout and circuit breaker for database connection
      const connectionResult = await this.connectionManager.executeWithTimeout(
        'database',
        async () => {
          await this.$connect();
          return true;
        },
        {
          timeoutMs: 30000, // 30 second timeout for database connection
          retryAttempts: 3,
          retryDelayMs: 2000, // 2 second delay between retries
        },
      );

      if (connectionResult.success) {
        this.logger.log(
          'Successfully connected to database with connection pooling enabled',
          {
            duration: `${connectionResult.durationMs}ms`,
            attempt: connectionResult.attempt,
          },
        );
      } else {
        throw new Error(
          `Database connection failed: ${connectionResult.error?.message}`,
        );
      }
    } catch (error) {
      this.logger.error('Failed to connect to database', error);
      throw error;
    }
  }

  async onModuleDestroy() {
    try {
      this.logger.log(
        'Attempting database disconnection with timeout protection...',
      );

      // Use connection manager with timeout for database disconnection
      const disconnectionResult =
        await this.connectionManager.executeWithTimeout(
          'database-disconnect',
          async () => {
            await this.$disconnect();
            return true;
          },
          {
            timeoutMs: 10000, // 10 second timeout for disconnection
            retryAttempts: 1, // Only one attempt for disconnection
          },
        );

      if (disconnectionResult.success) {
        this.logger.log('Successfully disconnected from database', {
          duration: `${disconnectionResult.durationMs}ms`,
        });
      } else {
        this.logger.warn('Database disconnection failed or timed out', {
          error: disconnectionResult.error?.message,
          duration: `${disconnectionResult.durationMs}ms`,
        });
      }
    } catch (error) {
      this.logger.error('Error disconnecting from database', error);
    }
  }

  /**
   * Execute operations in a transaction
   */
  async executeTransaction<T>(
    operations: (
      prisma: Omit<
        PrismaClient,
        '$on' | '$connect' | '$disconnect' | '$transaction' | '$extends'
      >,
    ) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(operations);
  }

  /**
   * Health check for the database connection with timeout protection
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Use connection manager with shorter timeout for health checks
      const healthResult = await this.connectionManager.executeWithTimeout(
        'database-health-check',
        async () => {
          await this.$queryRaw`SELECT 1`;
          return true;
        },
        {
          timeoutMs: 5000, // 5 second timeout for health checks
          retryAttempts: 1, // Only one attempt for health checks
        },
      );

      return healthResult.success;
    } catch (error) {
      this.logger.warn('Database health check failed', error);
      return false;
    }
  }

  /**
   * Get database statistics with timeout protection
   */
  async getStats() {
    try {
      // Use connection manager with timeout for statistics queries
      const statsResult = await this.connectionManager.executeWithTimeout(
        'database-stats',
        async () => {
          const [userCount, projectCount, taskCount] = await Promise.all([
            this.user.count(),
            this.project.count(),
            this.task.count(),
          ]);

          return {
            users: userCount,
            projects: projectCount,
            tasks: taskCount,
            timestamp: new Date().toISOString(),
          };
        },
        {
          timeoutMs: 10000, // 10 second timeout for statistics queries
          retryAttempts: 2, // Retry once for statistics
        },
      );

      if (statsResult.success && statsResult.data) {
        return statsResult.data;
      } else {
        throw new Error(
          `Failed to get database stats: ${statsResult.error?.message}`,
        );
      }
    } catch (error) {
      this.logger.error('Failed to get database stats', error);
      throw error;
    }
  }

  /**
   * Get connection pool configuration
   */
  getConnectionPoolConfig() {
    const config: Configuration = {
      app: this.configService.get('app')!,
      database: this.configService.get('database')!,
      jwt: this.configService.get('jwt')!,
      redis: this.configService.get('redis')!,
      security: this.configService.get('security')!,
      email: this.configService.get('email')!,
      fileUpload: this.configService.get('fileUpload')!,
      sentry: this.configService.get('sentry')!,
      oauth: this.configService.get('oauth')!,
      cache: this.configService.get('cache')!,
    };

    return getConnectionPoolConfig(config);
  }

  /**
   * Validate connection pool configuration
   */
  validateConnectionPool() {
    const config: Configuration = {
      app: this.configService.get('app')!,
      database: this.configService.get('database')!,
      jwt: this.configService.get('jwt')!,
      redis: this.configService.get('redis')!,
      security: this.configService.get('security')!,
      email: this.configService.get('email')!,
      fileUpload: this.configService.get('fileUpload')!,
      sentry: this.configService.get('sentry')!,
      oauth: this.configService.get('oauth')!,
      cache: this.configService.get('cache')!,
    };

    const validation = validateConnectionPoolConfig(config);

    if (!validation.isValid && validation.errors) {
      this.logger.error('Connection pool configuration validation failed', {
        errors: validation.errors,
      });
    } else {
      this.logger.log('Connection pool configuration is valid');
    }

    return validation;
  }

  /**
   * Log connection pool status during startup
   */
  private logConnectionPoolInfo() {
    const poolConfig = this.getConnectionPoolConfig();

    this.logger.log('Connection pool configuration:', {
      minConnections: poolConfig.min,
      maxConnections: poolConfig.max,
      acquireTimeout: `${poolConfig.acquireTimeoutMillis}ms`,
      idleTimeout: `${poolConfig.idleTimeoutMillis}ms`,
      maxLifetime: `${poolConfig.maxLifetimeMillis}ms`,
      validationEnabled: poolConfig.validation.enabled,
    });
  }
}
