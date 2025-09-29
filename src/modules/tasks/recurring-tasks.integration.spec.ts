/* eslint-disable */
// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import { RecurringTasksService } from './services';
import type { User, Project, RecurringTaskPattern } from '@prisma/client';

interface RecurringTaskPatternResponse {
  id: string;
  name: string;
  title: string;
  taskDescription: string | null;
  recurrenceType: string;
  intervalValue: number;
  daysOfWeek: number[] | null;
  dayOfMonth: number | null;
  timeOfDay: string | null;
  startsAt: string;
  endsAt: string | null;
  maxOccurrences: number | null;
  estimatedHours: number | null;
  daysUntilDue: number | null;
  autoAssign: boolean;
  isActive: boolean;
  isPaused: boolean;
  createdAt: string;
  updatedAt: string;
  nextGeneration: string | null;
  projectId: string;
  assigneeId: string | null;
  createdById: string;
  project: {
    id: string;
    name: string;
    color: string;
  };
  assignee: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  } | null;
  createdBy: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  };
}

interface AuthResponse {
  accessToken: string;
}

describe('Recurring Tasks Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user and project data
  let testUser: User;
  let otherUser: User;
  let testProject: Project;
  let otherProject: Project;
  let accessToken: string;
  let otherAccessToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure global pipes to match production setup
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    // Set global prefix like main app
    app.setGlobalPrefix('api', {
      exclude: ['/', '/health', '/metrics'],
    });

    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    testHelper = createDatabaseTestHelper(prismaService);
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Add small delay to ensure database transactions are committed
    await new Promise(resolve => setTimeout(resolve, 50));

    // Create test users with unique credentials
    testUser = await testHelper.createTestUser({
      password: 'Password123!',
      firstName: 'Test',
      lastName: 'User',
    });

    otherUser = await testHelper.createTestUser({
      password: 'Password123!',
      firstName: 'Other',
      lastName: 'User',
    });

    // Create test projects
    testProject = await testHelper.createTestProject(testUser.id, {
      name: 'Test Project',
      description: 'A test project',
    });

    otherProject = await testHelper.createTestProject(otherUser.id, {
      name: 'Other Project',
      description: 'Another test project',
    });

    // Get auth tokens
    const authResponse = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: testUser.email, password: 'Password123!' })
      .expect(200);

    const otherAuthResponse = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: otherUser.email, password: 'Password123!' })
      .expect(200);

    accessToken = (authResponse.body as AuthResponse).accessToken;
    otherAccessToken = (otherAuthResponse.body as AuthResponse).accessToken;
  });

  afterEach(async () => {
    await testHelper.cleanupTestData();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /tasks/projects/:projectId/recurring', () => {
    it('should create a daily recurring task pattern', async () => {
      const createDto = {
        name: 'Daily Standup',
        title: 'Daily Team Standup',
        taskDescription: 'Daily team standup meeting',
        recurrenceType: 'DAILY',
        intervalValue: 1,
        timeOfDay: '09:00',
        startsAt: new Date().toISOString(),
        estimatedHours: 0.5,
        daysUntilDue: 0,
        autoAssign: true,
        assigneeId: testUser.id,
        isActive: true,
        isPaused: false,
      };

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createDto);

      console.log('Response status:', response.status);
      console.log('Response body:', response.body);

      expect(response.status).toBe(201);

      const pattern = response.body as RecurringTaskPatternResponse;

      expect(pattern.name).toBe(createDto.name);
      expect(pattern.title).toBe(createDto.title);
      expect(pattern.recurrenceType).toBe('DAILY');
      expect(pattern.intervalValue).toBe(1);
      expect(pattern.timeOfDay).toBe('09:00');
      expect(pattern.autoAssign).toBe(true);
      expect(pattern.isActive).toBe(true);
      expect(pattern.isPaused).toBe(false);
      expect(pattern.projectId).toBe(testProject.id);
      expect(pattern.assigneeId).toBe(testUser.id);
      expect(pattern.createdById).toBe(testUser.id);
      expect(pattern.nextGeneration).toBeDefined();
    });

    it('should create a weekly recurring task pattern', async () => {
      const createDto = {
        name: 'Weekly Report',
        title: 'Weekly Status Report',
        recurrenceType: 'WEEKLY',
        intervalValue: 1,
        daysOfWeek: [1, 3, 5], // Monday, Wednesday, Friday
        timeOfDay: '17:00',
        startsAt: new Date().toISOString(),
        daysUntilDue: 1,
        autoAssign: false,
        isActive: true,
        isPaused: false,
      };

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createDto)
        .expect(201);

      const pattern = response.body as RecurringTaskPatternResponse;

      expect(pattern.name).toBe(createDto.name);
      expect(pattern.recurrenceType).toBe('WEEKLY');
      expect(pattern.daysOfWeek).toEqual([1, 3, 5]);
      expect(pattern.timeOfDay).toBe('17:00');
      expect(pattern.daysUntilDue).toBe(1);
      expect(pattern.autoAssign).toBe(false);
      expect(pattern.assigneeId).toBeNull();
    });

    it('should create a monthly recurring task pattern', async () => {
      const createDto = {
        name: 'Monthly Review',
        title: 'Monthly Project Review',
        recurrenceType: 'MONTHLY',
        intervalValue: 1,
        dayOfMonth: 15,
        timeOfDay: '14:00',
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        maxOccurrences: 12,
        estimatedHours: 2,
        daysUntilDue: 3,
        autoAssign: true,
        assigneeId: testUser.id,
        isActive: true,
        isPaused: false,
      };

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createDto)
        .expect(201);

      const pattern = response.body as RecurringTaskPatternResponse;

      expect(pattern.name).toBe(createDto.name);
      expect(pattern.recurrenceType).toBe('MONTHLY');
      expect(pattern.dayOfMonth).toBe(15);
      expect(pattern.endsAt).toBeDefined();
      expect(pattern.maxOccurrences).toBe(12);
      expect(pattern.estimatedHours).toBe(2);
      expect(pattern.daysUntilDue).toBe(3);
    });

    it('should validate required fields', async () => {
      const invalidDto = {
        // Missing required fields
        title: 'Invalid Pattern',
      };

      await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidDto)
        .expect(400);
    });

    it('should validate recurrence configuration for weekly patterns', async () => {
      const invalidWeeklyDto = {
        name: 'Invalid Weekly',
        title: 'Invalid Weekly Pattern',
        recurrenceType: 'WEEKLY',
        intervalValue: 1,
        // Missing daysOfWeek for WEEKLY
        timeOfDay: '09:00',
        startsAt: new Date().toISOString(),
      };

      await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidWeeklyDto)
        .expect(400);
    });

    it('should validate recurrence configuration for monthly patterns', async () => {
      const invalidMonthlyDto = {
        name: 'Invalid Monthly',
        title: 'Invalid Monthly Pattern',
        recurrenceType: 'MONTHLY',
        intervalValue: 1,
        // Missing dayOfMonth for MONTHLY
        timeOfDay: '09:00',
        startsAt: new Date().toISOString(),
      };

      await request(app.getHttpServer())
        .post(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidMonthlyDto)
        .expect(400);
    });

    it('should require project membership', async () => {
      const createDto = {
        name: 'Unauthorized Pattern',
        title: 'Unauthorized Pattern',
        recurrenceType: 'DAILY',
        intervalValue: 1,
        startsAt: new Date().toISOString(),
      };

      // Try to create pattern in other user's project
      await request(app.getHttpServer())
        .post(`/api/projects/${otherProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createDto)
        .expect(403);
    });
  });

  describe('GET /tasks/projects/:projectId/recurring', () => {
    let pattern1: RecurringTaskPattern;
    let pattern2: RecurringTaskPattern;

    beforeEach(async () => {
      // Create test patterns
      pattern1 = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Pattern 1',
          title: 'Daily Pattern',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: new Date(),
          time_of_day: '09:00',
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: new Date(),
          project_id: testProject.id,
          assignee_id: testUser.id,
          created_by_id: testUser.id,
        },
      });

      pattern2 = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Pattern 2',
          title: 'Weekly Pattern',
          recurrence_type: 'WEEKLY',
          interval_value: 1,
          days_of_week: [1, 3, 5],
          starts_at: new Date(),
          time_of_day: '17:00',
          auto_assign: false,
          is_active: true,
          is_paused: false,
          next_generation: new Date(),
          project_id: testProject.id,
          created_by_id: testUser.id,
        },
      });
    });

    it('should list all recurring task patterns for a project', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/projects/${testProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const patterns = response.body as RecurringTaskPatternResponse[];

      expect(patterns).toHaveLength(2);
      expect(patterns[0]!.name).toBe('Pattern 1');
      expect(patterns[1]!.name).toBe('Pattern 2');
    });

    it('should support pagination', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/projects/${testProject.id}/recurring-tasks?limit=1&page=1`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const patterns = response.body as RecurringTaskPatternResponse[];

      expect(patterns).toHaveLength(1);
      expect(patterns[0]!.name).toBe('Pattern 1');
    });

    it('should filter by active status', async () => {
      // Create inactive pattern
      await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Inactive Pattern',
          title: 'Inactive Pattern',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: new Date(),
          auto_assign: true,
          is_active: false,
          is_paused: false,
          next_generation: null,
          project_id: testProject.id,
          created_by_id: testUser.id,
        },
      });

      const response = await request(app.getHttpServer())
        .get(`/api/projects/${testProject.id}/recurring-tasks?isActive=true`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const patterns = response.body as RecurringTaskPatternResponse[];

      expect(patterns).toHaveLength(2);
      expect(patterns.every(p => p.isActive)).toBe(true);
    });

    it('should require project membership', async () => {
      await request(app.getHttpServer())
        .get(`/api/projects/${otherProject.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    });
  });

  describe('GET /api/recurring-tasks/:id', () => {
    let pattern: RecurringTaskPattern;

    beforeEach(async () => {
      pattern = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Test Pattern',
          title: 'Test Pattern Title',
          task_description: 'Test description',
          recurrence_type: 'DAILY',
          interval_value: 2,
          starts_at: new Date(),
          time_of_day: '10:30',
          estimated_hours: 1.5,
          days_until_due: 1,
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: new Date(),
          project_id: testProject.id,
          assignee_id: testUser.id,
          created_by_id: testUser.id,
        },
      });
    });

    it('should get a recurring task pattern by id', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const patternResponse = response.body as RecurringTaskPatternResponse;

      expect(patternResponse.id).toBe(pattern.id);
      expect(patternResponse.name).toBe('Test Pattern');
      expect(patternResponse.title).toBe('Test Pattern Title');
      expect(patternResponse.taskDescription).toBe('Test description');
      expect(patternResponse.recurrenceType).toBe('DAILY');
      expect(patternResponse.intervalValue).toBe(2);
      expect(patternResponse.timeOfDay).toBe('10:30');
      expect(patternResponse.estimatedHours).toBe(1.5);
      expect(patternResponse.daysUntilDue).toBe(1);
      expect(patternResponse.project).toBeDefined();
      expect(patternResponse.assignee).toBeDefined();
      expect(patternResponse.createdBy).toBeDefined();
    });

    it('should return 404 for non-existent pattern', async () => {
      await request(app.getHttpServer())
        .get(`/api/recurring-tasks/non-existent-id`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should require proper access', async () => {
      await request(app.getHttpServer())
        .get(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });
  });

  describe('PATCH /api/recurring-tasks/:id', () => {
    let pattern: RecurringTaskPattern;

    beforeEach(async () => {
      pattern = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Original Pattern',
          title: 'Original Title',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: new Date(),
          time_of_day: '09:00',
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: new Date(),
          project_id: testProject.id,
          assignee_id: testUser.id,
          created_by_id: testUser.id,
        },
      });
    });

    it('should update a recurring task pattern', async () => {
      const updateDto = {
        name: 'Updated Pattern',
        title: 'Updated Title',
        taskDescription: 'Updated description',
        intervalValue: 2,
        timeOfDay: '10:00',
        estimatedHours: 2,
        daysUntilDue: 1,
      };

      const response = await request(app.getHttpServer())
        .patch(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateDto)
        .expect(200);

      const updatedPattern = response.body as RecurringTaskPatternResponse;

      expect(updatedPattern.name).toBe('Updated Pattern');
      expect(updatedPattern.title).toBe('Updated Title');
      expect(updatedPattern.taskDescription).toBe('Updated description');
      expect(updatedPattern.intervalValue).toBe(2);
      expect(updatedPattern.timeOfDay).toBe('10:00');
      expect(updatedPattern.estimatedHours).toBe(2);
      expect(updatedPattern.daysUntilDue).toBe(1);
    });

    it('should update pattern state (pause/resume)', async () => {
      const updateDto = {
        isPaused: true,
      };

      const response = await request(app.getHttpServer())
        .patch(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateDto)
        .expect(200);

      const updatedPattern = response.body as RecurringTaskPatternResponse;

      expect(updatedPattern.isPaused).toBe(true);
      expect(updatedPattern.nextGeneration).toBeNull(); // Should be null when paused
    });

    it('should validate recurrence type changes', async () => {
      const invalidUpdate = {
        recurrenceType: 'WEEKLY',
        // Missing daysOfWeek for WEEKLY
      };

      await request(app.getHttpServer())
        .patch(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidUpdate)
        .expect(400);
    });

    it('should require proper access', async () => {
      const updateDto = {
        name: 'Unauthorized Update',
      };

      await request(app.getHttpServer())
        .patch(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .send(updateDto)
        .expect(403);
    });
  });

  describe('DELETE /api/recurring-tasks/:id', () => {
    let pattern: RecurringTaskPattern;

    beforeEach(async () => {
      pattern = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Pattern to Delete',
          title: 'Pattern to Delete',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: new Date(),
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: new Date(),
          project_id: testProject.id,
          created_by_id: testUser.id,
        },
      });
    });

    it('should delete a recurring task pattern', async () => {
      await request(app.getHttpServer())
        .delete(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Verify pattern is deleted
      const deletedPattern =
        await prismaService.recurringTaskPattern.findUnique({
          where: { id: pattern.id },
        });

      expect(deletedPattern).toBeNull();
    });

    it('should return 404 for non-existent pattern', async () => {
      await request(app.getHttpServer())
        .delete(`/api/recurring-tasks/non-existent-id`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should require proper access', async () => {
      await request(app.getHttpServer())
        .delete(`/api/recurring-tasks/${pattern.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });
  });

  describe('Task Generation from Patterns', () => {
    let pattern: RecurringTaskPattern;

    beforeEach(async () => {
      // Create a pattern that is due for generation
      const pastDate = new Date();
      pastDate.setHours(pastDate.getHours() - 2);

      pattern = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Generation Test Pattern',
          title: 'Generated Task: {{date}}',
          task_description: 'Task generated on {{date}}',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: pastDate,
          time_of_day: '09:00',
          days_until_due: 2,
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: pastDate,
          project_id: testProject.id,
          assignee_id: testUser.id,
          created_by_id: testUser.id,
        },
      });
    });

    it('should generate tasks with complete user data', async () => {
      // Get the service from the app
      const recurringTasksService = app.get(RecurringTasksService);

      // Generate tasks
      const generatedTasks = await recurringTasksService.generateDueTasks();

      // Should have generated at least one task
      expect(generatedTasks.length).toBeGreaterThan(0);

      const generatedTask = generatedTasks[0];
      expect(generatedTask).toBeDefined();

      // Verify task has complete data including relations
      expect(generatedTask!.project_id).toBe(testProject.id);
      expect(generatedTask!.assignee_id).toBe(testUser.id);
      expect(generatedTask!.creator_id).toBe(testUser.id);
      expect(generatedTask!.recurring_pattern_id).toBe(pattern.id);

      // Verify relations are included
      expect(generatedTask!.project).toBeDefined();
      expect(generatedTask!.project.id).toBe(testProject.id);
      expect(generatedTask!.project.name).toBe(testProject.name);

      expect(generatedTask!.assignee).toBeDefined();
      expect(generatedTask!.assignee!.id).toBe(testUser.id);
      expect(generatedTask!.assignee!.email).toBe(testUser.email);

      expect(generatedTask!.creator).toBeDefined();
      expect(generatedTask!.creator.id).toBe(testUser.id);
      expect(generatedTask!.creator.email).toBe(testUser.email);

      // Verify task properties
      expect(generatedTask!.title).toContain('Generated Task:');
      expect(generatedTask!.description).toContain('Task generated on');
      expect(generatedTask!.status).toBe('TODO');
      expect(generatedTask!.priority).toBe('MEDIUM');

      // Verify due date is set correctly (2 days from creation)
      const dueDate = generatedTask!.due_date;
      expect(dueDate).toBeDefined();
      const daysDiff = Math.round(
        (dueDate!.getTime() - generatedTask!.created_at.getTime()) /
          (1000 * 60 * 60 * 24),
      );
      expect(daysDiff).toBe(2);

      // Verify pattern was updated with next generation date
      const updatedPattern =
        await prismaService.recurringTaskPattern.findUnique({
          where: { id: pattern.id },
        });
      expect(updatedPattern!.total_generated).toBe(1);
      expect(updatedPattern!.last_generated_at).toBeDefined();
      expect(updatedPattern!.next_generation).toBeDefined();
      expect(updatedPattern!.next_generation!.getTime()).toBeGreaterThan(
        pattern.next_generation!.getTime(),
      );
    });

    it('should not generate tasks for paused patterns', async () => {
      // Pause the pattern
      await prismaService.recurringTaskPattern.update({
        where: { id: pattern.id },
        data: { is_paused: true },
      });

      const recurringTasksService = app.get(RecurringTasksService);

      const generatedTasks = await recurringTasksService.generateDueTasks();

      // Should not generate any tasks from paused pattern
      const tasksFromPattern = generatedTasks.filter(
        (t: any) => t.recurring_pattern_id === pattern.id,
      );
      expect(tasksFromPattern).toHaveLength(0);
    });

    it('should not generate tasks for inactive patterns', async () => {
      // Deactivate the pattern
      await prismaService.recurringTaskPattern.update({
        where: { id: pattern.id },
        data: { is_active: false },
      });

      const recurringTasksService = app.get(RecurringTasksService);

      const generatedTasks = await recurringTasksService.generateDueTasks();

      // Should not generate any tasks from inactive pattern
      const tasksFromPattern = generatedTasks.filter(
        (t: any) => t.recurring_pattern_id === pattern.id,
      );
      expect(tasksFromPattern).toHaveLength(0);
    });

    it('should handle patterns without assignees', async () => {
      // Create pattern without assignee
      const unassignedPattern = await prismaService.recurringTaskPattern.create(
        {
          data: {
            name: 'Unassigned Pattern',
            title: 'Unassigned Task',
            recurrence_type: 'DAILY',
            interval_value: 1,
            starts_at: new Date(Date.now() - 3600000),
            auto_assign: false,
            is_active: true,
            is_paused: false,
            next_generation: new Date(Date.now() - 3600000),
            project_id: testProject.id,
            created_by_id: testUser.id,
            assignee_id: null,
          },
        },
      );

      const recurringTasksService = app.get(RecurringTasksService);

      const generatedTasks = await recurringTasksService.generateDueTasks();

      const unassignedTask = generatedTasks.find(
        (t: any) => t.recurring_pattern_id === unassignedPattern.id,
      );

      expect(unassignedTask).toBeDefined();
      expect(unassignedTask!.assignee_id).toBeNull();
      expect(unassignedTask!.assignee).toBeNull();
      expect(unassignedTask!.creator).toBeDefined();
      expect(unassignedTask!.project).toBeDefined();
    });

    it('should respect max occurrences limit', async () => {
      // Create pattern with max occurrences of 1
      const limitedPattern = await prismaService.recurringTaskPattern.create({
        data: {
          name: 'Limited Pattern',
          title: 'Limited Task',
          recurrence_type: 'DAILY',
          interval_value: 1,
          starts_at: new Date(Date.now() - 3600000),
          max_occurrences: 1,
          auto_assign: true,
          is_active: true,
          is_paused: false,
          next_generation: new Date(Date.now() - 3600000),
          project_id: testProject.id,
          created_by_id: testUser.id,
          total_generated: 0,
        },
      });

      const recurringTasksService = app.get(RecurringTasksService);

      // First generation
      const firstGeneration = await recurringTasksService.generateDueTasks();
      const firstTask = firstGeneration.find(
        (t: any) => t.recurring_pattern_id === limitedPattern.id,
      );
      expect(firstTask).toBeDefined();

      // Pattern should be deactivated after reaching max occurrences
      const updatedPattern =
        await prismaService.recurringTaskPattern.findUnique({
          where: { id: limitedPattern.id },
        });
      expect(updatedPattern!.is_active).toBe(false);
      expect(updatedPattern!.total_generated).toBe(1);

      // Second generation should not generate any more tasks
      const secondGeneration = await recurringTasksService.generateDueTasks();
      const secondTask = secondGeneration.find(
        (t: any) => t.recurring_pattern_id === limitedPattern.id,
      );
      expect(secondTask).toBeUndefined();
    });
  });
});
