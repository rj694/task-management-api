import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database';
import { User, Project } from '@prisma/client';
import * as argon2 from 'argon2';

/**
 * Interface for seeding status information
 */
export interface SeedingStatus {
  isNeeded: boolean;
  userCount: number;
  projectCount: number;
  taskCount: number;
  lastSeedTime?: Date;
  environment: string;
}

/**
 * Interface for seeding result information
 */
export interface SeedingResult {
  success: boolean;
  usersCreated: number;
  projectsCreated: number;
  tasksCreated: number;
  duration: number;
  error?: string;
}

/**
 * Database Seed Service
 *
 * Provides automatic database seeding for development and testing environments.
 * Integrates the existing comprehensive seeding logic into the NestJS bootstrap process.
 *
 * Features:
 * - Environment-aware seeding (development/testing only)
 * - Intelligent seeding detection (only seeds if database is empty)
 * - Comprehensive error handling and logging
 * - Status monitoring and health reporting
 * - Seamless integration with existing seed data structure
 *
 * Safety:
 * - Automatically disabled in production environment
 * - Only seeds when user count is zero (empty database)
 * - Includes safeguards against accidental data overwriting
 */
@Injectable()
export class DatabaseSeedService {
  private readonly logger = new Logger(DatabaseSeedService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Check if database seeding is needed
   *
   * @returns Promise<SeedingStatus> Current seeding status information
   */
  async checkSeedingStatus(): Promise<SeedingStatus> {
    const timeoutMs = 10000; // 10 second timeout

    try {
      this.logger.debug('Starting database status check...');

      // Create timeout promise
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(
            new Error(`Database status check timed out after ${timeoutMs}ms`),
          );
        }, timeoutMs);
      });

      // Create the actual database query promise
      const queryPromise = Promise.all([
        this.prisma.user.count(),
        this.prisma.project.count(),
        this.prisma.task.count(),
      ]);

      this.logger.debug('Executing database count queries...');
      const [userCount, projectCount, taskCount] = await Promise.race([
        queryPromise,
        timeoutPromise,
      ]);

      this.logger.debug('Database status check completed', {
        userCount,
        projectCount,
        taskCount,
      });

      return {
        isNeeded: userCount === 0,
        userCount,
        projectCount,
        taskCount,
        environment: process.env.NODE_ENV || 'development',
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error('Failed to check seeding status', {
        error: errorMessage,
        timeout: timeoutMs,
      });
      throw new Error(`Unable to determine seeding status: ${errorMessage}`);
    }
  }

  /**
   * Perform automatic database seeding if needed
   *
   * Only runs in development/testing environments and only if database is empty.
   * Provides comprehensive logging and error handling.
   *
   * @returns Promise<SeedingResult> Results of the seeding operation
   */
  async seedIfNeeded(): Promise<SeedingResult> {
    const startTime = Date.now();

    try {
      // Safety check: only run in development/testing
      if (this.isProductionEnvironment()) {
        this.logger.debug('Skipping auto-seeding in production environment');
        return {
          success: true,
          usersCreated: 0,
          projectsCreated: 0,
          tasksCreated: 0,
          duration: 0,
        };
      }

      const status = await this.checkSeedingStatus();

      if (!status.isNeeded) {
        this.logger.debug(
          `Database already seeded (${status.userCount} users, ${status.projectCount} projects, ${status.taskCount} tasks)`,
        );
        return {
          success: true,
          usersCreated: 0,
          projectsCreated: 0,
          tasksCreated: 0,
          duration: Date.now() - startTime,
        };
      }

      this.logger.log('🌱 Database is empty, starting automatic seeding...');

      // Perform seeding using existing logic
      const result = await this.performSeed();

      const duration = Date.now() - startTime;
      this.logger.log(`✨ Database seeded successfully in ${duration}ms`);

      return {
        ...result,
        duration,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown seeding error';

      this.logger.error(`❌ Automatic seeding failed: ${errorMessage}`, error);

      return {
        success: false,
        usersCreated: 0,
        projectsCreated: 0,
        tasksCreated: 0,
        duration,
        error: errorMessage,
      };
    }
  }

  /**
   * Force database seeding (clears existing data)
   *
   * WARNING: This will delete all existing data.
   * Only use in development/testing environments.
   *
   * @returns Promise<SeedingResult> Results of the seeding operation
   */
  async forceSeed(): Promise<SeedingResult> {
    if (this.isProductionEnvironment()) {
      throw new Error('Force seeding is not allowed in production environment');
    }

    this.logger.warn('🧹 Force seeding: clearing existing data...');

    const startTime = Date.now();

    try {
      await this.cleanDatabase();
      const result = await this.performSeed();

      const duration = Date.now() - startTime;
      this.logger.log(
        `✨ Force seeding completed successfully in ${duration}ms`,
      );

      return {
        ...result,
        duration,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown seeding error';

      this.logger.error(`❌ Force seeding failed: ${errorMessage}`, error);

      return {
        success: false,
        usersCreated: 0,
        projectsCreated: 0,
        tasksCreated: 0,
        duration,
        error: errorMessage,
      };
    }
  }

  /**
   * Perform the actual seeding operation
   *
   * Contains the core seeding logic adapted from the existing seed script.
   * Creates users, projects, tasks, recurring patterns, tags, and activity logs.
   *
   * @private
   * @returns Promise<Partial<SeedingResult>> Seeding operation results
   */
  private async performSeed(): Promise<
    Pick<
      SeedingResult,
      'success' | 'usersCreated' | 'projectsCreated' | 'tasksCreated'
    >
  > {
    // Create users
    this.logger.debug('👥 Creating users...');
    const users = await this.createUsers();

    // Create projects
    this.logger.debug('📁 Creating projects...');
    const projects = await this.createProjects(users);

    // Create tasks
    this.logger.debug('✅ Creating tasks...');
    const tasks = await this.createTasks(projects, users);

    // Create recurring task patterns
    this.logger.debug('🔄 Creating recurring task patterns...');
    await this.createRecurringPatterns(projects, users);

    // Create tags
    this.logger.debug('🏷️ Creating tags...');
    await this.createTags();

    // Create activity logs
    this.logger.debug('📊 Creating activity logs...');
    await this.createActivityLogs(users, projects);

    return {
      success: true,
      usersCreated: users.length,
      projectsCreated: projects.length,
      tasksCreated: tasks.length,
    };
  }

  /**
   * Clean existing database data
   *
   * Removes all data in correct order to respect foreign key constraints.
   * Only runs in development/testing environments.
   *
   * @private
   */
  private async cleanDatabase(): Promise<void> {
    // Delete in correct order to respect foreign key constraints
    await this.prisma.activity.deleteMany();
    await this.prisma.taskTag.deleteMany();
    await this.prisma.tag.deleteMany();
    await this.prisma.taskComment.deleteMany();
    await this.prisma.task.deleteMany();
    await this.prisma.recurringTaskPattern.deleteMany();
    await this.prisma.taskTemplate.deleteMany();
    await this.prisma.projectMember.deleteMany();
    await this.prisma.project.deleteMany();
    await this.prisma.refreshToken.deleteMany();
    await this.prisma.oAuthAccount.deleteMany();
    await this.prisma.user.deleteMany();
  }

  /**
   * Create seed users with realistic data
   *
   * @private
   * @returns Promise<User[]> Created users
   */
  private async createUsers(): Promise<User[]> {
    const password = await argon2.hash('SecurePassword123!');
    const testPassword = await argon2.hash('TestPassword123!');

    const users = await Promise.all([
      // Admin user
      this.prisma.user.create({
        data: {
          email: 'admin@taskmanager.com',
          username: 'admin',
          first_name: 'Admin',
          last_name: 'User',
          password,
          is_verified: true,
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'INSTANT',
        },
      }),

      // Regular users
      this.prisma.user.create({
        data: {
          email: 'john.doe@example.com',
          username: 'johndoe',
          first_name: 'John',
          last_name: 'Doe',
          password,
          is_verified: true,
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'DAILY',
          daily_summary_time: '09:00',
        },
      }),

      this.prisma.user.create({
        data: {
          email: 'jane.smith@example.com',
          username: 'janesmith',
          first_name: 'Jane',
          last_name: 'Smith',
          password,
          is_verified: true,
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'WEEKLY',
        },
      }),

      this.prisma.user.create({
        data: {
          email: 'bob.wilson@example.com',
          username: 'bobwilson',
          first_name: 'Bob',
          last_name: 'Wilson',
          password,
          is_verified: true,
          is_active: true,
          email_notifications_enabled: false,
        },
      }),

      // Test user for API testing - uses different password
      this.prisma.user.create({
        data: {
          email: 'test.user@example.com',
          username: 'testuser',
          first_name: 'Test',
          last_name: 'User',
          password: testPassword, // Uses TestPassword123!
          is_verified: true,
          is_active: true,
          email_notifications_enabled: false,
        },
      }),

      // Unverified user
      this.prisma.user.create({
        data: {
          email: 'newuser@example.com',
          username: 'newuser',
          first_name: 'New',
          last_name: 'User',
          password,
          is_verified: false,
          is_active: true,
        },
      }),
    ]);

    this.logger.debug(`✅ Created ${users.length} users`);
    return users;
  }

  /**
   * Create seed projects with team configurations
   *
   * @private
   * @param users Created users for project assignment
   * @returns Promise<Project[]> Created projects
   */
  private async createProjects(users: User[]): Promise<Project[]> {
    const [admin, john, jane, bob, testUser] = users;
    if (!admin || !john || !jane || !bob) {
      throw new Error('Required users not found for project creation');
    }

    const projects = await Promise.all([
      // Admin's project with all members
      this.prisma.project.create({
        data: {
          name: 'Company Website Redesign',
          description:
            'Complete redesign of the company website with modern UI/UX',
          color: '#3b82f6',
          owner_id: admin.id,
          members: {
            create: [
              { user_id: john.id, role: 'ADMIN' },
              { user_id: jane.id, role: 'MEMBER' },
              { user_id: bob.id, role: 'VIEWER' },
            ],
          },
        },
        include: { members: true },
      }),

      // John's personal project
      this.prisma.project.create({
        data: {
          name: 'Personal Task Tracker',
          description: 'Personal productivity tracking system',
          color: '#10b981',
          owner_id: john.id,
        },
        include: { members: true },
      }),

      // Jane's team project
      this.prisma.project.create({
        data: {
          name: 'Mobile App Development',
          description: 'Native mobile application for iOS and Android',
          color: '#f59e0b',
          owner_id: jane.id,
          members: {
            create: [
              { user_id: john.id, role: 'MEMBER' },
              { user_id: bob.id, role: 'MEMBER' },
            ],
          },
        },
        include: { members: true },
      }),

      // Archived project
      this.prisma.project.create({
        data: {
          name: 'Legacy System Migration',
          description: 'Migration from old system to new infrastructure',
          color: '#6b7280',
          owner_id: admin.id,
          is_archived: true,
          members: {
            create: [{ user_id: john.id, role: 'ADMIN' }],
          },
        },
        include: { members: true },
      }),
    ]);

    this.logger.debug(`✅ Created ${projects.length} projects`);
    return projects;
  }

  /**
   * Create seed tasks with realistic data
   *
   * @private
   * @param projects Created projects for task assignment
   * @param users Created users for task assignment
   * @returns Promise<any[]> Created tasks
   */
  private async createTasks(
    projects: Project[],
    users: User[],
  ): Promise<any[]> {
    const [admin, john, jane, bob, testUser] = users;
    const [websiteProject, personalProject, mobileProject] = projects;

    if (!admin || !john || !jane || !bob) {
      throw new Error('Required users not found for task creation');
    }
    if (!websiteProject || !personalProject || !mobileProject) {
      throw new Error('Required projects not found for task creation');
    }

    const tasks = await Promise.all([
      // Website project tasks
      this.prisma.task.create({
        data: {
          title: 'Design homepage mockup',
          description: 'Create initial mockup designs for the new homepage',
          status: 'COMPLETED',
          priority: 'HIGH',
          position: 1,
          project_id: websiteProject.id,
          creator_id: admin.id,
          assignee_id: jane.id,
          completed_at: new Date('2025-08-25'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Implement responsive navigation',
          description: 'Build responsive navigation menu with mobile support',
          status: 'IN_PROGRESS',
          priority: 'HIGH',
          position: 2,
          project_id: websiteProject.id,
          creator_id: admin.id,
          assignee_id: john.id,
          due_date: new Date('2025-09-05'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Set up CI/CD pipeline',
          description: 'Configure automated deployment pipeline',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 3,
          project_id: websiteProject.id,
          creator_id: john.id,
          assignee_id: john.id,
          due_date: new Date('2025-09-10'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Write content for About page',
          description: 'Create compelling content for the About Us section',
          status: 'IN_REVIEW',
          priority: 'MEDIUM',
          position: 4,
          project_id: websiteProject.id,
          creator_id: jane.id,
          assignee_id: bob.id,
          due_date: new Date('2025-09-01'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Performance optimisation',
          description: 'Optimise page load times and implement lazy loading',
          status: 'TODO',
          priority: 'LOW',
          position: 5,
          project_id: websiteProject.id,
          creator_id: admin.id,
          due_date: new Date('2025-09-15'),
        },
      }),

      // Personal project tasks
      this.prisma.task.create({
        data: {
          title: 'Weekly review',
          description: 'Review accomplishments and plan next week',
          status: 'TODO',
          priority: 'HIGH',
          position: 1,
          project_id: personalProject.id,
          creator_id: john.id,
          assignee_id: john.id,
          due_date: new Date('2025-09-01'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Learn TypeScript advanced patterns',
          description: 'Study decorators, generics, and advanced types',
          status: 'IN_PROGRESS',
          priority: 'MEDIUM',
          position: 2,
          project_id: personalProject.id,
          creator_id: john.id,
          assignee_id: john.id,
        },
      }),

      // Mobile project tasks
      this.prisma.task.create({
        data: {
          title: 'Set up React Native project',
          description: 'Initialise React Native project with TypeScript',
          status: 'COMPLETED',
          priority: 'URGENT',
          position: 1,
          project_id: mobileProject.id,
          creator_id: jane.id,
          assignee_id: jane.id,
          completed_at: new Date('2025-08-20'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Implement authentication flow',
          description: 'Build login, registration, and password reset screens',
          status: 'IN_PROGRESS',
          priority: 'HIGH',
          position: 2,
          project_id: mobileProject.id,
          creator_id: jane.id,
          assignee_id: john.id,
          due_date: new Date('2025-09-03'),
        },
      }),

      this.prisma.task.create({
        data: {
          title: 'Design app icon and splash screen',
          description: 'Create branded app icon and loading screen',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 3,
          project_id: mobileProject.id,
          creator_id: jane.id,
          assignee_id: bob.id,
          due_date: new Date('2025-09-08'),
        },
      }),

      // Overdue task
      this.prisma.task.create({
        data: {
          title: 'Submit app to app stores',
          description:
            'Prepare and submit app to Apple App Store and Google Play',
          status: 'TODO',
          priority: 'URGENT',
          position: 4,
          project_id: mobileProject.id,
          creator_id: jane.id,
          due_date: new Date('2025-08-15'), // Overdue
        },
      }),
    ]);

    // Add task comments
    await this.prisma.taskComment.createMany({
      data: [
        {
          content: 'Great progress on this!',
          task_id: tasks[0].id,
          user_id: admin.id,
        },
        {
          content: 'Need help with the mobile menu implementation',
          task_id: tasks[1].id,
          user_id: john.id,
        },
        {
          content: 'I can help with that',
          task_id: tasks[1].id,
          user_id: jane.id,
        },
      ],
    });

    this.logger.debug(`✅ Created ${tasks.length} tasks with comments`);
    return tasks;
  }

  /**
   * Create recurring task patterns
   *
   * @private
   * @param projects Created projects for pattern assignment
   * @param users Created users for pattern assignment
   */
  private async createRecurringPatterns(
    projects: Project[],
    users: User[],
  ): Promise<void> {
    const [admin, john, jane, bob, testUser] = users;
    const [websiteProject, personalProject] = projects;

    if (!admin || !john) {
      throw new Error('Required users not found for recurring patterns');
    }
    if (!websiteProject || !personalProject) {
      throw new Error('Required projects not found for recurring patterns');
    }

    const patterns = await Promise.all([
      // Daily standup for website project
      this.prisma.recurringTaskPattern.create({
        data: {
          name: 'Daily Standup',
          description: 'Daily team sync meeting',
          title: 'Daily standup meeting',
          task_description: 'Team sync to discuss progress and blockers',
          priority: 'MEDIUM',
          recurrence_type: 'DAILY',
          interval_value: 1,
          time_of_day: '09:30',
          starts_at: new Date('2025-09-01'),
          project_id: websiteProject.id,
          created_by_id: admin.id,
          assignee_id: admin.id,
          auto_assign: true,
          days_until_due: 0,
          is_active: true,
        },
      }),

      // Weekly review for personal project
      this.prisma.recurringTaskPattern.create({
        data: {
          name: 'Weekly Review',
          description: 'Weekly personal productivity review',
          title: 'Weekly review and planning',
          task_description: 'Review achievements and plan next week',
          priority: 'HIGH',
          recurrence_type: 'WEEKLY',
          interval_value: 1,
          days_of_week: [1], // Monday
          time_of_day: '18:00',
          starts_at: new Date('2025-09-01'),
          project_id: personalProject.id,
          created_by_id: john.id,
          assignee_id: john.id,
          auto_assign: true,
          days_until_due: 1,
          is_active: true,
        },
      }),

      // Monthly report
      this.prisma.recurringTaskPattern.create({
        data: {
          name: 'Monthly Progress Report',
          description: 'Monthly project status report',
          title: 'Prepare monthly progress report',
          task_description:
            'Compile project metrics and progress for stakeholders',
          priority: 'HIGH',
          recurrence_type: 'MONTHLY',
          interval_value: 1,
          day_of_month: 28,
          time_of_day: '10:00',
          starts_at: new Date('2025-09-01'),
          project_id: websiteProject.id,
          created_by_id: admin.id,
          days_until_due: 3,
          is_active: true,
        },
      }),
    ]);

    this.logger.debug(`✅ Created ${patterns.length} recurring task patterns`);
  }

  /**
   * Create seed tags
   *
   * @private
   */
  private async createTags(): Promise<void> {
    const tags = await this.prisma.tag.createMany({
      data: [
        { name: 'bug', color: '#ef4444' },
        { name: 'feature', color: '#10b981' },
        { name: 'enhancement', color: '#3b82f6' },
        { name: 'documentation', color: '#6b7280' },
        { name: 'urgent', color: '#f59e0b' },
        { name: 'design', color: '#8b5cf6' },
        { name: 'backend', color: '#0ea5e9' },
        { name: 'frontend', color: '#ec4899' },
        { name: 'testing', color: '#14b8a6' },
        { name: 'deployment', color: '#64748b' },
      ],
    });

    this.logger.debug(`✅ Created ${tags.count} tags`);
  }

  /**
   * Create seed activity logs
   *
   * @private
   * @param users Created users for activity logs
   * @param projects Created projects for activity logs
   */
  private async createActivityLogs(
    users: User[],
    projects: Project[],
  ): Promise<void> {
    const [admin, john, jane, bob, testUser] = users;
    const [websiteProject, personalProject, mobileProject] = projects;

    if (!admin || !john || !jane) {
      throw new Error('Required users not found for activity logs');
    }
    if (!websiteProject || !personalProject || !mobileProject) {
      throw new Error('Required projects not found for activity logs');
    }

    const activities = await this.prisma.activity.createMany({
      data: [
        {
          type: 'USER_REGISTERED',
          description: 'User registered',
          user_id: admin.id,
          metadata: { method: 'email' },
          created_at: new Date('2025-08-01'),
        },
        {
          type: 'PROJECT_CREATED',
          description: 'Created project "Company Website Redesign"',
          user_id: admin.id,
          project_id: websiteProject.id,
          metadata: { project_name: 'Company Website Redesign' },
          created_at: new Date('2025-08-10'),
        },
        {
          type: 'PROJECT_MEMBER_ADDED',
          description: 'Added John Doe to project',
          user_id: admin.id,
          project_id: websiteProject.id,
          metadata: { member_name: 'John Doe', role: 'ADMIN' },
          created_at: new Date('2025-08-11'),
        },
        {
          type: 'TASK_CREATED',
          description: 'Created task "Design homepage mockup"',
          user_id: admin.id,
          project_id: websiteProject.id,
          metadata: { task_title: 'Design homepage mockup' },
          created_at: new Date('2025-08-15'),
        },
        {
          type: 'TASK_ASSIGNED',
          description: 'Assigned task to Jane Smith',
          user_id: admin.id,
          project_id: websiteProject.id,
          metadata: { assignee: 'Jane Smith' },
          created_at: new Date('2025-08-15'),
        },
        {
          type: 'TASK_COMPLETED',
          description: 'Completed task "Design homepage mockup"',
          user_id: jane.id,
          project_id: websiteProject.id,
          metadata: { task_title: 'Design homepage mockup' },
          created_at: new Date('2025-08-25'),
        },
        {
          type: 'PROJECT_CREATED',
          description: 'Created project "Personal Task Tracker"',
          user_id: john.id,
          project_id: personalProject.id,
          metadata: { project_name: 'Personal Task Tracker' },
          created_at: new Date('2025-08-12'),
        },
        {
          type: 'PROJECT_CREATED',
          description: 'Created project "Mobile App Development"',
          user_id: jane.id,
          project_id: mobileProject.id,
          metadata: { project_name: 'Mobile App Development' },
          created_at: new Date('2025-08-13'),
        },
      ],
    });

    this.logger.debug(`✅ Created ${activities.count} activity logs`);
  }

  /**
   * Check if running in production environment
   *
   * @private
   * @returns boolean True if production environment
   */
  private isProductionEnvironment(): boolean {
    return process.env.NODE_ENV === 'production';
  }
}
