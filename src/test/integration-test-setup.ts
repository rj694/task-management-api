import { INestApplication, Type } from '@nestjs/common';
import { PrismaService } from '../database';
import { getTestApp, getTestPrisma, TestAppFactory } from './test-app.factory';
import {
  OptimisedDatabaseHelper,
  createOptimisedDatabaseHelper,
} from './optimised-database-helper';

/**
 * Integration test setup utilities
 *
 * Provides a standardised, high-performance setup for integration tests
 * following industry best practices for test performance and isolation.
 *
 * Usage:
 * ```typescript
 * describe('My Integration Tests', () => {
 *   let testSetup: IntegrationTestSetup;
 *
 *   beforeAll(async () => {
 *     testSetup = await createIntegrationTestSetup();
 *   });
 *
 *   afterAll(async () => {
 *     await testSetup.cleanup();
 *   });
 *
 *   beforeEach(async () => {
 *     await testSetup.resetDatabase();
 *   });
 * });
 * ```
 */
export class IntegrationTestSetup {
  public readonly app: INestApplication;
  public readonly prisma: PrismaService;
  public readonly dbHelper: OptimisedDatabaseHelper;

  constructor(
    app: INestApplication,
    prisma: PrismaService,
    dbHelper: OptimisedDatabaseHelper,
  ) {
    this.app = app;
    this.prisma = prisma;
    this.dbHelper = dbHelper;
  }

  /**
   * Reset database to clean state (fast cleanup)
   */
  async resetDatabase(): Promise<void> {
    await this.dbHelper.cleanupDatabase();
  }

  /**
   * Get service from the test application
   */
  getService<T>(serviceClass: Type<T>): T {
    return this.app.get<T>(serviceClass);
  }

  /**
   * Create test user with sensible defaults
   */
  async createTestUser(
    userData?: Partial<{
      email: string;
      password: string;
      username: string;
      firstName: string;
      lastName: string;
    }>,
  ): Promise<{
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  }> {
    return this.dbHelper.createTestUser(userData);
  }

  /**
   * Create test project with sensible defaults
   */
  async createTestProject(
    ownerId: string,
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
    return this.dbHelper.createTestProject(ownerId, projectData);
  }

  /**
   * Create multiple test users efficiently
   */
  async createTestUsers(count: number) {
    return this.dbHelper.createTestUsers(count);
  }

  /**
   * Run test in database transaction (automatic rollback)
   */
  async runInTransaction<T>(
    testFn: (tx: PrismaService) => Promise<T>,
  ): Promise<T> {
    return this.dbHelper.runInTransaction(testFn);
  }

  /**
   * Verify database connection is healthy
   */
  async verifyConnection(): Promise<boolean> {
    return this.dbHelper.verifyDatabaseConnection();
  }

  /**
   * Get table counts for debugging
   */
  async getTableCounts(): Promise<Record<string, number>> {
    return this.dbHelper.getTableCounts();
  }

  /**
   * Cleanup resources (called after all tests in suite)
   */
  async cleanup(): Promise<void> {
    // Clean up database
    await this.dbHelper.cleanupDatabase();
    // Note: App cleanup is handled by the singleton factory
  }
}

/**
 * Create optimised integration test setup
 *
 * This uses the shared application instance and optimised database helper
 * for maximum performance.
 */
export async function createIntegrationTestSetup(): Promise<IntegrationTestSetup> {
  const app = await getTestApp();
  const prisma = await getTestPrisma();
  const dbHelper = createOptimisedDatabaseHelper(prisma);

  // Verify database connection
  const isHealthy = await dbHelper.verifyDatabaseConnection();
  if (!isHealthy) {
    throw new Error(
      'Database connection failed - check DATABASE_URL_TEST configuration',
    );
  }

  // Initial database cleanup to ensure clean state
  await dbHelper.cleanupDatabase();

  return new IntegrationTestSetup(app, prisma, dbHelper);
}

/**
 * Global cleanup for all integration tests
 *
 * Call this in a global afterAll hook or test teardown
 */
export async function globalTestCleanup(): Promise<void> {
  const factory = TestAppFactory.getInstance();
  await factory.cleanup();
}

/**
 * Setup helper for jest configuration
 *
 * Add this to jest setupFilesAfterEnv for automatic cleanup
 */
export function setupGlobalTestHooks(): void {
  // Global cleanup after all tests
  afterAll(async () => {
    await globalTestCleanup();
  }, 30000);
}

// Export commonly used types for convenience
export type { OptimisedDatabaseHelper } from './optimised-database-helper';
