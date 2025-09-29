import { INestApplication, Type, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Priority, TaskStatus } from '@prisma/client';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/database';
import { AuthService } from '../../../src/modules/auth/services/auth.service';
import { ProjectsService } from '../../../src/modules/projects/services/projects.service';
import { TasksService } from '../../../src/modules/tasks/services/tasks.service';
import {
  createOptimisedDatabaseHelper,
  OptimisedDatabaseHelper,
} from '../../../src/test/optimised-database-helper';
import type { RegisterDto } from '../../../src/modules/auth/dto';

/**
 * Enhanced test setup for end-to-end tests
 *
 * Extends the integration test setup with additional utilities
 * specifically designed for testing complete user workflows
 * across multiple modules.
 */
export interface E2ETestUser {
  id: string;
  email: string;
  username: string;
  accessToken: string;
  userData: RegisterDto;
}

/**
 * Configuration for E2E test setup
 */
export interface E2ETestConfig {
  /** Whether to enable WebSocket testing capabilities */
  enableWebSocket?: boolean;
  /** Custom app port (defaults to random available port) */
  port?: number;
  /** Additional modules to import for testing */
  extraImports?: unknown[];
}

/**
 * Comprehensive E2E test setup class
 *
 * Provides all the utilities needed for end-to-end testing including:
 * - Application setup with proper validation
 * - Database management with optimised cleanup
 * - User management with authentication
 * - WebSocket client management
 * - Service access and injection
 */
export class E2ETestSetup {
  public readonly app: INestApplication;
  public readonly prisma: PrismaService;
  public readonly dbHelper: OptimisedDatabaseHelper;
  public readonly authService: AuthService;
  public readonly projectsService: ProjectsService;
  public readonly tasksService: TasksService;

  private readonly testUsers: Map<string, E2ETestUser> = new Map();
  private serverPort = 0;

  constructor(
    app: INestApplication,
    prisma: PrismaService,
    dbHelper: OptimisedDatabaseHelper,
    authService: AuthService,
    projectsService: ProjectsService,
    tasksService: TasksService,
  ) {
    this.app = app;
    this.prisma = prisma;
    this.dbHelper = dbHelper;
    this.authService = authService;
    this.projectsService = projectsService;
    this.tasksService = tasksService;
  }

  /**
   * Get the server port for external connections
   */
  getServerPort(): number {
    return this.serverPort;
  }

  /**
   * Get the base URL for the server
   */
  getBaseUrl(): string {
    return `http://localhost:${this.serverPort}`;
  }

  /**
   * Reset database to clean state for test isolation
   */
  async resetDatabase(): Promise<void> {
    await this.dbHelper.cleanupDatabase();
    this.testUsers.clear();
  }

  /**
   * Get service instance from the test application
   */
  getService<T>(serviceClass: Type<T>): T {
    return this.app.get<T>(serviceClass);
  }

  /**
   * Create a fully authenticated test user with access token
   *
   * This creates a user through the auth service and returns
   * both the user data and authentication token for use in tests.
   */
  async createAuthenticatedUser(
    userData?: Partial<RegisterDto>,
    userKey = 'default',
  ): Promise<E2ETestUser> {
    // Generate unique user data to avoid conflicts
    const timestamp = Date.now().toString().slice(-8);
    const randomSuffix = Math.random().toString(36).substr(2, 6);
    const uniqueId = `${timestamp}_${randomSuffix}`;

    const defaultUserData: RegisterDto = {
      email: `test_${uniqueId}@example.com`,
      password: 'SecurePass123!',
      username: `user_${uniqueId}`,
      firstName: 'Test',
      lastName: 'User',
      ...userData,
    };

    // Register the user through the auth service
    const authResponse = await this.authService.register(defaultUserData);

    // Verify the user's email automatically for E2E tests
    await this.prisma.user.update({
      where: { id: authResponse.user.id },
      data: { is_verified: true },
    });

    const testUser: E2ETestUser = {
      id: authResponse.user.id,
      email: authResponse.user.email,
      username:
        authResponse.user.username ?? defaultUserData.username ?? 'testuser',
      accessToken: authResponse.accessToken,
      userData: defaultUserData,
    };

    this.testUsers.set(userKey, testUser);
    return testUser;
  }

