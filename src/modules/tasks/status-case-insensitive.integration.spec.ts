import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { TaskStatus } from '@prisma/client';
import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User, Project } from '@prisma/client';

/**
 * Integration tests for case-insensitive task status handling
 *
 * Verifies that the API correctly accepts task status values in any case
 * (uppercase, lowercase, mixed) and normalises them to the proper enum values.
 */
describe('Task Status Case-Insensitive Handling (Integration)', () => {
  let app: INestApplication;
  let apiClient: ApiTestClient;
  let authManager: AuthTestManager;
  let prisma: PrismaService;
  let projectId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    // Configure global pipes to match production setup
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    prisma = moduleRef.get<PrismaService>(PrismaService);
    apiClient = new ApiTestClient(app);
    authManager = new AuthTestManager(apiClient);

    // Create test user and authenticate
    const authResult = await authManager.signUpAndLogin({
      email: `status-test-${Date.now()}@example.com`,
      password: 'Password123!',
      name: 'Status Test User',
    });

    // Create a test project
    const projectResponse = await apiClient
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${authResult.accessToken}`)
      .send({
        name: 'Status Test Project',
        description: 'Project for testing status case sensitivity',
      });

    projectId = projectResponse.body.id;
  });

  afterAll(async () => {
    await authManager.cleanup();
    await app.close();
  });

  describe('Task Creation with Case-Insensitive Status', () => {
    it('should accept lowercase status values and normalise to uppercase', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Test Task - Lowercase Status',
          description: 'Testing lowercase status normalisation',
          status: 'todo', // lowercase
          priority: 'MEDIUM',
        });

      expect(response.status).toBe(201);
      expect(response.body.status).toBe(TaskStatus.TODO);
    });

    it('should accept mixed case status values and normalise to uppercase', async () => {
      const authResult = await authManager.getCurrentTokens();

      const testCases = [
        { input: 'Todo', expected: TaskStatus.TODO },
        { input: 'In_Progress', expected: TaskStatus.IN_PROGRESS },
        { input: 'in_review', expected: TaskStatus.IN_REVIEW },
        { input: 'Completed', expected: TaskStatus.COMPLETED },
      ];

      for (const testCase of testCases) {
        const response = await apiClient
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${authResult.accessToken}`)
          .send({
            title: `Test Task - ${testCase.input} status`,
            description: `Testing status: ${testCase.input}`,
            status: testCase.input,
            priority: 'MEDIUM',
          });

        expect(response.status).toBe(201);
        expect(response.body.status).toBe(testCase.expected);
      }
    });

    it('should preserve uppercase status values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Test Task - Uppercase Status',
          description: 'Testing uppercase status preservation',
          status: 'IN_PROGRESS', // already uppercase
          priority: 'HIGH',
        });

      expect(response.status).toBe(201);
      expect(response.body.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('should reject invalid status values with proper error message', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Test Task - Invalid Status',
          description: 'Testing invalid status rejection',
          status: 'invalid_status',
          priority: 'MEDIUM',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Failed');
      expect(response.body.message).toContain(
        'status must be one of the following values',
      );
    });
  });

  describe('Task Update with Case-Insensitive Status', () => {
    let taskId: string;

    beforeEach(async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Task to Update',
          description: 'This task will be updated',
          status: 'TODO',
          priority: 'LOW',
        });

      taskId = response.body.id;
    });

    it('should accept lowercase status in updates', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          status: 'in_progress', // lowercase with underscore
        });

      expect(response.status).toBe(200);
      expect(response.body.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('should accept mixed case status in updates', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          status: 'In_Review', // mixed case
        });

      expect(response.status).toBe(200);
      expect(response.body.status).toBe(TaskStatus.IN_REVIEW);
    });

    it('should update both status and priority with case-insensitive values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          status: 'completed', // lowercase
          priority: 'urgent', // lowercase
        });

      expect(response.status).toBe(200);
      expect(response.body.status).toBe(TaskStatus.COMPLETED);
      expect(response.body.priority).toBe('URGENT');
    });
  });

  describe('Task Filtering with Case-Insensitive Status', () => {
    beforeEach(async () => {
      const authResult = await authManager.getCurrentTokens();

      // Create tasks with different statuses
      const statuses = [
        TaskStatus.TODO,
        TaskStatus.IN_PROGRESS,
        TaskStatus.IN_REVIEW,
        TaskStatus.COMPLETED,
      ];

      for (const status of statuses) {
        await apiClient
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${authResult.accessToken}`)
          .send({
            title: `Task with ${status} status`,
            description: `Task for filtering test`,
            status,
            priority: 'MEDIUM',
          });
      }
    });

    it('should filter tasks using lowercase status values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .query({
          status: ['todo', 'in_progress'], // lowercase
        });

      expect(response.status).toBe(200);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.length).toBeGreaterThan(0);

      const statuses = response.body.data.map((task: any) => task.status);
      expect(statuses).toContain(TaskStatus.TODO);
      expect(statuses).toContain(TaskStatus.IN_PROGRESS);
      expect(statuses).not.toContain(TaskStatus.IN_REVIEW);
      expect(statuses).not.toContain(TaskStatus.COMPLETED);
    });

    it('should filter tasks using mixed case status values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .get(`/api/v1/projects/${projectId}/tasks/filter`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .query({
          status: 'Completed', // mixed case, single value
        });

      expect(response.status).toBe(200);
      expect(response.body.data).toBeDefined();

      const completedTasks = response.body.data.filter(
        (task: any) => task.status === TaskStatus.COMPLETED,
      );
      expect(completedTasks.length).toBeGreaterThan(0);
    });
  });

  describe('Batch Operations with Case-Insensitive Status', () => {
    it('should handle batch task creation with mixed case status values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks/batch/create`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          items: [
            {
              title: 'Batch Task 1',
              projectId,
              status: 'todo', // lowercase
              priority: 'low', // lowercase
            },
            {
              title: 'Batch Task 2',
              projectId,
              status: 'In_Progress', // mixed case
              priority: 'Medium', // mixed case
            },
            {
              title: 'Batch Task 3',
              projectId,
              status: 'IN_REVIEW', // uppercase
              priority: 'HIGH', // uppercase
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.successCount).toBe(3);

      // Verify the created tasks have normalised values
      const tasks = response.body.successItems;
      expect(tasks[0].result.status).toBe(TaskStatus.TODO);
      expect(tasks[0].result.priority).toBe('LOW');
      expect(tasks[1].result.status).toBe(TaskStatus.IN_PROGRESS);
      expect(tasks[1].result.priority).toBe('MEDIUM');
      expect(tasks[2].result.status).toBe(TaskStatus.IN_REVIEW);
      expect(tasks[2].result.priority).toBe('HIGH');
    });

    it('should handle batch task updates with case-insensitive status', async () => {
      const authResult = await authManager.getCurrentTokens();

      // Create tasks to update
      const createResponse = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks/batch/create`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          items: [
            { title: 'Update Task 1', projectId, status: 'TODO' },
            { title: 'Update Task 2', projectId, status: 'TODO' },
          ],
        });

      const taskIds = createResponse.body.successItems.map(
        (item: any) => item.result.id,
      );

      // Update with mixed case status values
      const updateResponse = await apiClient
        .patch(`/api/v1/projects/${projectId}/tasks/batch/update`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          items: [
            {
              id: taskIds[0],
              status: 'in_progress', // lowercase
            },
            {
              id: taskIds[1],
              status: 'Completed', // mixed case
            },
          ],
        });

      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body.successCount).toBe(2);

      const updatedTasks = updateResponse.body.successItems;
      expect(updatedTasks[0].result.status).toBe(TaskStatus.IN_PROGRESS);
      expect(updatedTasks[1].result.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('Subtask Creation with Case-Insensitive Status', () => {
    let parentTaskId: string;

    beforeEach(async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Parent Task',
          description: 'Task that will have subtasks',
          status: 'TODO',
        });

      parentTaskId = response.body.id;
    });

    it('should accept case-insensitive status for subtasks', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks/${parentTaskId}/subtasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Subtask with lowercase status',
          description: 'Testing subtask status normalisation',
          status: 'todo', // lowercase
          priority: 'medium', // lowercase
        });

      expect(response.status).toBe(201);
      expect(response.body.status).toBe(TaskStatus.TODO);
      expect(response.body.priority).toBe('MEDIUM');
    });
  });

  describe('Export with Case-Insensitive Status Filtering', () => {
    it('should accept case-insensitive status in export filters', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          projectId,
          status: ['todo', 'In_Progress'], // mixed case
          format: 'CSV',
        });

      expect(response.status).toBe(202);
      expect(response.body.jobId).toBeDefined();
    });
  });

  describe('Error Handling and Validation', () => {
    it('should provide clear error messages for invalid status values', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Task with invalid status',
          status: 'pending', // not a valid status
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('TODO');
      expect(response.body.message).toContain('IN_PROGRESS');
      expect(response.body.message).toContain('IN_REVIEW');
      expect(response.body.message).toContain('COMPLETED');
    });

    it('should handle status with incorrect separators', async () => {
      const authResult = await authManager.getCurrentTokens();

      const response = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Task with hyphenated status',
          status: 'in-progress', // hyphen instead of underscore
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Failed');
    });

    it('should handle empty and null status values appropriately', async () => {
      const authResult = await authManager.getCurrentTokens();

      // Empty string should be rejected
      const emptyResponse = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Task with empty status',
          status: '',
        });

      expect(emptyResponse.status).toBe(400);

      // Null/undefined should use default (TODO)
      const nullResponse = await apiClient
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authResult.accessToken}`)
        .send({
          title: 'Task with null status',
          // status not provided
        });

      expect(nullResponse.status).toBe(201);
      expect(nullResponse.body.status).toBe(TaskStatus.TODO); // Default value
    });
  });
});
