/**
 * API Testing Helper for Integration Tests
 *
 * Enhanced integration testing utilities that combine the existing test infrastructure
 * with the new type-safe API client for comprehensive end-to-end testing.
 *
 * Industry best practices:
 * - Seamless integration with existing test infrastructure
 * - Type-safe API interactions
 * - Automatic authentication management
 * - Proper test isolation and cleanup
 */

import { INestApplication } from '@nestjs/common';
import { ApiClient, AuthManager } from '@common/api-testing';
import {
  IntegrationTestSetup,
  createIntegrationTestSetup,
} from './integration-test-setup';
import type { LoginDto, RegisterDto } from '@modules/auth/dto';
import type {
  NotificationFrequency,
  Priority,
  ProjectStatus,
} from '@prisma/client';

/**
 * Enhanced integration test context with API client
 */
export interface ApiTestContext {
  readonly app: INestApplication;
  readonly testSetup: IntegrationTestSetup;
  readonly apiClient: ApiClient;
  readonly authManager: AuthManager;
  readonly baseUrl: string;
  readonly httpServer: any; // Express server instance for supertest compatibility
}

/**
 * Configuration for API testing
 */
export interface ApiTestConfig {
  readonly baseUrl?: string;
  readonly timeout?: number;
  readonly debug?: boolean;
}

/**
 * Default API test configuration
 */
const DEFAULT_CONFIG: Required<ApiTestConfig> = {
  baseUrl: 'http://localhost:3001',
  timeout: 10000,
  debug: false,
};

/**
 * Enhanced API testing helper that combines integration test setup
 * with the type-safe API client for comprehensive testing.
 *
 * @example
 * ```typescript
 * describe('API Integration Tests', () => {
 *   let apiTest: ApiTestContext;
 *
 *   beforeAll(async () => {
 *     apiTest = await createApiTestContext();
 *   });
 *
 *   afterAll(async () => {
 *     await apiTest.testSetup.cleanup();
 *   });
 *
 *   beforeEach(async () => {
 *     await apiTest.testSetup.resetDatabase();
 *     apiTest.apiClient.clearAuth();
 *   });
 *
 *   it('should create and manage projects', async () => {
 *     // Register and login
 *     await apiTest.apiClient.auth.register({
 *       email: 'test@example.com',
 *       password: 'password123',
 *       firstName: 'Test',
 *       lastName: 'User'
 *     });
 *
 *     // Create project
 *     const project = await apiTest.apiClient.projects.create({
 *       name: 'Test Project',
 *       description: 'A test project'
 *     });
 *
 *     expect(project.name).toBe('Test Project');
 *   });
 * });
 * ```
 */
export class ApiTestContext {
  constructor(
    public readonly app: INestApplication,
    public readonly testSetup: IntegrationTestSetup,
    public readonly apiClient: ApiClient,
    public readonly authManager: AuthManager,
    public readonly baseUrl: string,
    public readonly httpServer: any,
  ) {}