  /**
   * Get a previously created test user by key
   */
  getTestUser(userKey = 'default'): E2ETestUser {
    const user = this.testUsers.get(userKey);
    if (!user) {
      throw new Error(
        `Test user '${userKey}' not found. Create it first with createAuthenticatedUser()`,
      );
    }
    return user;
  }

  /**
   * Create multiple authenticated test users
   */
  async createMultipleUsers(count: number): Promise<E2ETestUser[]> {
    const users: E2ETestUser[] = [];

    for (let i = 0; i < count; i++) {
      const user = await this.createAuthenticatedUser(undefined, `user_${i}`);
      users.push(user);
    }

    return users;
  }

  /**
   * Create a test project for a user
   */
  async createTestProject(
    ownerUser: E2ETestUser,
    projectData?: Partial<{
      name: string;
      description: string;
      color: string;
    }>,
  ): Promise<{
    id: string;
    name: string;
    description: string | null;
    color: string | null;
    owner_id: string;
  }> {
    const defaultProjectData = {
      name: `Test Project ${Date.now()}`,
      description: 'A test project for E2E testing',
      color: '#3b82f6',
      ...projectData,
    };

    return this.dbHelper.createTestProject(ownerUser.id, defaultProjectData);
  }

  /**
   * Create a test task in a project
   */
  async createTestTask(
    projectId: string,
    creatorUser: E2ETestUser,
    taskData?: Partial<{
      title: string;
      description: string;
      assignee_id: string;
      priority: Priority;
      status: TaskStatus;
      due_date: string;
      position: number;
    }>,
  ): Promise<any> {
    const defaultTaskData = {
      title: `Test Task ${Date.now()}`,
      description: 'A test task for E2E testing',
      ...taskData,
    };

    return await this.dbHelper.createTestTask(
      projectId,
      creatorUser.id,
      defaultTaskData,
    );
  }

  /**
   * Add a user as a member to a project
   */
  async addProjectMember(
    projectId: string,
    userId: string,
    role: 'VIEWER' | 'MEMBER' | 'ADMIN' = 'MEMBER',
  ): Promise<void> {
    await this.prisma.projectMember.create({
      data: {
        project_id: projectId,
        user_id: userId,
        role,
      },
    });
  }

  /**
   * Get authentication headers for API requests
   */
  getAuthHeaders(user: E2ETestUser): Record<string, string> {
    return {
      Authorization: `Bearer ${user.accessToken}`,
      'Content-Type': 'application/json',
    };
  }

  /**
   * Cleanup method to be called in afterAll hooks
   */
  async cleanup(): Promise<void> {
    try {
      await this.dbHelper.cleanupDatabase();
      await this.app.close();
    } catch (error) {
      console.error('Error during E2E test cleanup:', error);
    }
  }

  /**
   * Set the server port (used internally after app starts)
   */
  setServerPort(port: number): void {
    this.serverPort = port;
  }
}

/**
 * Factory function to create E2E test setup
 *
 * This function handles the complex setup required for E2E testing
 * including app creation, validation pipes, and service injection.
 */
export async function createE2ETestSetup(
  config: E2ETestConfig = {},
): Promise<E2ETestSetup> {
  const { enableWebSocket = false, extraImports = [] } = config;

  // Create the testing module
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule, ...(extraImports as any[])],
  }).compile();

  // Create and configure the NestJS application
  const app = moduleFixture.createNestApplication();

  // Configure global validation pipe to match production setup
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: {
        target: false,
        value: false,
      },
      stopAtFirstError: false,
    }),
  );

  // Get required services
  const prisma = app.get<PrismaService>(PrismaService);
  const authService = app.get<AuthService>(AuthService);
  const projectsService = app.get<ProjectsService>(ProjectsService);
  const tasksService = app.get<TasksService>(TasksService);

  // Create database helper for optimised testing
  const dbHelper = createOptimisedDatabaseHelper(prisma);

  // Start the application on a random port
  let port = config.port || 0;
  await app.listen(port);

  // Get the actual port if we used 0 (random port)
  if (port === 0) {
    const server = app.getHttpServer();
    port = server.address()?.port || 3000;
  }

  // Create the E2E test setup instance
  const setup = new E2ETestSetup(
    app,
    prisma,
    dbHelper,
    authService,
    projectsService,
    tasksService,
  );

  setup.setServerPort(port);

  return setup;
}
