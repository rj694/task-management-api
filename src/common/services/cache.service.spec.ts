import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Logger } from '@nestjs/common';
import { CacheService } from './cache.service';

describe('CacheService', () => {
  let service: CacheService;

  const mockStore = {
    keys: jest.fn(),
  };

  const mockCacheManager = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    reset: jest.fn(),
    stores: [mockStore],
  };

  beforeEach(async () => {
    // Clear all mocks first
    jest.clearAllMocks();

    // Mock the Logger to prevent noisy test output
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheService,
        {
          provide: CACHE_MANAGER,
          useValue: mockCacheManager,
        },
      ],
    }).compile();

    service = module.get<CacheService>(CacheService);
  });

  afterEach(() => {
    // Restore all mocks after each test
    jest.restoreAllMocks();
  });

  describe('get', () => {
    it('should return cached value when exists', async () => {
      const key = 'test-key';
      const value = { data: 'test' };
      mockCacheManager.get.mockResolvedValue(value);

      const result = await service.get(key);

      expect(result).toEqual(value);
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
    });

    it('should return undefined when value does not exist', async () => {
      const key = 'test-key';
      mockCacheManager.get.mockResolvedValue(undefined);

      const result = await service.get(key);

      expect(result).toBeUndefined();
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
    });

    it('should return undefined on error', async () => {
      const key = 'test-key';
      mockCacheManager.get.mockRejectedValue(new Error('Redis error'));

      const result = await service.get(key);

      expect(result).toBeUndefined();
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
    });
  });

  describe('set', () => {
    it('should set value without TTL', async () => {
      const key = 'test-key';
      const value = { data: 'test' };
      mockCacheManager.set.mockResolvedValue(undefined);

      await service.set(key, value);

      expect(mockCacheManager.set).toHaveBeenCalledWith(key, value, undefined);
    });

    it('should set value with TTL', async () => {
      const key = 'test-key';
      const value = { data: 'test' };
      const ttl = 60; // seconds
      mockCacheManager.set.mockResolvedValue(undefined);

      await service.set(key, value, ttl);

      expect(mockCacheManager.set).toHaveBeenCalledWith(key, value, ttl * 1000);
    });

    it('should handle error gracefully', async () => {
      const key = 'test-key';
      const value = { data: 'test' };
      mockCacheManager.set.mockRejectedValue(new Error('Redis error'));

      await expect(service.set(key, value)).resolves.not.toThrow();
    });
  });

  describe('del', () => {
    it('should delete a cache key', async () => {
      const key = 'test-key';
      mockCacheManager.del.mockResolvedValue(undefined);

      await service.del(key);

      expect(mockCacheManager.del).toHaveBeenCalledWith(key);
    });

    it('should handle error gracefully', async () => {
      const key = 'test-key';
      mockCacheManager.del.mockRejectedValue(new Error('Redis error'));

      await expect(service.del(key)).resolves.not.toThrow();
    });
  });

  describe('delByPattern', () => {
    it('should delete keys matching pattern', async () => {
      const pattern = 'user:';
      const keys = ['user:1', 'user:2', 'user:3'];
      mockStore.keys.mockResolvedValue(keys);
      mockCacheManager.del.mockResolvedValue(undefined);

      await service.delByPattern(pattern);

      expect(mockStore.keys).toHaveBeenCalledWith('user:*');
      expect(mockCacheManager.del).toHaveBeenCalledTimes(3);
      expect(mockCacheManager.del).toHaveBeenCalledWith('user:1');
      expect(mockCacheManager.del).toHaveBeenCalledWith('user:2');
      expect(mockCacheManager.del).toHaveBeenCalledWith('user:3');
    });

    it('should handle no matching keys', async () => {
      const pattern = 'user:';
      mockStore.keys.mockResolvedValue([]);

      await service.delByPattern(pattern);

      expect(mockStore.keys).toHaveBeenCalledWith('user:*');
      expect(mockCacheManager.del).not.toHaveBeenCalled();
    });

    it('should handle error gracefully', async () => {
      const pattern = 'user:';
      mockStore.keys.mockRejectedValue(new Error('Redis error'));

      await expect(service.delByPattern(pattern)).resolves.not.toThrow();
    });
  });

  describe('reset', () => {
    it('should reset all cache', async () => {
      mockCacheManager.reset.mockResolvedValue(undefined);

      await service.reset();

      expect(mockCacheManager.reset).toHaveBeenCalled();
    });

    it('should handle error gracefully', async () => {
      mockCacheManager.reset.mockRejectedValue(new Error('Redis error'));

      await expect(service.reset()).resolves.not.toThrow();
    });
  });

  describe('getOrSet', () => {
    it('should return cached value when exists', async () => {
      const key = 'test-key';
      const cachedValue = { data: 'cached' };
      const factory = jest.fn();
      mockCacheManager.get.mockResolvedValue(cachedValue);

      const result = await service.getOrSet(key, factory);

      expect(result).toEqual(cachedValue);
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
      expect(factory).not.toHaveBeenCalled();
      expect(mockCacheManager.set).not.toHaveBeenCalled();
    });

    it('should generate and cache value when not exists', async () => {
      const key = 'test-key';
      const generatedValue = { data: 'generated' };
      const factory = jest.fn().mockResolvedValue(generatedValue);
      const ttl = 60;
      mockCacheManager.get.mockResolvedValue(undefined);
      mockCacheManager.set.mockResolvedValue(undefined);

      const result = await service.getOrSet(key, factory, ttl);

      expect(result).toEqual(generatedValue);
      expect(mockCacheManager.get).toHaveBeenCalledWith(key);
      expect(factory).toHaveBeenCalled();
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        key,
        generatedValue,
        ttl * 1000,
      );
    });

    it('should fallback to factory on error', async () => {
      const key = 'test-key';
      const generatedValue = { data: 'generated' };
      const factory = jest.fn().mockResolvedValue(generatedValue);
      mockCacheManager.get.mockRejectedValue(new Error('Redis error'));

      const result = await service.getOrSet(key, factory);

      expect(result).toEqual(generatedValue);
      expect(factory).toHaveBeenCalled();
    });
  });

  describe('wrap', () => {
    it('should create a wrapped function with caching', async () => {
      const originalFn = jest.fn().mockResolvedValue('result');
      const keyGenerator = jest.fn().mockReturnValue('cache-key');
      const ttl = 60;

      const wrappedFn = service.wrap(originalFn, keyGenerator, ttl);

      // Mock cache miss
      mockCacheManager.get.mockResolvedValue(undefined);
      mockCacheManager.set.mockResolvedValue(undefined);

      const result = await wrappedFn('arg1', 'arg2');

      expect(result).toBe('result');
      expect(keyGenerator).toHaveBeenCalledWith('arg1', 'arg2');
      expect(originalFn).toHaveBeenCalledWith('arg1', 'arg2');
      expect(mockCacheManager.get).toHaveBeenCalledWith('cache-key');
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'cache-key',
        'result',
        ttl * 1000,
      );
    });

    it('should use cached value when available', async () => {
      const originalFn = jest.fn();
      const keyGenerator = jest.fn().mockReturnValue('cache-key');
      const cachedValue = 'cached-result';

      const wrappedFn = service.wrap(originalFn, keyGenerator);

      // Mock cache hit
      mockCacheManager.get.mockResolvedValue(cachedValue);

      const result = await wrappedFn('arg1', 'arg2');

      expect(result).toBe(cachedValue);
      expect(keyGenerator).toHaveBeenCalledWith('arg1', 'arg2');
      expect(originalFn).not.toHaveBeenCalled();
    });
  });

  describe('generateKey', () => {
    it('should generate key with entity type and id', () => {
      const key = CacheService.generateKey('user', '123');

      expect(key).toBe('user:123');
    });

    it('should generate key with suffix', () => {
      const key = CacheService.generateKey('user', '123', 'profile');

      expect(key).toBe('user:123:profile');
    });
  });

  describe('generateListKey', () => {
    it('should generate key with sorted params', () => {
      const params = {
        page: 1,
        limit: 10,
        status: 'active',
      };

      const key = CacheService.generateListKey('users', params);

      expect(key).toBe('users:list:limit=10&page=1&status=active');
    });

    it('should handle empty params', () => {
      const key = CacheService.generateListKey('users', {});

      expect(key).toBe('users:list:');
    });
  });
});