  /**
   * Create authenticated user and return user data
   */
  async createAuthenticatedUser(
    userData?: Partial<{
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      username: string;
      // Support snake_case for backward compatibility
      first_name: string;
      last_name: string;
    }>,
  ): Promise<{
    user: {
      id: string;
      email: string;
      username: string | null;
      first_name: string | null;
      last_name: string | null;
      avatar_url: string | null;
      is_verified: boolean;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
      email_notifications_enabled: boolean;
      notification_frequency: NotificationFrequency;
      reminder_hours_before: number;
      daily_summary_time: string;
      instant_task_assigned: boolean;
      instant_task_completed: boolean;
      instant_project_invitation: boolean;
      instant_task_comment: boolean;
      password: string | null;
    };
    accessToken: string;
    credentials: {
      email: string;
      password: string;
    };
    tokens: {
      accessToken: string;
      refreshToken: string;
    };
  }> {
    const credentials = {
      email: userData?.email || `test-${Date.now()}@example.com`,
      password: userData?.password || 'SecureTestPassword123!',
      firstName: userData?.firstName || userData?.first_name || 'Test',
      lastName: userData?.lastName || userData?.last_name || 'User',
      username: userData?.username,
    };

    const authResponse = await this.apiClient.auth.register(credentials);

    // Convert DTO response to Prisma User-like structure
    const prismaUser = {
      id: authResponse.user.id,
      email: authResponse.user.email,
      username: authResponse.user.username || null,
      first_name: authResponse.user.firstName || null,
      last_name: authResponse.user.lastName || null,
      avatar_url: null,
      is_verified: authResponse.user.isVerified,
      is_active: authResponse.user.isActive,
      created_at: new Date(),
      updated_at: new Date(),
      email_notifications_enabled: true,
      notification_frequency: 'DAILY' as NotificationFrequency,
      reminder_hours_before: 24,
      daily_summary_time: '09:00',
      instant_task_assigned: true,
      instant_task_completed: false,
      instant_project_invitation: true,
      instant_task_comment: true,
      password: null,
    };

    return {
      user: prismaUser,
      accessToken: authResponse.accessToken,
      credentials: {
        email: credentials.email,
        password: credentials.password,
      },
      tokens: {
        accessToken: authResponse.accessToken,
        refreshToken: authResponse.refreshToken,
      },
    };
  }

