// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '../../src/test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createE2ETestSetup,
  type E2ETestSetup,
  type E2ETestUser,
} from './helpers/e2e-test-setup';

/**
 * Health Endpoint Routing E2E Tests
 *
 * Comprehensive testing of health endpoint routing consistency covering:
 * - All health endpoints accessible at expected /health/* routes (no API prefix)
 * - Public endpoints accessible without authentication
 * - Protected endpoints require authentication with helpful error messages
 * - API prefixed routes return 404 (routes should not exist under /api/v1/health/*)
 * - Error messages provide correct alternative routes for monitoring tools
 *
 * This validates the routing fix ensures all health endpoints are consistently
 * available under /health/* pattern as expected by monitoring systems.
 */
describe('Health Endpoint Routing E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let authenticatedUser: E2ETestUser;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();

    // Create authenticated user for testing protected endpoints
    authenticatedUser = await testSetup.createAuthenticatedUser(
      {
        username: 'health-test-user',
        email: 'health-test@example.com',
      },
      'health-tester',
    );
  });

  describe('Public Health Endpoints (No Authentication Required)', () => {
    it('should access basic health endpoint at /health', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('environment');
    });

    it('should access liveness probe at /health/live', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/live')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(['alive', 'ok']).toContain(response.body.status);
    });

    it('should access readiness probe at /health/ready', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/ready')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(['ready', 'not_ready']).toContain(response.body.status);
    });

    it('should access public detailed health at /health/status', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/status')
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('checks');
      // Should not contain sensitive information
      expect(response.body).not.toHaveProperty('connectionStrings');
      expect(response.body).not.toHaveProperty('internalMetrics');
    });

    it('should access configuration status at /health/config/status', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/config/status')
        .expect(200);

      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('services');
      expect(response.body).toHaveProperty('configuration');
    });
  });

  describe('Protected Health Endpoints (Authentication Required)', () => {
    it('should require authentication for /health/detailed', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/detailed')
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty(
        'message',
        'Authentication required for detailed health information',
      );
      expect(response.body).toHaveProperty('publicAlternatives');
      expect(response.body.publicAlternatives).toHaveProperty(
        'publicDetailedHealth',
        '/health/status',
      );
      expect(response.body.publicAlternatives).toHaveProperty(
        'basicHealth',
        '/health',
      );
      expect(response.body).toHaveProperty(
        'documentation',
        'Use /health/status for monitoring tools (no authentication required)',
      );
    });

    it('should require authentication for /health/metrics', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/metrics')
        .expect(401);

      expect(response.body).toHaveProperty('statusCode', 401);
      expect(response.body).toHaveProperty('publicAlternatives');
      expect(response.body.publicAlternatives).toHaveProperty(
        'publicDetailedHealth',
        '/health/status',
      );
    });

    it('should require authentication for /health/cache/stats', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/health/cache/stats')
        .expect(401);
    });

    it('should require authentication for /health/dependencies', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/health/dependencies')
        .expect(401);
    });

    it('should require authentication for /health/modules/status', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/health/modules/status')
        .expect(401);
    });

    it('should require authentication for /health/config/validation', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/health/config/validation')
        .expect(401);
    });

    it('should allow access to protected endpoints with valid token', async () => {
      // Test that detailed health endpoint works with authentication
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/detailed')
        .set('Authorization', `Bearer ${authenticatedUser.accessToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('checks');
      // Should contain detailed information when authenticated
      expect(response.body.checks).toBeDefined();
    });
  });

  describe('API Prefix Routes Should Not Exist', () => {
    it('should return 404 for /api/v1/health/status (should be /health/status)', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/health/status')
        .expect(404);
    });

    it('should return 404 for /api/v1/health/metrics (should be /health/metrics)', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/health/metrics')
        .expect(404);
    });

    it('should return 404 for /api/v1/health/cache/stats (should be /health/cache/stats)', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/health/cache/stats')
        .expect(404);
    });

    it('should return 404 for /api/v1/health/dependencies (should be /health/dependencies)', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/health/dependencies')
        .expect(404);
    });

    it('should return 404 for /api/v1/health/detailed (should be /health/detailed)', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/health/detailed')
        .expect(404);
    });
  });

  describe('Route Consistency and Monitoring Compatibility', () => {
    it('should have all health endpoints consistently under /health/* pattern', async () => {
      const healthEndpoints = [
        '/health',
        '/health/live',
        '/health/ready',
        '/health/status',
        '/health/config/status',
      ];

      // Test that all public endpoints are accessible and follow the pattern
      for (const endpoint of healthEndpoints) {
        const response = await request(testSetup.app.getHttpServer())
          .get(endpoint)
          .expect(200);

        expect(response.body).toBeDefined();

        // Different endpoints have different response structures
        if (endpoint === '/health/config/status') {
          // Config status has timestamp instead of status
          expect(response.body).toHaveProperty('timestamp');
        } else {
          // Other health endpoints have status property
          expect(response.body).toHaveProperty('status');
        }
      }
    });

    it('should provide helpful error messages for monitoring tools', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/detailed')
        .expect(401);

      // Verify the error message guides monitoring tools to the right endpoint
      expect(response.body.documentation).toContain('/health/status');
      expect(response.body.documentation).toContain('monitoring tools');
      expect(response.body.documentation).toContain(
        'no authentication required',
      );

      // Verify all suggested alternatives are valid routes
      const alternatives = response.body.publicAlternatives;
      expect(alternatives.basicHealth).toBe('/health');
      expect(alternatives.publicDetailedHealth).toBe('/health/status');
      expect(alternatives.livenessProbe).toBe('/health/live');
      expect(alternatives.readinessProbe).toBe('/health/ready');
      expect(alternatives.configurationStatus).toBe('/health/config/status');
    });

    it('should ensure public detailed health endpoint provides sufficient monitoring info', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/health/status')
        .expect(200);

      // Verify it contains the information monitoring systems need
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('checks');

      // Should include component health statuses
      if (response.body.checks) {
        expect(Array.isArray(response.body.checks)).toBe(true);
      }

      // Should not expose sensitive data
      const responseStr = JSON.stringify(response.body);
      expect(responseStr).not.toContain('password');
      expect(responseStr).not.toContain('secret');
      expect(responseStr).not.toContain('connectionString');
    });
  });

  describe('Error Response Format Consistency', () => {
    it('should provide consistent error response format for all protected health endpoints', async () => {
      const protectedEndpoints = [
        '/health/detailed',
        '/health/metrics',
        '/health/cache/stats',
        '/health/dependencies',
        '/health/modules/status',
        '/health/config/validation',
      ];

      for (const endpoint of protectedEndpoints) {
        const response = await request(testSetup.app.getHttpServer())
          .get(endpoint)
          .expect(401);

        // Verify consistent error response structure
        expect(response.body).toHaveProperty('statusCode', 401);
        expect(response.body).toHaveProperty('timestamp');
        expect(response.body).toHaveProperty('path', endpoint);
        expect(response.body).toHaveProperty('method', 'GET');
        expect(response.body).toHaveProperty('publicAlternatives');
        expect(response.body).toHaveProperty('documentation');

        // Verify publicAlternatives contains correct routes
        expect(response.body.publicAlternatives.publicDetailedHealth).toBe(
          '/health/status',
        );
        expect(response.body.publicAlternatives.basicHealth).toBe('/health');
      }
    });
  });
});
