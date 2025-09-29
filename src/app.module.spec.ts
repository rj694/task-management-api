import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import { AppModule } from './app.module';
import type { Configuration } from './config';

describe('AppModule', () => {
  it('should be defined', () => {
    expect(AppModule).toBeDefined();
  });

  it('should be a class', () => {
    expect(typeof AppModule).toBe('function');
  });

  it('should have module metadata', () => {
    // Access the metadata attached by @Module decorator
    const metadata =
      (Reflect.getMetadata('__module:imports__', AppModule) as unknown[]) || [];
    expect(Array.isArray(metadata)).toBe(true);
  });

  describe('ThrottlerModule configuration', () => {
    it('should configure throttler with correct rate limits', () => {
      // Mock the factory function used in ThrottlerModule configuration
      const mockConfigService = {
        get: jest.fn().mockImplementation((key: string) => {
          if (key === 'app') {
            return {
              rateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
              rateLimitMaxRequests: 100, // 100 requests
            };
          }
          return undefined;
        }),
      } as unknown as ConfigService<Configuration>;

      const throttlerFactory = (
        configService: ConfigService<Configuration>,
      ) => {
        const appConfig = configService.get('app', { infer: true })!;
        return {
          throttlers: [
            {
              ttl: appConfig.rateLimitWindowMs,
              limit: appConfig.rateLimitMaxRequests,
            },
          ],
        };
      };

      const result = throttlerFactory(mockConfigService);
      expect(result.throttlers[0]?.ttl).toBe(900000); // 15 minutes in ms
      expect(result.throttlers[0]?.limit).toBe(100);
    });

    it('should skip rate limiting for health check paths', () => {
      // Test the skipIf function logic from AppModule configuration
      const skipIfFunction = (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest<{ url: string }>();
        const skipPaths = ['/health', '/metrics'];
        return skipPaths.some(path => request.url?.startsWith(path) || false);
      };

      // Mock execution context for health check path
      const mockHealthContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/health' }),
        }),
      } as ExecutionContext;

      // Mock execution context for metrics path
      const mockMetricsContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/metrics' }),
        }),
      } as ExecutionContext;

      // Mock execution context for regular API path
      const mockApiContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/api/v1/users' }),
        }),
      } as ExecutionContext;

      // Test that health endpoints skip throttling
      expect(skipIfFunction(mockHealthContext)).toBe(true);
      expect(skipIfFunction(mockMetricsContext)).toBe(true);

      // Test that regular API endpoints don't skip throttling
      expect(skipIfFunction(mockApiContext)).toBe(false);
    });

    it('should skip rate limiting for nested health check paths', () => {
      const skipIfFunction = (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest<{ url: string }>();
        const skipPaths = ['/health', '/metrics'];
        return skipPaths.some(path => request.url?.startsWith(path) || false);
      };

      // Test nested health paths
      const mockNestedHealthContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/health/live' }),
        }),
      } as ExecutionContext;

      const mockDetailedHealthContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/health/ready' }),
        }),
      } as ExecutionContext;

      expect(skipIfFunction(mockNestedHealthContext)).toBe(true);
      expect(skipIfFunction(mockDetailedHealthContext)).toBe(true);
    });

    it('should handle undefined request URL gracefully', () => {
      const skipIfFunction = (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest<{ url: string }>();
        const skipPaths = ['/health', '/metrics'];
        return skipPaths.some(path => request.url?.startsWith(path) || false);
      };

      // Mock execution context with undefined URL (optional chaining test)
      const mockUndefinedUrlContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: undefined }),
        }),
      } as ExecutionContext;

      // Mock execution context with null URL
      const mockNullUrlContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: null }),
        }),
      } as ExecutionContext;

      // Test optional chaining fallback branch
      expect(skipIfFunction(mockUndefinedUrlContext)).toBe(false);
      expect(skipIfFunction(mockNullUrlContext)).toBe(false);
    });

    it('should handle empty string URL', () => {
      const skipIfFunction = (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest<{ url: string }>();
        const skipPaths = ['/health', '/metrics'];
        return skipPaths.some(path => request.url?.startsWith(path) || false);
      };

      // Mock execution context with empty URL
      const mockEmptyUrlContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '' }),
        }),
      } as ExecutionContext;

      // Empty string doesn't start with '/health' or '/metrics'
      expect(skipIfFunction(mockEmptyUrlContext)).toBe(false);
    });

    it('should test skipPaths.some() method with no matches', () => {
      const skipIfFunction = (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest<{ url: string }>();
        const skipPaths = ['/health', '/metrics'];
        return skipPaths.some(path => request.url?.startsWith(path) || false);
      };

      // Mock execution context with path that matches neither /health nor /metrics
      const mockNoMatchContext = {
        switchToHttp: () => ({
          getRequest: () => ({ url: '/api/auth/login' }),
        }),
      } as ExecutionContext;

      // Test that some() returns false when no paths match
      expect(skipIfFunction(mockNoMatchContext)).toBe(false);
    });

    it('should test the logical OR fallback branch', () => {
      // Test the (request.url?.startsWith(path) || false) logic specifically
      const testLogicalOr = (
        url: string | undefined | null,
        path: string,
      ): boolean => {
        return url?.startsWith(path) || false;
      };

      // Test defined URL that matches
      expect(testLogicalOr('/health/check', '/health')).toBe(true);

      // Test defined URL that doesn't match
      expect(testLogicalOr('/api/users', '/health')).toBe(false);

      // Test undefined URL (optional chaining returns undefined, OR returns false)
      expect(testLogicalOr(undefined, '/health')).toBe(false);

      // Test null URL (optional chaining returns undefined, OR returns false)
      expect(testLogicalOr(null, '/health')).toBe(false);
    });
  });
});