  /**
   * Create authenticated user with camelCase user fields for tests expecting DTO format
   */
  async createAuthenticatedUserWithCamelCase(
    userData?: Partial<{
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      username: string;
      first_name: string;
      last_name: string;
    }>,
  ): Promise<{
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
      isVerified: boolean;
      isActive: boolean;
    };
    credentials: {
      email: string;
      password: string;
    };
    tokens: {
      accessToken: string;
      refreshToken: string;
    };
  }> {
    const result = await this.createAuthenticatedUser(userData);

    // Transform user object to camelCase for tests expecting DTO format
    const camelCaseUser = {
      id: result.user.id,
      email: result.user.email,
      firstName: result.user.first_name ?? undefined,
      lastName: result.user.last_name ?? undefined,
      isVerified: result.user.is_verified,
      isActive: result.user.is_active,
    };

    return {
      user: camelCaseUser,
      credentials: result.credentials,
      tokens: result.tokens,
    };
  }

  /**
   * Create multiple authenticated users for testing collaboration features
   */
  async createMultipleUsers(count: number): Promise<
    Array<{
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
        isVerified: boolean;
        isActive: boolean;
      };
      credentials: {
        email: string;
        password: string;
      };
      apiClient: ApiClient;
    }>
  > {
    const users = [];

    for (let i = 0; i < count; i++) {
      // Create new API client for each user
      const userApiClient = new ApiClient({
        baseUrl: this.baseUrl,
        timeout: 10000,
      });

      const userData = await this.createAuthenticatedUserWithClient(
        userApiClient,
        {
          email: `user-${i}-${Date.now()}@example.com`,
          firstName: `User${i}`,
          lastName: 'Test',
        },
      );

      users.push({
        ...userData,
        apiClient: userApiClient,
      });
    }

    return users;
  }

  /**
   * Create authenticated user with specific API client
   */
  private async createAuthenticatedUserWithClient(
    apiClient: ApiClient,
    userData?: Partial<{
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      username: string;
    }>,
  ): Promise<{
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
      username?: string;
      isVerified: boolean;
      isActive: boolean;
    };
    credentials: {
      email: string;
      password: string;
    };
    tokens: {
      accessToken: string;
      refreshToken: string;
    };
  }> {
    const credentials = {
      email: userData?.email || `test-${Date.now()}@example.com`,
      password: userData?.password || 'SecureTestPassword123!',
      firstName: userData?.firstName || 'Test',
      lastName: userData?.lastName || 'User',
      username: userData?.username,
    };

    const authResponse = await apiClient.auth.register(credentials);

    return {
      user: authResponse.user,
      credentials: {
        email: credentials.email,
        password: credentials.password,
      },
      tokens: {
        accessToken: authResponse.accessToken,
        refreshToken: authResponse.refreshToken,
      },
    };
  }

  /**
   * Login with existing credentials
   */
  async loginAs(credentials: LoginDto): Promise<void> {
    await this.apiClient.auth.login(credentials);
  }

  /**
   * Switch to a different user by logging out and logging in
   */
  async switchUser(credentials: LoginDto): Promise<void> {
    await this.apiClient.auth.logout();
    await this.apiClient.auth.login(credentials);
  }

  /**
   * Create test project with the current authenticated user
   */
  async createTestProject(data?: {
    name?: string;
    description?: string;
    color?: string;
  }): Promise<{
    id: string;
    name: string;
    description: string | null;
    color: string | null;
    priority: Priority;
    status: ProjectStatus;
    created_at: Date;
    updated_at: Date;
    is_archived: boolean;
    start_date: Date | null;
    end_date: Date | null;
    owner_id: string;
  }> {
    const project = await this.apiClient.projects.create({
      name: data?.name || `Test Project ${Date.now()}`,
      description:
        data?.description || 'A test project for integration testing',
      color: data?.color || '#3b82f6',
    });

    // Convert DTO response to Prisma Project-like structure
    return {
      id: project.id,
      name: project.name,
      description: project.description || null,
      color: project.color || null,
      priority: 'MEDIUM' as const,
      status: 'PLANNING' as const,
      created_at: new Date(),
      updated_at: new Date(),
      is_archived: false,
      start_date: null,
      end_date: null,
      owner_id: project.owner.id,
    };
  }

  /**
   * Create test task in a project
   */
  async createTestTask(
    projectId: string,
    data?: {
      title?: string;
      description?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      status?: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED';
    },
  ): Promise<{
    id: string;
    title: string;
    description: string | null;
    status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED';
    priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
    position: number;
    due_date: Date | null;
    completed_at: Date | null;
    is_archived: boolean;
    created_at: Date;
    updated_at: Date;
    project_id: string;
    assignee_id: string | null;
    creator_id: string;
    parent_id: string | null;
    recurring_pattern_id: string | null;
  }> {
    const task = await this.apiClient.tasks.create(projectId, {
      title: data?.title || `Test Task ${Date.now()}`,
      description: data?.description || 'A test task for integration testing',
      priority: data?.priority || 'MEDIUM',
      status: data?.status || 'TODO',
    });

    // Convert DTO response to Prisma Task-like structure
    return {
      id: task.id,
      title: task.title,
      description: task.description || null,
      status: task.status,
      priority: task.priority,
      position: 0.0,
      due_date: null,
      completed_at: null,
      is_archived: false,
      created_at: new Date(),
      updated_at: new Date(),
      project_id: projectId,
      assignee_id: null,
      creator_id: 'system-test-user', // Required field, can't be null
      parent_id: null,
      recurring_pattern_id: null,
    };
  }

  /**
   * Reset authentication state
   */
  clearAuth(): void {
    this.apiClient.clearAuth();
  }

  /**
   * Get current authenticated user
   */
  getCurrentUser() {
    return this.apiClient.auth.getCurrentUser();
  }

  /**
   * Check if currently authenticated
   */
  isAuthenticated(): boolean {
    return this.apiClient.auth.isAuthenticated();
  }

  /**
   * Wait for a condition to be met (useful for async operations)
   */
  async waitFor(
    condition: () => Promise<boolean> | boolean,
    options: {
      timeout?: number;
      interval?: number;
      description?: string;
    } = {},
  ): Promise<void> {
    const {
      timeout = 5000,
      interval = 100,
      description = 'condition',
    } = options;
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      if (await condition()) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, interval));
    }

    throw new Error(`Timeout waiting for ${description} after ${timeout}ms`);
  }

  /**
   * Perform database operations using the test setup
   */
  get db() {
    return this.testSetup;
  }

  /**
   * Get direct access to Prisma for complex queries
   */
  get prisma() {
    return this.testSetup.prisma;
  }

  /**
   * Get HTTP server for supertest compatibility
   *
   * @example
   * ```typescript
   * import request from 'supertest';
   *
   * // Use alongside API client for gradual migration
   * const response = await request(apiTest.httpServer)
   *   .post('/api/auth/register')
   *   .send(userData);
   * ```
   */
  get supertestServer() {
    return this.httpServer;
  }

  /**
   * Create and authenticate user with both API client and supertest patterns
   *
   * This demonstrates how to migrate from supertest to API client testing
   * while maintaining compatibility with existing test patterns.
   */
  async createAndAuthenticateUser(
    userData?: Partial<{
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      username: string;
    }>,
  ): Promise<{
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
      username?: string;
      isVerified: boolean;
      isActive: boolean;
    };
    credentials: {
      email: string;
      password: string;
    };
    tokens: {
      accessToken: string;
      refreshToken: string;
      expiresAt: number;
    };
  }> {
    const credentials = {
      email: userData?.email || `test-${Date.now()}@example.com`,
      password: userData?.password || 'SecureTestPassword123!',
    };

    const authResponse = await this.createAuthenticatedUser(userData);

    return {
      user: {
        id: authResponse.user.id,
        email: authResponse.user.email,
        firstName: authResponse.user.first_name || undefined,
        lastName: authResponse.user.last_name || undefined,
        username: authResponse.user.username || undefined,
        isVerified: authResponse.user.is_verified,
        isActive: authResponse.user.is_active,
      },
      credentials: {
        email: credentials.email,
        password: credentials.password,
      },
      tokens: {
        accessToken: authResponse.accessToken,
        refreshToken: await this.authManager.getValidToken(),
        expiresAt:
          this.authManager['state']?.token?.expiresAt || Date.now() + 900000,
      },
    };
  }

  /**
   * Quick authentication setup for existing test users
   *
   * Useful when you have users created via supertest or database helpers
   * and want to authenticate them with the API client.
   */
  async authenticateExistingUser(credentials: {
    email: string;
    password: string;
  }): Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
  }> {
    await this.apiClient.auth.login(credentials);

    return {
      accessToken: await this.authManager.getValidToken(),
      refreshToken: this.authManager['state'].token!.refreshToken,
      expiresAt: this.authManager['state'].token!.expiresAt,
    };
  }

  /**
   * Test isolation helper - ensures each test starts with clean state
   *
   * Call this in beforeEach to ensure proper test isolation
   * when using the API client across multiple tests.
   */
  async resetTestState(): Promise<void> {
    // Reset database state
    await this.testSetup.resetDatabase();

    // Clear API client authentication
    this.apiClient.clearAuth();
  }

  /**
   * Clean up test resources (convenience method)
   * Delegates to testSetup.cleanup()
   */
  async cleanup(): Promise<void> {
    await this.testSetup.cleanup();
  }

  /**
   * Advanced testing: Run test with multiple authenticated users
   *
   * Creates multiple users and provides their API clients for testing
   * collaboration features, permissions, etc.
   */
  async withMultipleUsers<T>(
    userCount: number,
    testFn: (
      users: Array<{
        apiClient: ApiClient;
        user: {
          id: string;
          email: string;
          firstName?: string;
          lastName?: string;
        };
        credentials: {
          email: string;
          password: string;
        };
      }>,
    ) => Promise<T>,
  ): Promise<T> {
    const users = await this.createMultipleUsers(userCount);
    try {
      return await testFn(users);
    } finally {
      // Clean up all user sessions
      for (const user of users) {
        await user.apiClient.auth.logout().catch(() => {
          // Ignore logout errors during cleanup
        });
      }
    }
  }

  /**
   * Performance testing helper - measure API response times
   *
   * Useful for identifying performance regressions during development.
   */
  async measureApiCall<T>(
    description: string,
    apiCall: () => Promise<T>,
  ): Promise<{
    result: T;
    durationMs: number;
  }> {
    const startTime = performance.now();
    const result = await apiCall();
    const endTime = performance.now();
    const durationMs = endTime - startTime;

    // Log performance metrics (only in debug mode)
    if (process.env.NODE_ENV === 'test' && process.env.DEBUG_PERFORMANCE) {
      console.log(`API Call [${description}]: ${durationMs.toFixed(2)}ms`);
    }

    return { result, durationMs };
  }

  /**
   * Error testing helper - verify specific error scenarios
   *
   * Provides consistent error testing patterns for API integration tests.
   */
  async expectApiError<T>(
    apiCall: () => Promise<T>,
    expectedStatus: number,
    expectedMessage?: string,
  ): Promise<void> {
    try {
      await apiCall();
      throw new Error('Expected API call to throw an error');
    } catch (error: any) {
      expect(error.statusCode || error.status).toBe(expectedStatus);
      if (expectedMessage) {
        expect(error.message).toContain(expectedMessage);
      }
    }
  }
}

