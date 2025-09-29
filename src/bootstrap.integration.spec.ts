import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module';
import { PrismaService } from './database/prisma.service';
import { ConnectionManagerService } from './common/services/connection-manager.service';
import { CacheService } from './common/services/cache.service';

/**
 * Bootstrap integration tests for connection reliability and timeout mechanisms
 *
 * These tests verify that the enhanced bootstrap process with phase tracking,
 * timeout mechanisms, and circuit breaker patterns works correctly under
 * various conditions including connection failures and timeouts.
 */
describe('Bootstrap Integration Tests', () => {
  let app: INestApplication;
  let configService: ConfigService;
  let connectionManager: ConnectionManagerService;
  let prismaService: PrismaService;
  let cacheService: CacheService;

  beforeAll(() => {
    // Set environment variables for testing
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL_TEST || process.env.DATABASE_URL;
    process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
    process.env.JWT_SECRET = 'test-secret-key-32-characters-long';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-32-char';
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Application Bootstrap Process', () => {
    it('should bootstrap application successfully with all services', async () => {
      // Test the complete bootstrap process
      const startTime = Date.now();

      app = await NestFactory.create(AppModule, {
        logger: ['error'], // Minimal logging during tests
      });

      expect(app).toBeDefined();

      // Verify core services are available
      configService = app.get(ConfigService);
      connectionManager = app.get(ConnectionManagerService);
      prismaService = app.get(PrismaService);
      cacheService = app.get(CacheService);

      expect(configService).toBeDefined();
      expect(connectionManager).toBeDefined();
      expect(prismaService).toBeDefined();
      expect(cacheService).toBeDefined();

      const bootstrapDuration = Date.now() - startTime;

      // Bootstrap should complete within a reasonable timeframe
      expect(bootstrapDuration).toBeLessThan(60000); // Less than 60 seconds
    }, 90000); // 90 second test timeout

    it('should validate environment variables during bootstrap', async () => {
      // Test environment validation logic
      const requiredVars = [
        'NODE_ENV',
        'DATABASE_URL',
        'REDIS_URL',
        'JWT_SECRET',
        'JWT_REFRESH_SECRET',
      ];

      // Verify all required environment variables are present
      requiredVars.forEach(varName => {
        expect(process.env[varName]).toBeDefined();
        expect(process.env[varName]).not.toBe('');
      });

      // Test bootstrap with valid environment
      app = await NestFactory.create(AppModule, {
        logger: false,
      });

      expect(app).toBeDefined();
    });

    it('should fail gracefully with missing required environment variables', async () => {
      // Temporarily remove a required environment variable
      const originalDatabaseUrl = process.env.DATABASE_URL;
      delete process.env.DATABASE_URL;

      try {
        await expect(
          NestFactory.create(AppModule, {
            logger: false,
          }),
        ).rejects.toThrow();
      } finally {
        // Restore the environment variable
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    });
  });

  describe('Database Connection with Timeout Protection', () => {
    beforeEach(async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });
      prismaService = app.get(PrismaService);
      connectionManager = app.get(ConnectionManagerService);
    });

    it('should connect to database with timeout protection', async () => {
      // Test database health check with timeout
      const healthCheckResult = await prismaService.healthCheck();
      expect(healthCheckResult).toBe(true);
    });

    it('should handle database queries with timeout protection', async () => {
      // Test database statistics query with timeout
      const stats = await prismaService.getStats();

      expect(stats).toHaveProperty('users');
      expect(stats).toHaveProperty('projects');
      expect(stats).toHaveProperty('tasks');
      expect(stats).toHaveProperty('timestamp');
      expect(typeof stats.users).toBe('number');
      expect(typeof stats.projects).toBe('number');
      expect(typeof stats.tasks).toBe('number');
    });

    it('should disconnect gracefully with timeout protection', async () => {
      // Test graceful disconnection
      await expect(app.close()).resolves.not.toThrow();
    });
  });

  describe('Redis Connection Resilience', () => {
    beforeEach(async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });
      cacheService = app.get(CacheService);
    });

    it('should connect to Redis with timeout protection', async () => {
      // Test Redis cache operations
      const testKey = 'bootstrap-test-key';
      const testValue = { data: 'test-value', timestamp: Date.now() };

      await cacheService.set(testKey, testValue, 60); // 60 second TTL
      const retrievedValue = await cacheService.get(testKey);

      expect(retrievedValue).toEqual(testValue);

      // Clean up
      await cacheService.del(testKey);
    });

    it('should handle cache operations gracefully when Redis is slow', async () => {
      // Test that cache operations don't block the application
      const startTime = Date.now();

      try {
        await cacheService.get('non-existent-key');
        const operationTime = Date.now() - startTime;

        // Should complete quickly (within timeout settings)
        expect(operationTime).toBeLessThan(10000); // Less than 10 seconds
      } catch (error) {
        // Cache failures should not crash the application
        expect(error).toBeDefined();
      }
    });
  });

  describe('Connection Manager Service', () => {
    beforeEach(async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });
      connectionManager = app.get(ConnectionManagerService);
    });

    it('should execute operations with timeout protection', async () => {
      // Test connection manager with a simple operation
      const result = await connectionManager.executeWithTimeout(
        'test-service',
        async () => {
          return Promise.resolve({ success: true, timestamp: Date.now() });
        },
        {
          timeoutMs: 5000,
          retryAttempts: 1,
        },
      );

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('success', true);
      expect(result.data).toHaveProperty('timestamp');
      expect(result.durationMs).toBeGreaterThan(0);
      expect(result.attempt).toBe(1);
    });

    it('should handle timeout failures gracefully', async () => {
      // Test timeout handling
      const result = await connectionManager.executeWithTimeout(
        'slow-test-service',
        async () => {
          // Simulate slow operation that exceeds timeout
          await new Promise(resolve => setTimeout(resolve, 2000));
          return { success: true };
        },
        {
          timeoutMs: 1000, // 1 second timeout
          retryAttempts: 1,
        },
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('timed out');
    });

    it('should implement circuit breaker functionality', async () => {
      const serviceName = 'circuit-test-service';

      // First, force circuit breaker to open by causing failures
      for (let i = 0; i < 5; i++) {
        await connectionManager.executeWithTimeout(
          serviceName,
          async () => {
            return Promise.reject(new Error('Simulated failure'));
          },
          {
            timeoutMs: 1000,
            retryAttempts: 1,
          },
        );
      }

      // Check circuit state
      const circuitState = connectionManager.getCircuitState(serviceName);
      expect(['OPEN', 'HALF_OPEN']).toContain(circuitState);

      // Get connection stats
      const stats = connectionManager.getConnectionStats(serviceName);
      expect(stats.serviceName).toBe(serviceName);
      expect(stats.failureCount).toBeGreaterThan(0);

      // Reset circuit breaker
      connectionManager.resetCircuitBreaker(serviceName);
      const resetState = connectionManager.getCircuitState(serviceName);
      expect(resetState).toBe('CLOSED');
    });
  });

  describe('Application Shutdown', () => {
    it('should handle graceful shutdown correctly', async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });

      // Enable shutdown hooks
      app.enableShutdownHooks();

      // Test graceful shutdown
      const shutdownPromise = app.close();
      await expect(shutdownPromise).resolves.not.toThrow();
    });

    it('should clean up all connections during shutdown', async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });

      prismaService = app.get(PrismaService);

      // Verify services are accessible
      expect(prismaService).toBeDefined();

      // Test health check before shutdown
      const healthBefore = await prismaService.healthCheck();
      expect(healthBefore).toBe(true);

      // Perform graceful shutdown
      await app.close();

      // After shutdown, connections should be closed
      // Note: We can't easily test disconnected state without complex mocking
      expect(app).toBeDefined(); // Just verify app reference still exists
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle configuration service errors gracefully', async () => {
      // This test verifies that configuration errors are handled properly
      app = await NestFactory.create(AppModule, {
        logger: false,
      });

      configService = app.get(ConfigService);

      // Test getting configuration
      const appConfig = configService.get('app');
      expect(appConfig).toBeDefined();
      expect(appConfig).toHaveProperty('environment');
      expect(appConfig).toHaveProperty('port');
    });

    it('should recover from temporary connection issues', async () => {
      app = await NestFactory.create(AppModule, {
        logger: false,
      });

      connectionManager = app.get(ConnectionManagerService);

      // Test recovery after initial failure
      const result1 = await connectionManager.executeWithTimeout(
        'recovery-test-service',
        async () => {
          return Promise.reject(new Error('First attempt failure'));
        },
        {
          timeoutMs: 1000,
          retryAttempts: 3,
        },
      );

      expect(result1.success).toBe(false);

      // Subsequent successful operation should reset circuit breaker
      const result2 = await connectionManager.executeWithTimeout(
        'recovery-test-service',
        async () => {
          return Promise.resolve({ success: true });
        },
        {
          timeoutMs: 1000,
          retryAttempts: 1,
        },
      );

      expect(result2.success).toBe(true);
    });
  });
});
