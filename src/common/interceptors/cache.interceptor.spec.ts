import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of, firstValueFrom } from 'rxjs';
import { CacheInterceptor } from './cache.interceptor';
import { CacheService } from '../services/cache.service';
import {
  CACHE_OPTIONS_METADATA,
  CACHE_KEY_METADATA,
  CACHE_TTL_METADATA,
  CACHE_EVICT_METADATA,
  CACHE_EVICT_ALL_METADATA,
} from '../decorators/cache.decorator';

describe('CacheInterceptor', () => {
  let interceptor: CacheInterceptor;

  const mockCacheService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    delByPattern: jest.fn(),
    reset: jest.fn(),
  };

  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  const createMockExecutionContext = (): ExecutionContext => {
    const mockRequest = {
      url: '/test',
      method: 'GET',
      query: { page: 1 },
      params: { id: '123' },
      user: { id: 'user-123' },
    };

    return {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: jest.fn().mockReturnValue(mockRequest),
        getResponse: jest.fn(),
        getNext: jest.fn(),
      }),
      getClass: jest.fn().mockReturnValue({ name: 'TestController' }),
      getHandler: jest.fn().mockReturnValue({ name: 'testMethod' }),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as unknown as ExecutionContext;
  };

  const createMockCallHandler = (returnValue: unknown): CallHandler => ({
    handle: jest.fn().mockReturnValue(of(returnValue)),
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheInterceptor,
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: Reflector,
          useValue: mockReflector,
        },
      ],
    }).compile();

    interceptor = module.get<CacheInterceptor>(CacheInterceptor);

    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('cache eviction', () => {
    it('should evict all cache when configured', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_EVICT_ALL_METADATA) return true;
        return undefined;
      });

      await interceptor.intercept(context, next);

      expect(mockCacheService.reset).toHaveBeenCalled();
    });

    it('should evict specific cache key', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const evictKey = 'user:123';

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_EVICT_METADATA) return evictKey;
        return undefined;
      });

      await interceptor.intercept(context, next);

      expect(mockCacheService.del).toHaveBeenCalledWith(evictKey);
    });

    it('should evict cache by pattern', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const evictPattern = 'user:*';

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_EVICT_METADATA) return evictPattern;
        return undefined;
      });

      await interceptor.intercept(context, next);

      expect(mockCacheService.delByPattern).toHaveBeenCalledWith('user:');
    });

    it('should evict cache with function-based key', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const evictKeyFn = (_ctx: ExecutionContext) => 'dynamic-key';

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_EVICT_METADATA) return evictKeyFn;
        return undefined;
      });

      await interceptor.intercept(context, next);

      expect(mockCacheService.del).toHaveBeenCalledWith('dynamic-key');
    });
  });

  describe('caching', () => {
    it('should return cached value when available', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'new-result' });
      const handleSpy = jest.spyOn(next, 'handle');
      const cachedValue = { data: 'cached-result' };

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA) return { ttl: 300 };
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(cachedValue);

      const result = await interceptor.intercept(context, next);
      const emittedValue = await firstValueFrom(result);

      expect(emittedValue).toEqual(cachedValue);
      expect(handleSpy).not.toHaveBeenCalled();
    });

    it('should cache response when not cached', async () => {
      const context = createMockExecutionContext();
      const responseData = { data: 'result' };
      const next = createMockCallHandler(responseData);
      const handleSpy = jest.spyOn(next, 'handle');

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA) return { ttl: 300 };
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(handleSpy).toHaveBeenCalled();
      expect(mockCacheService.set).toHaveBeenCalledWith(
        expect.any(String),
        responseData,
        300,
      );
    });

    it('should use custom cache key', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const customKey = 'custom-cache-key';

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_KEY_METADATA) return customKey;
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      await interceptor.intercept(context, next);

      expect(mockCacheService.get).toHaveBeenCalledWith(customKey);
    });

    it('should use TTL from metadata', async () => {
      const context = createMockExecutionContext();
      const responseData = { data: 'result' };
      const next = createMockCallHandler(responseData);
      const ttl = 600;

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_TTL_METADATA) return ttl;
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(mockCacheService.set).toHaveBeenCalledWith(
        expect.any(String),
        responseData,
        ttl,
      );
    });

    it('should not cache null values by default', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler(null);

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA) return { ttl: 300 };
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(mockCacheService.set).not.toHaveBeenCalled();
    });

    it('should cache null values when configured', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler(null);

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA)
          return { ttl: 300, cacheNullValues: true };
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(mockCacheService.set).toHaveBeenCalledWith(
        expect.any(String),
        null,
        300,
      );
    });

    it('should respect cache condition', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA)
          return { ttl: 300, condition: () => false };
        return undefined;
      });

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(mockCacheService.get).not.toHaveBeenCalled();
      expect(mockCacheService.set).not.toHaveBeenCalled();
    });
  });

  describe('without caching configuration', () => {
    it('should proceed without caching when no configuration', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const handleSpy = jest.spyOn(next, 'handle');

      mockReflector.getAllAndOverride.mockReturnValue(undefined);

      const result = await interceptor.intercept(context, next);
      await firstValueFrom(result);

      expect(handleSpy).toHaveBeenCalled();
      expect(mockCacheService.get).not.toHaveBeenCalled();
      expect(mockCacheService.set).not.toHaveBeenCalled();
    });
  });

  describe('key generation', () => {
    it('should generate key from context', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_OPTIONS_METADATA) return { ttl: 300 };
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      await interceptor.intercept(context, next);

      const expectedKey = 'TestController:testMethod:{"id":"123"}:{"page":1}';
      expect(mockCacheService.get).toHaveBeenCalledWith(expectedKey);
    });

    it('should use function-based key generator', async () => {
      const context = createMockExecutionContext();
      const next = createMockCallHandler({ data: 'result' });
      const keyGenerator = jest.fn().mockReturnValue('generated-key');

      mockReflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === CACHE_KEY_METADATA) return keyGenerator;
        return undefined;
      });

      mockCacheService.get.mockResolvedValue(undefined);

      await interceptor.intercept(context, next);

      expect(keyGenerator).toHaveBeenCalledWith(context);
      expect(mockCacheService.get).toHaveBeenCalledWith('generated-key');
    });
  });
});