/**
 * Create enhanced API test context with full integration test setup
 */
export async function createApiTestContext(
  config: ApiTestConfig = {},
): Promise<ApiTestContext> {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };

  // Create the standard integration test setup
  const testSetup = await createIntegrationTestSetup();

  // Create API client configured for testing
  const apiClient = new ApiClient({
    baseUrl: finalConfig.baseUrl,
    timeout: finalConfig.timeout,
    debug: finalConfig.debug,
  });

  // Get the auth manager from the API client
  const authManager = apiClient.getAuthManager();

  return new ApiTestContext(
    testSetup.app,
    testSetup,
    apiClient,
    authManager,
    finalConfig.baseUrl,
    testSetup.app.getHttpServer(),
  );
}

/**
 * Utility function to create multiple API test contexts for testing
 * multi-user scenarios (e.g., collaboration features)
 */
export async function createMultiUserApiTestContext(
  userCount: number,
  config: ApiTestConfig = {},
): Promise<{
  main: ApiTestContext;
  users: Array<{
    context: ApiTestContext;
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
    };
    credentials: {
      email: string;
      password: string;
    };
  }>;
}> {
  const mainContext = await createApiTestContext(config);
  const users = [];

  for (let i = 0; i < userCount; i++) {
    const userContext = await createApiTestContext(config);
    const userData = await userContext.createAuthenticatedUser({
      email: `user-${i}-${Date.now()}@example.com`,
      firstName: `User${i}`,
      lastName: 'Test',
    });

    users.push({
      context: userContext,
      user: userData.user,
      credentials: userData.credentials,
    });
  }

  return {
    main: mainContext,
    users,
  };
}

