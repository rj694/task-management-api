import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bull';
import { HealthService } from './services';
import { PrismaService } from '@database';
import { CacheService } from '@common/services';
import { createMockPrismaService } from '@test/mock-factories';
import { QUEUE_NAMES } from '../queues/constants/queue.constants';

describe('HealthService', () => {
  let service: HealthService;
  let prismaService: PrismaService;
  let configService: ConfigService;

  const mockQueue = {
    isPaused: jest.fn().mockResolvedValue(false),
    getJobCounts: jest.fn().mockResolvedValue({
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
    }),
  };

  const mockCacheService = {
    available: true,
    set: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };

  const mockConfigService = {
    get: jest.fn().mockReturnValue({
      environment: 'test',
    }),
  };

  beforeEach(async () => {
    const mockPrisma = createMockPrismaService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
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
    prismaService = module.get<PrismaService>(PrismaService);
    configService = module.get<ConfigService>(ConfigService);

    // Reset mocks
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return basic health status', () => {
    const result = service.getBasicHealth();

    expect(result).toBeDefined();
    expect(result.status).toBe('UP');
    expect(result.timestamp).toBeDefined();
    expect(typeof result.uptime).toBe('number');
    expect(result.environment).toBeDefined();
    expect(configService.get).toHaveBeenCalledWith('app', { infer: true });
  });

  it('should return detailed health status with all components healthy', async () => {
    // Mock successful database operations
    (prismaService.$queryRaw as jest.Mock)
      .mockResolvedValueOnce([{ health_check: 1 }]) // SELECT 1 query
      .mockResolvedValueOnce([{ count: BigInt(1) }]); // Active connections query
    (prismaService.$transaction as jest.Mock).mockImplementation(
      async callback => {
        return await callback({
          $queryRaw: jest
            .fn()
            .mockResolvedValue([{ test: 'transaction_test' }]),
        });
      },
    );

    // Mock successful cache operations - need to intercept the set call and return the same value on get
    let storedValue: string | undefined;
    mockCacheService.set.mockImplementation((_key: string, value: string) => {
      storedValue = value;
      return Promise.resolve(undefined);
    });
    mockCacheService.get.mockImplementation((_key: string) => {
      return Promise.resolve(storedValue);
    });
    mockCacheService.del.mockImplementation((_key: string) => {
      storedValue = undefined;
      return Promise.resolve(undefined);
    });

    const result = await service.getDetailedHealth();

    expect(result).toBeDefined();
    expect(result.status).toBe('UP');
    expect(result.timestamp).toBeDefined();
    expect(result.checks).toHaveLength(3);

    // Check database component
    const dbCheck = result.checks.find(check => check.name === 'Database');
    expect(dbCheck?.status).toBe('UP');

    // Check Redis component
    const redisCheck = result.checks.find(check => check.name === 'Redis');
    expect(redisCheck?.status).toBe('UP');

    // Check queues component
    const queuesCheck = result.checks.find(check => check.name === 'Queues');
    expect(queuesCheck?.status).toBe('UP');
  });

  it('should handle database connection failure gracefully', async () => {
    // Mock database query to fail
    (prismaService.$queryRaw as jest.Mock).mockRejectedValue(
      new Error('Database connection failed'),
    );

    const result = await service.getDetailedHealth();

    expect(result).toBeDefined();
    expect(result.status).toBe('DOWN'); // Database DOWN makes overall status DOWN

    const dbCheck = result.checks.find(check => check.name === 'Database');
    expect(dbCheck?.status).toBe('DOWN');
  });

  it('should handle Redis unavailable gracefully', async () => {
    // Mock Redis not available
    mockCacheService.available = false;

    const result = await service.getDetailedHealth();

    expect(result).toBeDefined();

    const redisCheck = result.checks.find(check => check.name === 'Redis');
    expect(redisCheck?.status).toBe('DEGRADED');
    expect(redisCheck?.message).toContain('graceful degradation mode');
  });

  it('should return liveness probe status', () => {
    const result = service.getLiveness();

    expect(result).toBeDefined();
    expect(result.status).toBe('ok');
    expect(result.timestamp).toBeDefined();
  });

  it('should return readiness probe status when all systems are healthy', async () => {
    // Mock successful database operations
    (prismaService.$queryRaw as jest.Mock).mockResolvedValue([
      { count: BigInt(1) },
    ]);
    (prismaService.$transaction as jest.Mock).mockResolvedValue(undefined);

    // Mock successful cache operations
    mockCacheService.get.mockResolvedValueOnce('health-test-value');

    const result = await service.getReadiness();

    expect(result).toBeDefined();
    expect(result.status).toBe('ready');
    expect(result.checks?.database).toBe(true);
    expect(result.checks?.redis).toBe(true);
    expect(result.checks?.queues).toBe(true);
  });
});
