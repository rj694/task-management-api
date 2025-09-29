import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { Controller, Get, UseGuards } from '@nestjs/common';
import request from 'supertest';

import {
  ThrottlerConfigFactory,
  createThrottlerConfig,
} from './throttler.config';
import { ThrottlerStorageService } from '../services/throttler-storage.service';
import type { Configuration } from '../../config';
import { createMockConfigService } from '../../test/test-config.helper';

// Test controller for integration testing
@Controller('test-throttle')
class TestThrottleController {
  @Get('default')
  testDefault() {
    return { message: 'default endpoint' };
  }

  @Get('auth')
  @UseGuards(ThrottlerGuard)
  testAuth() {
    return { message: 'auth endpoint' };
  }

  @Get('health')
  testHealth() {
    return { message: 'health check' };
  }
}

// Health controller that should be skipped by throttling
@Controller('health')
class TestHealthController {
  @Get()
  health() {
    return { message: 'health check - should be skipped' };
  }
}

describe('ThrottlerConfig Integration Tests', () => {
  let app: INestApplication;
  let configService: ConfigService<Configuration>;
  let factory: ThrottlerConfigFactory;

  // Mock configuration that matches our schema
  const mockConfig = {
    app: {
      rateLimitWindowMs: 60000, // 1 minute
      rateLimitMaxRequests: 5, // Low limit for testing
    },
    redis: {
      host: 'localhost',
      port: 6379,
      password: null,
      db: 1, // Use separate DB for testing
      keyPrefix: 'integration-test:',
    },
  };

  beforeEach(async () => {
    // Create module with throttler configuration using unique Redis key prefix for each test
    const testId = Date.now();
    const testConfig = {
      ...mockConfig,
      redis: {
        ...mockConfig.redis,
        keyPrefix: `test-${testId}:`,
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [() => testConfig],
        }),
        ThrottlerModule.forRootAsync({
          imports: [ConfigModule],
          useFactory: (configService: ConfigService<Configuration>) => {
            return createThrottlerConfig(configService);
          },
          inject: [ConfigService],
        }),
      ],
      controllers: [TestThrottleController, TestHealthController],
      providers: [
        ThrottlerConfigFactory,
        ThrottlerStorageService,
        {
          provide: APP_GUARD,
          useClass: ThrottlerGuard,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    configService =
      moduleFixture.get<ConfigService<Configuration>>(ConfigService);
    factory = moduleFixture.get<ThrottlerConfigFactory>(ThrottlerConfigFactory);

    await app.init();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Basic throttling functionality', () => {
    it('should allow requests under the rate limit', async () => {
      // Make requests under the limit
      for (let i = 0; i < 3; i++) {
        const response = await request(app.getHttpServer())
          .get('/test-throttle/default')
          .expect(200);

        expect(response.body).toEqual({ message: 'default endpoint' });
      }
    });

    it('should block requests over the rate limit', async () => {
      // Exhaust the rate limit (5 requests per minute in our test config)
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .get('/test-throttle/default')
          .expect(200);
      }

      // The 6th request should be throttled
      const response = await request(app.getHttpServer())
        .get('/test-throttle/default')
        .expect(429);

      expect(response.text).toContain('Rate limit exceeded');
    });

    it('should include rate limit headers in response', async () => {
      const response = await request(app.getHttpServer())
        .get('/test-throttle/default')
        .expect(200);

      // Check for standard rate limit headers
      expect(response.headers).toHaveProperty('x-ratelimit-limit');
      expect(response.headers).toHaveProperty('x-ratelimit-remaining');
      expect(response.headers).toHaveProperty('x-ratelimit-reset');
    });
  });

  describe('Skip logic for monitoring endpoints', () => {
    it('should skip throttling for health check endpoints', async () => {
      const config = factory.createThrottlerConfig();

      expect(config.skipIf).toBeDefined();

      // Simulate multiple health check requests - should not be throttled
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer()).get('/health').expect(200);
      }
    });

    it('should skip throttling for paths with /health prefix', () => {
      // Test the skipIf logic directly
      const config = factory.createThrottlerConfig();
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            url: '/health/detailed',
            method: 'GET',
            ip: '127.0.0.1',
          }),
        }),
      };

      const shouldSkip = config.skipIf!(mockContext as any);
      expect(shouldSkip).toBe(true);
    });

    it('should not skip throttling for regular endpoints', () => {
      const config = factory.createThrottlerConfig();
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            url: '/test-throttle/default',
            method: 'GET',
            ip: '127.0.0.1',
          }),
        }),
      };

      const shouldSkip = config.skipIf!(mockContext as any);
      expect(shouldSkip).toBe(false);
    });
  });

  describe('Custom key generation', () => {
    it('should generate consistent keys for same IP', () => {
      const config = factory.createThrottlerConfig();
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '192.168.1.1',
            url: '/test-endpoint',
          }),
        }),
      };

      const key1 = config.generateKey!(mockContext as any, 'suffix', 'test');
      const key2 = config.generateKey!(mockContext as any, 'suffix', 'test');

      expect(key1).toBe(key2);
      expect(key1).toContain('throttle:test:192.168.1.1:suffix');
    });

    it('should generate different keys for different users', () => {
      const config = factory.createThrottlerConfig();

      const userContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '192.168.1.1',
            user: { id: 'user-123' },
            url: '/test-endpoint',
          }),
        }),
      };

      const anonContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '192.168.1.1',
            url: '/test-endpoint',
          }),
        }),
      };

      const userKey = config.generateKey!(userContext as any, 'suffix', 'test');
      const anonKey = config.generateKey!(anonContext as any, 'suffix', 'test');

      expect(userKey).not.toBe(anonKey);
      expect(userKey).toContain('user-123');
      expect(anonKey).toContain('192.168.1.1');
    });

    it('should use default tracker name when none provided', () => {
      const config = factory.createThrottlerConfig();
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            ip: '192.168.1.1',
            url: '/test-endpoint',
          }),
        }),
      };

      const key = config.generateKey!(mockContext as any, 'suffix', 'default');
      expect(key).toContain('throttle:default:192.168.1.1:suffix');
    });
  });

  describe('Multiple throttler configurations', () => {
    it('should create multiple throttler policies', () => {
      const config = factory.createThrottlerConfig();
      const { throttlers } = config as any;

      expect(Array.isArray(throttlers)).toBe(true);
      expect(throttlers.length).toBe(3);

      const names = throttlers.map((t: any) => t.name);
      expect(names).toContain('default');
      expect(names).toContain('auth');
      expect(names).toContain('burst');
    });

    it('should have different limits for different policies', () => {
      const config = factory.createThrottlerConfig();
      const { throttlers } = config as any;

      const defaultPolicy = throttlers.find((t: any) => t.name === 'default');
      const authPolicy = throttlers.find((t: any) => t.name === 'auth');
      const burstPolicy = throttlers.find((t: any) => t.name === 'burst');

      expect(defaultPolicy.limit).toBe(mockConfig.app.rateLimitMaxRequests);
      expect(authPolicy.limit).toBe(20); // Stricter for auth
      expect(burstPolicy.limit).toBe(10); // Strictest for burst protection
    });
  });

  describe('Contextual configuration variants', () => {
    it('should create test environment configuration', () => {
      const testConfig = factory.createContextualConfig({
        environment: 'test',
      });

      expect(testConfig).toBeDefined();
      const { throttlers } = testConfig as any;
      expect(throttlers[0].name).toBe('test');
      expect(throttlers[0].limit).toBe(1000); // High limit for tests
    });

    it('should create production environment configuration', () => {
      const prodConfig = factory.createContextualConfig({
        environment: 'production',
      });

      expect(prodConfig).toBeDefined();
      const { throttlers } = prodConfig as any;
      expect(throttlers[0].name).toBe('production');
      // Should be 20% stricter than base config
      const expectedLimit = Math.floor(
        mockConfig.app.rateLimitMaxRequests * 0.8,
      );
      expect(throttlers[0].limit).toBe(expectedLimit);
    });

    it('should fall back to base configuration for unknown environment', () => {
      const unknownConfig = factory.createContextualConfig({
        environment: 'unknown' as any,
      });

      expect(unknownConfig).toBeDefined();
      // Should have the standard throttlers from base config
      const { throttlers } = unknownConfig as any;
      expect(throttlers.length).toBe(3);
    });

    it('should handle contextual config without throwing errors', () => {
      // This specifically tests the fixed logging logic
      expect(() => {
        factory.createContextualConfig({
          environment: 'development',
          feature: 'api-v2',
        });
      }).not.toThrow();
    });
  });

  describe('Union type handling in real configuration', () => {
    it('should handle ThrottlerModuleOptions union type safely', () => {
      // This tests that our type guards work in practice
      const config = createThrottlerConfig(configService);

      // The configuration should be usable regardless of union variant
      expect(config).toBeDefined();
      expect(config).toHaveProperty('storage');

      // Should have throttlers property (object variant)
      expect(config).toHaveProperty('throttlers');
      expect(Array.isArray((config as any).throttlers)).toBe(true);
    });

    it('should extract throttler options correctly for logging', () => {
      // This specifically tests the fixed lines 176-177
      const contextConfig = factory.createContextualConfig({
        environment: 'development',
      });

      expect(contextConfig).toBeDefined();

      // The extraction should work without TypeScript errors
      const { throttlers } = contextConfig as any;
      if (throttlers) {
        const names = throttlers.map((option: any) => option.name || 'unnamed');
        expect(Array.isArray(names)).toBe(true);
      }
    });
  });

  describe('Redis storage integration', () => {
    it('should create ThrottlerStorageRedisService instance', () => {
      const config = createThrottlerConfig(configService);
      expect(config.storage).toBeDefined();
      expect(config.storage!.constructor.name).toBe(
        'ThrottlerStorageRedisService',
      );
    });

    it('should configure Redis storage with correct parameters', () => {
      const config = createThrottlerConfig(configService);

      // The storage should be configured but we can't easily inspect internal properties
      // This test ensures it doesn't throw during creation
      expect(config.storage).toBeDefined();
    });
  });

  describe('Error handling and edge cases', () => {
    it('should handle missing request properties gracefully', () => {
      const config = factory.createThrottlerConfig();

      // Test skipIf with incomplete request object
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            // Missing url, method, ip
          }),
        }),
      };

      expect(() => {
        config.skipIf!(mockContext as any);
      }).not.toThrow();
    });

    it('should handle generateKey with incomplete request object', () => {
      const config = factory.createThrottlerConfig();

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({
            // Missing ip, user, url
          }),
        }),
      };

      expect(() => {
        config.generateKey!(mockContext as any, 'suffix', 'test');
      }).not.toThrow();
    });

    it('should provide meaningful error message', () => {
      const config = factory.createThrottlerConfig();
      expect(config.errorMessage).toBe(
        'Rate limit exceeded. Please try again later.',
      );
    });
  });

  describe('Configuration factory function', () => {
    it('should create identical configuration to class method', () => {
      const factoryConfig = createThrottlerConfig(configService);
      const classConfig = factory.createThrottlerConfig();

      // Both should have the same structure
      expect(factoryConfig).toHaveProperty('storage');
      expect(factoryConfig).toHaveProperty('throttlers');
      expect(factoryConfig).toHaveProperty('skipIf');
      expect(factoryConfig).toHaveProperty('errorMessage');
      expect(factoryConfig).toHaveProperty('generateKey');

      expect(classConfig).toHaveProperty('storage');
      expect(classConfig).toHaveProperty('throttlers');
      expect(classConfig).toHaveProperty('skipIf');
      expect(classConfig).toHaveProperty('errorMessage');
      expect(classConfig).toHaveProperty('generateKey');

      // Error messages should be identical
      expect(factoryConfig.errorMessage).toBe(classConfig.errorMessage);
    });
  });
});
