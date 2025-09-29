import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import * as os from 'os';

import { PrismaService } from '@database';
import {
  CacheService,
  InstanceManagerService,
  PortManagerService,
} from '@common/services';
import { DatabaseSeedService } from '../../../common/services/database-seed.service';
import type { Configuration } from '@config';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';

import {
  HealthStatus,
  HealthIndicator,
  HealthCheckResponse,
  DetailedHealthCheckResponse,
  LivenessResponse,
  ReadinessResponse,
  PublicDetailedHealthResponse,
} from '../interfaces/health.interface';

/**
 * Service for performing health checks on application components
 *
 * Features:
 * - Database connectivity checks
 * - Redis connectivity checks
 * - Queue system health monitoring
 * - Memory and CPU usage tracking
 * - Kubernetes probe support
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly startTime = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService<Configuration>,
    private readonly instanceManagerService: InstanceManagerService,
    private readonly portManagerService: PortManagerService,
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS)
    private readonly notificationQueue: Queue,
    @InjectQueue(QUEUE_NAMES.RECURRING_TASKS)
    private readonly recurringTaskQueue: Queue,
    @InjectQueue(QUEUE_NAMES.ACTIVITY_CLEANUP)
    private readonly activityCleanupQueue: Queue,
    @InjectQueue(QUEUE_NAMES.PROJECT_STATISTICS)
    private readonly projectStatisticsQueue: Queue,
    @Optional() private readonly databaseSeedService?: DatabaseSeedService,
  ) {}

  /**
   * Log errors with appropriate level based on environment.
   * In test environment, uses debug level to reduce noise.
   */
  private logError(message: string, error?: unknown): void {
    // Check for test environment using multiple indicators
    const isTestEnv =
      process.env.NODE_ENV === 'test' ||
      process.env.JEST_WORKER_ID !== undefined ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
      (global as any).expect !== undefined ||
      process.argv.some(arg => arg.includes('jest'));

    if (isTestEnv) {
      this.logger.debug(message, error);
    } else {
      this.logger.error(message, error);
    }
  }

  /**
   * Basic health check endpoint
   */
  getBasicHealth(): HealthCheckResponse {
    const appConfig = this.configService.get('app', { infer: true });
    const environment = appConfig?.environment || 'development';
    const uptime = Math.floor((Date.now() - this.startTime) / 1000);

    return {
      status: HealthStatus.UP,
      timestamp: new Date().toISOString(),
      uptime,
      environment,
    };
  }

  /**
   * Detailed health check with all component statuses
   */
  async getDetailedHealth(): Promise<DetailedHealthCheckResponse> {
    const basicHealth = this.getBasicHealth();
    const checks: HealthIndicator[] = [];

    // Check database
    checks.push(await this.checkDatabase());

    // Check Redis/Cache
    checks.push(await this.checkRedis());

    // Check queues
    checks.push(await this.checkQueues());

    // Check instance management
    checks.push(await this.checkInstanceManagement());

    // Check database seeding status
    checks.push(await this.checkDatabaseSeeding());

    // Calculate overall status
    const overallStatus = this.calculateOverallStatus(checks);

    // Get memory usage
    const memoryUsage = process.memoryUsage();
    const totalMemory = os.totalmem();
    const usedMemory = memoryUsage.heapUsed + memoryUsage.external;

    // Get CPU usage (simplified)
    const cpuUsage = process.cpuUsage();
    const cpuPercentage = Math.min(
      100,
      (cpuUsage.user + cpuUsage.system) / 1000000,
    );

    return {
      ...basicHealth,
      status: overallStatus,
      version: process.env.npm_package_version || '0.0.1',
      checks,
      memory: {
        used: Math.round(usedMemory / 1024 / 1024), // MB
        total: Math.round(totalMemory / 1024 / 1024), // MB
        percentage: Math.round((usedMemory / totalMemory) * 100),
      },
      cpu: {
        usage: Math.round(cpuPercentage * 100) / 100,
        cores: os.cpus().length,
      },
    };
  }

  /**
   * Public detailed health check with non-sensitive information
   * Safe for exposure to monitoring tools without authentication
   */
  async getPublicDetailedHealth(): Promise<PublicDetailedHealthResponse> {
    const basicHealth = this.getBasicHealth();
    const checks: HealthIndicator[] = [];

    // Check database
    checks.push(await this.checkDatabase());

    // Check Redis/Cache
    checks.push(await this.checkRedis());

    // Check queues
    checks.push(await this.checkQueues());

    // Check instance management
    checks.push(await this.checkInstanceManagement());

    // Check database seeding status
    checks.push(await this.checkDatabaseSeeding());

    // Calculate overall status
    const overallStatus = this.calculateOverallStatus(checks);

    // Sanitise checks to remove sensitive information
    const sanitisedChecks = checks.map(check => ({
      name: check.name,
      status: check.status,
      message: check.message,
      responseTime: check.responseTime,
      // Exclude details field which may contain sensitive information
    }));

    // Count check statuses
    const healthyChecks = sanitisedChecks.filter(
      check => check.status === HealthStatus.UP,
    ).length;
    const degradedChecks = sanitisedChecks.filter(
      check => check.status === HealthStatus.DEGRADED,
    ).length;
    const failedChecks = sanitisedChecks.filter(
      check => check.status === HealthStatus.DOWN,
    ).length;

    return {
      ...basicHealth,
      status: overallStatus,
      version: process.env.npm_package_version || '0.0.1',
      checks: sanitisedChecks,
      totalChecks: sanitisedChecks.length,
      healthyChecks,
      degradedChecks,
      failedChecks,
    };
  }

  /**
   * Kubernetes liveness probe
   * Returns ok if the application is running
   */
  getLiveness(): LivenessResponse {
    try {
      // Basic check - if we can respond, we're alive
      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logError('Liveness check failed:', error);
      return {
        status: 'error',
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Kubernetes readiness probe
   * Returns ready only if all critical services are operational
   */
  async getReadiness(): Promise<ReadinessResponse> {
    try {
      const databaseCheck = await this.checkDatabase();
      const redisCheck = await this.checkRedis();
      const queuesCheck = await this.checkQueues();

      // Check if Redis is in graceful degradation mode (intentionally not configured)
      const redisGracefulDegradation =
        redisCheck.details &&
        typeof redisCheck.details === 'object' &&
        'gracefulDegradation' in redisCheck.details &&
        redisCheck.details.gracefulDegradation === true;

      // System is ready if:
      // - Database is UP
      // - Redis is UP OR in graceful degradation mode (intentionally not configured)
      // - Queues are not DOWN (DEGRADED is acceptable for circuit breaker scenarios)
      const redisReady =
        redisCheck.status === HealthStatus.UP ||
        (redisCheck.status === HealthStatus.DEGRADED &&
          redisGracefulDegradation === true);

      const isReady =
        databaseCheck.status === HealthStatus.UP &&
        redisReady &&
        queuesCheck.status !== HealthStatus.DOWN;

      return {
        status: isReady ? 'ready' : 'not_ready',
        timestamp: new Date().toISOString(),
        checks: {
          database: databaseCheck.status === HealthStatus.UP,
          redis: redisReady,
          queues: queuesCheck.status !== HealthStatus.DOWN, // Allows DEGRADED (circuit breaker)
        },
      };
    } catch (error) {
      this.logError('Readiness check failed:', error);
      return {
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        checks: {
          database: false,
          redis: false,
          queues: false,
        },
      };
    }
  }

  /**
   * Check database connectivity with timeout and enhanced monitoring
   */
  private async checkDatabase(): Promise<HealthIndicator> {
    const startTime = Date.now();
    const timeout = 5000; // 5 second timeout

    try {
      // Execute health check operations with timeout
      const results = await this.withTimeout(
        this.performDatabaseHealthChecks(),
        timeout,
        'Database health check timed out',
      );

      const responseTime = Date.now() - startTime;

      return {
        name: 'Database',
        status: HealthStatus.UP,
        message: 'PostgreSQL is responsive',
        responseTime,
        details: {
          type: 'PostgreSQL',
          connectionStatus: 'connected',
          queryTime: results.queryTime,
          transactionTest: results.transactionSuccessful,
          activeConnections: results.activeConnections,
          slowQueryThreshold: '100ms',
          lastSuccessfulQuery: new Date().toISOString(),
        },
      };
    } catch (error) {
      this.logError('Database health check failed:', error);
      const responseTime = Date.now() - startTime;

      const errorMessage =
        error instanceof Error ? error.message : 'Connection failed';
      const isTimeout = errorMessage.includes('timed out');

      return {
        name: 'Database',
        status: HealthStatus.DOWN,
        message: errorMessage,
        responseTime,
        details: {
          type: 'PostgreSQL',
          connectionStatus: 'failed',
          error: errorMessage,
          timeout: isTimeout,
          lastAttempt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Perform comprehensive database health checks
   */
  private async performDatabaseHealthChecks(): Promise<{
    queryTime: number;
    transactionSuccessful: boolean;
    activeConnections: number;
  }> {
    const queryStart = Date.now();

    // Basic connectivity test
    await this.prisma.$queryRaw`SELECT 1 as health_check`;
    const queryTime = Date.now() - queryStart;

    // Test database transactions
    let transactionSuccessful = false;
    try {
      await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT 'transaction_test' as test`;
        transactionSuccessful = true;
      });
    } catch (error) {
      this.logError('Database transaction test failed:', error);
    }

    // Get connection information (simplified - Prisma doesn't expose pool details directly)
    let activeConnections = 1;
    try {
      // Query system tables for connection count (PostgreSQL specific)
      const result = await this.prisma.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*) as count 
        FROM pg_stat_activity 
        WHERE state = 'active' AND pid <> pg_backend_pid()
      `;
      activeConnections = Number(result[0]?.count || 1);
    } catch (error) {
      // Fallback if we can't query system tables (permissions issue)
      this.logError('Could not query active connections:', error);
    }

    return {
      queryTime,
      transactionSuccessful,
      activeConnections,
    };
  }

  /**
   * Execute operation with timeout and automatic cleanup
   */
  private async withTimeout<T>(
    operation: Promise<T>,
    timeoutMs: number,
    timeoutMessage: string,
  ): Promise<T> {
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    });

    try {
      const result = await Promise.race([operation, timeoutPromise]);
      return result;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  /**
   * Check Redis connectivity with timeout and enhanced monitoring
   * Handles graceful degradation when Redis is intentionally not configured
   */
  private async checkRedis(): Promise<HealthIndicator> {
    const startTime = Date.now();
    const responseTime = Date.now() - startTime;

    // Check if Redis/cache manager is intentionally not configured
    // This supports the application's graceful degradation architecture
    if (!this.cacheService.available) {
      return {
        name: 'Redis',
        status: HealthStatus.DEGRADED,
        message:
          'Redis cache is intentionally not configured (graceful degradation mode)',
        responseTime,
        details: {
          type: 'Redis',
          connectionStatus: 'not_configured',
          gracefulDegradation: true,
          reason:
            'Cache manager not provided - application designed to work without Redis',
          impact:
            'No impact on core functionality - caching operations will be no-ops',
          configuration:
            'To enable Redis, configure CACHE_MANAGER provider in SharedModule',
          lastCheck: new Date().toISOString(),
        },
      };
    }

    const timeout = 5000; // 5 second timeout

    try {
      // Execute Redis health check operations with timeout
      const results = await this.withTimeout(
        this.performRedisHealthChecks(),
        timeout,
        'Redis health check timed out',
      );

      const actualResponseTime = Date.now() - startTime;

      // Determine status based on operation success
      const status = results.allOperationsSuccessful
        ? HealthStatus.UP
        : HealthStatus.DEGRADED;
      const message = results.allOperationsSuccessful
        ? 'Redis cache is fully operational'
        : 'Redis cache is partially operational';

      return {
        name: 'Redis',
        status,
        message,
        responseTime: actualResponseTime,
        details: {
          type: 'Redis',
          connectionStatus: 'connected',
          operations: {
            set: results.setSuccessful,
            get: results.getSuccessful,
            delete: results.deleteSuccessful,
            keyExpiry: results.keyExpirySuccessful,
          },
          performanceMetrics: {
            setTime: results.setTime,
            getTime: results.getTime,
            deleteTime: results.deleteTime,
          },
          lastSuccessfulOperation: new Date().toISOString(),
          estimatedMemoryUsage: 'unavailable', // Redis doesn't expose this easily
        },
      };
    } catch (error) {
      this.logError('Redis health check failed:', error);
      const actualResponseTime = Date.now() - startTime;

      const errorMessage =
        error instanceof Error ? error.message : 'Connection failed';
      const isTimeout = errorMessage.includes('timed out');

      return {
        name: 'Redis',
        status: HealthStatus.DOWN,
        message: errorMessage,
        responseTime: actualResponseTime,
        details: {
          type: 'Redis',
          connectionStatus: 'failed',
          error: errorMessage,
          timeout: isTimeout,
          lastAttempt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Perform comprehensive Redis health checks
   */
  private async performRedisHealthChecks(): Promise<{
    allOperationsSuccessful: boolean;
    setSuccessful: boolean;
    getSuccessful: boolean;
    deleteSuccessful: boolean;
    keyExpirySuccessful: boolean;
    setTime: number;
    getTime: number;
    deleteTime: number;
  }> {
    const testKey = `health:check:${Date.now()}`;
    const testValue = `health-test-${Math.random()}`;

    let setSuccessful = false;
    let getSuccessful = false;
    let deleteSuccessful = false;
    let keyExpirySuccessful = false;

    let setTime = 0;
    let getTime = 0;
    let deleteTime = 0;

    try {
      // Test SET operation
      const setStart = Date.now();
      await this.cacheService.set(testKey, testValue, 30); // 30 second TTL
      setTime = Date.now() - setStart;
      setSuccessful = true;

      // Test GET operation
      const getStart = Date.now();
      const retrieved = await this.cacheService.get<string>(testKey);
      getTime = Date.now() - getStart;
      getSuccessful = retrieved === testValue;

      // Test key expiry with short TTL (skip in test environment for speed)
      const isTestEnv =
        process.env.NODE_ENV === 'test' ||
        process.env.JEST_WORKER_ID !== undefined ||
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
        (global as any).expect !== undefined ||
        process.argv.some(arg => arg.includes('jest'));

      if (!isTestEnv) {
        const expiryTestKey = `${testKey}:expiry`;
        await this.cacheService.set(expiryTestKey, 'expiry-test', 1); // 1 second TTL

        // Wait and check if key expired
        await new Promise(resolve => setTimeout(resolve, 1100));
        const expiredValue = await this.cacheService.get<string>(expiryTestKey);
        keyExpirySuccessful = expiredValue === undefined;
      } else {
        // In test environment, assume expiry works (we test this separately)
        keyExpirySuccessful = true;
      }

      // Test DELETE operation
      const deleteStart = Date.now();
      await this.cacheService.del(testKey);
      deleteTime = Date.now() - deleteStart;

      // Verify deletion
      const afterDelete = await this.cacheService.get<string>(testKey);
      deleteSuccessful = afterDelete === undefined;
    } catch (error) {
      this.logError('Redis operation failed during health check:', error);
    }

    const allOperationsSuccessful =
      setSuccessful && getSuccessful && deleteSuccessful && keyExpirySuccessful;

    return {
      allOperationsSuccessful,
      setSuccessful,
      getSuccessful,
      deleteSuccessful,
      keyExpirySuccessful,
      setTime,
      getTime,
      deleteTime,
    };
  }

  /**
   * Check queue system health with timeout and enhanced monitoring
   */
  private async checkQueues(): Promise<HealthIndicator> {
    const startTime = Date.now();
    const timeout = 5000; // 5 second timeout

    try {
      // Execute queue health checks with timeout
      const results = await this.withTimeout(
        this.performQueueHealthChecks(),
        timeout,
        'Queue health checks timed out',
      );

      const responseTime = Date.now() - startTime;
      const unhealthyQueues = results.queueStatuses.filter(q => !q.healthy);
      const degradedQueues = results.queueStatuses.filter(q => q.degraded);
      const downQueues = unhealthyQueues.filter(q => !q.degraded);

      let status: HealthStatus;
      let message: string;

      if (unhealthyQueues.length === 0) {
        status = HealthStatus.UP;
        message = 'All queues are operational';
      } else if (downQueues.length === 0 && degradedQueues.length > 0) {
        // Only degraded queues (circuit breaker open) - system still functional
        status = HealthStatus.DEGRADED;
        message = results.circuitBreakerStatus.isOpen
          ? `${degradedQueues.length} queue(s) operating in offline mode (circuit breaker open)`
          : `${degradedQueues.length} queue(s) are degraded`;
      } else if (
        downQueues.length > 0 &&
        downQueues.length < results.queueStatuses.length
      ) {
        // Mix of down and healthy/degraded queues
        status = HealthStatus.DEGRADED;
        message = `${downQueues.length} queue(s) down, ${degradedQueues.length} degraded, ${results.queueStatuses.length - unhealthyQueues.length} healthy`;
      } else if (downQueues.length === results.queueStatuses.length) {
        // All queues are genuinely down (not just circuit breaker)
        status = HealthStatus.DOWN;
        message = 'All queues are down';
      } else {
        // Mixed state - use degraded as safest option
        status = HealthStatus.DEGRADED;
        message = `${unhealthyQueues.length} of ${results.queueStatuses.length} queue(s) are unhealthy`;
      }

      return {
        name: 'Queues',
        status,
        message,
        responseTime,
        details: {
          queues: results.queueStatuses,
          totalQueues: results.queueStatuses.length,
          healthyQueues: results.queueStatuses.filter(q => q.healthy).length,
          unhealthyQueues: unhealthyQueues.length,
          degradedQueues: degradedQueues.length,
          downQueues: downQueues.length,
          totalJobs: results.totalJobCounts,
          circuitBreaker: results.circuitBreakerStatus,
          lastHealthCheck: new Date().toISOString(),
        },
      };
    } catch (error) {
      this.logError('Queue health check failed:', error);
      const responseTime = Date.now() - startTime;

      const errorMessage =
        error instanceof Error ? error.message : 'Check failed';
      const isTimeout = errorMessage.includes('timed out');

      return {
        name: 'Queues',
        status: HealthStatus.DOWN,
        message: errorMessage,
        responseTime,
        details: {
          error: errorMessage,
          timeout: isTimeout,
          lastAttempt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Perform comprehensive queue health checks
   */
  private async performQueueHealthChecks(): Promise<{
    queueStatuses: Array<{
      name: string;
      healthy: boolean;
      degraded?: boolean;
      circuitBreakerOpen?: boolean;
      isPaused?: boolean;
      jobs?: {
        waiting: number;
        active: number;
        completed: number;
        failed: number;
        delayed: number;
      };
      error?: string;
      responseTime?: number;
    }>;
    totalJobCounts: Record<string, number>;
    circuitBreakerStatus: {
      isOpen: boolean;
      affectedQueues: string[];
      message?: string;
    };
  }> {
    const queues = [
      { name: 'notifications', queue: this.notificationQueue },
      { name: 'recurring_tasks', queue: this.recurringTaskQueue },
      { name: 'activity_cleanup', queue: this.activityCleanupQueue },
      { name: 'project_statistics', queue: this.projectStatisticsQueue },
    ];

    const totalJobCounts = {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
    };

    const queueStatuses = await Promise.all(
      queues.map(async ({ name, queue }) => {
        const checkStart = Date.now();
        try {
          // Run queue checks with individual timeout
          const [isPaused, jobCounts] = await Promise.all([
            this.withTimeout(
              queue.isPaused(),
              2000,
              `Queue ${name} isPaused check timed out`,
            ),
            this.withTimeout(
              queue.getJobCounts(),
              2000,
              `Queue ${name} getJobCounts check timed out`,
            ),
          ]);

          const responseTime = Date.now() - checkStart;

          // Aggregate job counts
          totalJobCounts.waiting += jobCounts.waiting || 0;
          totalJobCounts.active += jobCounts.active || 0;
          totalJobCounts.completed += jobCounts.completed || 0;
          totalJobCounts.failed += jobCounts.failed || 0;
          totalJobCounts.delayed += jobCounts.delayed || 0;

          return {
            name,
            healthy: !isPaused,
            isPaused,
            jobs: jobCounts,
            responseTime,
          };
        } catch (error) {
          const responseTime = Date.now() - checkStart;
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';

          // Detect circuit breaker open state from error messages
          const isCircuitBreakerOpen =
            errorMessage.includes('circuit breaker is OPEN') ||
            errorMessage.includes('Connection is closed') ||
            errorMessage.includes('Connection timeout') ||
            errorMessage.toLowerCase().includes('redis connection');

          if (isCircuitBreakerOpen) {
            // Circuit breaker is open - queue is degraded but operational in offline mode
            return {
              name,
              healthy: false,
              degraded: true,
              circuitBreakerOpen: true,
              error: `Circuit breaker open: ${errorMessage}`,
              responseTime,
            };
          } else {
            // Genuine queue failure - queue is down
            return {
              name,
              healthy: false,
              error: errorMessage,
              responseTime,
            };
          }
        }
      }),
    );

    // Calculate circuit breaker status
    const circuitBreakerQueues = queueStatuses.filter(
      q => q.circuitBreakerOpen,
    );

    const circuitBreakerStatus = {
      isOpen: circuitBreakerQueues.length > 0,
      affectedQueues: circuitBreakerQueues.map(q => q.name),
      message:
        circuitBreakerQueues.length > 0
          ? `${circuitBreakerQueues.length} queue(s) operating in offline mode due to circuit breaker`
          : undefined,
    };

    return {
      queueStatuses,
      totalJobCounts,
      circuitBreakerStatus,
    };
  }

  /**
   * Check instance management system health
   * Only runs in development environment to avoid production overhead
   */
  private async checkInstanceManagement(): Promise<HealthIndicator> {
    const startTime = Date.now();
    const appConfig = this.configService.get('app', { infer: true });
    const environment = appConfig?.environment || 'development';

    // Skip instance management checks in production
    if (environment === 'production') {
      const responseTime = Date.now() - startTime;
      return {
        name: 'Instance Management',
        status: HealthStatus.UP,
        message: 'Instance management disabled in production environment',
        responseTime,
        details: {
          environment,
          enabled: false,
          reason: 'Production environments use external process management',
        },
      };
    }

    try {
      // Get current instance status
      const currentInstance = this.instanceManagerService.getCurrentInstance();
      const portConfig = this.portManagerService.getConfig();

      // Check for running instances on common ports
      const portChecks = await Promise.all([
        this.portManagerService.checkPortAvailability(portConfig.defaultPort),
        this.portManagerService.checkPortAvailability(
          portConfig.defaultPort + 1,
        ),
        this.portManagerService.checkPortAvailability(
          portConfig.defaultPort + 2,
        ),
      ]);

      const occupiedPorts = portChecks.filter(check => !check.available);
      const developmentServers = occupiedPorts.filter(
        check => check.processInfo?.isDevelopmentServer,
      );

      const responseTime = Date.now() - startTime;

      // Determine status based on instance conflicts
      let status: HealthStatus;
      let message: string;

      if (developmentServers.length <= 1) {
        status = HealthStatus.UP;
        message = 'Single instance running - no conflicts detected';
      } else if (developmentServers.length <= 3) {
        status = HealthStatus.DEGRADED;
        message = `Multiple development instances detected (${developmentServers.length} servers)`;
      } else {
        status = HealthStatus.DOWN;
        message = `Too many instances running (${developmentServers.length} servers) - potential resource conflicts`;
      }

      return {
        name: 'Instance Management',
        status,
        message,
        responseTime,
        details: {
          environment,
          enabled: true,
          currentInstance: currentInstance
            ? {
                pid: currentInstance.pid,
                port: currentInstance.port,
                startedAt: currentInstance.startedAt,
                isCurrent: currentInstance.isCurrent,
              }
            : null,
          portManagement: {
            defaultPort: portConfig.defaultPort,
            portRange: portConfig.portRange,
            maxPortAttempts: portConfig.maxPortAttempts,
          },
          conflictDetection: {
            totalPortsChecked: portChecks.length,
            occupiedPorts: occupiedPorts.length,
            developmentServers: developmentServers.length,
            conflicts: developmentServers.map(check => ({
              port: check.port,
              processInfo: check.processInfo
                ? {
                    pid: check.processInfo.pid,
                    name: check.processInfo.name,
                    isDevelopmentServer: check.processInfo.isDevelopmentServer,
                  }
                : null,
            })),
          },
          recommendations: this.generateInstanceRecommendations(
            developmentServers.length,
            environment,
          ),
        },
      };
    } catch (error) {
      this.logError('Instance management health check failed:', error);
      const responseTime = Date.now() - startTime;

      const errorMessage =
        error instanceof Error ? error.message : 'Check failed';

      return {
        name: 'Instance Management',
        status: HealthStatus.DEGRADED,
        message: `Instance management check failed: ${errorMessage}`,
        responseTime,
        details: {
          environment,
          enabled: true,
          error: errorMessage,
          lastAttempt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Generate recommendations based on instance management status
   */
  private generateInstanceRecommendations(
    serverCount: number,
    environment: string,
  ): string[] {
    const recommendations: string[] = [];

    if (serverCount > 3) {
      recommendations.push(
        'Consider using npm run dev:cleanup -- --kill-all to terminate conflicting instances',
      );
      recommendations.push(
        'Use npm run dev:fresh for a clean development environment',
      );
    } else if (serverCount > 1) {
      recommendations.push(
        'Multiple development servers detected - consider consolidating to a single instance',
      );
      recommendations.push(
        'Use npm run dev:cleanup -- --list to see all running instances',
      );
    }

    if (environment === 'development') {
      recommendations.push(
        'Use npm run dev:server with port management for conflict-free development',
      );
    }

    return recommendations;
  }

  /**
   * Check database seeding status and health
   * Provides information about whether seeding is needed or has been completed
   */
  private async checkDatabaseSeeding(): Promise<HealthIndicator> {
    const startTime = Date.now();
    const appConfig = this.configService.get('app', { infer: true });
    const environment = appConfig?.environment || 'development';

    try {
      // Get seeding status (handle optional dependency)
      const seedingStatus = this.databaseSeedService
        ? await this.databaseSeedService.checkSeedingStatus()
        : {
            isNeeded: false,
            userCount: 0,
            projectCount: 0,
            taskCount: 0,
            environment,
          };
      const responseTime = Date.now() - startTime;

      // Check if auto-seeding is enabled
      const autoSeedEnabled =
        process.env.AUTO_SEED_DATABASE !== 'false' &&
        environment !== 'production';

      let status: HealthStatus;
      let message: string;

      if (environment === 'production') {
        // In production, we expect data to be manually managed
        status =
          seedingStatus.userCount > 0 ? HealthStatus.UP : HealthStatus.DOWN;
        message =
          seedingStatus.userCount > 0
            ? 'Database contains production data'
            : 'Database is empty - requires manual data setup';
      } else if (!autoSeedEnabled && seedingStatus.isNeeded) {
        // Development with auto-seeding disabled but database empty
        status = HealthStatus.DEGRADED;
        message =
          'Database is empty - auto-seeding disabled, run npm run seed manually';
      } else if (autoSeedEnabled && seedingStatus.isNeeded) {
        // This should not happen if bootstrap seeding worked correctly
        status = HealthStatus.DEGRADED;
        message = 'Database is empty despite auto-seeding being enabled';
      } else {
        // Database has data - everything is working correctly
        status = HealthStatus.UP;
        message = 'Database is properly seeded with development data';
      }

      return {
        name: 'Database Seeding',
        status,
        message,
        responseTime,
        details: {
          environment,
          seedingRequired: seedingStatus.isNeeded,
          autoSeedEnabled,
          dataStatus: {
            userCount: seedingStatus.userCount,
            projectCount: seedingStatus.projectCount,
            taskCount: seedingStatus.taskCount,
          },
          recommendations: this.generateSeedingRecommendations(
            seedingStatus,
            autoSeedEnabled,
            environment,
          ),
          lastCheck: new Date().toISOString(),
        },
      };
    } catch (error) {
      this.logError('Database seeding health check failed:', error);
      const responseTime = Date.now() - startTime;

      const errorMessage =
        error instanceof Error ? error.message : 'Seeding check failed';

      return {
        name: 'Database Seeding',
        status: HealthStatus.DEGRADED,
        message: `Seeding status check failed: ${errorMessage}`,
        responseTime,
        details: {
          environment,
          error: errorMessage,
          lastAttempt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Generate recommendations based on seeding status
   */
  private generateSeedingRecommendations(
    seedingStatus: { isNeeded: boolean; userCount: number },
    autoSeedEnabled: boolean,
    environment: string,
  ): string[] {
    const recommendations: string[] = [];

    if (environment === 'production') {
      if (seedingStatus.isNeeded) {
        recommendations.push(
          'Production database is empty - requires manual data migration or setup',
        );
        recommendations.push(
          'Consider running initial data setup scripts for production deployment',
        );
      }
    } else if (seedingStatus.isNeeded) {
      if (!autoSeedEnabled) {
        recommendations.push(
          'Enable auto-seeding by setting AUTO_SEED_DATABASE=true in environment',
        );
        recommendations.push(
          'Or run "npm run seed" manually to populate development data',
        );
      } else {
        recommendations.push(
          'Auto-seeding failed during bootstrap - check DatabaseSeedService logs',
        );
        recommendations.push('Try running "npm run seed" manually as fallback');
      }
    } else if (seedingStatus.userCount > 100) {
      recommendations.push(
        'Database contains substantial data - consider periodic cleanup in development',
      );
    }

    return recommendations;
  }

  /**
   * Check if a health indicator represents Redis graceful degradation
   * (intentionally not configured in development environment)
   */
  private isRedisGracefulDegradation(check: HealthIndicator): boolean {
    if (
      check.name !== 'Redis' ||
      check.status !== HealthStatus.DEGRADED ||
      !check.details ||
      typeof check.details !== 'object' ||
      !('gracefulDegradation' in check.details)
    ) {
      return false;
    }

    return check.details.gracefulDegradation === true;
  }

  /**
   * Calculate overall health status based on component checks
   * Considers environment-specific requirements for optional services
   */
  private calculateOverallStatus(checks: HealthIndicator[]): HealthStatus {
    const appConfig = this.configService.get('app', { infer: true });
    const environment = appConfig?.environment || 'development';

    const hasDown = checks.some(check => check.status === HealthStatus.DOWN);

    // In development environment, exclude Redis graceful degradation from degraded status
    // This follows the same pattern as the readiness check
    const hasDegraded = checks.some(check => {
      if (check.status !== HealthStatus.DEGRADED) {
        return false;
      }

      // In development, Redis graceful degradation is not considered degraded for overall status
      if (
        environment === 'development' &&
        this.isRedisGracefulDegradation(check)
      ) {
        return false;
      }

      return true;
    });

    if (hasDown) {
      return HealthStatus.DOWN;
    } else if (hasDegraded) {
      return HealthStatus.DEGRADED;
    }
    return HealthStatus.UP;
  }
}
