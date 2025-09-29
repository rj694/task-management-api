import { Test, TestingModule } from '@nestjs/testing';

import { CacheWarmingService } from './cache-warming.service';
import { CacheService } from './cache.service';
import { CacheStatisticsService } from './cache-statistics.service';
import type { CacheWarmingStrategy } from './cache-warming.service';

describe('CacheWarmingService', () => {
  let service: CacheWarmingService;

  const mockCacheService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getOrSet: jest.fn(),
    delByPattern: jest.fn(),
    reset: jest.fn(),
  };

  const mockCacheStatisticsService = {
    checkCacheHealth: jest.fn(),
    getStatistics: jest.fn(),
    recordHit: jest.fn(),
    recordMiss: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheWarmingService,
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: CacheStatisticsService,
          useValue: mockCacheStatisticsService,
        },
      ],
    }).compile();

    service = module.get<CacheWarmingService>(CacheWarmingService);

    // Reset all mocks before each test
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onApplicationBootstrap', () => {
    it('should warm startup critical data on application bootstrap', async () => {
      mockCacheStatisticsService.checkCacheHealth.mockResolvedValue({
        status: 'healthy',
        responseTime: 10,
      });

      await service.onApplicationBootstrap();

      // Should have called cache warming for startup data
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'app-config',
        expect.objectContaining({
          environment: expect.any(String),
          version: '1.0.0',
          features: ['realtime', 'caching', 'queues'],
        }),
        3600,
      );
    });
  });

  describe('registerStrategy', () => {
    it('should register a cache warming strategy', () => {
      const strategy: CacheWarmingStrategy = {
        key: 'test-key',
        factory: () => Promise.resolve({ test: 'data' }),
        ttl: 300,
        priority: 'high',
      };

      service.registerStrategy(strategy);

      const registeredStrategies = service.getRegisteredStrategies();
      expect(registeredStrategies).toContain('test-key');
    });

    it('should register multiple strategies', () => {
      const strategies: CacheWarmingStrategy[] = [
        {
          key: 'strategy-1',
          factory: () => Promise.resolve({ data: 1 }),
          ttl: 300,
          priority: 'high',
        },
        {
          key: 'strategy-2',
          factory: () => Promise.resolve({ data: 2 }),
          ttl: 600,
          priority: 'medium',
        },
      ];

      service.registerStrategies(strategies);

      const registeredStrategies = service.getRegisteredStrategies();
      expect(registeredStrategies).toContain('strategy-1');
      expect(registeredStrategies).toContain('strategy-2');
    });
  });

  describe('unregisterStrategy', () => {
    it('should unregister a cache warming strategy', () => {
      const strategy: CacheWarmingStrategy = {
        key: 'test-key',
        factory: () => Promise.resolve({ test: 'data' }),
        ttl: 300,
        priority: 'high',
      };

      service.registerStrategy(strategy);
      expect(service.getRegisteredStrategies()).toContain('test-key');

      service.unregisterStrategy('test-key');
      expect(service.getRegisteredStrategies()).not.toContain('test-key');
    });
  });

  describe('warmCache', () => {
    it('should warm cache with registered strategies', async () => {
      const testData = { test: 'data' };
      const strategy: CacheWarmingStrategy = {
        key: 'test-key',
        factory: () => Promise.resolve(testData),
        ttl: 300,
        priority: 'high',
      };

      // Mock cache miss then successful set
      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategy(strategy);
      const result = await service.warmCache();

      expect(result.totalStrategies).toBe(1);
      expect(result.successful).toBe(1);
      expect(result.failed).toBe(0);
      expect(mockCacheService.get).toHaveBeenCalledWith('test-key');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'test-key',
        testData,
        300,
      );
    });

    it('should handle cache hits and skip warming', async () => {
      const cachedData = { cached: 'data' };
      const strategy: CacheWarmingStrategy = {
        key: 'cached-key',
        factory: jest.fn(),
        ttl: 300,
        priority: 'high',
      };

      // Mock cache hit
      mockCacheService.get.mockResolvedValue(cachedData);

      service.registerStrategy(strategy);
      const result = await service.warmCache();

      expect(result.totalStrategies).toBe(1);
      expect(result.successful).toBe(1);
      expect(result.results[0]).toBeDefined();
      expect(result.results[0]!.cacheHit).toBe(true);
      expect(strategy.factory).not.toHaveBeenCalled();
      expect(mockCacheService.set).not.toHaveBeenCalled();
    });

    it('should handle factory errors with retry logic', async () => {
      const strategy: CacheWarmingStrategy = {
        key: 'error-key',
        factory: jest.fn().mockRejectedValue(new Error('Factory error')),
        ttl: 300,
        priority: 'high',
      };

      mockCacheService.get.mockResolvedValue(undefined);

      service.registerStrategy(strategy);
      const result = await service.warmCache({
        retryAttempts: 2,
        retryDelay: 10, // Short delay for testing
      });

      expect(result.totalStrategies).toBe(1);
      expect(result.successful).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.results[0]).toBeDefined();
      expect(result.results[0]!.error).toBe('Factory error');
      expect(strategy.factory).toHaveBeenCalledTimes(2); // Initial + 1 retry
    });

    it('should respect priority order in strategy execution', async () => {
      const executionOrder: string[] = [];

      const strategies: CacheWarmingStrategy[] = [
        {
          key: 'low-priority',
          factory: () => {
            executionOrder.push('low');
            return Promise.resolve({ priority: 'low' });
          },
          ttl: 300,
          priority: 'low',
        },
        {
          key: 'high-priority',
          factory: () => {
            executionOrder.push('high');
            return Promise.resolve({ priority: 'high' });
          },
          ttl: 300,
          priority: 'high',
        },
        {
          key: 'medium-priority',
          factory: () => {
            executionOrder.push('medium');
            return Promise.resolve({ priority: 'medium' });
          },
          ttl: 300,
          priority: 'medium',
        },
      ];

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategies(strategies);
      await service.warmCache();

      // High priority should execute first
      expect(executionOrder[0]).toBe('high');
      expect(executionOrder[1]).toBe('medium');
      expect(executionOrder[2]).toBe('low');
    });

    it('should skip warming when disabled', async () => {
      const strategy: CacheWarmingStrategy = {
        key: 'test-key',
        factory: jest.fn(),
        ttl: 300,
        priority: 'high',
      };

      service.registerStrategy(strategy);
      const result = await service.warmCache({ enabled: false });

      expect(result.totalStrategies).toBe(0);
      expect(result.successful).toBe(0);
      expect(result.failed).toBe(0);
      expect(strategy.factory).not.toHaveBeenCalled();
    });
  });

  describe('warmKeys', () => {
    it('should warm specific cache keys', async () => {
      const strategies: CacheWarmingStrategy[] = [
        {
          key: 'key-1',
          factory: () => Promise.resolve({ data: 1 }),
          ttl: 300,
          priority: 'high',
        },
        {
          key: 'key-2',
          factory: () => Promise.resolve({ data: 2 }),
          ttl: 300,
          priority: 'high',
        },
      ];

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategies(strategies);
      const result = await service.warmKeys(['key-1']);

      expect(result.totalStrategies).toBe(1);
      expect(result.successful).toBe(1);
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'key-1',
        { data: 1 },
        300,
      );
      expect(mockCacheService.set).not.toHaveBeenCalledWith(
        'key-2',
        expect.anything(),
        expect.anything(),
      );
    });

    it('should handle non-existent keys gracefully', async () => {
      const result = await service.warmKeys(['non-existent-key']);

      expect(result.totalStrategies).toBe(0);
      expect(result.successful).toBe(0);
      expect(result.failed).toBe(0);
    });
  });

  describe('warmAfterInvalidation', () => {
    it('should re-warm cache after invalidation', async () => {
      const strategy: CacheWarmingStrategy = {
        key: 'invalidated-key',
        factory: () => Promise.resolve({ rewarmed: true }),
        ttl: 300,
        priority: 'high',
      };

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategy(strategy);
      await service.warmAfterInvalidation('invalidated-key', ['related-key']);

      expect(mockCacheService.set).toHaveBeenCalledWith(
        'invalidated-key',
        { rewarmed: true },
        300,
      );
    });

    it('should handle multiple related keys', async () => {
      const strategies: CacheWarmingStrategy[] = [
        {
          key: 'key-1',
          factory: () => Promise.resolve({ data: 1 }),
          ttl: 300,
          priority: 'high',
        },
        {
          key: 'key-2',
          factory: () => Promise.resolve({ data: 2 }),
          ttl: 300,
          priority: 'high',
        },
      ];

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategies(strategies);
      await service.warmAfterInvalidation('key-1', ['key-2']);

      expect(mockCacheService.set).toHaveBeenCalledWith(
        'key-1',
        { data: 1 },
        300,
      );
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'key-2',
        { data: 2 },
        300,
      );
    });
  });

  describe('isCurrentlyWarming', () => {
    it('should return false when not warming', () => {
      expect(service.isCurrentlyWarming()).toBe(false);
    });

    it('should return true when warming is in progress', async () => {
      const strategy: CacheWarmingStrategy = {
        key: 'slow-key',
        factory: async () => {
          // Check warming status during execution
          expect(service.isCurrentlyWarming()).toBe(true);
          await new Promise(resolve => setTimeout(resolve, 50));
          return { slow: 'data' };
        },
        ttl: 300,
        priority: 'high',
      };

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategy(strategy);
      await service.warmCache();

      // Should be false after completion
      expect(service.isCurrentlyWarming()).toBe(false);
    });
  });

  describe('error handling', () => {
    it('should handle cache service errors gracefully', async () => {
      const strategy: CacheWarmingStrategy = {
        key: 'error-key',
        factory: () => Promise.resolve({ test: 'data' }),
        ttl: 300,
        priority: 'high',
      };

      // Mock cache service error
      mockCacheService.get.mockRejectedValue(new Error('Cache error'));

      service.registerStrategy(strategy);
      const result = await service.warmCache();

      expect(result.totalStrategies).toBe(1);
      expect(result.successful).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.results[0]).toBeDefined();
      expect(result.results[0]!.error).toContain('Cache error');
    });

    it('should not break concurrent warming on single strategy failure', async () => {
      const strategies: CacheWarmingStrategy[] = [
        {
          key: 'success-key',
          factory: () => Promise.resolve({ success: true }),
          ttl: 300,
          priority: 'high',
        },
        {
          key: 'error-key',
          factory: () => Promise.reject(new Error('Strategy error')),
          ttl: 300,
          priority: 'high',
        },
      ];

      mockCacheService.get.mockResolvedValue(undefined);
      mockCacheService.set.mockResolvedValue(undefined);

      service.registerStrategies(strategies);
      const result = await service.warmCache();

      expect(result.totalStrategies).toBe(2);
      expect(result.successful).toBe(1);
      expect(result.failed).toBe(1);
    });
  });
});
