import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

// Global counter for ensuring uniqueness within the same process
let globalTestCounter = 0;

@Injectable()
export class PrismaTestService extends PrismaClient {
  private readonly logger = new Logger(PrismaTestService.name);

  constructor() {
    super({
      datasources: {
        db: {
          url: process.env.DATABASE_URL_TEST || process.env.DATABASE_URL,
        },
      },
      log: [
        {
          emit: 'event',
          level: 'error',
        },
      ],
      errorFormat: 'colorless',
    });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
    (this.$on as any)('error', (e: any) => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      this.logger.error(`Test database error: ${e.message}`);
    });
  }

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

    // Use last 8 digits of timestamp for brevity
    const timestamp = Date.now().toString().slice(-8);

    // Short process identifier
    const { pid } = process;
    const shortPid = (pid % 10000).toString(); // Keep last 4 digits

    // Shorter random suffix
    const randomBytes = crypto.randomBytes(3).toString('hex'); // 6 chars

    // Combine sources: ~20 chars total
    return `${timestamp}_${shortPid}_${globalTestCounter}_${randomBytes}`;
  }

  async cleanDatabase(): Promise<void> {
    try {
      // Delete data in the correct order to respect foreign key constraints
      // Using sequential await to ensure proper ordering and completion

      // Clean up dependent tables first (those with foreign keys)
      await this.refreshToken.deleteMany({});
      await this.oAuthAccount.deleteMany({});
      await this.activity.deleteMany({});
      await this.taskTag.deleteMany({});
      await this.taskComment.deleteMany({});

      // Clean up tasks and related data
      await this.task.deleteMany({});
      await this.recurringTaskPattern.deleteMany({});
      await this.taskTemplate.deleteMany({});

      // Clean up other entities
      await this.tag.deleteMany({});
      await this.projectMember.deleteMany({});
      await this.project.deleteMany({});

      // Clean up users last (they are referenced by most other tables)
      await this.user.deleteMany({});

      // Add a small delay to ensure all deletions are committed
      await new Promise(resolve => setTimeout(resolve, 10));

      this.logger.log('Test database cleaned successfully');
    } catch (error) {
      this.logger.error('Failed to clean test database', error);

      // If cleanup fails, try to wait a bit and retry once
      try {
        await new Promise(resolve => setTimeout(resolve, 50));

        await this.refreshToken.deleteMany({});
        await this.oAuthAccount.deleteMany({});
        await this.activity.deleteMany({});
        await this.taskTag.deleteMany({});
        await this.taskComment.deleteMany({});
        await this.task.deleteMany({});
        await this.recurringTaskPattern.deleteMany({});
        await this.taskTemplate.deleteMany({});
        await this.tag.deleteMany({});
        await this.projectMember.deleteMany({});
        await this.project.deleteMany({});
        await this.user.deleteMany({});

        this.logger.log('Test database cleaned successfully on retry');
      } catch (retryError) {
        this.logger.error(
          'Failed to clean test database after retry',
          retryError,
        );
        throw retryError;
      }
    }
  }

  async seedTestData(): Promise<void> {
    try {
      // Generate collision-resistant unique identifier
      const uniqueId = this.generateUniqueId();

      // Hash passwords properly using Argon2
      const hashedPassword1 = await argon2.hash('TestPassword123!');
      const hashedPassword2 = await argon2.hash('TestPassword456!');

      // Create test users with unique identifiers and properly hashed passwords
      const testUser1 = await this.user.create({
        data: {
          email: `seed_user1_${uniqueId}@example.com`,
          username: `seeduser1_${uniqueId}`,
          first_name: 'Seed',
          last_name: 'User One',
          password: hashedPassword1,
          is_verified: true,
        },
      });

      const testUser2 = await this.user.create({
        data: {
          email: `seed_user2_${uniqueId}@example.com`,
          username: `seeduser2_${uniqueId}`,
          first_name: 'Seed',
          last_name: 'User Two',
          password: hashedPassword2,
          is_verified: true,
        },
      });

      // Create test project with unique name
      const testProject = await this.project.create({
        data: {
          name: `Seed Project ${uniqueId}`,
          description: 'A seeded project for testing',
          color: '#3b82f6',
          owner_id: testUser1.id,
        },
      });

      // Add project member
      await this.projectMember.create({
        data: {
          user_id: testUser2.id,
          project_id: testProject.id,
          role: 'MEMBER',
        },
      });

      // Create test tasks with unique titles
      await this.task.createMany({
        data: [
          {
            title: `Seed Task 1 ${uniqueId}`,
            description: 'First seeded test task',
            status: 'TODO',
            priority: 'MEDIUM',
            position: 1,
            project_id: testProject.id,
            creator_id: testUser1.id,
            assignee_id: testUser1.id,
          },
          {
            title: `Seed Task 2 ${uniqueId}`,
            description: 'Second seeded test task',
            status: 'IN_PROGRESS',
            priority: 'HIGH',
            position: 2,
            project_id: testProject.id,
            creator_id: testUser1.id,
            assignee_id: testUser2.id,
          },
        ],
      });

      this.logger.log('Test data seeded successfully');
    } catch (error) {
      this.logger.error('Failed to seed test data', error);
      throw error;
    }
  }

  async resetTestDatabase(): Promise<void> {
    await this.cleanDatabase();
    await this.seedTestData();
  }
}