/**
 * Migration Guide: From Supertest to API Client Testing
 *
 * This guide demonstrates how to gradually migrate existing integration tests
 * from supertest to the new type-safe API client utilities.
 *
 * @example
 * ```typescript
 * // BEFORE: Traditional supertest pattern
 * describe('Auth Integration (Traditional)', () => {
 *   let testSetup: IntegrationTestSetup;
 *
 *   beforeAll(async () => {
 *     testSetup = await createIntegrationTestSetup();
 *   });
 *
 *   it('should register user', async () => {
 *     const response = await request(testSetup.app.getHttpServer())
 *       .post('/api/auth/register')
 *       .send({ email: 'test@example.com', password: 'password123' })
 *       .expect(201);
 *
 *     expect(response.body.accessToken).toBeDefined();
 *   });
 * });
 *
 * // AFTER: Enhanced API client pattern
 * describe('Auth Integration (Enhanced)', () => {
 *   let apiTest: ApiTestContext;
 *
 *   beforeAll(async () => {
 *     apiTest = await createApiTestContext();
 *   });
 *
 *   beforeEach(async () => {
 *     await apiTest.resetTestState();
 *   });
 *
 *   it('should register user with type safety', async () => {
 *     const user = await apiTest.createAuthenticatedUser({
 *       email: 'test@example.com',
 *       password: 'password123'
 *     });
 *
 *     expect(user.user.email).toBe('test@example.com');
 *     expect(apiTest.isAuthenticated()).toBe(true);
 *   });
 *
 *   it('should test collaboration features', async () => {
 *     await apiTest.withMultipleUsers(3, async (users) => {
 *       const project = await users[0].apiClient.projects.create({
 *         name: 'Collaboration Test'
 *       });
 *
 *       await users[0].apiClient.projects.addMember(project.id, {
 *         userId: users[1].user.id,
 *         role: 'MEMBER'
 *       });
 *
 *       const members = await users[1].apiClient.projects.getMembers(project.id);
 *       expect(members).toHaveLength(2);
 *     });
 *   });
 * });
 *
 * // HYBRID: Using both approaches during migration
 * describe('Auth Integration (Hybrid)', () => {
 *   let apiTest: ApiTestContext;
 *
 *   beforeAll(async () => {
 *     apiTest = await createApiTestContext();
 *   });
 *
 *   it('can mix supertest and API client', async () => {
 *     // Use supertest for initial setup (existing pattern)
 *     const response = await request(apiTest.supertestServer)
 *       .post('/api/auth/register')
 *       .send({ email: 'hybrid@example.com', password: 'password123' })
 *       .expect(201);
 *
 *     // Switch to API client for follow-up actions (new pattern)
 *     await apiTest.authenticateExistingUser({
 *       email: 'hybrid@example.com',
 *       password: 'password123'
 *     });
 *
 *     const project = await apiTest.createTestProject({
 *       name: 'Hybrid Test Project'
 *     });
 *
 *     expect(project.name).toBe('Hybrid Test Project');
 *   });
 * });
 * ```
 */

