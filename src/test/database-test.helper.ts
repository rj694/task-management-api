import { PrismaService } from '../database';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

// Global counter for ensuring uniqueness within the same process
let globalTestCounter = 0;

/**
 * Database test helper for managing test data isolation
 *
 * Provides utilities for cleaning up test data and ensuring
 * proper test isolation following industry best practices.
 */
export class DatabaseTestHelper {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generate a truly unique identifier for test data
   *
   * This method combines multiple sources of entropy to ensure uniqueness
   * even in concurrent test execution scenarios while keeping length reasonable.
   *
   * @returns A unique string identifier (shorter format)
   */
  private generateUniqueId(): string {
    // Increment global counter for process-level uniqueness
    globalTestCounter += 1;

    // Use last 4 digits of timestamp for brevity
    const timestamp = Date.now().toString().slice(-4);

    // Short process identifier
    const { pid } = process;
    const shortPid = (pid % 100).toString(); // Keep last 2 digits

    // Shorter random suffix
    const randomBytes = crypto.randomBytes(2).toString('hex'); // 4 chars

    // Combine sources: ~12 chars total (keeping it short for username constraints)
    return `${timestamp}_${shortPid}_${globalTestCounter}_${randomBytes}`;
  }

  /**
   * Clean up all test data efficiently using optimised database operations
   *
   * Uses a single transaction with batch operations for better performance
   * while maintaining referential integrity.
   */
  async cleanupTestData(): Promise<void> {
    if (!this.prisma) {
      return; // Skip if prisma is not available
    }

    try {
      // Use a single transaction for all cleanup operations for better performance
      await this.prisma.$transaction([
        // Clean up dependent tables first (those with foreign keys)
        this.prisma.refreshToken.deleteMany({}),
        this.prisma.oAuthAccount.deleteMany({}),
        this.prisma.activity.deleteMany({}),
        this.prisma.taskTag.deleteMany({}),
        this.prisma.taskComment.deleteMany({}),

        // Clean up tasks and related data
        this.prisma.task.deleteMany({}),
        this.prisma.recurringTaskPattern.deleteMany({}),
        this.prisma.taskTemplate.deleteMany({}),

        // Clean up other entities
        this.prisma.tag.deleteMany({}),
        this.prisma.projectMember.deleteMany({}),
        this.prisma.project.deleteMany({}),

        // Clean up users last (they are referenced by most other tables)
        this.prisma.user.deleteMany({}),
      ]);

      // Remove artificial delay - modern databases handle transaction commits efficiently
    } catch (error) {
      // Log the error but don't throw to avoid breaking tests
      console.warn('Warning: Failed to cleanup test data:', error);

      // If cleanup fails, try to wait a bit and retry once with more aggressive approach
      try {
        await new Promise(resolve => setTimeout(resolve, 100));

        // Use transaction for more reliable cleanup
        await this.prisma.$transaction(async tx => {
          await tx.refreshToken.deleteMany({});
          await tx.oAuthAccount.deleteMany({});
          await tx.activity.deleteMany({});
          await tx.taskTag.deleteMany({});
          await tx.taskComment.deleteMany({});
          await tx.task.deleteMany({});
          await tx.recurringTaskPattern.deleteMany({});
          await tx.taskTemplate.deleteMany({});
          await tx.tag.deleteMany({});
          await tx.projectMember.deleteMany({});
          await tx.project.deleteMany({});
          await tx.user.deleteMany({});
        });
      } catch (retryError) {
        console.error('Failed to cleanup test data after retry:', retryError);

        // Last resort: try to truncate tables directly (PostgreSQL-specific)
        try {
          await this.prisma
            .$executeRaw`TRUNCATE TABLE "refresh_tokens", "oauth_accounts", "activities", "task_tags", "task_comments", "tasks", "recurring_task_patterns", "task_templates", "tags", "project_members", "projects", "users" RESTART IDENTITY CASCADE`;
        } catch (truncateError) {
          console.error(
            'Failed to truncate tables as last resort:',
            truncateError,
          );
        }
      }
    }
  }

  /**
   * Reset database sequences (useful for PostgreSQL)
   *
   * NOTE: This method is currently disabled because all tables use UUID primary keys,
   * not auto-increment sequences. UUID-based tables don't need sequence resets.
   */
  resetSequences(): void {
    // All tables use UUID primary keys, so sequence reset is not needed
    // This method is kept for potential future use with integer sequences
    return;
  }

  /**
   * Create a test user with unique credentials to avoid database conflicts
   *
   * @param userData - Optional user data override
   * @returns Created user data
   */
  async createTestUser(
    userData?: Partial<{
      email: string;
      password: string;
      username: string;
      firstName: string;
      lastName: string;
    }>,
  ) {
    // Generate collision-resistant unique identifier
    const uniqueId = this.generateUniqueId();

    const defaultData = {
      email: userData?.email || `test_${uniqueId}@example.com`,
      password: 'TestPassword123!',
      username: userData?.username || `testuser_${uniqueId}`,
      firstName: 'Test',
      lastName: 'User',
      ...userData,
    };

    // Use Argon2 to hash the password properly
    const hashedPassword = await argon2.hash(defaultData.password);

    return this.prisma.user.create({
      data: {
        email: defaultData.email,
        password: hashedPassword,
        username: defaultData.username,
        first_name: defaultData.firstName,
        last_name: defaultData.lastName,
        is_verified: true, // Test users should be verified for search tests
        is_active: true,
      },
    });
  }

  /**
   * Create a test project with known data
   *
   * @param ownerId - User ID who owns the project
   * @param projectData - Optional project data override
   * @returns Created project data
   */
  async createTestProject(
    ownerId: string,
    projectData?: Partial<{
      name: string;
      description: string;
      color: string;
    }>,
  ) {
    // Generate unique project name to avoid conflicts
    const uniqueId = this.generateUniqueId();

    const defaultData = {
      name: projectData?.name || `Test Project ${uniqueId}`,
      description: 'A test project for integration testing',
      color: '#3b82f6',
      ...projectData,
    };

    return this.prisma.project.create({
      data: {
        ...defaultData,
        owner_id: ownerId,
      },
    });
  }

  /**
   * Check if the database connection is healthy
   *
   * @returns True if database is accessible, false otherwise
   */
  async isDatabaseHealthy(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get count of records in a table (useful for assertions)
   *
   * @param tableName - Name of the table to count
   * @returns Number of records in the table
   */
  async getTableCount(tableName: string): Promise<number> {
    try {
      const result = await this.prisma.$queryRawUnsafe(
        `SELECT COUNT(*) as count FROM ${tableName}`,
      );

      // Type guard to ensure result is an array with the expected structure
      if (
        Array.isArray(result) &&
        result.length > 0 &&
        typeof result[0] === 'object' &&
        result[0] !== null &&
        'count' in result[0]
      ) {
        const firstResult = result[0] as { count: bigint | number };
        return Number(firstResult.count);
      }

      return 0;
    } catch {
      return 0;
    }
  }
}

/**
 * Create a new database test helper instance
 *
 * @param prisma - Prisma service instance
 * @returns DatabaseTestHelper instance
 */
export function createDatabaseTestHelper(
  prisma: PrismaService,
): DatabaseTestHelper {
  return new DatabaseTestHelper(prisma);
}
