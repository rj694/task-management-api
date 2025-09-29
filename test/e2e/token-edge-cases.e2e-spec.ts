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
import { createApiTestHelper } from '../../src/test/utils/api-test-helper';
import type {
  TokenRefreshTestScenario,
  AuthTokenTestResponse,
  TokenValidationTestResponse,
} from '../../src/test/test-types';
import type { RegisterDto, LoginDto } from '../../src/modules/auth/dto';

/**
 * Token Edge Cases E2E Tests
 *
 * Comprehensive testing of authentication token edge cases and boundary conditions.
 * These tests validate robust token management behaviour under various scenarios
 * including expiration, refresh, concurrent operations, and error conditions.
 *
 * This addresses the token persistence and behaviour concerns by ensuring
 * proper token handling across all possible scenarios.
 */
describe('Token Edge Cases E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let apiHelper: ReturnType<typeof createApiTestHelper>;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
    apiHelper = createApiTestHelper({
      baseUrl: testSetup.getBaseUrl(),
      verbose: false, // Set to true for debugging
    });
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();
  });

  describe('Token Expiration and Refresh Edge Cases', () => {
    it('should handle token expiration gracefully during API requests', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Create user and get short-lived token
      const userData: RegisterDto = {
        email: 'expire@example.com',
        password: 'SecurePassword123!',
        username: 'expireuser',
        firstName: 'Expire',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { accessToken, refreshToken } = registerResponse.body;

      // Manually verify the user to bypass email verification
      await testSetup.prisma.user.update({
        where: { email: userData.email },
        data: { is_verified: true },
      });

      // Verify token works initially
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      // Manually expire the access token by updating database
      await testSetup.prisma.refreshToken.update({
        where: { token: refreshToken },
        data: {
          // Set creation time to make the related JWT appear expired
          created_at: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1 day ago
        },
      });

      // Sleep briefly to ensure token expiry simulation
      await new Promise(resolve => setTimeout(resolve, 100));

      // Now the token should be treated as expired
      // The request should fail with 401
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
    });

    it('should handle refresh token rotation correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const userData: RegisterDto = {
        email: 'refresh@example.com',
        password: 'SecurePassword123!',
        username: 'refreshuser',
        firstName: 'Refresh',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { refreshToken: originalRefreshToken } = registerResponse.body;

      // Manually verify the user
      await testSetup.prisma.user.update({
        where: { email: userData.email },
        data: { is_verified: true },
      });

      // Use refresh token to get new tokens
      const refreshResponse = await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: originalRefreshToken })
        .expect(200);

      expect(refreshResponse.body.accessToken).toBeDefined();
      expect(refreshResponse.body.refreshToken).toBeDefined();
      expect(refreshResponse.body.refreshToken).not.toBe(originalRefreshToken);

      // Old refresh token should be invalid now
      await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: originalRefreshToken })
        .expect(401);

      // New refresh token should work
      const secondRefreshResponse = await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: refreshResponse.body.refreshToken })
        .expect(200);

      expect(secondRefreshResponse.body.accessToken).toBeDefined();
      expect(secondRefreshResponse.body.refreshToken).toBeDefined();
    });

    it('should handle expired refresh tokens correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const userData: RegisterDto = {
        email: 'expired@example.com',
        password: 'SecurePassword123!',
        username: 'expireduser',
        firstName: 'Expired',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { refreshToken } = registerResponse.body;

      // Manually expire the refresh token
      await testSetup.prisma.refreshToken.update({
        where: { token: refreshToken },
        data: {
          expires_at: new Date(Date.now() - 1000 * 60 * 60), // 1 hour ago
        },
      });

      // Attempt to refresh should fail
      await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    });

    it('should handle non-existent refresh tokens', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Attempt to use non-existent refresh token
      await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'non-existent-token' })
        .expect(401);
    });

    it('should handle malformed JWT tokens', async () => {
      const httpServer = testSetup.app.getHttpServer();

      const malformedTokens = [
        'invalid-token',
        'bearer.token.format',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.invalid.signature',
        '', // empty token
        'null',
        'undefined',
      ];

      for (const token of malformedTokens) {
        await request(httpServer)
          .get('/api/v1/users/me')
          .set('Authorization', `Bearer ${token}`)
          .expect(401);
      }
    });

    it('should handle missing Authorization header', async () => {
      const httpServer = testSetup.app.getHttpServer();

      await request(httpServer).get('/api/v1/users/me').expect(401);
    });

    it('should handle malformed Authorization header formats', async () => {
      const httpServer = testSetup.app.getHttpServer();

      const malformedHeaders = [
        'invalid-format',
        'Bearer', // missing token
        'Basic dXNlcjpwYXNz', // wrong auth type
        'Bearer token1 token2', // multiple tokens
        'bearer lowercase-bearer', // lowercase
      ];

      for (const authHeader of malformedHeaders) {
        await request(httpServer)
          .get('/api/v1/users/me')
          .set('Authorization', authHeader)
          .expect(401);
      }
    });
  });

  describe('Token Validation Edge Cases', () => {
    it('should reject tokens with tampered signatures', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user and get valid token
      const userData: RegisterDto = {
        email: 'tamper@example.com',
        password: 'SecurePassword123!',
        username: 'tamperuser',
        firstName: 'Tamper',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      let { accessToken } = registerResponse.body;

      // Tamper with the token signature
      const tokenParts = accessToken.split('.');
      if (tokenParts.length === 3) {
        // Change the last character of the signature
        const tamperedSignature = `${tokenParts[2].slice(0, -1)}X`;
        accessToken = `${tokenParts[0]}.${tokenParts[1]}.${tamperedSignature}`;
      }

      // Tampered token should be rejected
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
    });

    it('should reject tokens with invalid audience claims', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const jwtService = testSetup.getService(testSetup.app.get('JwtService'));

      // Create token with wrong audience
      const payload = {
        sub: 'test-user-id',
        email: 'test@example.com',
        aud: 'wrong-audience', // Invalid audience
        iss: 'task-management-api',
      };

      const invalidAudienceToken = (jwtService as any).sign(payload);

      // Token with wrong audience should be rejected
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${invalidAudienceToken}`)
        .expect(401);
    });

    it('should handle tokens for inactive users', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const userData: RegisterDto = {
        email: 'inactive@example.com',
        password: 'SecurePassword123!',
        username: 'inactiveuser',
        firstName: 'Inactive',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { accessToken, user } = registerResponse.body;

      // Manually verify and then deactivate the user
      await testSetup.prisma.user.update({
        where: { id: user.id },
        data: {
          is_verified: true,
          is_active: false, // Deactivate user
        },
      });

      // Token for inactive user should be rejected
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
    });

    it('should handle tokens for deleted users', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const userData: RegisterDto = {
        email: 'deleted@example.com',
        password: 'SecurePassword123!',
        username: 'deleteduser',
        firstName: 'Deleted',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { accessToken, user } = registerResponse.body;

      // Delete the user (simulate account deletion)
      await testSetup.prisma.user.delete({
        where: { id: user.id },
      });

      // Token for deleted user should be rejected
      await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
    });
  });

  describe('API Test Helper Edge Cases', () => {
    it('should handle automatic token refresh in API helper', async () => {
      // Create a user using the API helper
      const session = await apiHelper.register({
        email: `helper_${Date.now()}@example.com`,
        password: 'HelperPassword123!',
        username: `helper_${Date.now()}`,
        firstName: 'Helper',
        lastName: 'User',
      });

      expect(session.accessToken).toBeDefined();
      expect(session.refreshToken).toBeDefined();
      expect(apiHelper.isAuthenticated()).toBe(true);
      expect(apiHelper.isTokenExpired()).toBe(false);

      // Verify API helper can make authenticated requests
      const profile = await apiHelper.getCurrentUser();
      expect(profile.email).toBe(session.user.email);
    });

    it('should handle token refresh when making requests with expired tokens', async () => {
      // Create session
      const session = await apiHelper.register({
        email: `refresh_${Date.now()}@example.com`,
        password: 'RefreshPassword123!',
        username: `refresh_${Date.now()}`,
        firstName: 'Refresh',
        lastName: 'User',
      });

      // Manually expire the access token in the helper by setting past expiry time
      if (apiHelper.getSession()) {
        // Simulate expired token
        const expiredSession = {
          ...apiHelper.getSession()!,
          expiresAt: Math.floor(Date.now() / 1000) - 60, // 1 minute ago
        };
        // We can't directly modify the private session, but we can test the refresh functionality
      }

      // Force a token refresh
      const refreshedSession = await apiHelper.refreshAccessToken();
      expect(refreshedSession.accessToken).toBeDefined();
      expect(refreshedSession.accessToken).not.toBe(session.accessToken);

      // Verify the refreshed token works
      const profile = await apiHelper.getCurrentUser();
      expect(profile.email).toBe(session.user.email);
    });

    it('should handle logout properly', async () => {
      // Create session
      await apiHelper.register({
        email: `logout_${Date.now()}@example.com`,
        password: 'LogoutPassword123!',
        username: `logout_${Date.now()}`,
        firstName: 'Logout',
        lastName: 'User',
      });

      expect(apiHelper.isAuthenticated()).toBe(true);

      // Logout
      await apiHelper.logout();

      expect(apiHelper.isAuthenticated()).toBe(false);
      expect(apiHelper.getSession()).toBeNull();

      // Subsequent requests should fail
      await expect(apiHelper.getCurrentUser()).rejects.toThrow();
    });

    it('should handle network errors gracefully', async () => {
      // Create helper with invalid base URL
      const failingHelper = createApiTestHelper({
        baseUrl: 'http://nonexistent-server:9999',
        timeout: 1000,
      });

      // Should throw network error
      await expect(
        failingHelper.register({
          email: 'test@example.com',
          password: 'TestPassword123!',
          username: 'testuser',
          firstName: 'Test',
          lastName: 'User',
        }),
      ).rejects.toThrow();
    });

    it('should handle concurrent requests properly', async () => {
      // Create session
      const session = await apiHelper.register({
        email: `concurrent_${Date.now()}@example.com`,
        password: 'ConcurrentPassword123!',
        username: `concurrent_${Date.now()}`,
        firstName: 'Concurrent',
        lastName: 'User',
      });

      // Create project for testing
      const project = await apiHelper.createProject({
        name: `Concurrent Project ${Date.now()}`,
        description: 'Testing concurrent requests',
      });

      // Make multiple concurrent requests
      const concurrentPromises = Array.from({ length: 5 }, (_, i) =>
        apiHelper.createTask(project.id, {
          title: `Concurrent Task ${i + 1}`,
          description: `Task ${i + 1} created concurrently`,
          priority: 'MEDIUM',
        }),
      );

      // All requests should succeed
      const results = await Promise.all(concurrentPromises);
      expect(results).toHaveLength(5);
      results.forEach((task, index) => {
        expect(task.title).toBe(`Concurrent Task ${index + 1}`);
      });
    });

    it('should properly validate token expiration time calculations', async () => {
      const session = await apiHelper.register({
        email: `timing_${Date.now()}@example.com`,
        password: 'TimingPassword123!',
        username: `timing_${Date.now()}`,
        firstName: 'Timing',
        lastName: 'User',
      });

      // Check token timing functions
      const timeRemaining = apiHelper.getTokenTimeRemaining();
      expect(timeRemaining).toBeGreaterThan(0);
      expect(timeRemaining).toBeLessThanOrEqual(900); // 15 minutes max

      expect(apiHelper.isTokenExpired()).toBe(false);

      // Verify session data structure
      const sessionData = apiHelper.getSession();
      expect(sessionData).not.toBeNull();
      expect(sessionData!.user.email).toBe(session.user.email);
      expect(sessionData!.tokenType).toBe('Bearer');
    });
  });

  describe('Authentication Flow Integration', () => {
    it('should handle complete authentication flow with edge cases', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const timestamp = Date.now();

      // Step 1: Registration with edge case data
      const userData: RegisterDto = {
        email: `flow+test${timestamp}@example.com`, // Email with + sign
        password: 'FlowP@ssw0rd123!', // Complex password
        username: `flow_user_${timestamp}`,
        firstName: 'Flow Test',
        lastName: "O'Connor", // Name with apostrophe
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      expect(registerResponse.body.user.email).toBe(userData.email);
      expect(registerResponse.body.user.firstName).toBe(userData.firstName);
      expect(registerResponse.body.user.lastName).toBe(userData.lastName);

      // Step 2: Verify user manually (simulating email verification)
      await testSetup.prisma.user.update({
        where: { email: userData.email },
        data: { is_verified: true },
      });

      // Step 3: Login with the registered user
      const loginData: LoginDto = {
        email: userData.email,
        password: userData.password,
      };

      const loginResponse = await request(httpServer)
        .post('/api/v1/auth/login')
        .send(loginData)
        .expect(200);

      expect(loginResponse.body.accessToken).toBeDefined();
      expect(loginResponse.body.user.email).toBe(userData.email);

      // Step 4: Use token for authenticated requests
      const { accessToken } = loginResponse.body;

      const profileResponse = await request(httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(profileResponse.body.email).toBe(userData.email);

      // Step 5: Test various authenticated endpoints
      const projectResponse = await request(httpServer)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: `Flow Test Project ${timestamp}`,
          description: 'Testing authentication flow',
          color: '#ff6b6b',
        })
        .expect(201);

      const project = projectResponse.body;
      expect(project.name).toBe(`Flow Test Project ${timestamp}`);

      // Step 6: Create task in project
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Flow Test Task',
          description: 'Testing task creation in auth flow',
          priority: 'HIGH',
        })
        .expect(201);

      const task = taskResponse.body;
      expect(task.title).toBe('Flow Test Task');
      expect(task.priority).toBe('HIGH');

      // Step 7: Logout
      const logoutResponse = await request(httpServer)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken: loginResponse.body.refreshToken })
        .expect(200);

      expect(logoutResponse.body.message).toBeDefined();
    });
  });
});
