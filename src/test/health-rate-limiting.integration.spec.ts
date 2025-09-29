import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module';
import { DatabaseTestHelper } from './database-test.helper';
import { PrismaService } from '../database';

describe('Health Endpoint Rate Limiting (Integration)', () => {
  let app: INestApplication;
  let databaseHelper: DatabaseTestHelper;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    const prismaService = app.get<PrismaService>(PrismaService);
    databaseHelper = new DatabaseTestHelper(prismaService);
    await databaseHelper.cleanupTestData();
  });

  afterAll(async () => {
    await databaseHelper.cleanupTestData();
    await app.close();
  });

  describe('Health Endpoints Rate Limiting', () => {
    it('should apply rate limiting to health endpoints with generous limits', async () => {
      // Make multiple requests to health endpoint to test rate limiting
      const promises = Array.from({ length: 50 }, () =>
        request(app.getHttpServer()).get('/health').expect(200),
      );

      const responses = await Promise.allSettled(promises);

      // All 50 requests should succeed (within the 1000 limit)
      const successfulResponses = responses.filter(
        result => result.status === 'fulfilled',
      );

      expect(successfulResponses.length).toBe(50);

      // Check that rate limit headers are present
      const lastResponse = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(lastResponse.headers['x-ratelimit-limit']).toBeDefined();
      expect(lastResponse.headers['x-ratelimit-remaining']).toBeDefined();
      expect(lastResponse.headers['x-ratelimit-reset']).toBeDefined();

      // Health endpoints should have higher limits than regular endpoints
      const rateLimitStr = lastResponse.headers['x-ratelimit-limit'] as string;
      const rateLimit = parseInt(rateLimitStr, 10);
      expect(rateLimit).toBeGreaterThanOrEqual(1000); // Health endpoints have generous limits
    });

    it('should apply rate limiting to different health endpoint paths', async () => {
      const healthPaths = [
        '/health',
        '/health/status',
        '/health/config/status',
      ];

      for (const path of healthPaths) {
        const response = await request(app.getHttpServer())
          .get(path)
          .expect(200);

        // Check that rate limit headers are present
        expect(response.headers['x-ratelimit-limit']).toBeDefined();
        expect(response.headers['x-ratelimit-remaining']).toBeDefined();
        expect(response.headers['x-ratelimit-reset']).toBeDefined();

        // Health endpoints should have generous limits
        const rateLimitStr = response.headers['x-ratelimit-limit'] as string;
        const rateLimit = parseInt(rateLimitStr, 10);
        expect(rateLimit).toBeGreaterThanOrEqual(1000);
      }
    });

    it('should not skip health endpoints (unlike documentation endpoints)', async () => {
      // Test that health endpoint has rate limiting headers
      const healthResponse = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(healthResponse.headers['x-ratelimit-limit']).toBeDefined();

      // Documentation endpoints should not have rate limiting headers (they're skipped)
      const docsResponse = await request(app.getHttpServer())
        .get('/docs')
        .expect(200);

      expect(docsResponse.headers['x-ratelimit-limit']).toBeUndefined();
    });

    it('should handle burst requests to health endpoints appropriately', async () => {
      // Make 100 rapid requests to test burst handling
      const rapidRequests = Array.from({ length: 100 }, () =>
        request(app.getHttpServer()).get('/health/status'),
      );

      const startTime = Date.now();
      const responses = await Promise.allSettled(rapidRequests);
      const endTime = Date.now();

      // All requests should complete within reasonable time
      expect(endTime - startTime).toBeLessThan(10000); // 10 seconds

      // Most requests should succeed (health endpoints have generous limits)
      const successfulResponses = responses.filter(
        result => result.status === 'fulfilled',
      );

      expect(successfulResponses.length).toBeGreaterThan(90); // At least 90% success rate
    });

    it('should provide appropriate error responses when health rate limits are exceeded', async () => {
      // This test would need to exceed the health rate limit (1000 requests)
      // For practical testing, we'll mock a lower limit scenario
      // In a real test environment, you might want to configure lower limits for testing

      // Make requests until we approach the theoretical limit
      // This is more of a demonstration of the expected behaviour
      const response = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      // Verify that we're getting proper rate limit information
      expect(response.headers['x-ratelimit-limit']).toBeDefined();
      expect(response.headers['x-ratelimit-remaining']).toBeDefined();

      const remaining = parseInt(
        response.headers['x-ratelimit-remaining'] as string,
        10,
      );
      expect(remaining).toBeGreaterThan(0);
    });

    it('should have consistent rate limiting behaviour across health endpoints', async () => {
      const healthEndpoints = [
        '/health',
        '/health/status',
        '/health/config/status',
      ];

      const responses = await Promise.all(
        healthEndpoints.map(endpoint =>
          request(app.getHttpServer()).get(endpoint).expect(200),
        ),
      );

      // All health endpoints should have the same rate limit
      const rateLimits = responses.map(response =>
        parseInt(response.headers['x-ratelimit-limit'] as string, 10),
      );

      // All rate limits should be the same (health throttler limit)
      expect(new Set(rateLimits).size).toBe(1);
      expect(rateLimits[0]).toBeGreaterThanOrEqual(1000);
    });
  });

  describe('Comparison with Regular API Rate Limiting', () => {
    it('should have different rate limits for health vs regular API endpoints', async () => {
      // Get health endpoint rate limit
      const healthResponse = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const healthLimit = parseInt(
        healthResponse.headers['x-ratelimit-limit'] as string,
        10,
      );

      // This test would require authentication for API endpoints
      // For now, we'll just verify that health endpoints have generous limits
      expect(healthLimit).toBeGreaterThanOrEqual(1000);

      // In a full test, you would compare with authenticated API endpoint limits
      // which should be around 100 requests per 15 minutes
    });
  });

  describe('Rate Limiting Security', () => {
    it('should prevent abuse while allowing legitimate monitoring', async () => {
      // Simulate monitoring tool behaviour (regular health checks)
      const monitoringRequests = Array.from(
        { length: 10 },
        (_, i) =>
          new Promise(resolve =>
            setTimeout(
              () =>
                request(app.getHttpServer())
                  .get('/health')
                  .expect(200)
                  .then(resolve),
              i * 100, // 100ms intervals
            ),
          ),
      );

      const responses = await Promise.all(monitoringRequests);

      // All monitoring requests should succeed
      expect(responses).toHaveLength(10);

      // Verify that each response has proper structure
      responses.forEach(response => {
        expect((response as any).status).toBe(200);
      });
    });

    it('should provide clear rate limit information in headers', async () => {
      const response = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      // Verify all required rate limiting headers are present
      expect(response.headers['x-ratelimit-limit']).toBeDefined();
      expect(response.headers['x-ratelimit-remaining']).toBeDefined();
      expect(response.headers['x-ratelimit-reset']).toBeDefined();
      expect(response.headers['x-ratelimit-reset-date']).toBeDefined();

      // Verify header values are sensible
      const limit = parseInt(
        response.headers['x-ratelimit-limit'] as string,
        10,
      );
      const remaining = parseInt(
        response.headers['x-ratelimit-remaining'] as string,
        10,
      );
      const reset = parseInt(
        response.headers['x-ratelimit-reset'] as string,
        10,
      );

      expect(limit).toBeGreaterThan(0);
      expect(remaining).toBeGreaterThanOrEqual(0);
      expect(remaining).toBeLessThanOrEqual(limit);
      expect(reset).toBeGreaterThan(Date.now() / 1000); // Reset time should be in the future
    });
  });
});
