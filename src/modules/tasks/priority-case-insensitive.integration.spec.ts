import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { Priority } from '@prisma/client';
import { PrismaService } from '@database/prisma.service';

describe('Priority Case-Insensitive Validation (Integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let projectId: string;
  let accessToken: string;
  let testUser: any;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);

    // Create test user and get authentication token
    const registrationResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `priority-test-${Date.now()}@example.com`,
        password: 'TestPassword123@',
        first_name: 'Priority',
        last_name: 'Tester',
      })
      .expect(201);

    testUser = registrationResponse.body.user;
    accessToken = registrationResponse.body.accessToken;

    // Create a test project
    const project = await prisma.project.create({
      data: {
        name: 'Priority Test Project',
        description: 'Testing case-insensitive priorities',
        owner_id: testUser.id,
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /projects/:projectId/tasks', () => {
    it('should accept and normalise lowercase priority values', async () => {
      const testCases = [
        { input: 'low', expected: Priority.LOW },
        { input: 'medium', expected: Priority.MEDIUM },
        { input: 'high', expected: Priority.HIGH },
        { input: 'urgent', expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: `Test Task - ${input}`,
            description: `Testing ${input} priority`,
            priority: input,
          })
          .expect(201);

        expect(response.body.priority).toBe(expected);
        expect(response.body.title).toBe(`Test Task - ${input}`);

        // Verify in database
        const task = await prisma.task.findUnique({
          where: { id: response.body.id },
        });
        expect(task?.priority).toBe(expected);
      }
    });

    it('should accept and normalise mixed case priority values', async () => {
      const testCases = [
        { input: 'Low', expected: Priority.LOW },
        { input: 'MeDiUm', expected: Priority.MEDIUM },
        { input: 'HiGh', expected: Priority.HIGH },
        { input: 'UrGeNt', expected: Priority.URGENT },
      ];

      for (const { input, expected } of testCases) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: `Test Task - ${input}`,
            description: `Testing ${input} priority`,
            priority: input,
          })
          .expect(201);

        expect(response.body.priority).toBe(expected);

        // Verify in database
        const task = await prisma.task.findUnique({
          where: { id: response.body.id },
        });
        expect(task?.priority).toBe(expected);
      }
    });

    it('should keep uppercase priority values unchanged', async () => {
      const testCases = [
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
      ];

      for (const priority of testCases) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: `Test Task - ${priority}`,
            description: `Testing ${priority} priority`,
            priority,
          })
          .expect(201);

        expect(response.body.priority).toBe(priority);

        // Verify in database
        const task = await prisma.task.findUnique({
          where: { id: response.body.id },
        });
        expect(task?.priority).toBe(priority);
      }
    });

    it('should reject invalid priority values with helpful error message', async () => {
      const invalidPriorities = ['invalid', 'super_high', 'normal', 'critical'];

      for (const priority of invalidPriorities) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: 'Test Task - Invalid Priority',
            description: 'Testing invalid priority',
            priority,
          })
          .expect(400);

        expect(response.body.error).toBe('Validation Failed');
        expect(response.body.message).toEqual(
          expect.arrayContaining([
            expect.stringContaining(
              'priority must be one of the following values: LOW, MEDIUM, HIGH, URGENT',
            ),
          ]),
        );

        // Check detailed validation errors
        expect(response.body.validationErrors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              field: 'priority',
              messages: expect.arrayContaining([
                expect.stringContaining('LOW, MEDIUM, HIGH, URGENT'),
              ]),
            }),
          ]),
        );
      }
    });

    it('should handle missing priority (defaults to MEDIUM)', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Test Task - No Priority',
          description: 'Testing default priority',
        })
        .expect(201);

      expect(response.body.priority).toBe(Priority.MEDIUM);

      // Verify in database (should use database default)
      const task = await prisma.task.findUnique({
        where: { id: response.body.id },
      });
      expect(task?.priority).toBe(Priority.MEDIUM);
    });
  });

  describe('GET /projects/:projectId/tasks/filter (Priority Arrays)', () => {
    const taskIds: string[] = [];

    beforeAll(async () => {
      // Create tasks with different priorities for filtering tests
      const priorities = [
        Priority.LOW,
        Priority.MEDIUM,
        Priority.HIGH,
        Priority.URGENT,
      ];

      for (const priority of priorities) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: `Filter Test Task - ${priority}`,
            description: `Task for testing priority filtering`,
            priority,
          })
          .expect(201);

        taskIds.push(response.body.id);
      }
    });

    it('should filter by lowercase priority values', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${accessToken}`)
        .query({ priority: ['low', 'high'] })
        .expect(200);

      expect(response.body.tasks).toHaveLength(2);

      const priorities = response.body.tasks.map((task: any) => task.priority);
      expect(priorities).toContain(Priority.LOW);
      expect(priorities).toContain(Priority.HIGH);
      expect(priorities).not.toContain(Priority.MEDIUM);
      expect(priorities).not.toContain(Priority.URGENT);
    });

    it('should filter by mixed case priority values', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${accessToken}`)
        .query({ priority: ['MeDiUm', 'UrGeNt'] })
        .expect(200);

      expect(response.body.tasks).toHaveLength(2);

      const priorities = response.body.tasks.map((task: any) => task.priority);
      expect(priorities).toContain(Priority.MEDIUM);
      expect(priorities).toContain(Priority.URGENT);
      expect(priorities).not.toContain(Priority.LOW);
      expect(priorities).not.toContain(Priority.HIGH);
    });

    it('should filter by single priority value (string)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${accessToken}`)
        .query({ priority: 'urgent' })
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.tasks[0].priority).toBe(Priority.URGENT);
    });

    it('should reject invalid priority values in filter with helpful error', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${accessToken}`)
        .query({ priority: ['invalid', 'critical'] })
        .expect(400);

      expect(response.body.error).toBe('Validation Failed');
      expect(response.body.message).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            'each value in priority must be one of the following values',
          ),
        ]),
      );
    });
  });

  describe('PATCH /tasks/:id (Update Task Priority)', () => {
    let taskId: string;

    beforeEach(async () => {
      // Create a task for each update test
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Task for Priority Update',
          description: 'Testing priority updates',
          priority: Priority.MEDIUM,
        })
        .expect(201);

      taskId = response.body.id;
    });

    it('should update task with lowercase priority', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ priority: 'high' })
        .expect(200);

      expect(response.body.priority).toBe(Priority.HIGH);

      // Verify in database
      const task = await prisma.task.findUnique({
        where: { id: taskId },
      });
      expect(task?.priority).toBe(Priority.HIGH);
    });

    it('should update task with mixed case priority', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ priority: 'UrGeNt' })
        .expect(200);

      expect(response.body.priority).toBe(Priority.URGENT);

      // Verify in database
      const task = await prisma.task.findUnique({
        where: { id: taskId },
      });
      expect(task?.priority).toBe(Priority.URGENT);
    });
  });

  describe('Backwards Compatibility', () => {
    it('should maintain compatibility with existing uppercase API calls', async () => {
      // This test ensures existing integrations continue to work
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Backwards Compatibility Test',
          description: 'Testing existing uppercase priority format',
          priority: 'HIGH',
        })
        .expect(201);

      expect(response.body.priority).toBe(Priority.HIGH);
      expect(response.body.title).toBe('Backwards Compatibility Test');
    });

    it('should maintain same response format regardless of input case', async () => {
      const testCases = ['low', 'LOW', 'Low'];

      for (const priority of testCases) {
        const response = await request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            title: `Consistency Test - ${priority}`,
            description: 'Testing response format consistency',
            priority,
          })
          .expect(201);

        // All should result in the same normalised response
        expect(response.body.priority).toBe(Priority.LOW);

        // Response structure should be identical
        expect(response.body).toHaveProperty('id');
        expect(response.body).toHaveProperty('title');
        expect(response.body).toHaveProperty('description');
        expect(response.body).toHaveProperty('priority');
        expect(response.body).toHaveProperty('status');
        expect(response.body).toHaveProperty('createdAt');
        expect(response.body).toHaveProperty('updatedAt');
      }
    });
  });
});
