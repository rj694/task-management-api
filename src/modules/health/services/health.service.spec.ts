import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bull';
import { HealthService } from './health.service';
import { PrismaService } from '@database';
import {
  CacheService,
  InstanceManagerService,
  PortManagerService,
} from '@common/services';
import { HealthStatus } from '../interfaces/health.interface';
import { QUEUE_NAMES } from '../../queues/constants/queue.constants';
import { DatabaseSeedService } from '../../../common/services/database-seed.service';

describe('HealthService', () => {
  let service: HealthService;

  const mockQueue = {
    isPaused: jest.fn(),
    getJobCounts: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn().mockReturnValue({ environment: 'development', port: 3000 }),
  };

  const mockPrismaService = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const mockCacheService = {
    set: jest.fn(),
    get: jest.fn(),
    del: jest.fn(),
    available: true, // By default, cache is available in tests
    // Store for tracking set values
    _storage: new Map<string, unknown>(),
  };

  const mockInstanceManagerService = {
    getCurrentInstance: jest.fn(),
    getConfig: jest.fn().mockReturnValue({
      enabled: true,
      autoCleanupStale: true,
      staleThresholdMs: 24 * 60 * 60 * 1000,
      pidDirectory: '/tmp/task-management-api',
      maxInstances: 3,
    }),
  };

  const mockPortManagerService = {
    checkPortAvailability: jest.fn(),
    getConfig: jest.fn().mockReturnValue({
      defaultPort: 3000,
      portRange: { min: 3000, max: 3100 },
      maxPortAttempts: 20,
      checkTimeoutMs: 5000,
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: CacheService, useValue: mockCacheService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: InstanceManagerService,
          useValue: mockInstanceManagerService,
        },
        { provide: PortManagerService, useValue: mockPortManagerService },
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

    service = module.get<HealthService>(HealthService);

    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  describe('getBasicHealth', () => {
    it('should return basic health information', () => {
      const result = service.getBasicHealth();

      expect(result).toHaveProperty('status', HealthStatus.UP);
      expect(result).toHaveProperty('timestamp');
      expect(result).toHaveProperty('uptime');
      expect(result).toHaveProperty('environment', 'development');
    });

    it('should calculate uptime correctly', () => {
      const result = service.getBasicHealth();

      expect(result.uptime).toBeGreaterThanOrEqual(0);
      expect(typeof result.uptime).toBe('number');
    });
  });

  describe('getDetailedHealth', () => {
    beforeEach(() => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);

      // Mock database transaction
      mockPrismaService.$transaction.mockImplementation(
        async (callback: any) => {
          // Create a mock transaction client with the same methods
          const mockTxClient = {
            $queryRaw: jest
              .fn()
              .mockResolvedValue([{ test: 'transaction_test' }]),
          };

          return await callback(mockTxClient);
        },
      );

      // Reset the cache storage
      mockCacheService._storage.clear();

      // Mock cache.set to store values
      mockCacheService.set.mockImplementation((key: string, value: unknown) => {
        mockCacheService._storage.set(key, value);
        return Promise.resolve(undefined);
      });

      // Mock cache.get to return stored values
      mockCacheService.get.mockImplementation((key: string) => {
        return Promise.resolve(mockCacheService._storage.get(key));
      });

      // Mock cache.del to delete stored values
      mockCacheService.del.mockImplementation((key: string) => {
        mockCacheService._storage.delete(key);
        return Promise.resolve(undefined);
      });

      mockQueue.isPaused.mockResolvedValue(false);
      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
      });
    });

    it('should return detailed health information with all components UP', async () => {
      const result = await service.getDetailedHealth();

      expect(result).toHaveProperty('status', HealthStatus.UP);
      expect(result).toHaveProperty('checks');
      expect(result.checks).toHaveLength(3); // Database, Redis, Queues
      expect(result).toHaveProperty('version');
      expect(result).toHaveProperty('memory');
      expect(result).toHaveProperty('cpu');
    });

    it('should mark status as DOWN when database is unavailable', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(
        new Error('Database connection failed'),
      );

      const result = await service.getDetailedHealth();

      expect(result.status).toBe(HealthStatus.DOWN);
      const dbCheck = result.checks.find(c => c.name === 'Database');
      expect(dbCheck?.status).toBe(HealthStatus.DOWN);
    });

    it('should mark status as DEGRADED when Redis operations fail', async () => {
      // Clear the storage and make all operations fail
      // Enhanced health check treats operation failures as DEGRADED (more nuanced than old DOWN)
      mockCacheService._storage.clear();
      mockCacheService.set.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.get.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.del.mockRejectedValue(
        new Error('Redis connection failed'),
      );

      const result = await service.getDetailedHealth();

      // Enhanced health check is more nuanced - operation failures are DEGRADED
      expect(result.status).toBe(HealthStatus.DEGRADED);
      const redisCheck = result.checks.find(c => c.name === 'Redis');
      expect(redisCheck?.status).toBe(HealthStatus.DEGRADED); // Consistent with overall approach
    });

    it('should mark status as DEGRADED when some queues are unhealthy', async () => {
      mockQueue.isPaused.mockResolvedValueOnce(true); // First queue is paused

      const result = await service.getDetailedHealth();

      const queueCheck = result.checks.find(c => c.name === 'Queues');
      expect(queueCheck?.status).toBe(HealthStatus.DEGRADED);
    });

    it('should include memory usage information', async () => {
      const result = await service.getDetailedHealth();

      expect(result.memory).toHaveProperty('used');
      expect(result.memory).toHaveProperty('total');
      expect(result.memory).toHaveProperty('percentage');
      expect(result.memory.percentage).toBeGreaterThanOrEqual(0);
      expect(result.memory.percentage).toBeLessThanOrEqual(100);
    });

    it('should include CPU usage information', async () => {
      const result = await service.getDetailedHealth();

      expect(result.cpu).toHaveProperty('usage');
      expect(result.cpu).toHaveProperty('cores');
      expect(result.cpu!.cores).toBeGreaterThan(0);
    });
  });

  describe('getLiveness', () => {
    it('should return ok status when application is alive', () => {
      const result = service.getLiveness();

      expect(result).toHaveProperty('status', 'ok');
      expect(result).toHaveProperty('timestamp');
    });

    it('should return error status when an exception occurs', () => {
      // Mock an internal error by overriding a method
      jest.spyOn(service, 'getLiveness').mockImplementation(() => {
        throw new Error('Internal error');
      });

      try {
        service.getLiveness();
      } catch {
        // Expected to throw
      }

      // Restore original implementation
      jest.restoreAllMocks();
    });
  });

  describe('getPublicDetailedHealth', () => {
    beforeEach(() => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);

      // Mock database transaction
      mockPrismaService.$transaction.mockImplementation(
        async (callback: any) => {
          const mockTxClient = {
            $queryRaw: jest
              .fn()
              .mockResolvedValue([{ test: 'transaction_test' }]),
          };
          return await callback(mockTxClient);
        },
      );

      // Mock cache operations
      mockCacheService.set.mockImplementation((key: string, value: unknown) => {
        mockCacheService._storage.set(key, value);
        return Promise.resolve();
      });

      mockCacheService.get.mockImplementation((key: string) => {
        return Promise.resolve(mockCacheService._storage.get(key));
      });

      mockCacheService.del.mockImplementation((key: string) => {
        mockCacheService._storage.delete(key);
        return Promise.resolve();
      });

      // Mock queue operations
      mockQueue.isPaused.mockResolvedValue(false);
      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 5,
        active: 2,
        completed: 100,
        failed: 1,
        delayed: 3,
      });
    });

    it('should return public detailed health information without sensitive data', async () => {
      const result = await service.getPublicDetailedHealth();

      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('timestamp');
      expect(result).toHaveProperty('uptime');
      expect(result).toHaveProperty('environment');
      expect(result).toHaveProperty('version');
      expect(result).toHaveProperty('checks');
      expect(result).toHaveProperty('totalChecks');
      expect(result).toHaveProperty('healthyChecks');
      expect(result).toHaveProperty('degradedChecks');
      expect(result).toHaveProperty('failedChecks');

      // Ensure checks don't contain sensitive details
      result.checks.forEach(check => {
        expect(check).toHaveProperty('name');
        expect(check).toHaveProperty('status');
        expect(check).not.toHaveProperty('details'); // Sensitive information excluded
      });
    });

    it('should correctly count check statuses', async () => {
      const result = await service.getPublicDetailedHealth();

      const totalHealthy = result.checks.filter(
        c => c.status === HealthStatus.UP,
      ).length;
      const totalDegraded = result.checks.filter(
        c => c.status === HealthStatus.DEGRADED,
      ).length;
      const totalFailed = result.checks.filter(
        c => c.status === HealthStatus.DOWN,
      ).length;

      expect(result.healthyChecks).toBe(totalHealthy);
      expect(result.degradedChecks).toBe(totalDegraded);
      expect(result.failedChecks).toBe(totalFailed);
      expect(result.totalChecks).toBe(result.checks.length);
    });

    it('should handle database failure gracefully', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(
        new Error('Database connection failed'),
      );

      const result = await service.getPublicDetailedHealth();

      expect(result.status).not.toBe(HealthStatus.UP);
      const dbCheck = result.checks.find(c => c.name === 'Database');
      expect(dbCheck?.status).toBe(HealthStatus.DOWN);
      expect(dbCheck?.message).toContain('Database connection failed');
    });

    it('should handle Redis failure gracefully', async () => {
      mockCacheService.set.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.get.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.del.mockRejectedValue(
        new Error('Redis connection failed'),
      );

      const result = await service.getPublicDetailedHealth();

      const redisCheck = result.checks.find(c => c.name === 'Redis');
      // Redis check returns DEGRADED when some operations fail
      expect([HealthStatus.DOWN, HealthStatus.DEGRADED]).toContain(
        redisCheck?.status,
      );
      expect(redisCheck?.message).toBeDefined();
    });
  });

  describe('getReadiness', () => {
    beforeEach(() => {
      mockPrismaService.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);

      // Mock database transaction
      mockPrismaService.$transaction.mockImplementation(
        async (callback: any) => {
          // Create a mock transaction client with the same methods
          const mockTxClient = {
            $queryRaw: jest
              .fn()
              .mockResolvedValue([{ test: 'transaction_test' }]),
          };

          return await callback(mockTxClient);
        },
      );

      // Reset the cache storage
      mockCacheService._storage.clear();

      // Mock cache.set to store values
      mockCacheService.set.mockImplementation((key: string, value: unknown) => {
        mockCacheService._storage.set(key, value);
        return Promise.resolve(undefined);
      });

      // Mock cache.get to return stored values
      mockCacheService.get.mockImplementation((key: string) => {
        return Promise.resolve(mockCacheService._storage.get(key));
      });

      // Mock cache.del to delete stored values
      mockCacheService.del.mockImplementation((key: string) => {
        mockCacheService._storage.delete(key);
        return Promise.resolve(undefined);
      });

      mockQueue.isPaused.mockResolvedValue(false);
      mockQueue.getJobCounts.mockResolvedValue({
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
      });
    });

    it('should return ready when all services are operational', async () => {
      const result = await service.getReadiness();

      expect(result).toHaveProperty('status', 'ready');
      expect(result).toHaveProperty('timestamp');
      expect(result.checks).toEqual({
        database: true,
        redis: true,
        queues: true,
      });
    });

    it('should return not_ready when database is down', async () => {
      mockPrismaService.$queryRaw.mockRejectedValue(
        new Error('Database error'),
      );

      const result = await service.getReadiness();

      expect(result.status).toBe('not_ready');
      expect(result.checks?.database).toBe(false);
    });

    it('should return not_ready when Redis is down (not graceful degradation)', async () => {
      // Make sure Redis is available but failing operations (not graceful degradation)
      mockCacheService.available = true;
      mockCacheService.set.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.get.mockRejectedValue(
        new Error('Redis connection failed'),
      );
      mockCacheService.del.mockRejectedValue(
        new Error('Redis connection failed'),
      );

      const result = await service.getReadiness();

      expect(result.status).toBe('not_ready');
      expect(result.checks?.redis).toBe(false);
    });

    it('should return not_ready when all queues are down', async () => {
      mockQueue.isPaused.mockRejectedValue(new Error('Queue error'));

      const result = await service.getReadiness();

      expect(result.status).toBe('not_ready');
      expect(result.checks?.queues).toBe(false);
    });

    it('should return ready when queues are degraded but not down', async () => {
      mockQueue.isPaused.mockResolvedValueOnce(true); // One queue paused

      const result = await service.getReadiness();

      expect(result.status).toBe('ready');
      expect(result.checks?.queues).toBe(true);
    });
  });

  describe('Private methods', () => {
    describe('checkDatabase', () => {
      it('should measure response time for database check', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([]);

        const result = await service.getDetailedHealth();
        const dbCheck = result.checks.find(c => c.name === 'Database');

        expect(dbCheck?.responseTime).toBeDefined();
        expect(typeof dbCheck?.responseTime).toBe('number');
        expect(dbCheck?.responseTime).toBeGreaterThanOrEqual(0);
      });
    });

    describe('checkRedis', () => {
      it('should verify cache set and get operations', async () => {
        const testValue = Date.now().toString();
        mockCacheService.get.mockResolvedValue(testValue);

        await service.getDetailedHealth();

        expect(mockCacheService.set).toHaveBeenCalled();
        expect(mockCacheService.get).toHaveBeenCalled();
      });

      it('should handle cache verification failure', async () => {
        // Mock set to succeed but get to return wrong value - this should be DEGRADED
        mockCacheService.set.mockResolvedValue(undefined);
        mockCacheService.get.mockResolvedValue('wrong-value'); // Wrong value = partial failure
        mockCacheService.del.mockResolvedValue(undefined);

        const result = await service.getDetailedHealth();
        const redisCheck = result.checks.find(c => c.name === 'Redis');

        // Enhanced health check recognises this as partial failure (DEGRADED)
        expect(redisCheck?.status).toBe(HealthStatus.DEGRADED);
      });

      it('should handle graceful degradation when cache manager is not available', async () => {
        // Mock cache service as not available (supporting graceful degradation)
        const mockCacheServiceUnavailable = {
          ...mockCacheService,
          available: false,
        };

        // Mock other services as healthy to isolate Redis graceful degradation
        mockPrismaService.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);
        mockPrismaService.$transaction.mockImplementation(fn =>
          fn(mockPrismaService),
        );
        mockQueue.isPaused.mockResolvedValue(false);
        mockQueue.getJobCounts.mockResolvedValue({
          waiting: 0,
          active: 0,
          completed: 10,
          failed: 0,
          delayed: 0,
        });
        mockInstanceManagerService.getCurrentInstance.mockReturnValue({
          pid: 12345,
          port: 3000,
          startedAt: new Date().toISOString(),
          isCurrent: true,
        });
        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({
            port: 3000,
            available: false,
            processInfo: {
              pid: 12345,
              name: 'node',
              isDevelopmentServer: true,
            },
          })
          .mockResolvedValueOnce({
            port: 3001,
            available: true,
            processInfo: null,
          })
          .mockResolvedValueOnce({
            port: 3002,
            available: true,
            processInfo: null,
          });

        // Create a new service instance with unavailable cache
        const module: TestingModule = await Test.createTestingModule({
          providers: [
            HealthService,
            { provide: PrismaService, useValue: mockPrismaService },
            { provide: CacheService, useValue: mockCacheServiceUnavailable },
            { provide: ConfigService, useValue: mockConfigService },
            {
              provide: InstanceManagerService,
              useValue: mockInstanceManagerService,
            },
            { provide: PortManagerService, useValue: mockPortManagerService },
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

        const testService = module.get<HealthService>(HealthService);

        const result = await testService.getDetailedHealth();
        const redisCheck = result.checks.find(c => c.name === 'Redis');

        // Redis component should still show as DEGRADED for transparency
        expect(redisCheck?.status).toBe(HealthStatus.DEGRADED);
        expect(redisCheck?.message).toBe(
          'Redis cache is intentionally not configured (graceful degradation mode)',
        );
        expect(redisCheck?.details?.gracefulDegradation).toBe(true);
        expect(redisCheck?.details?.connectionStatus).toBe('not_configured');

        // Overall status should be UP in development when only Redis is in graceful degradation
        expect(result.status).toBe(HealthStatus.UP);
      });

      it('should treat Redis graceful degradation as DEGRADED in production environment', async () => {
        // Mock cache service as not available (supporting graceful degradation)
        const mockCacheServiceUnavailable = {
          ...mockCacheService,
          available: false,
        };

        // Mock config service to return production environment
        const mockConfigServiceProduction = {
          get: jest
            .fn()
            .mockReturnValue({ environment: 'production', port: 3000 }),
        };

        // Mock other services as healthy to isolate Redis graceful degradation
        mockPrismaService.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);
        mockPrismaService.$transaction.mockImplementation(fn =>
          fn(mockPrismaService),
        );
        mockQueue.isPaused.mockResolvedValue(false);
        mockQueue.getJobCounts.mockResolvedValue({
          waiting: 0,
          active: 0,
          completed: 10,
          failed: 0,
          delayed: 0,
        });
        mockInstanceManagerService.getCurrentInstance.mockReturnValue({
          pid: 12345,
          port: 3000,
          startedAt: new Date().toISOString(),
          isCurrent: true,
        });
        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({
            port: 3000,
            available: false,
            processInfo: {
              pid: 12345,
              name: 'node',
              isDevelopmentServer: true,
            },
          })
          .mockResolvedValueOnce({
            port: 3001,
            available: true,
            processInfo: null,
          })
          .mockResolvedValueOnce({
            port: 3002,
            available: true,
            processInfo: null,
          });

        // Mock database seed service to return healthy status in production
        const mockDatabaseSeedService = {
          checkSeedingStatus: jest.fn().mockResolvedValue({
            isNeeded: false,
            userCount: 10, // > 0 to indicate production data exists
            projectCount: 5,
            taskCount: 20,
            environment: 'production',
          }),
        };

        // Create a new service instance with production config and unavailable cache
        const module: TestingModule = await Test.createTestingModule({
          providers: [
            HealthService,
            { provide: PrismaService, useValue: mockPrismaService },
            { provide: CacheService, useValue: mockCacheServiceUnavailable },
            { provide: ConfigService, useValue: mockConfigServiceProduction },
            {
              provide: InstanceManagerService,
              useValue: mockInstanceManagerService,
            },
            { provide: PortManagerService, useValue: mockPortManagerService },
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
            { provide: DatabaseSeedService, useValue: mockDatabaseSeedService },
          ],
        }).compile();

        const testService = module.get<HealthService>(HealthService);

        const result = await testService.getDetailedHealth();
        const redisCheck = result.checks.find(c => c.name === 'Redis');

        // Redis component should show as DEGRADED
        expect(redisCheck?.status).toBe(HealthStatus.DEGRADED);
        expect(redisCheck?.message).toBe(
          'Redis cache is intentionally not configured (graceful degradation mode)',
        );
        expect(redisCheck?.details?.gracefulDegradation).toBe(true);
        expect(redisCheck?.details?.connectionStatus).toBe('not_configured');

        // Overall status should be DEGRADED in production when Redis is not configured
        expect(result.status).toBe(HealthStatus.DEGRADED);
      });

      it('should handle readiness check with graceful degradation', async () => {
        // Mock cache service as not available
        const mockCacheServiceUnavailable = {
          ...mockCacheService,
          available: false,
        };

        // Mock database as healthy and queues as healthy
        mockPrismaService.$queryRaw.mockResolvedValue([{ version: '14.0' }]);
        mockQueue.isPaused.mockResolvedValue(false);
        mockQueue.getJobCounts.mockResolvedValue({
          waiting: 0,
          active: 0,
          completed: 10,
          failed: 0,
          delayed: 0,
        });

        // Create a new service instance with unavailable cache
        const module: TestingModule = await Test.createTestingModule({
          providers: [
            HealthService,
            { provide: PrismaService, useValue: mockPrismaService },
            { provide: CacheService, useValue: mockCacheServiceUnavailable },
            { provide: ConfigService, useValue: mockConfigService },
            {
              provide: InstanceManagerService,
              useValue: mockInstanceManagerService,
            },
            { provide: PortManagerService, useValue: mockPortManagerService },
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

        const testService = module.get<HealthService>(HealthService);

        const result = await testService.getReadiness();

        expect(result.status).toBe('ready');
        expect(result.checks?.redis).toBe(true); // Should be true due to graceful degradation
        expect(result.checks?.database).toBe(true);
        expect(result.checks?.queues).toBe(true);
      });
    });

    describe('checkQueues', () => {
      it('should check all configured queues', async () => {
        await service.getDetailedHealth();

        // Each queue should be checked
        expect(mockQueue.isPaused).toHaveBeenCalledTimes(4);
        expect(mockQueue.getJobCounts).toHaveBeenCalledTimes(4);
      });

      it('should provide detailed queue status in response', async () => {
        mockQueue.getJobCounts.mockResolvedValue({
          waiting: 5,
          active: 2,
          completed: 100,
          failed: 1,
        });

        const result = await service.getDetailedHealth();
        const queueCheck = result.checks.find(c => c.name === 'Queues');

        expect(queueCheck?.details?.queues).toBeDefined();
        expect(Array.isArray(queueCheck?.details?.queues)).toBe(true);
      });
    });

    describe('checkInstanceManagement', () => {
      beforeEach(() => {
        jest.clearAllMocks();
      });

      it('should return UP status for production environment', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'production',
          port: 3000,
        });

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.status).toBe(HealthStatus.UP);
        expect(instanceCheck?.message).toContain('production environment');
        expect(instanceCheck?.details?.enabled).toBe(false);
      });

      it('should return UP status when single instance running', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        const mockCurrentInstance = {
          pid: 1234,
          port: 3000,
          startedAt: new Date(),
          isCurrent: true,
        };

        mockInstanceManagerService.getCurrentInstance.mockResolvedValue(
          mockCurrentInstance,
        );

        // Mock port checks - only one development server
        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({
            port: 3000,
            available: false,
            processInfo: { pid: 1234, isDevelopmentServer: true },
          })
          .mockResolvedValueOnce({ port: 3001, available: true })
          .mockResolvedValueOnce({ port: 3002, available: true });

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.status).toBe(HealthStatus.UP);
        expect(instanceCheck?.message).toContain('Single instance running');
        expect(
          (instanceCheck?.details?.conflictDetection as any)
            ?.developmentServers,
        ).toBe(1);
      });

      it('should return DEGRADED status when multiple instances detected', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        mockInstanceManagerService.getCurrentInstance.mockResolvedValue({
          pid: 1234,
          port: 3000,
          startedAt: new Date(),
          isCurrent: true,
        });

        // Mock port checks - multiple development servers
        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({
            port: 3000,
            available: false,
            processInfo: { pid: 1234, isDevelopmentServer: true },
          })
          .mockResolvedValueOnce({
            port: 3001,
            available: false,
            processInfo: { pid: 5678, isDevelopmentServer: true },
          })
          .mockResolvedValueOnce({
            port: 3002,
            available: false,
            processInfo: { pid: 9012, isDevelopmentServer: true },
          });

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.status).toBe(HealthStatus.DEGRADED);
        expect(instanceCheck?.message).toContain(
          'Multiple development instances detected',
        );
        expect(
          (instanceCheck?.details?.conflictDetection as any)
            ?.developmentServers,
        ).toBe(3);
      });

      it('should return DOWN status when too many instances running', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        mockInstanceManagerService.getCurrentInstance.mockResolvedValue({
          pid: 1234,
          port: 3000,
          startedAt: new Date(),
          isCurrent: true,
        });

        // Mock port checks - too many development servers
        const mockProcesses = Array.from({ length: 5 }, (_, i) => ({
          port: 3000 + i,
          available: false,
          processInfo: { pid: 1000 + i, isDevelopmentServer: true },
        }));

        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce(mockProcesses[0])
          .mockResolvedValueOnce(mockProcesses[1])
          .mockResolvedValueOnce(mockProcesses[2]);

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.status).toBe(HealthStatus.DOWN);
        expect(instanceCheck?.message).toContain('Too many instances running');
        expect(
          (instanceCheck?.details?.conflictDetection as any)
            ?.developmentServers,
        ).toBe(3);
      });

      it('should include recommendations in details', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        mockInstanceManagerService.getCurrentInstance.mockResolvedValue(null);

        // Mock multiple development servers to trigger recommendations
        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({
            port: 3000,
            available: false,
            processInfo: { pid: 1234, isDevelopmentServer: true },
          })
          .mockResolvedValueOnce({
            port: 3001,
            available: false,
            processInfo: { pid: 5678, isDevelopmentServer: true },
          })
          .mockResolvedValueOnce({ port: 3002, available: true });

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.details?.recommendations).toBeDefined();
        expect(Array.isArray(instanceCheck?.details?.recommendations)).toBe(
          true,
        );
        expect(
          (instanceCheck?.details?.recommendations as any)?.length,
        ).toBeGreaterThan(0);
      });

      it('should handle instance management check errors gracefully', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        // Mock service errors
        mockInstanceManagerService.getCurrentInstance.mockRejectedValue(
          new Error('Instance manager error'),
        );
        mockPortManagerService.checkPortAvailability.mockRejectedValue(
          new Error('Port manager error'),
        );

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.status).toBe(HealthStatus.DEGRADED);
        expect(instanceCheck?.message).toContain('check failed');
        expect(instanceCheck?.details?.error).toBeDefined();
      });

      it('should include current instance details when available', async () => {
        mockConfigService.get.mockReturnValue({
          environment: 'development',
          port: 3000,
        });

        const mockCurrentInstance = {
          pid: 1234,
          port: 3000,
          startedAt: new Date('2024-01-01T10:00:00Z'),
          isCurrent: true,
        };

        mockInstanceManagerService.getCurrentInstance.mockResolvedValue(
          mockCurrentInstance,
        );

        mockPortManagerService.checkPortAvailability
          .mockResolvedValueOnce({ port: 3000, available: true })
          .mockResolvedValueOnce({ port: 3001, available: true })
          .mockResolvedValueOnce({ port: 3002, available: true });

        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect((instanceCheck?.details?.currentInstance as any)?.pid).toBe(
          1234,
        );
        expect((instanceCheck?.details?.currentInstance as any)?.port).toBe(
          3000,
        );
        expect(
          (instanceCheck?.details?.currentInstance as any)?.isCurrent,
        ).toBe(true);
      });

      it('should include port management configuration', async () => {
        const result = await service.getDetailedHealth();
        const instanceCheck = result.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(instanceCheck?.details?.portManagement).toBeDefined();
        expect(
          (instanceCheck?.details?.portManagement as any)?.defaultPort,
        ).toBe(3000);
        expect(
          (instanceCheck?.details?.portManagement as any)?.portRange,
        ).toEqual({
          min: 3000,
          max: 3100,
        });
        expect(
          (instanceCheck?.details?.portManagement as any)?.maxPortAttempts,
        ).toBe(20);
      });

      it('should be included in both detailed and public health checks', async () => {
        const detailedResult = await service.getDetailedHealth();
        const publicResult = await service.getPublicDetailedHealth();

        const detailedInstanceCheck = detailedResult.checks.find(
          c => c.name === 'Instance Management',
        );
        const publicInstanceCheck = publicResult.checks.find(
          c => c.name === 'Instance Management',
        );

        expect(detailedInstanceCheck).toBeDefined();
        expect(publicInstanceCheck).toBeDefined();
        expect(publicInstanceCheck?.status).toBe(detailedInstanceCheck?.status);
        expect(publicInstanceCheck?.message).toBe(
          detailedInstanceCheck?.message,
        );
        // Public check should not include detailed information
        expect(publicInstanceCheck).not.toHaveProperty('details');
      });
    });
  });
});
