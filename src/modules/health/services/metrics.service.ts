import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';
import * as os from 'os';

import { CacheService } from '@common/services';
import type { Configuration } from '@config';
import { PrismaService } from '@database';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';

import {
  EndpointMetrics,
  DatabasePoolMetrics,
  DatabaseHealthDetails,
  QueueMetrics,
  WebSocketMetrics,
  SystemResourceMetrics,
  ServiceMetricsResponse,
  MetricsSummaryResponse,
  MetricsAlert,
  MetricsDataPoint,
  MetricsTimeWindow,
  PerformancePercentiles,
  HealthStatus,
} from '../interfaces/health.interface';

/**
 * Service for collecting and managing application performance metrics
 *
 * Features:
 * - Response time tracking with percentiles
 * - Database connection pool monitoring
 * - Queue performance metrics
 * - WebSocket connection tracking
 * - System resource monitoring
 * - Historical metrics storage with rolling windows
 * - Memory-efficient storage with automatic cleanup
 */
@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  // In-memory storage for metrics (bounded)
  private readonly endpointMetrics = new Map<string, EndpointMetrics>();
  private readonly historicalData: MetricsDataPoint[] = [];
  private readonly MAX_ENDPOINT_SAMPLES = 100;
  private readonly MAX_HISTORICAL_POINTS = 1440; // 24 hours at 1-minute intervals

  // WebSocket connection tracking
  private webSocketConnections = 0;
  private readonly webSocketConnectionsPerProject = new Map<string, number>();
  private readonly webSocketMetrics = {
    messagesPerSecond: 0,
    totalEventsEmitted: 0,
    connectionRate: 0,
    disconnectionRate: 0,
    errorRate: 0,
    averageMessageLatency: 0,
  };

  // Performance tracking
  private readonly performanceCounters = {
    totalRequests: 0,
    totalErrors: 0,
    lastResetTime: Date.now(),
  };

  /**
   * Creates an instance of MetricsService with proper dependency injection.
   *
   * Uses direct dependency injection of PrismaService instead of dynamic imports
   * to ensure reliable module resolution in both development and production builds.
   * This approach follows NestJS best practices and avoids runtime path resolution issues.
   */
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService<Configuration>,
    private readonly prismaService: PrismaService,
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS)
    private readonly notificationQueue: Queue,
    @InjectQueue(QUEUE_NAMES.RECURRING_TASKS)
    private readonly recurringTaskQueue: Queue,
    @InjectQueue(QUEUE_NAMES.ACTIVITY_CLEANUP)
    private readonly activityCleanupQueue: Queue,
    @InjectQueue(QUEUE_NAMES.PROJECT_STATISTICS)
    private readonly projectStatisticsQueue: Queue,
  ) {
    // Start periodic metrics collection
    this.startPeriodicCollection();
  }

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
   * Record response time for an API endpoint
   */
  recordEndpointMetrics(
    method: string,
    endpoint: string,
    responseTimeMs: number,
    isError: boolean = false,
  ): void {
    const key = `${method}:${endpoint}`;
    const existing = this.endpointMetrics.get(key);

    if (existing) {
      // Update existing metrics
      existing.totalRequests++;
      existing.recentSamples.push(responseTimeMs);

      // Keep only the most recent samples
      if (existing.recentSamples.length > this.MAX_ENDPOINT_SAMPLES) {
        existing.recentSamples = existing.recentSamples.slice(
          -this.MAX_ENDPOINT_SAMPLES,
        );
      }

      // Update percentiles
      existing.responseTimeMs = this.calculatePercentiles(
        existing.recentSamples,
      );

      // Update error rate
      if (isError) {
        existing.errorRate = Math.min(100, existing.errorRate + 1);
      } else {
        existing.errorRate = Math.max(0, existing.errorRate * 0.99); // Decay error rate
      }

      existing.lastUpdated = new Date().toISOString();
    } else {
      // Create new metrics entry
      this.endpointMetrics.set(key, {
        endpoint,
        method,
        totalRequests: 1,
        responseTimeMs: this.calculatePercentiles([responseTimeMs]),
        errorRate: isError ? 1 : 0,
        lastUpdated: new Date().toISOString(),
        recentSamples: [responseTimeMs],
      });
    }

    // Update global counters
    this.performanceCounters.totalRequests++;
    if (isError) {
      this.performanceCounters.totalErrors++;
    }
  }

  /**
   * Get all endpoint metrics
   */
  getEndpointMetrics(): EndpointMetrics[] {
    return Array.from(this.endpointMetrics.values());
  }

  /**
   * Get database connection pool metrics
   */
  async getDatabaseMetrics(): Promise<DatabaseHealthDetails> {
    try {
      // Get connection pool information (if available through Prisma extensions)
      const poolMetrics: DatabasePoolMetrics = {
        totalConnections: 10, // Default for development
        activeConnections: 1,
        idleConnections: 9,
        waitingConnections: 0,
        averageQueryTime: 5,
        slowQueries: 0,
        connectionErrors: 0,
        poolUtilisation: 10,
      };

      // Perform sample queries to get response time metrics
      const queryStartTime = Date.now();
      await this.prismaService.$queryRaw`SELECT 1`;
      const queryTime = Date.now() - queryStartTime;

      // Get table counts for key tables
      const [userCount, projectCount, taskCount] = await Promise.all([
        this.prismaService.user.count(),
        this.prismaService.project.count(),
        this.prismaService.task.count(),
      ]);

      return {
        connectionPool: poolMetrics,
        recentQueryPerformance: this.calculatePercentiles([queryTime]),
        tableCounts: {
          users: userCount,
          projects: projectCount,
          tasks: taskCount,
        },
      };
    } catch (error) {
      this.logError('Failed to collect database metrics:', error);
      throw error;
    }
  }

  /**
   * Get queue performance metrics
   */
  async getQueueMetrics(): Promise<QueueMetrics[]> {
    const queues = [
      { name: 'notifications', queue: this.notificationQueue },
      { name: 'recurring_tasks', queue: this.recurringTaskQueue },
      { name: 'activity_cleanup', queue: this.activityCleanupQueue },
      { name: 'project_statistics', queue: this.projectStatisticsQueue },
    ];

    const queueMetrics: QueueMetrics[] = [];

    for (const { name, queue } of queues) {
      try {
        const jobCounts = await queue.getJobCounts();
        const jobs = await queue.getJobs(['completed'], 0, 100);

        // Calculate processing times from recent completed jobs
        const processingTimes = jobs
          .filter(job => job.finishedOn && job.processedOn)
          .map(job => job.finishedOn! - job.processedOn!)
          .slice(0, 20); // Last 20 jobs

        const averageProcessingTime =
          processingTimes.length > 0
            ? processingTimes.reduce((a, b) => a + b, 0) /
              processingTimes.length
            : 0;

        const failureRate =
          jobCounts.completed > 0
            ? (jobCounts.failed / (jobCounts.completed + jobCounts.failed)) *
              100
            : 0;

        // Estimate processing velocity (jobs per second)
        const processingVelocity =
          averageProcessingTime > 0 ? 1000 / averageProcessingTime : 0;

        queueMetrics.push({
          name,
          jobsProcessedPerMinute: processingVelocity * 60,
          averageProcessingTime,
          jobCounts: {
            waiting: jobCounts.waiting,
            active: jobCounts.active,
            completed: jobCounts.completed,
            failed: jobCounts.failed,
            delayed: jobCounts.delayed,
          },
          failureRate: Math.round(failureRate * 100) / 100,
          processingVelocity: Math.round(processingVelocity * 100) / 100,
        });
      } catch (error) {
        this.logError(`Failed to get metrics for queue ${name}:`, error);

        // Return empty metrics for failed queue
        queueMetrics.push({
          name,
          jobsProcessedPerMinute: 0,
          averageProcessingTime: 0,
          jobCounts: {
            waiting: 0,
            active: 0,
            completed: 0,
            failed: 0,
            delayed: 0,
          },
          failureRate: 100,
          processingVelocity: 0,
        });
      }
    }

    return queueMetrics;
  }

  /**
   * Get WebSocket connection metrics
   */
  getWebSocketMetrics(): WebSocketMetrics {
    return {
      activeConnections: this.webSocketConnections,
      connectionsPerProject: Object.fromEntries(
        this.webSocketConnectionsPerProject,
      ),
      connectionRate: this.webSocketMetrics.connectionRate,
      disconnectionRate: this.webSocketMetrics.disconnectionRate,
      messagesPerSecond: this.webSocketMetrics.messagesPerSecond,
      averageMessageLatency: this.webSocketMetrics.averageMessageLatency,
      activeRooms: this.webSocketConnectionsPerProject.size,
      totalEventsEmitted: this.webSocketMetrics.totalEventsEmitted,
      errorRate: this.webSocketMetrics.errorRate,
    };
  }

  /**
   * Get enhanced system resource metrics
   */
  getSystemResourceMetrics(): SystemResourceMetrics {
    const memoryUsage = process.memoryUsage();
    const totalMemory = os.totalmem();
    const cpuUsage = process.cpuUsage();
    const loadAverage = os.loadavg();

    let diskMetrics;
    try {
      // Note: Getting accurate disk usage requires additional system tools
      // For now, we'll provide a placeholder structure
      diskMetrics = {
        usedGB: 0, // Would need additional tooling to get accurate disk usage
        totalGB: 0,
        percentage: 0,
        path: process.cwd(),
      };
    } catch (error) {
      this.logger.warn('Could not collect disk metrics:', error);
    }

    return {
      memory: {
        used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        total: Math.round(totalMemory / 1024 / 1024),
        percentage: Math.round((memoryUsage.heapUsed / totalMemory) * 100),
        heap: {
          used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
          total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
          limit: Math.round(totalMemory / 1024 / 1024),
        },
        external: Math.round(memoryUsage.external / 1024 / 1024),
        rss: Math.round(memoryUsage.rss / 1024 / 1024),
      },
      cpu: {
        usage:
          Math.round(((cpuUsage.user + cpuUsage.system) / 1000000) * 100) / 100,
        cores: os.cpus().length,
        loadAverage,
        processTime: {
          user: Math.round(cpuUsage.user / 1000),
          system: Math.round(cpuUsage.system / 1000),
        },
      },
      disk: diskMetrics,
    };
  }

  /**
   * Get comprehensive service metrics
   */
  async getServiceMetrics(
    timeWindow: MetricsTimeWindow = MetricsTimeWindow.LAST_HOUR,
  ): Promise<ServiceMetricsResponse> {
    const [database, queues] = await Promise.all([
      this.getDatabaseMetrics(),
      this.getQueueMetrics(),
    ]);

    const system = this.getSystemResourceMetrics();

    return {
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      endpoints: this.getEndpointMetrics(),
      database,
      queues,
      websocket: this.getWebSocketMetrics(),
      system,
      trends: {
        timeWindow,
        dataPoints: this.getHistoricalData(timeWindow),
      },
    };
  }

  /**
   * Get metrics summary for dashboard
   */
  async getMetricsSummary(): Promise<MetricsSummaryResponse> {
    const [, queues] = await Promise.all([
      this.getDatabaseMetrics(),
      this.getQueueMetrics(),
    ]);

    const system = this.getSystemResourceMetrics();

    const endpointMetrics = this.getEndpointMetrics();

    const averageResponseTime =
      endpointMetrics.length > 0
        ? endpointMetrics.reduce(
            (acc, metric) => acc + metric.responseTimeMs.avg,
            0,
          ) / endpointMetrics.length
        : 0;

    const errorRate =
      this.performanceCounters.totalRequests > 0
        ? (this.performanceCounters.totalErrors /
            this.performanceCounters.totalRequests) *
          100
        : 0;

    const queueBacklog = queues.reduce(
      (acc, queue) => acc + queue.jobCounts.waiting,
      0,
    );

    const alerts = this.generateAlerts(
      system,
      queues,
      averageResponseTime,
      errorRate,
    );

    return {
      status: alerts.some(a => a.level === 'critical')
        ? HealthStatus.DOWN
        : alerts.length > 0
          ? HealthStatus.DEGRADED
          : HealthStatus.UP,
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      keyMetrics: {
        averageResponseTime: Math.round(averageResponseTime * 100) / 100,
        errorRate: Math.round(errorRate * 100) / 100,
        activeUsers: this.webSocketConnections,
        queueBacklog,
        memoryUsage: system.memory.percentage,
        cpuUsage: system.cpu.usage,
      },
      alerts,
    };
  }

  /**
   * Update WebSocket connection metrics
   */
  updateWebSocketConnections(count: number, projectId?: string): void {
    this.webSocketConnections = count;

    if (projectId) {
      this.webSocketConnectionsPerProject.set(
        projectId,
        (this.webSocketConnectionsPerProject.get(projectId) || 0) + 1,
      );
    }
  }

  /**
   * Record WebSocket event metrics
   */
  recordWebSocketEvent(latencyMs?: number): void {
    this.webSocketMetrics.totalEventsEmitted++;

    if (latencyMs !== undefined) {
      // Update average latency using exponential moving average
      this.webSocketMetrics.averageMessageLatency =
        this.webSocketMetrics.averageMessageLatency * 0.9 + latencyMs * 0.1;
    }
  }

  /**
   * Calculate performance percentiles from array of values
   */
  private calculatePercentiles(values: number[]): PerformancePercentiles {
    if (values.length === 0) {
      return { p50: 0, p95: 0, p99: 0, min: 0, max: 0, avg: 0 };
    }

    const sorted = values.slice().sort((a, b) => a - b);
    const len = sorted.length;

    return {
      p50: this.percentile(sorted, 0.5),
      p95: this.percentile(sorted, 0.95),
      p99: this.percentile(sorted, 0.99),
      min: sorted[0] ?? 0,
      max: sorted[len - 1] ?? 0,
      avg: sorted.reduce((a, b) => a + b, 0) / len,
    };
  }

  /**
   * Calculate percentile value from sorted array
   */
  private percentile(sortedArray: number[], percentile: number): number {
    const index = Math.ceil(sortedArray.length * percentile) - 1;
    return sortedArray[Math.max(0, index)] || 0;
  }

  /**
   * Get historical data points for specified time window
   */
  private getHistoricalData(timeWindow: MetricsTimeWindow): MetricsDataPoint[] {
    const now = Date.now();
    let cutoffTime: number;

    switch (timeWindow) {
      case MetricsTimeWindow.LAST_HOUR:
        cutoffTime = now - 60 * 60 * 1000;
        break;
      case MetricsTimeWindow.LAST_DAY:
        cutoffTime = now - 24 * 60 * 60 * 1000;
        break;
      case MetricsTimeWindow.LAST_WEEK:
        cutoffTime = now - 7 * 24 * 60 * 60 * 1000;
        break;
      default:
        cutoffTime = now - 60 * 60 * 1000;
    }

    return this.historicalData.filter(
      point => new Date(point.timestamp).getTime() > cutoffTime,
    );
  }

  /**
   * Generate alerts based on metric thresholds
   */
  private generateAlerts(
    system: SystemResourceMetrics,
    queues: QueueMetrics[],
    averageResponseTime: number,
    errorRate: number,
  ): MetricsAlert[] {
    const alerts: MetricsAlert[] = [];
    const timestamp = new Date().toISOString();

    // Memory alerts
    if (system.memory.percentage > 90) {
      alerts.push({
        level: 'critical',
        component: 'Memory',
        message: `Memory usage is critically high at ${system.memory.percentage}%`,
        value: system.memory.percentage,
        threshold: 90,
        timestamp,
      });
    } else if (system.memory.percentage > 75) {
      alerts.push({
        level: 'warning',
        component: 'Memory',
        message: `Memory usage is high at ${system.memory.percentage}%`,
        value: system.memory.percentage,
        threshold: 75,
        timestamp,
      });
    }

    // CPU alerts
    if (system.cpu.usage > 80) {
      alerts.push({
        level: 'critical',
        component: 'CPU',
        message: `CPU usage is critically high at ${system.cpu.usage}%`,
        value: system.cpu.usage,
        threshold: 80,
        timestamp,
      });
    } else if (system.cpu.usage > 60) {
      alerts.push({
        level: 'warning',
        component: 'CPU',
        message: `CPU usage is high at ${system.cpu.usage}%`,
        value: system.cpu.usage,
        threshold: 60,
        timestamp,
      });
    }

    // Response time alerts
    if (averageResponseTime > 1000) {
      alerts.push({
        level: 'critical',
        component: 'Response Time',
        message: `Average response time is critically slow at ${averageResponseTime}ms`,
        value: averageResponseTime,
        threshold: 1000,
        timestamp,
      });
    } else if (averageResponseTime > 500) {
      alerts.push({
        level: 'warning',
        component: 'Response Time',
        message: `Average response time is slow at ${averageResponseTime}ms`,
        value: averageResponseTime,
        threshold: 500,
        timestamp,
      });
    }

    // Error rate alerts
    if (errorRate > 5) {
      alerts.push({
        level: 'critical',
        component: 'Error Rate',
        message: `Error rate is critically high at ${errorRate}%`,
        value: errorRate,
        threshold: 5,
        timestamp,
      });
    } else if (errorRate > 1) {
      alerts.push({
        level: 'warning',
        component: 'Error Rate',
        message: `Error rate is elevated at ${errorRate}%`,
        value: errorRate,
        threshold: 1,
        timestamp,
      });
    }

    // Queue alerts
    queues.forEach(queue => {
      const backlog = queue.jobCounts.waiting + queue.jobCounts.active;
      if (backlog > 1000) {
        alerts.push({
          level: 'critical',
          component: `Queue ${queue.name}`,
          message: `Queue backlog is critically high with ${backlog} jobs`,
          value: backlog,
          threshold: 1000,
          timestamp,
        });
      } else if (backlog > 500) {
        alerts.push({
          level: 'warning',
          component: `Queue ${queue.name}`,
          message: `Queue backlog is high with ${backlog} jobs`,
          value: backlog,
          threshold: 500,
          timestamp,
        });
      }

      if (queue.failureRate > 10) {
        alerts.push({
          level: 'critical',
          component: `Queue ${queue.name}`,
          message: `Queue failure rate is high at ${queue.failureRate}%`,
          value: queue.failureRate,
          threshold: 10,
          timestamp,
        });
      }
    });

    return alerts;
  }

  /**
   * Start periodic metrics collection
   */
  private startPeriodicCollection(): void {
    // Collect system metrics every minute
    setInterval(() => {
      this.collectPeriodicMetrics();
    }, 60000); // Every minute

    this.logger.log('Started periodic metrics collection');
  }

  /**
   * Collect periodic metrics data (separated for proper handling)
   */
  private collectPeriodicMetrics(): void {
    try {
      const system = this.getSystemResourceMetrics();
      const endpointMetrics = this.getEndpointMetrics();

      const avgResponseTime =
        endpointMetrics.length > 0
          ? endpointMetrics.reduce((acc, m) => acc + m.responseTimeMs.avg, 0) /
            endpointMetrics.length
          : 0;

      const dataPoint: MetricsDataPoint = {
        timestamp: new Date().toISOString(),
        memoryUsage: system.memory.percentage,
        cpuUsage: system.cpu.usage,
        responseTime: avgResponseTime,
        activeConnections: this.webSocketConnections,
        queueDepth: 0, // Will be populated by queue metrics
      };

      this.historicalData.push(dataPoint);

      // Keep only recent data points
      if (this.historicalData.length > this.MAX_HISTORICAL_POINTS) {
        this.historicalData.shift();
      }
    } catch (error) {
      this.logError('Failed to collect periodic metrics:', error);
    }
  }
}
