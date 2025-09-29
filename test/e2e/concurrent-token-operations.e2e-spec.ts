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
} from './helpers/e2e-test-setup';
import {
  createApiTestHelper,
  createAuthenticatedTestHelper,
  type ApiTestHelper,
} from '../../src/test/utils/api-test-helper';
import type {
  ConcurrentTokenTestCase,
  TokenPerformanceMetrics,
} from '../../src/test/test-types';
import type { RegisterDto } from '../../src/modules/auth/dto';

/**
 * Concurrent Token Operations E2E Tests
 *
 * Tests concurrent token operations to ensure thread safety and proper
 * behaviour under high load conditions. These tests validate that the
 * token management system handles concurrent requests correctly without
 * race conditions or data corruption.
 */
describe('Concurrent Token Operations E2E Tests', () => {
  let testSetup: E2ETestSetup;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();
  });

  describe('Concurrent Authentication Operations', () => {
    it('should handle concurrent user registrations correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const concurrentUsers = 10;
      const timestamp = Date.now();

      // Create concurrent registration requests
      const registrationPromises = Array.from(
        { length: concurrentUsers },
        (_, index) => {
          const userData: RegisterDto = {
            email: `concurrent_${timestamp}_${index}@example.com`,
            password: 'ConcurrentPassword123!',
            username: `concurrent_user_${timestamp}_${index}`,
            firstName: 'Concurrent',
            lastName: `User${index}`,
          };

          return request(httpServer)
            .post('/api/v1/auth/register')
            .send(userData)
            .expect(201);
        },
      );

      // All registrations should succeed
      const results = await Promise.allSettled(registrationPromises);
      const successful = results.filter(
        result => result.status === 'fulfilled',
      );
      const failed = results.filter(result => result.status === 'rejected');

      expect(successful).toHaveLength(concurrentUsers);
      expect(failed).toHaveLength(0);

      // Verify all users were created with unique tokens
      const tokens = successful.map(
        (result: any) => result.value.body.accessToken,
      );
      const uniqueTokens = new Set(tokens);
      expect(uniqueTokens.size).toBe(concurrentUsers); // All tokens should be unique

      // Verify database consistency
      const userCount = await testSetup.prisma.user.count({
        where: {
          email: {
            startsWith: `concurrent_${timestamp}_`,
          },
        },
      });
      expect(userCount).toBe(concurrentUsers);
    });

    it('should handle concurrent login attempts for the same user', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Create a single user first
      const userData: RegisterDto = {
        email: 'concurrent_login@example.com',
        password: 'ConcurrentLoginPassword123!',
        username: 'concurrent_login_user',
        firstName: 'Concurrent',
        lastName: 'Login',
      };

      await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      // Verify the user
      await testSetup.prisma.user.update({
        where: { email: userData.email },
        data: { is_verified: true },
      });

      const loginData = {
        email: userData.email,
        password: userData.password,
      };

      // Make concurrent login requests
      const concurrentLogins = 5;
      const loginPromises = Array.from({ length: concurrentLogins }, () =>
        request(httpServer).post('/api/v1/auth/login').send(loginData),
      );

      const results = await Promise.allSettled(loginPromises);
      const successful = results.filter(
        result =>
          result.status === 'fulfilled' && (result as any).value.status === 200,
      );

      // All concurrent logins should succeed
      expect(successful).toHaveLength(concurrentLogins);

      // Verify all refresh tokens are unique
      const refreshTokens = successful.map(
        (result: any) => result.value.body.refreshToken,
      );
      const uniqueRefreshTokens = new Set(refreshTokens);
      expect(uniqueRefreshTokens.size).toBe(concurrentLogins);

      // Verify database has correct number of refresh tokens
      const refreshTokenCount = await testSetup.prisma.refreshToken.count({
        where: {
          user: { email: userData.email },
        },
      });
      expect(refreshTokenCount).toBe(concurrentLogins);
    });

    it('should handle concurrent token refresh operations', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Create user and get initial tokens
      const userData: RegisterDto = {
        email: 'concurrent_refresh@example.com',
        password: 'ConcurrentRefreshPassword123!',
        username: 'concurrent_refresh_user',
        firstName: 'Concurrent',
        lastName: 'Refresh',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      const { refreshToken } = registerResponse.body;

      // Verify the user
      await testSetup.prisma.user.update({
        where: { email: userData.email },
        data: { is_verified: true },
      });

      // Make concurrent refresh requests with the same refresh token
      const concurrentRefreshes = 5;
      const refreshPromises = Array.from({ length: concurrentRefreshes }, () =>
        request(httpServer).post('/api/v1/auth/refresh').send({ refreshToken }),
      );

      const results = await Promise.allSettled(refreshPromises);

      // Only one refresh should succeed due to token rotation
      const successful = results.filter(
        result =>
          result.status === 'fulfilled' && (result as any).value.status === 200,
      );
      const failed = results.filter(
        result =>
          result.status === 'fulfilled' && (result as any).value.status === 401,
      );

      expect(successful).toHaveLength(1);
      expect(failed).toHaveLength(concurrentRefreshes - 1);

      // The successful refresh should have new tokens
      const successfulResult = successful[0] as any;
      expect(successfulResult.value.body.accessToken).toBeDefined();
      expect(successfulResult.value.body.refreshToken).toBeDefined();
      expect(successfulResult.value.body.refreshToken).not.toBe(refreshToken);
    });
  });

  describe('Concurrent API Operations with Authentication', () => {
    it('should handle concurrent authenticated requests correctly', async () => {
      // Create authenticated user
      const { helper, session } = await createAuthenticatedTestHelper(
        {
          email: `concurrent_api_${Date.now()}@example.com`,
          password: 'ConcurrentApiPassword123!',
          username: `concurrent_api_${Date.now()}`,
          firstName: 'Concurrent',
          lastName: 'Api',
        },
        {
          baseUrl: testSetup.getBaseUrl(),
          verbose: false,
        },
      );

      // Create a project for testing
      const project = await helper.createProject({
        name: `Concurrent API Project ${Date.now()}`,
        description: 'Testing concurrent API operations',
      });

      // Make concurrent task creation requests
      const concurrentTasks = 15;
      const taskPromises = Array.from({ length: concurrentTasks }, (_, index) =>
        helper.createTask(project.id, {
          title: `Concurrent Task ${index + 1}`,
          description: `Task ${index + 1} created concurrently`,
          priority: 'MEDIUM',
        }),
      );

      // All task creations should succeed
      const taskResults = await Promise.allSettled(taskPromises);
      const successfulTasks = taskResults.filter(
        result => result.status === 'fulfilled',
      );

      expect(successfulTasks).toHaveLength(concurrentTasks);

      // Verify all tasks were created correctly
      const tasks = await helper.getTasks(project.id);
      expect(tasks).toHaveLength(concurrentTasks);

      // Verify task positions are correctly assigned (should be sequential)
      const positions = tasks.map(task => task.position).sort((a, b) => a - b);
      expect(positions).toEqual(
        Array.from({ length: concurrentTasks }, (_, i) => i + 1),
      );

      await helper.logout();
    });

    it('should handle concurrent operations across multiple authenticated users', async () => {
      const userCount = 5;
      const tasksPerUser = 3;

      // Create multiple authenticated users concurrently
      const userCreationPromises = Array.from(
        { length: userCount },
        async (_, index) => {
          const { helper, session } = await createAuthenticatedTestHelper(
            {
              email: `multi_user_${Date.now()}_${index}@example.com`,
              password: 'MultiUserPassword123!',
              username: `multi_user_${Date.now()}_${index}`,
              firstName: 'Multi',
              lastName: `User${index}`,
            },
            {
              baseUrl: testSetup.getBaseUrl(),
              verbose: false,
            },
          );

          return { helper, session, index };
        },
      );

      const users = await Promise.all(userCreationPromises);

      // Each user creates a project and multiple tasks concurrently
      const allOperationPromises = users.map(
        async ({ helper, session, index }) => {
          // Create project
          const project = await helper.createProject({
            name: `User ${index} Project ${Date.now()}`,
            description: `Project for user ${index}`,
          });

          // Create multiple tasks concurrently for each user
          const taskPromises = Array.from(
            { length: tasksPerUser },
            (_, taskIndex) =>
              helper.createTask(project.id, {
                title: `User ${index} Task ${taskIndex + 1}`,
                description: `Task ${taskIndex + 1} for user ${index}`,
                priority: 'HIGH',
              }),
          );

          const tasks = await Promise.all(taskPromises);
          return { helper, project, tasks, userIndex: index };
        },
      );

      const allResults = await Promise.all(allOperationPromises);

      // Verify all operations succeeded
      expect(allResults).toHaveLength(userCount);
      allResults.forEach(({ project, tasks, userIndex }) => {
        expect(project).toBeDefined();
        expect(project.name).toContain(`User ${userIndex} Project`);
        expect(tasks).toHaveLength(tasksPerUser);
        tasks.forEach((task, taskIndex) => {
          expect(task.title).toBe(`User ${userIndex} Task ${taskIndex + 1}`);
        });
      });

      // Cleanup all users
      await Promise.all(allResults.map(({ helper }) => helper.logout()));
    });

    it('should handle concurrent requests with token expiration and refresh', async () => {
      const { helper } = await createAuthenticatedTestHelper(
        {
          email: `token_expire_${Date.now()}@example.com`,
          password: 'TokenExpirePassword123!',
          username: `token_expire_${Date.now()}`,
          firstName: 'Token',
          lastName: 'Expire',
        },
        {
          baseUrl: testSetup.getBaseUrl(),
          verbose: false,
        },
      );

      // Create project for testing
      const project = await helper.createProject({
        name: `Token Expire Project ${Date.now()}`,
        description: 'Testing token expiration during concurrent requests',
      });

      // Force a token refresh
      await helper.refreshToken();

      // Make concurrent requests that might trigger token refresh
      const concurrentRequests = 8;
      const mixedOperationPromises = Array.from(
        { length: concurrentRequests },
        async (_, index) => {
          if (index % 3 === 0) {
            // Some requests create tasks
            return helper.createTask(project.id, {
              title: `Mixed Operation Task ${index}`,
              description: `Task created during concurrent test ${index}`,
              priority: 'MEDIUM',
            });
          } else if (index % 3 === 1) {
            // Some requests fetch tasks
            return helper.getTasks(project.id);
          } else {
            // Some requests fetch user profile
            return helper.getCurrentUser();
          }
        },
      );

      // All operations should succeed despite potential token issues
      const results = await Promise.allSettled(mixedOperationPromises);
      const successful = results.filter(
        result => result.status === 'fulfilled',
      );

      expect(successful).toHaveLength(concurrentRequests);

      await helper.logout();
    });
  });

  describe('Performance and Stress Testing', () => {
    it('should handle high-volume concurrent authentication requests', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const highVolumeRequests = 20;
      const timestamp = Date.now();

      const startTime = Date.now();
      const performanceMetrics: TokenPerformanceMetrics[] = [];

      // Create high volume concurrent requests
      const promises = Array.from(
        { length: highVolumeRequests },
        async (_, index) => {
          const operationStartTime = Date.now();

          try {
            const userData: RegisterDto = {
              email: `stress_${timestamp}_${index}@example.com`,
              password: 'StressTestPassword123!',
              username: `stress_user_${timestamp}_${index}`,
              firstName: 'Stress',
              lastName: `Test${index}`,
            };

            const response = await request(httpServer)
              .post('/api/v1/auth/register')
              .send(userData)
              .expect(201);

            const responseTime = Date.now() - operationStartTime;
            performanceMetrics.push({
              operationType: 'LOGIN',
              responseTimeMs: responseTime,
              successful: true,
              timestamp: new Date(),
            });

            return response;
          } catch (error) {
            const responseTime = Date.now() - operationStartTime;
            performanceMetrics.push({
              operationType: 'LOGIN',
              responseTimeMs: responseTime,
              successful: false,
              timestamp: new Date(),
              errorType: (error as Error).message,
            });
            throw error;
          }
        },
      );

      const results = await Promise.allSettled(promises);
      const totalTime = Date.now() - startTime;

      // Analyse results
      const successful = results.filter(
        result => result.status === 'fulfilled',
      );
      const failed = results.filter(result => result.status === 'rejected');

      expect(successful.length).toBeGreaterThanOrEqual(
        highVolumeRequests * 0.95,
      ); // Allow 5% failure rate
      expect(failed.length).toBeLessThanOrEqual(highVolumeRequests * 0.05);

      // Performance analysis
      const successfulMetrics = performanceMetrics.filter(m => m.successful);
      const avgResponseTime =
        successfulMetrics.reduce((sum, m) => sum + m.responseTimeMs, 0) /
        successfulMetrics.length;
      const maxResponseTime = Math.max(
        ...successfulMetrics.map(m => m.responseTimeMs),
      );

      // Performance assertions (adjust thresholds as needed)
      expect(avgResponseTime).toBeLessThan(2000); // Average response time under 2 seconds
      expect(maxResponseTime).toBeLessThan(5000); // Max response time under 5 seconds
      expect(totalTime).toBeLessThan(15000); // Total test time under 15 seconds

      // Log performance metrics for analysis
      if (process.env.NODE_ENV !== 'test') {
        console.log(`Performance Metrics:
          - Total requests: ${highVolumeRequests}
          - Successful: ${successful.length}
          - Failed: ${failed.length}
          - Average response time: ${avgResponseTime.toFixed(2)}ms
          - Max response time: ${maxResponseTime}ms
          - Total test time: ${totalTime}ms
        `);
      }
    });

    it('should handle concurrent token operations without race conditions', async () => {
      const testCases: ConcurrentTokenTestCase[] = [
        {
          testName: 'Low concurrency',
          concurrentRequests: 5,
          requestDelay: 100,
          expectedSuccessCount: 5,
          expectedFailureCount: 0,
          tokenShouldExpireDuring: false,
        },
        {
          testName: 'Medium concurrency',
          concurrentRequests: 10,
          requestDelay: 50,
          expectedSuccessCount: 10,
          expectedFailureCount: 0,
          tokenShouldExpireDuring: false,
        },
        {
          testName: 'High concurrency',
          concurrentRequests: 15,
          requestDelay: 10,
          expectedSuccessCount: 15,
          expectedFailureCount: 0,
          tokenShouldExpireDuring: false,
        },
      ];

      for (const testCase of testCases) {
        // Create authenticated user for this test case
        const { helper } = await createAuthenticatedTestHelper(
          {
            email: `race_condition_${Date.now()}_${testCase.testName.replace(' ', '_')}@example.com`,
            password: 'RaceConditionPassword123!',
            username: `race_${Date.now()}_${testCase.testName.replace(' ', '_')}`,
            firstName: 'Race',
            lastName: 'Condition',
          },
          {
            baseUrl: testSetup.getBaseUrl(),
            verbose: false,
          },
        );

        // Create project for testing
        const project = await helper.createProject({
          name: `${testCase.testName} Race Test Project`,
          description: `Testing ${testCase.testName} concurrent operations`,
        });

        // Execute concurrent operations with delays
        const promises = Array.from(
          { length: testCase.concurrentRequests },
          async (_, index) => {
            // Add small random delay to increase chance of race conditions
            await new Promise(resolve =>
              setTimeout(resolve, Math.random() * testCase.requestDelay),
            );

            return helper.createTask(project.id, {
              title: `${testCase.testName} Task ${index + 1}`,
              description: `Concurrent task ${index + 1}`,
              priority: 'LOW',
            });
          },
        );

        const results = await Promise.allSettled(promises);
        const successful = results.filter(
          result => result.status === 'fulfilled',
        );
        const failed = results.filter(result => result.status === 'rejected');

        // Verify expected results
        expect(successful.length).toBe(testCase.expectedSuccessCount);
        expect(failed.length).toBe(testCase.expectedFailureCount);

        // Verify data integrity
        const tasks = await helper.getTasks(project.id);
        expect(tasks).toHaveLength(testCase.concurrentRequests);

        // Verify no duplicate positions or other race condition artifacts
        const positions = tasks.map(task => task.position);
        const uniquePositions = new Set(positions);
        expect(uniquePositions.size).toBe(tasks.length); // All positions should be unique

        await helper.logout();

        // Reset database between test cases
        await testSetup.resetDatabase();
      }
    });
  });

  describe('Error Handling in Concurrent Operations', () => {
    it('should handle partial failures in concurrent operations gracefully', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Create mix of valid and invalid registration requests
      const validRequests = 3;
      const invalidRequests = 2;
      const timestamp = Date.now();

      const requests = [
        // Valid requests
        ...Array.from({ length: validRequests }, (_, index) => ({
          email: `valid_${timestamp}_${index}@example.com`,
          password: 'ValidPassword123!',
          username: `valid_user_${timestamp}_${index}`,
          firstName: 'Valid',
          lastName: `User${index}`,
        })),
        // Invalid requests (duplicate emails, invalid passwords, etc.)
        ...Array.from({ length: invalidRequests }, (_, index) => ({
          email:
            index === 0 ? `valid_${timestamp}_0@example.com` : 'invalid-email', // Duplicate or invalid email
          password: index === 0 ? 'ValidPassword123!' : 'weak', // Duplicate user or weak password
          username: index === 0 ? `valid_user_${timestamp}_0` : '', // Duplicate or empty username
          firstName: 'Invalid',
          lastName: `User${index}`,
        })),
      ];

      const promises = requests.map(userData =>
        request(httpServer).post('/api/v1/auth/register').send(userData),
      );

      const results = await Promise.allSettled(promises);

      // Count successful vs failed requests
      const successful = results.filter((result, index) => {
        if (result.status === 'rejected') return false;
        const response = (result as any).value;
        return response.status >= 200 && response.status < 300;
      });

      const failed = results.filter((result, index) => {
        if (result.status === 'rejected') return true;
        const response = (result as any).value;
        return response.status >= 400;
      });

      // Should have exactly the expected number of successes and failures
      expect(successful.length).toBe(validRequests);
      expect(failed.length).toBe(invalidRequests);

      // Verify database consistency - only valid users should be created
      const userCount = await testSetup.prisma.user.count({
        where: {
          email: {
            startsWith: `valid_${timestamp}_`,
          },
        },
      });
      expect(userCount).toBe(validRequests);
    });

    it('should maintain data consistency during concurrent failures', async () => {
      // Create user that we'll deactivate during concurrent operations
      const { helper, session } = await createAuthenticatedTestHelper(
        {
          email: `failure_test_${Date.now()}@example.com`,
          password: 'FailureTestPassword123!',
          username: `failure_test_${Date.now()}`,
          firstName: 'Failure',
          lastName: 'Test',
        },
        {
          baseUrl: testSetup.getBaseUrl(),
          verbose: false,
        },
      );

      const project = await helper.createProject({
        name: `Failure Test Project ${Date.now()}`,
        description: 'Testing failure scenarios',
      });

      // Start concurrent operations
      const concurrentOperations = 8;
      const operationPromises = Array.from(
        { length: concurrentOperations },
        (_, index) =>
          helper.createTask(project.id, {
            title: `Failure Test Task ${index + 1}`,
            description: `Task that might fail ${index + 1}`,
            priority: 'MEDIUM',
          }),
      );

      // Deactivate user mid-way through operations to cause some failures
      setTimeout(async () => {
        await testSetup.prisma.user.update({
          where: { id: session.user.id },
          data: { is_active: false },
        });
      }, 50);

      const results = await Promise.allSettled(operationPromises);

      // Some operations should succeed (before deactivation) and some should fail
      const successful = results.filter(
        result => result.status === 'fulfilled',
      );
      const failed = results.filter(result => result.status === 'rejected');

      expect(successful.length + failed.length).toBe(concurrentOperations);

      // Verify database consistency - only successful operations should have created tasks
      const actualTasks = await testSetup.prisma.task.findMany({
        where: { project_id: project.id },
      });

      // The number of tasks in DB should match successful operations
      expect(actualTasks.length).toBe(successful.length);

      // Note: We don't logout here since the user is deactivated
    });
  });
});
