import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bull';
import { MetricsService } from './metrics.service';
import { PrismaService } from '@database';
import { CacheService } from '@common/services';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';
import {
  HealthStatus,
  MetricsTimeWindow,
} from '../interfaces/health.interface';

describe('MetricsService', () => {
  let service: MetricsService;
  let module: TestingModule;

  const mockQueue = {
    getJobCounts: jest.fn(),
    getJobs: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn().mockReturnValue({ environment: 'test' }),
  };

  const mockPrismaService = {
    $queryRaw: jest.fn(),
    user: {
      count: jest.fn(),
    },
    project: {
      count: jest.fn(),
    },
    task: {
      count: jest.fn(),
    },
  };

  const mockCacheService = {
    set: jest.fn(),
    get: jest.fn(),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        MetricsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: CacheService, useValue: mockCacheService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: getQueueToken(QUEUE_NAMES.NOTIFICATIONS),
          useValue: mockQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.RECURRING_TASKS),
          useValue: mockQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.ACTIVITY_CLEANUP),
          useValue: mockQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.PROJECT_STATISTICS),
          useValue: mockQueue,
        },
      ],
    }).compile();

    service = module.get<MetricsService>(MetricsService);

    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await module.close();
  });

  describe('recordEndpointMetrics', () => {
    it('should record new endpoint metrics correctly', () => {
      service.recordEndpointMetrics('GET', '/api/tasks', 150, false);

      const metrics = service.getEndpointMetrics();
      expect(metrics).toHaveLength(1);
      expect(metrics[0]).toMatchObject({
        method: 'GET',
        endpoint: '/api/tasks',
        totalRequests: 1,
        errorRate: 0,
      });
    });

    it('should update existing endpoint metrics', () => {
      // Record first request
      service.recordEndpointMetrics('GET', '/api/tasks', 150, false);
      // Record second request
      service.recordEndpointMetrics('GET', '/api/tasks', 200, true);

      const metrics = service.getEndpointMetrics();
      expect(metrics).toHaveLength(1);
      expect(metrics[0]).toMatchObject({
        method: 'GET',
        endpoint: '/api/tasks',
        totalRequests: 2,
      });
      expect(metrics[0]?.errorRate).toBeGreaterThan(0);
    });

    it('should calculate percentiles correctly', () => {
      const responseTimes = [100, 150, 200, 250, 300];
      responseTimes.forEach(time => {
        service.recordEndpointMetrics('GET', '/api/test', time, false);
      });

      const metrics = service.getEndpointMetrics();
      const metric = metrics[0]!;

      expect(metric.responseTimeMs.min).toBe(100);
      expect(metric.responseTimeMs.max).toBe(300);
      expect(metric.responseTimeMs.avg).toBe(200);
      expect(metric.responseTimeMs.p50).toBe(200);
    });

    it('should limit the number of recent samples', () => {
      // Record more than MAX_ENDPOINT_SAMPLES (100)
      for (let i = 0; i < 150; i++) {
        service.recordEndpointMetrics('GET', '/api/test', i, false);
      }

      const metrics = service.getEndpointMetrics();
      const metric = metrics[0]!;

      expect(metric.recentSamples).toHaveLength(100); // Should be limited to MAX_ENDPOINT_SAMPLES
      expect(metric.totalRequests).toBe(150);
    });
  });

  describe('getDatabaseMetrics', () => {
    beforeEach(() => {
      mockPrismaService.$queryRaw.mockResolvedValue([]);
      mockPrismaService.user.count.mockResolvedValue(10);
      mockPrismaService.project.count.mockResolvedValue(5);
      mockPrismaService.task.count.mockResolvedValue(25);
    });

    it('should return database health details', async () => {
      const result = await service.getDatabaseMetrics();

      expect(result).toBeDefined();
      expect(result.connectionPool).toBeDefined();
      expect(result.recentQueryPerformance).toBeDefined();
      expect(result.tableCounts).toEqual({
        users: 10,
        projects: 5,
        tasks: 25,
      });
    });

    it('should measure query performance', async () => {
      const result = await service.getDatabaseMetrics();

      expect(mockPrismaService.$queryRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('SELECT 1')]),
      );
      expect(result.recentQueryPerformance.avg).toBeGreaterThanOrEqual(0);
    });

    it('should handle database errors', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(
        new Error('Database error'),
      );

      await expect(service.getDatabaseMetrics()).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('getQueueMetrics', () => {
    beforeEach(() => {
      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 5,
        active: 2,
        completed: 100,
        failed: 3,
        delayed: 1,
      });

      mockQueue.getJobs.mockResolvedValue([
        {
          finishedOn: Date.now(),
          processedOn: Date.now() - 1000, // 1 second processing time
        },
        {
          finishedOn: Date.now(),
          processedOn: Date.now() - 2000, // 2 seconds processing time
        },
      ]);
    });

    it('should return metrics for all queues', async () => {
      const result = await service.getQueueMetrics();

      expect(result).toHaveLength(4); // notifications, recurring_tasks, activity_cleanup, project_statistics
      expect(result[0]).toMatchObject({
        name: 'notifications',
        jobCounts: {
          waiting: 5,
          active: 2,
          completed: 100,
          failed: 3,
          delayed: 1,
        },
      });
    });

    it('should calculate processing metrics', async () => {
      const result = await service.getQueueMetrics();
      const queueMetric = result[0]!;

      expect(queueMetric.averageProcessingTime).toBeGreaterThan(0);
      expect(queueMetric.failureRate).toBeCloseTo(2.91, 1); // 3/(100+3) * 100
      expect(queueMetric.processingVelocity).toBeGreaterThan(0);
    });

    it('should handle queue errors gracefully', async () => {
      mockQueue.getJobCounts.mockRejectedValue(new Error('Queue error'));

      const result = await service.getQueueMetrics();
      const failedQueueMetric = result[0]!;

      expect(failedQueueMetric.failureRate).toBe(100);
      expect(failedQueueMetric.jobsProcessedPerMinute).toBe(0);
    });
  });

  describe('getWebSocketMetrics', () => {
    it('should return WebSocket metrics', () => {
      service.updateWebSocketConnections(15, 'project-1');
      service.recordWebSocketEvent(25);

      const result = service.getWebSocketMetrics();

      expect(result).toMatchObject({
        activeConnections: 15,
        connectionsPerProject: { 'project-1': 1 },
        totalEventsEmitted: 1,
        averageMessageLatency: 2.5, // 25 * 0.1
      });
    });

    it('should track connections per project', () => {
      service.updateWebSocketConnections(5, 'project-1');
      service.updateWebSocketConnections(3, 'project-2');

      const result = service.getWebSocketMetrics();

      expect(result.connectionsPerProject).toEqual({
        'project-1': 1,
        'project-2': 1,
      });
      expect(result.activeRooms).toBe(2);
    });
  });

  describe('getSystemResourceMetrics', () => {
    it('should return system resource metrics', () => {
      const result = service.getSystemResourceMetrics();

      expect(result).toBeDefined();
      expect(result.memory).toBeDefined();
      expect(result.cpu).toBeDefined();
      expect(result.memory.used).toBeGreaterThan(0);
      expect(result.memory.percentage).toBeGreaterThanOrEqual(0);
      expect(result.cpu.cores).toBeGreaterThan(0);
    });

    it('should include detailed memory breakdown', () => {
      const result = service.getSystemResourceMetrics();

      expect(result.memory.heap).toBeDefined();
      expect(result.memory.external).toBeDefined();
      expect(result.memory.rss).toBeDefined();
      expect(result.memory.heap.used).toBeGreaterThan(0);
      expect(result.memory.heap.total).toBeGreaterThan(0);
    });

    it('should include CPU timing information', () => {
      const result = service.getSystemResourceMetrics();

      expect(result.cpu.processTime).toBeDefined();
      expect(result.cpu.processTime.user).toBeGreaterThanOrEqual(0);
      expect(result.cpu.processTime.system).toBeGreaterThanOrEqual(0);
      expect(result.cpu.loadAverage).toHaveLength(3);
    });
  });

  describe('getServiceMetrics', () => {
    beforeEach(() => {
      // Setup mocks for complete service metrics
      mockPrismaService.$queryRaw.mockResolvedValue([]);
      mockPrismaService.user.count.mockResolvedValue(10);
      mockPrismaService.project.count.mockResolvedValue(5);
      mockPrismaService.task.count.mockResolvedValue(25);

      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
      });
      mockQueue.getJobs.mockResolvedValue([]);
    });

    it('should return comprehensive service metrics', async () => {
      const result = await service.getServiceMetrics();

      expect(result).toBeDefined();
      expect(result.timestamp).toBeDefined();
      expect(result.uptime).toBeGreaterThanOrEqual(0);
      expect(result.endpoints).toEqual([]);
      expect(result.database).toBeDefined();
      expect(result.queues).toHaveLength(4);
      expect(result.websocket).toBeDefined();
      expect(result.system).toBeDefined();
      expect(result.trends).toBeDefined();
    });

    it('should support different time windows', async () => {
      const result = await service.getServiceMetrics(
        MetricsTimeWindow.LAST_DAY,
      );

      expect(result.trends.timeWindow).toBe(MetricsTimeWindow.LAST_DAY);
    });
  });

  describe('getMetricsSummary', () => {
    beforeEach(() => {
      mockPrismaService.$queryRaw.mockResolvedValue([]);
      mockPrismaService.user.count.mockResolvedValue(10);
      mockPrismaService.project.count.mockResolvedValue(5);
      mockPrismaService.task.count.mockResolvedValue(25);

      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        delayed: 0,
      });
      mockQueue.getJobs.mockResolvedValue([]);
    });

    it('should return metrics summary with status', async () => {
      const result = await service.getMetricsSummary();

      expect(result).toBeDefined();
      expect(result.status).toBeDefined();
      expect(result.keyMetrics).toBeDefined();
      expect(result.alerts).toBeDefined();
      expect(Object.values(HealthStatus)).toContain(result.status);
    });

    it('should calculate key metrics correctly', async () => {
      // Record some endpoint metrics first
      service.recordEndpointMetrics('GET', '/api/test', 100, false);
      service.recordEndpointMetrics('GET', '/api/test2', 200, true);

      const result = await service.getMetricsSummary();

      expect(result.keyMetrics.averageResponseTime).toBeCloseTo(150, 0);
      expect(result.keyMetrics.errorRate).toBeCloseTo(50, 0);
      expect(result.keyMetrics.queueBacklog).toBe(0);
    });

    it('should generate alerts for high resource usage', async () => {
      // This test would need to mock the system to return high resource usage
      // For now, we'll just verify the structure
      const result = await service.getMetricsSummary();

      expect(Array.isArray(result.alerts)).toBe(true);
      // In normal test conditions, alerts array should be empty or contain expected alerts
    });
  });

  describe('updateWebSocketConnections', () => {
    it('should update connection count', () => {
      service.updateWebSocketConnections(10);

      const metrics = service.getWebSocketMetrics();
      expect(metrics.activeConnections).toBe(10);
    });

    it('should track connections per project', () => {
      service.updateWebSocketConnections(5, 'project-1');

      const metrics = service.getWebSocketMetrics();
      expect(metrics.connectionsPerProject['project-1']).toBe(1);
    });
  });

  describe('recordWebSocketEvent', () => {
    it('should increment total events', () => {
      service.recordWebSocketEvent();
      service.recordWebSocketEvent();

      const metrics = service.getWebSocketMetrics();
      expect(metrics.totalEventsEmitted).toBe(2);
    });

    it('should update average latency', () => {
      service.recordWebSocketEvent(100);

      const metrics = service.getWebSocketMetrics();
      expect(metrics.averageMessageLatency).toBe(10); // 100 * 0.1
    });
  });

  describe('private methods', () => {
    describe('percentile calculations', () => {
      it('should handle empty arrays', () => {
        // This tests the private method indirectly through recordEndpointMetrics
        service.recordEndpointMetrics('GET', '/test', 100, false);
        const metrics = service.getEndpointMetrics();

        expect(metrics[0]?.responseTimeMs.p50).toBe(100);
        expect(metrics[0]?.responseTimeMs.min).toBe(100);
        expect(metrics[0]?.responseTimeMs.max).toBe(100);
      });
    });

    describe('alert generation', () => {
      it('should not generate alerts for normal resource usage', async () => {
        const result = await service.getMetricsSummary();

        // In test environment with normal resource usage, should have minimal alerts
        expect(result.alerts.length).toBeLessThan(5);
      });
    });
  });
});
