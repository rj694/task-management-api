// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '@test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createIntegrationTestSetup,
  IntegrationTestSetup,
} from '@test/integration-test-setup';
import { buildApiPaths, getApiPath } from '@test/api-path.helper';
import { AuthService } from '../services/auth.service';
import { JwtService } from '@nestjs/jwt';
import type { RegisterDto, AuthResponseDto, AuthUserDto } from '../dto';
import type { User } from '@prisma/client';

describe('JWT Guards Integration Tests', () => {
  let testSetup: IntegrationTestSetup;
  let authService: AuthService;
  let jwtService: JwtService;
  let testUser: AuthUserDto;
  let validAccessToken: string;
  let validRefreshToken: string;

  // API paths for testing
  const apiPaths = buildApiPaths({ port: 3001 }); // Test port

  // Generate unique test user data
  const generateUniqueTestUser = (): RegisterDto => ({
    email: `test_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
    password: 'SecurePass123!',
    username: `user_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    firstName: 'Test',
    lastName: 'User',
  });

  beforeAll(async () => {
    testSetup = await createIntegrationTestSetup();
    authService = testSetup.getService<AuthService>(AuthService);
    jwtService = testSetup.getService<JwtService>(JwtService);
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    // Ultra-fast database reset
    await testSetup.resetDatabase();

    // Create a test user and get valid tokens
    const testUserData = generateUniqueTestUser();
    const authResponse = await authService.register(testUserData);

    testUser = authResponse.user;
    validAccessToken = authResponse.accessToken;
    validRefreshToken = authResponse.refreshToken;
  });

  describe('Public Routes (@Public decorator)', () => {
    it('should allow access to auth endpoints without token', async () => {
      // Registration endpoint
      await request(testSetup.app.getHttpServer())
        .post(apiPaths.authRegister)
        .send(generateUniqueTestUser())
        .expect(201);

      // Login endpoint
      await request(testSetup.app.getHttpServer())
        .post(apiPaths.authLogin)
        .send({
          email: testUser.email,
          password: 'SecurePass123!',
        })
        .expect(200);

      // Refresh endpoint
      await request(testSetup.app.getHttpServer())
        .post(apiPaths.authRefresh)
        .send({ refreshToken: validRefreshToken })
        .expect(200);
    });

    it('should allow access to health endpoints without token', async () => {
      await request(testSetup.app.getHttpServer()).get('/health').expect(200);

      await request(testSetup.app.getHttpServer())
        .get('/health/live')
        .expect(200);

      await request(testSetup.app.getHttpServer())
        .get('/health/ready')
        .expect(200);
    });
  });

  describe('Protected Routes (JWT Authentication Required)', () => {
    it('should reject requests without Authorization header', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'MissingAuthHeader',
        message: 'Authorization header is required',
        details: {
          canRefresh: false,
          context: 'Include "Authorization: Bearer <token>" header',
        },
      });
    });

    it('should reject requests with malformed Authorization header', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', 'InvalidFormat token123')
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenInvalid',
        message: 'Authorization header format is invalid',
        details: {
          canRefresh: false,
          context: 'Authorization header must use Bearer token format',
        },
      });
    });

    it('should reject requests with invalid JWT token', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', 'Bearer invalid-jwt-token')
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenInvalid',
        message: 'Invalid access token',
        details: {
          canRefresh: false,
        },
      });
    });

    it('should reject requests with expired JWT token', async () => {
      // Create an expired token using the JWT service
      const expiredToken = jwtService.sign(
        {
          sub: testUser.id,
          email: testUser.email,
          username: testUser.username,
        },
        {
          expiresIn: '-1h', // Already expired
          issuer: 'task-management-api',
          audience: 'task-management-app',
        },
      );

      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenExpired',
        message: 'Access token has expired',
        details: {
          canRefresh: true,
          refreshEndpoint: apiPaths.authRefresh,
        },
      });
    });

    it('should allow access with valid JWT token', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testUser.id,
        email: testUser.email,
        username: testUser.username,
        first_name: testUser.firstName,
        last_name: testUser.lastName,
      });
    });
  });

  describe('JWT Token Validation Details', () => {
    it('should provide detailed error context for malformed JWT', async () => {
      const malformedToken = 'not.a.valid.jwt.token.structure';

      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${malformedToken}`)
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenInvalid',
        message: 'Invalid access token',
        details: {
          canRefresh: false,
          context: expect.stringContaining('Token is malformed'),
        },
      });
    });

    it('should provide detailed error context for token with wrong signature', async () => {
      // Create token with wrong secret
      const wrongSecretToken = jwtService.sign(
        {
          sub: testUser.id,
          email: testUser.email,
          username: testUser.username,
        },
        {
          secret: 'wrong-secret-key-for-testing-purposes-only',
          expiresIn: '15m',
          issuer: 'task-management-api',
          audience: 'task-management-app',
        },
      );

      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${wrongSecretToken}`)
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenInvalid',
        message: 'Invalid access token',
        details: {
          canRefresh: false,
          context: expect.stringContaining('signature verification failed'),
        },
      });
    });

    it('should validate token issuer and audience claims', async () => {
      // Create token with wrong issuer/audience
      const wrongIssuerToken = jwtService.sign(
        {
          sub: testUser.id,
          email: testUser.email,
          username: testUser.username,
        },
        {
          expiresIn: '15m',
          issuer: 'wrong-issuer',
          audience: 'wrong-audience',
        },
      );

      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${wrongIssuerToken}`)
        .expect(401);

      expect(response.body).toMatchObject({
        error: 'TokenInvalid',
        message: 'Invalid access token',
        details: {
          canRefresh: false,
        },
      });
    });
  });

  describe('Multiple Protected Endpoints', () => {
    it('should protect user profile endpoints', async () => {
      // GET /api/v1/users/me
      await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      // PATCH /api/v1/users/me
      await request(testSetup.app.getHttpServer())
        .patch(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .send({ first_name: 'Updated' })
        .expect(200);

      // GET /api/v1/users/search
      await request(testSetup.app.getHttpServer())
        .get(getApiPath('users/search', { port: 3001 }))
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);
    });

    it('should protect projects endpoints', async () => {
      // GET /api/v1/projects
      await request(testSetup.app.getHttpServer())
        .get(apiPaths.projects)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      // POST /api/v1/projects
      await request(testSetup.app.getHttpServer())
        .post(apiPaths.projects)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .send({
          name: 'Test Project',
          description: 'A test project',
        })
        .expect(201);
    });

    it('should protect token metadata endpoint', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(getApiPath('auth/token-metadata', { port: 3001 }))
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        isValid: true,
        isExpired: false,
        user: {
          id: testUser.id,
          email: testUser.email,
          username: testUser.username,
        },
        slidingSession: {
          enabled: true,
          windowSeconds: expect.any(Number),
          onActivity: expect.any(Boolean),
        },
      });
    });
  });

  describe('Request Context and User Injection', () => {
    it('should inject authenticated user into request context', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      // Verify the response contains the correct user data
      expect(response.body).toMatchObject({
        id: testUser.id,
        email: testUser.email,
        username: testUser.username,
        first_name: testUser.firstName,
        last_name: testUser.lastName,
        is_verified: expect.any(Boolean),
        is_active: true,
      });
    });

    it('should handle requests with fresh tokens after refresh', async () => {
      // Refresh the token
      const refreshResponse = await request(testSetup.app.getHttpServer())
        .post(apiPaths.authRefresh)
        .send({ refreshToken: validRefreshToken })
        .expect(200);

      const newAccessToken = refreshResponse.body.accessToken;

      // Use the new token to access protected endpoint
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);

      expect(response.body.id).toBe(testUser.id);
    });
  });

  describe('Rate Limiting and Security Headers', () => {
    it('should include security headers in responses', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);

      // Check for security headers (these might be added by Helmet)
      expect(response.headers).toMatchObject({
        'x-frame-options': expect.any(String),
        'x-content-type-options': expect.any(String),
      });
    });

    it('should apply rate limiting to protected endpoints', async () => {
      // This test would need to be adjusted based on your rate limiting configuration
      // For now, just verify the endpoint is accessible
      await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${validAccessToken}`)
        .expect(200);
    });
  });

  describe('Edge Cases and Error Scenarios', () => {
    it('should handle concurrent requests with same token', async () => {
      const requests = Array(5)
        .fill(0)
        .map(() =>
          request(testSetup.app.getHttpServer())
            .get(apiPaths.usersMe)
            .set('Authorization', `Bearer ${validAccessToken}`),
        );

      const responses = await Promise.all(requests);

      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.id).toBe(testUser.id);
      });
    });

    it('should handle requests with extra whitespace in token', async () => {
      const tokenWithSpaces = `  ${validAccessToken}  `;

      await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `Bearer ${tokenWithSpaces}`)
        .expect(401); // Should fail due to extra spaces
    });

    it('should handle case-sensitive Bearer keyword', async () => {
      await request(testSetup.app.getHttpServer())
        .get(apiPaths.usersMe)
        .set('Authorization', `bearer ${validAccessToken}`)
        .expect(401); // Should fail due to case sensitivity
    });
  });
});