/**
 * Common test patterns for API integration testing
 */
export const ApiTestPatterns = {
  /**
   * Test pattern for authentication flows
   */
  async testAuthFlow(
    context: ApiTestContext,
    credentials: {
      email: string;
      password: string;
      firstName?: string;
      lastName?: string;
    },
  ) {
    // Test registration
    const registerResponse = await context.apiClient.auth.register({
      email: credentials.email,
      password: credentials.password,
      firstName: credentials.firstName || 'Test',
      lastName: credentials.lastName || 'User',
    });

    expect(registerResponse.user.email).toBe(credentials.email);
    expect(registerResponse.accessToken).toBeDefined();
    expect(context.isAuthenticated()).toBe(true);

    // Test logout
    await context.apiClient.auth.logout();
    expect(context.isAuthenticated()).toBe(false);

    // Test login
    await context.apiClient.auth.login({
      email: credentials.email,
      password: credentials.password,
    });
    expect(context.isAuthenticated()).toBe(true);

    return registerResponse.user;
  },

  /**
   * Test pattern for project CRUD operations
   */
  async testProjectCrud(context: ApiTestContext) {
    // Create project
    const project = await context.createTestProject({
      name: 'CRUD Test Project',
      description: 'Testing CRUD operations',
    });

    expect(project.name).toBe('CRUD Test Project');

    // Read project
    const fetchedProject = await context.apiClient.projects.get(project.id);
    expect(fetchedProject.id).toBe(project.id);

    // Update project
    const updatedProject = await context.apiClient.projects.update(project.id, {
      name: 'Updated Project Name',
    });
    expect(updatedProject.name).toBe('Updated Project Name');

    // Delete project
    await context.apiClient.projects.delete(project.id);

    // Verify deletion
    await expect(context.apiClient.projects.get(project.id)).rejects.toThrow();

    return project;
  },

  /**
   * Test pattern for task management workflows
   */
  async testTaskWorkflow(context: ApiTestContext, projectId: string) {
    // Create task
    const task = await context.createTestTask(projectId, {
      title: 'Workflow Test Task',
      status: 'TODO',
      priority: 'HIGH',
    });

    expect(task.status).toBe('TODO');

    // Update task status
    const updatedTask = await context.apiClient.tasks.update(task.id, {
      status: 'IN_PROGRESS',
    });
    expect(updatedTask.status).toBe('IN_PROGRESS');

    // Complete task
    const completedTask = await context.apiClient.tasks.update(task.id, {
      status: 'COMPLETED',
    });
    expect(completedTask.status).toBe('COMPLETED');

    return task;
  },
};
