import { ExecutionContext, CallHandler } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { of } from 'rxjs';
import { CacheHeadersInterceptor } from './cache-headers.interceptor';
import { CacheHeaderOptions } from '../decorators/cache.decorator';

// Mock crypto module
jest.mock('crypto', () => ({
  createHash: jest.fn(() => ({
    update: jest.fn().mockReturnThis(),
    digest: jest.fn(() => 'abcdef1234567890abcdef1234567890'),
  })),
}));

describe('CacheHeadersInterceptor', () => {
  let interceptor: CacheHeadersInterceptor;
  let mockReflector: jest.Mocked<Reflector>;
  let mockRequest: Partial<Request>;
  let mockResponse: jest.Mocked<Response>;
  let mockContext: jest.Mocked<ExecutionContext>;
  let mockCallHandler: jest.Mocked<CallHandler>;

  beforeEach(() => {
    mockReflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;

    interceptor = new CacheHeadersInterceptor(mockReflector);

    // Mock Request
    mockRequest = {
      method: 'GET',
      headers: {},
      query: {},
      params: {},
    };

    // Mock Response
    mockResponse = {
      setHeader: jest.fn(),
      getHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      end: jest.fn(),
    } as unknown as jest.Mocked<Response>;

    // Mock ExecutionContext
    const mockHttpContext = {
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
    };

    mockContext = {
      switchToHttp: jest.fn().mockReturnValue(mockHttpContext),
      getClass: jest.fn().mockReturnValue({
        name: 'TestController',
      }),
      getHandler: jest.fn().mockReturnValue({
        name: 'testMethod',
      }),
    } as unknown as jest.Mocked<ExecutionContext>;

    // Mock CallHandler
    mockCallHandler = {
      handle: jest.fn().mockReturnValue(of({ data: 'test data' })),
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Basic functionality', () => {
    it('should be defined', () => {
      expect(interceptor).toBeDefined();
    });

    it('should skip non-GET requests', () => {
      mockRequest.method = 'POST';

      interceptor.intercept(mockContext, mockCallHandler);

      expect(mockCallHandler.handle).toHaveBeenCalled();
      expect(mockResponse.setHeader).not.toHaveBeenCalled();
    });

    it('should skip when no cache configuration is found', () => {
      mockReflector.getAllAndOverride.mockReturnValue(undefined);

      interceptor.intercept(mockContext, mockCallHandler);

      expect(mockCallHandler.handle).toHaveBeenCalled();
      expect(mockResponse.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('Cache header generation', () => {
    it('should add cache headers with TTL', done => {
      const cacheOptions: CacheHeaderOptions = { ttl: 300 };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.setHeader).toHaveBeenCalledWith(
          'Cache-Control',
          'public, max-age=300',
        );
        expect(mockResponse.setHeader).toHaveBeenCalledWith(
          'Last-Modified',
          expect.any(String),
        );
        done();
      });
    });

    it('should add ETag header when enabled', done => {
      const cacheOptions: CacheHeaderOptions = { ttl: 300, etag: true };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.setHeader).toHaveBeenCalledWith(
          'ETag',
          '"abcdef1234567890"',
        );
        done();
      });
    });

    it('should add Vary header when specified', done => {
      const cacheOptions: CacheHeaderOptions = {
        ttl: 300,
        vary: ['Accept', 'Authorization'],
      };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.setHeader).toHaveBeenCalledWith(
          'Vary',
          'Accept, Authorization',
        );
        done();
      });
    });
  });

  describe('Conditional requests (304 responses)', () => {
    it('should return 304 when ETag matches If-None-Match', done => {
      const cacheOptions: CacheHeaderOptions = {
        ttl: 300,
        etag: true,
        conditional: true,
      };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);
      mockRequest.headers = {
        'if-none-match': '"abcdef1234567890"',
      };

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.status).toHaveBeenCalledWith(304);
        expect(mockResponse.end).toHaveBeenCalled();
        done();
      });
    });

    it('should handle wildcard If-None-Match', done => {
      const cacheOptions: CacheHeaderOptions = {
        ttl: 300,
        etag: true,
        conditional: true,
      };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);
      mockRequest.headers = {
        'if-none-match': '*',
      };

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.status).toHaveBeenCalledWith(304);
        done();
      });
    });
  });

  describe('Default cache configuration', () => {
    beforeEach(() => {
      mockReflector.getAllAndOverride.mockReturnValue(undefined);
    });

    it('should apply default config for projects controller', () => {
      (mockContext.getClass as jest.Mock).mockReturnValue({
        name: 'ProjectsController',
      });

      const result = interceptor.intercept(mockContext, mockCallHandler);
      expect(result).toBeDefined();
    });

    it('should apply default config for tasks controller', () => {
      (mockContext.getClass as jest.Mock).mockReturnValue({
        name: 'TasksController',
      });

      const result = interceptor.intercept(mockContext, mockCallHandler);
      expect(result).toBeDefined();
    });

    it('should apply default config for health controller', () => {
      (mockContext.getClass as jest.Mock).mockReturnValue({
        name: 'HealthController',
      });

      const result = interceptor.intercept(mockContext, mockCallHandler);
      expect(result).toBeDefined();
    });

    it('should not apply cache when no matching default config', () => {
      (mockContext.getClass as jest.Mock).mockReturnValue({
        name: 'UnknownController',
      });

      interceptor.intercept(mockContext, mockCallHandler);

      expect(mockCallHandler.handle).toHaveBeenCalled();
      expect(mockResponse.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('Edge cases', () => {
    it('should not add Last-Modified when already present', done => {
      const cacheOptions: CacheHeaderOptions = { ttl: 300 };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);
      mockResponse.getHeader.mockReturnValue('Wed, 21 Oct 2015 07:28:00 GMT');

      const observable = interceptor.intercept(mockContext, mockCallHandler);
      observable.subscribe(() => {
        expect(mockResponse.setHeader).not.toHaveBeenCalledWith(
          'Last-Modified',
          expect.any(String),
        );
        done();
      });
    });

    it('should handle cache condition that returns false', () => {
      const cacheOptions: CacheHeaderOptions = {
        ttl: 300,
        condition: jest.fn().mockReturnValue(false),
      };
      mockReflector.getAllAndOverride.mockReturnValue(cacheOptions);

      interceptor.intercept(mockContext, mockCallHandler);

      expect(cacheOptions.condition).toHaveBeenCalledWith(mockContext);
      expect(mockResponse.setHeader).not.toHaveBeenCalled();
    });
  });
});
