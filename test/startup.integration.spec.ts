import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { StartupHealthService, ModuleLoadingService } from '@common/services';
import { HealthStatus } from '@modules/health/interfaces';

/**
 * Integration tests for startup error handling scenarios
 *
 * These tests verify that the startup health services work correctly
 * in a real application context and that the enhanced health endpoints
 * provide accurate information about application state.
 */
describe('Startup Integration (e2e)', () => {
  let app: INestApplication;
  let startupHealthService: StartupHealthService;
  let moduleLoadingService: ModuleLoadingService;

  beforeAll(async () => {
    // Create application with all modules for integration testing
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    startupHealthService = app.get(StartupHealthService);
    moduleLoadingService = app.get(ModuleLoadingService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Health Check Endpoints', () => {
    it('should return basic health status (public endpoint)', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res: any) => {
          expect(res.body).toHaveProperty('status');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('uptime');
        });
    });

    it('should return liveness status', () => {
      return request(app.getHttpServer())
        .get('/health/live')
        .expect(200)
        .expect((res: any) => {
          expect(res.body).toHaveProperty('status', 'ok');
          expect(res.body).toHaveProperty('timestamp');
        });
    });

    it('should return readiness status', () => {
      return request(app.getHttpServer())
        .get('/health/ready')
        .expect(200)
        .expect((res: any) => {
          expect(res.body).toHaveProperty('status', 'ready');
          expect(res.body).toHaveProperty('checks');
        });
    });
  });

  describe('Startup Health Services Integration', () => {
    it('should generate valid correlation IDs', () => {
      const correlationId = startupHealthService.generateCorrelationId();

      expect(correlationId).toBeDefined();
      expect(typeof correlationId).toBe('string');
      expect(correlationId).toMatch(/^startup-[a-z0-9]+-[a-z0-9]+$/);
    });

    it('should validate dependencies successfully in real environment', async () => {
      const correlationId = startupHealthService.generateCorrelationId();
      const dependencies = await startupHealthService.validateDependencies(
        10000,
        correlationId,
      );

      expect(Array.isArray(dependencies)).toBe(true);
      expect(dependencies.length).toBeGreaterThan(0);

      // Check that database dependency is included
      const dbDependency = dependencies.find(dep => dep.type === 'database');
      expect(dbDependency).toBeDefined();
      expect(dbDependency?.name).toContain('Database');

      // Check that each dependency has required fields
      dependencies.forEach(dep => {
        expect(dep).toHaveProperty('name');
        expect(dep).toHaveProperty('type');
        expect(dep).toHaveProperty('status');
        expect(dep).toHaveProperty('lastChecked');
        expect([
          HealthStatus.UP,
          HealthStatus.DOWN,
          HealthStatus.DEGRADED,
        ]).toContain(dep.status);
      });
    }, 15000); // 15 second timeout for dependency checks

    it('should validate configuration successfully', async () => {
      const correlationId = startupHealthService.generateCorrelationId();
      const configValidation =
        await startupHealthService.validateConfiguration(correlationId);

      expect(configValidation).toHaveProperty('isValid');
      expect(configValidation).toHaveProperty('requiredVariables');
      expect(configValidation).toHaveProperty('validationErrors');

      expect(Array.isArray(configValidation.requiredVariables)).toBe(true);
      expect(Array.isArray(configValidation.validationErrors)).toBe(true);

      // In test environment, configuration should be valid
      if (configValidation.isValid) {
        expect(configValidation.validationErrors).toHaveLength(0);
      }

      // Check that required variables are properly tracked
      const requiredVars = configValidation.requiredVariables.filter(
        v => v.isRequired,
      );
      expect(requiredVars.length).toBeGreaterThan(0);

      const databaseVar = requiredVars.find(v => v.name === 'DATABASE_URL');
      expect(databaseVar).toBeDefined();
    });

    it('should provide module loading status', () => {
      const status = moduleLoadingService.getModuleLoadingStatus();

      expect(status).toHaveProperty('total');
      expect(status).toHaveProperty('loaded');
      expect(status).toHaveProperty('failed');
      expect(status).toHaveProperty('pending');
      expect(status).toHaveProperty('modules');

      expect(typeof status.total).toBe('number');
      expect(typeof status.loaded).toBe('number');
      expect(typeof status.failed).toBe('number');
      expect(typeof status.pending).toBe('number');
      expect(typeof status.modules).toBe('object');
    });

    it('should provide recovery strategies', () => {
      const correlationId = startupHealthService.generateCorrelationId();
      const strategies =
        moduleLoadingService.getRecoveryStrategies(correlationId);

      expect(Array.isArray(strategies)).toBe(true);

      // Each strategy should have required fields
      strategies.forEach(strategy => {
        expect(strategy).toHaveProperty('moduleName');
        expect(strategy).toHaveProperty('strategy');
        expect(strategy).toHaveProperty('maxRetries');
        expect(strategy).toHaveProperty('retryDelay');
        expect(strategy).toHaveProperty('recoverySuggestions');

        expect(['retry', 'skip', 'fallback', 'manual']).toContain(
          strategy.strategy,
        );
        expect(Array.isArray(strategy.recoverySuggestions)).toBe(true);
      });
    });
  });

  describe('Error Handling Scenarios', () => {
    it('should handle dependency validation with timeout gracefully', async () => {
      const correlationId = startupHealthService.generateCorrelationId();

      // Use a very short timeout to test timeout handling
      const dependencies = await startupHealthService.validateDependencies(
        1,
        correlationId,
      );

      expect(Array.isArray(dependencies)).toBe(true);

      // Some dependencies may fail due to timeout, but the method should not throw
      const failedDeps = dependencies.filter(
        dep => dep.status === HealthStatus.DOWN,
      );
      if (failedDeps.length > 0) {
        // Verify error information is provided for failed dependencies
        failedDeps.forEach(dep => {
          expect(dep.error).toBeDefined();
          expect(dep.error?.message).toBeDefined();
        });
      }
    }, 10000);

    it('should provide meaningful error classifications', async () => {
      const correlationId = startupHealthService.generateCorrelationId();

      // This test may produce timeout errors which we can examine
      const dependencies = await startupHealthService.validateDependencies(
        1,
        correlationId,
      );

      const failedDeps = dependencies.filter(
        dep => dep.status === HealthStatus.DOWN,
      );
      failedDeps.forEach(dep => {
        if (dep.error) {
          expect(dep.error.code).toBeDefined();
          expect(typeof dep.error.code).toBe('string');
          expect(dep.error.message).toBeDefined();
          expect(typeof dep.error.retryable).toBe('boolean');
        }
      });
    });
  });

  describe('Performance and Reliability', () => {
    it('should complete dependency validation within reasonable time', async () => {
      const startTime = Date.now();
      const correlationId = startupHealthService.generateCorrelationId();

      await startupHealthService.validateDependencies(5000, correlationId);

      const duration = Date.now() - startTime;

      // Should complete well within the timeout
      expect(duration).toBeLessThan(8000); // 8 seconds max
    });

    it('should provide consistent correlation IDs', () => {
      const id1 = startupHealthService.generateCorrelationId();
      const id2 = startupHealthService.generateCorrelationId();

      expect(id1).not.toBe(id2);
      expect(id1).toMatch(/^startup-/);
      expect(id2).toMatch(/^startup-/);
    });

    it('should handle multiple concurrent dependency validations', async () => {
      const correlationId1 = startupHealthService.generateCorrelationId();
      const correlationId2 = startupHealthService.generateCorrelationId();

      const [result1, result2] = await Promise.all([
        startupHealthService.validateDependencies(5000, correlationId1),
        startupHealthService.validateDependencies(5000, correlationId2),
      ]);

      expect(Array.isArray(result1)).toBe(true);
      expect(Array.isArray(result2)).toBe(true);
      expect(result1.length).toBe(result2.length); // Same dependencies should be checked
    });
  });
});
