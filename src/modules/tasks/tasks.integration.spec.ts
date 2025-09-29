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
import type { User, Project, Task } from '@prisma/client';

interface TaskResponse {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  position: number;
  dueDate: string | null;
  completedAt: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  projectId: string;
  assigneeId: string | null;
  creatorId: string;
  project: {
    id: string;
    name: string;
    color: string;
  };
  assignee: {
    id: string;
    email: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
  } | null;
  creator: {
    id: string;
    email: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
  };
  commentCount: number;
  tagCount: number;
}

interface AuthResponse {
  accessToken: string;
}

describe('Tasks Integration Tests', () => {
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

    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    testHelper = createDatabaseTestHelper(prismaService);
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Add small delay to ensure database transactions are committed
    await new Promise(resolve => setTimeout(resolve, 50));

    // Create test users with unique emails to avoid conflicts
    testUser = await testHelper.createTestUser({
      firstName: 'Test',
      lastName: 'User',
    });

    otherUser = await testHelper.createTestUser({
      firstName: 'Other',
      lastName: 'User',
    });

    // Get access tokens for both users
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);

    const loginResponseBody = loginResponse.body as AuthResponse;
    accessToken = loginResponseBody.accessToken;

    const otherLoginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: otherUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);

    const otherLoginResponseBody = otherLoginResponse.body as AuthResponse;
    otherAccessToken = otherLoginResponseBody.accessToken;

    // Create test projects
    testProject = await prismaService.project.create({
      data: {
        name: 'Test Project',
        description: 'A test project for task tests',
        color: '#3b82f6',
        owner_id: testUser.id,
      },
    });

    otherProject = await prismaService.project.create({
      data: {
        name: 'Other Project',
        description: 'Another project for testing access control',
        color: '#10b981',
        owner_id: otherUser.id,
      },
    });
  });

  afterAll(async () => {
    await testHelper.cleanupTestData();
    await app.close();
  });

  describe('POST /projects/:projectId/tasks', () => {
    it('should create a new task successfully', async () => {
      const createTaskDto = {
        title: 'New Task',
        description: 'A new task for testing',
        priority: 'HIGH',
        dueDate: '2024-02-15T23:59:59.000Z',
        position: 1.5,
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(201);

      const responseBody = response.body as TaskResponse;
      expect(responseBody).toMatchObject({
        title: createTaskDto.title,
        description: createTaskDto.description,
        priority: createTaskDto.priority,
        position: createTaskDto.position,
        status: 'TODO',
        isArchived: false,
      });

      expect(responseBody.project).toMatchObject({
        id: testProject.id,
        name: testProject.name,
        color: testProject.color,
      });

      expect(responseBody.creator).toMatchObject({
        id: testUser.id,
        email: testUser.email,
      });

      expect(responseBody.dueDate).toBe(createTaskDto.dueDate);
      expect(responseBody.assignee).toBeNull();
      expect(responseBody.commentCount).toBe(0);
      expect(responseBody.tagCount).toBe(0);
    });

    it('should create task with assignee if specified', async () => {
      // Add otherUser as project member first
      await prismaService.projectMember.create({
        data: {
          user_id: otherUser.id,
          project_id: testProject.id,
          role: 'MEMBER',
        },
      });

      const createTaskDto = {
        title: 'Assigned Task',
        assigneeId: otherUser.id,
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(201);

      const responseBody = response.body as TaskResponse;
      expect(responseBody.assignee).toMatchObject({
        id: otherUser.id,
        email: otherUser.email,
      });
    });

    it('should return 400 if assignee is not a project member', async () => {
      const createTaskDto = {
        title: 'Invalid Assignment',
        assigneeId: otherUser.id, // otherUser is not a member
      };

      await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(400);
    });

    it('should return 403 if user lacks project access', async () => {
      const createTaskDto = {
        title: 'Unauthorized Task',
      };

      await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .send(createTaskDto)
        .expect(403);
    });

    it('should return 403 for non-existent project', async () => {
      const createTaskDto = {
        title: 'Task for Non-existent Project',
      };

      const response = await request(app.getHttpServer())
        .post('/projects/00000000-0000-0000-0000-000000000000/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(403);

      expect(response.body.message).toBe(
        'You do not have access to this project',
      );
    });

    it('should create a task with specified status', async () => {
      const createTaskDto = {
        title: 'Task In Progress',
        status: 'IN_PROGRESS',
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(201);

      const responseBody = response.body as TaskResponse;
      expect(responseBody).toMatchObject({
        title: createTaskDto.title,
        status: 'IN_PROGRESS',
        priority: 'MEDIUM', // Default priority
        isArchived: false,
      });
      expect(responseBody.project).toMatchObject({
        id: testProject.id,
        name: testProject.name,
        color: testProject.color,
      });
    });

    it('should create a task with default TODO status when not specified', async () => {
      const createTaskDto = {
        title: 'Task Without Status',
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(201);

      const responseBody = response.body as TaskResponse;
      expect(responseBody).toMatchObject({
        title: createTaskDto.title,
        status: 'TODO', // Should default to TODO
        priority: 'MEDIUM', // Default priority
        isArchived: false,
      });
    });

    it('should validate task data', async () => {
      const invalidTaskDto = {
        title: '', // Empty title should fail validation
        priority: 'INVALID_PRIORITY',
        dueDate: 'invalid-date',
      };

      await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidTaskDto)
        .expect(400);
    });

    it('should validate status field with invalid value', async () => {
      const invalidTaskDto = {
        title: 'Valid Title',
        status: 'INVALID_STATUS',
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidTaskDto)
        .expect(400);

      expect(response.body.message).toContain(
        'Status must be one of: TODO, IN_PROGRESS, IN_REVIEW, COMPLETED',
      );
    });
  });

  describe('GET /projects/:projectId/tasks', () => {
    let testTasks: Task[];

    beforeEach(async () => {
      // Create test tasks
      testTasks = await Promise.all([
        prismaService.task.create({
          data: {
            title: 'Task 1',
            description: 'First task',
            priority: 'HIGH',
            position: 1,
            project_id: testProject.id,
            creator_id: testUser.id,
            assignee_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Task 2',
            description: 'Second task',
            priority: 'MEDIUM',
            position: 2,
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Archived Task',
            priority: 'LOW',
            position: 3,
            is_archived: true,
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
      ]);
    });

    it('should return all non-archived tasks for project', async () => {
      const response = await request(app.getHttpServer())
        .get(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toHaveLength(2); // Archived task excluded
      expect(response.body[0]!.title).toBe('Task 1');
      expect(response.body[1]!.title).toBe('Task 2');

      // Verify task structure
      expect(response.body[0]!).toMatchObject({
        title: 'Task 1',
        description: 'First task',
        priority: 'HIGH',
        status: 'TODO',
        position: 1,
        isArchived: false,
      });

      expect(response.body[0]!.project).toBeDefined();
      expect(response.body[0]!.creator).toBeDefined();
      expect(response.body[0]!.assignee).toBeDefined();
    });

    it('should include archived tasks when requested', async () => {
      const response = await request(app.getHttpServer())
        .get(`/projects/${testProject.id}/tasks?includeArchived=true`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const responseBody = response.body as TaskResponse[];
      expect(responseBody).toHaveLength(3); // All tasks included
      expect(responseBody.some(task => task.title === 'Archived Task')).toBe(
        true,
      );
    });

    it('should return 403 for unauthorized project access', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should return 403 for non-existent project', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects/00000000-0000-0000-0000-000000000000/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      expect(response.body.message).toBe(
        'You do not have access to this project',
      );
    });
  });

  describe('GET /tasks/:id', () => {
    let testTask: Task;

    beforeEach(async () => {
      testTask = await prismaService.task.create({
        data: {
          title: 'Test Task',
          description: 'A task for GET testing',
          priority: 'MEDIUM',
          status: 'IN_PROGRESS',
          position: 1,
          due_date: new Date('2024-02-15T23:59:59Z'),
          project_id: testProject.id,
          creator_id: testUser.id,
          assignee_id: testUser.id,
        },
      });
    });

    it('should return task by ID', async () => {
      const response = await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const responseBody = response.body as TaskResponse;
      expect(responseBody).toMatchObject({
        id: testTask.id,
        title: 'Test Task',
        description: 'A task for GET testing',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        position: 1,
      });

      expect(responseBody.project).toMatchObject({
        id: testProject.id,
        name: testProject.name,
      });

      expect(responseBody.dueDate).toBe('2024-02-15T23:59:59.000Z');
    });

    it('should return 404 for non-existent task', async () => {
      await request(app.getHttpServer())
        .get('/tasks/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should return 403 if user lacks project access', async () => {
      await request(app.getHttpServer())
        .get(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });
  });

  describe('PATCH /tasks/:id', () => {
    let testTask: Task;

    beforeEach(async () => {
      testTask = await prismaService.task.create({
        data: {
          title: 'Original Task',
          description: 'Original description',
          priority: 'MEDIUM',
          status: 'TODO',
          position: 1,
          project_id: testProject.id,
          creator_id: testUser.id,
        },
      });
    });

    it('should update task successfully', async () => {
      const updateDto = {
        title: 'Updated Task',
        description: 'Updated description',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
      };

      const response = await request(app.getHttpServer())
        .patch(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateDto)
        .expect(200);

      expect(response.body).toMatchObject({
        title: 'Updated Task',
        description: 'Updated description',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
      });
    });

    it('should set completedAt when status changes to COMPLETED', async () => {
      const updateDto = {
        status: 'COMPLETED',
      };

      const response = await request(app.getHttpServer())
        .patch(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateDto)
        .expect(200);

      const responseBody = response.body as TaskResponse;
      expect(responseBody.status).toBe('COMPLETED');
      expect(responseBody.completedAt).toBeTruthy();
      expect(new Date(responseBody.completedAt!)).toBeInstanceOf(Date);
    });

    it('should validate update data', async () => {
      const invalidUpdateDto = {
        title: '', // Empty title
        priority: 'INVALID',
        status: 'INVALID_STATUS',
      };

      await request(app.getHttpServer())
        .patch(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidUpdateDto)
        .expect(400);
    });
  });

  describe('PATCH /tasks/:id/assign', () => {
    let testTask: Task;

    beforeEach(async () => {
      testTask = await prismaService.task.create({
        data: {
          title: 'Task to Assign',
          project_id: testProject.id,
          creator_id: testUser.id,
        },
      });

      // Add otherUser as project member
      await prismaService.projectMember.create({
        data: {
          user_id: otherUser.id,
          project_id: testProject.id,
          role: 'MEMBER',
        },
      });
    });

    it('should assign task to user', async () => {
      const assignDto = {
        assigneeId: otherUser.id,
      };

      const response = await request(app.getHttpServer())
        .patch(`/tasks/${testTask.id}/assign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(assignDto)
        .expect(200);

      const responseBody = response.body as TaskResponse;
      expect(responseBody.assignee).toMatchObject({
        id: otherUser.id,
        email: otherUser.email,
      });
    });

    it('should unassign task', async () => {
      // First assign the task
      await prismaService.task.update({
        where: { id: testTask.id },
        data: { assignee_id: otherUser.id },
      });

      const unassignDto = {
        assigneeId: null,
      };

      const response = await request(app.getHttpServer())
        .patch(`/tasks/${testTask.id}/assign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(unassignDto)
        .expect(200);

      const responseBody = response.body as TaskResponse;
      expect(responseBody.assignee).toBeNull();
    });
  });

  describe('DELETE /tasks/:id', () => {
    let testTask: Task;

    beforeEach(async () => {
      testTask = await prismaService.task.create({
        data: {
          title: 'Task to Delete',
          project_id: testProject.id,
          creator_id: testUser.id,
        },
      });
    });

    it('should delete task permanently', async () => {
      await request(app.getHttpServer())
        .delete(`/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Verify task is deleted
      const deletedTask = await prismaService.task.findUnique({
        where: { id: testTask.id },
      });

      expect(deletedTask).toBeNull();
    });

    it('should return 404 for non-existent task', async () => {
      await request(app.getHttpServer())
        .delete('/tasks/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });
  });

  describe('PATCH /projects/:projectId/tasks/bulk - Bulk Update Tasks', () => {
    let testTasks: Task[];

    beforeEach(async () => {
      // Create multiple test tasks for bulk operations
      testTasks = await Promise.all([
        prismaService.task.create({
          data: {
            title: 'Bulk Test Task 1',
            description: 'First task for bulk update',
            priority: 'MEDIUM',
            status: 'TODO',
            position: 1,
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Bulk Test Task 2',
            description: 'Second task for bulk update',
            priority: 'LOW',
            status: 'TODO',
            position: 2,
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Bulk Test Task 3',
            description: 'Third task for bulk update',
            priority: 'HIGH',
            status: 'IN_PROGRESS',
            position: 3,
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
      ]);
    });

    it('should bulk update multiple tasks successfully', async () => {
      const bulkUpdateDto = {
        updates: [
          {
            taskId: testTasks[0]!.id,
            updateData: {
              status: 'IN_PROGRESS',
              priority: 'HIGH',
            },
          },
          {
            taskId: testTasks[1]!.id,
            updateData: {
              title: 'Updated Bulk Task 2',
              status: 'COMPLETED',
            },
          },
        ],
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkUpdateDto)
        .expect(200);

      expect(response.body).toMatchObject({
        totalProcessed: 2,
        successCount: 2,
        failureCount: 0,
      });

      expect(response.body.results).toHaveLength(2);
      expect(response.body.results[0]).toMatchObject({
        taskId: testTasks[0]!.id,
        success: true,
      });
      expect(response.body.results[1]).toMatchObject({
        taskId: testTasks[1]!.id,
        success: true,
      });

      // Verify the updates were applied
      const updatedTask1 = await prismaService.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      expect(updatedTask1).toMatchObject({
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      });

      const updatedTask2 = await prismaService.task.findUnique({
        where: { id: testTasks[1]!.id },
      });
      expect(updatedTask2).toMatchObject({
        title: 'Updated Bulk Task 2',
        status: 'COMPLETED',
      });
    });

    it('should handle partial success when some tasks fail', async () => {
      const bulkUpdateDto = {
        updates: [
          {
            taskId: testTasks[0]!.id,
            updateData: {
              status: 'COMPLETED',
            },
          },
          {
            taskId: '00000000-0000-0000-0000-000000000000', // Non-existent task
            updateData: {
              status: 'IN_PROGRESS',
            },
          },
          {
            taskId: testTasks[1]!.id,
            updateData: {
              priority: 'HIGH',
            },
          },
        ],
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkUpdateDto)
        .expect(200);

      expect(response.body).toMatchObject({
        totalProcessed: 3,
        successCount: 2,
        failureCount: 1,
      });

      // Find the failed result
      const failedResult = response.body.results.find(
        (result: any) => !result.success,
      );
      expect(failedResult).toMatchObject({
        taskId: '00000000-0000-0000-0000-000000000000',
        success: false,
        error: expect.any(String),
      });
    });

    it('should return 400 for invalid bulk update data', async () => {
      const invalidBulkUpdateDto = {
        updates: [
          {
            taskId: 'invalid-uuid',
            updateData: {
              status: 'INVALID_STATUS',
            },
          },
        ],
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidBulkUpdateDto)
        .expect(400);

      expect(response.body.message).toContain('taskId must be a valid UUID');
    });

    it('should return 400 for empty updates array', async () => {
      const emptyBulkUpdateDto = {
        updates: [],
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(emptyBulkUpdateDto)
        .expect(400);

      expect(response.body.message).toContain(
        'At least one task update must be provided',
      );
    });

    it('should return 400 for too many updates', async () => {
      const tooManyUpdates = Array.from({ length: 51 }, (_, i) => ({
        taskId: `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
        updateData: { title: `Task ${i}` },
      }));

      const bulkUpdateDto = {
        updates: tooManyUpdates,
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkUpdateDto)
        .expect(400);

      expect(response.body.message).toContain(
        'Maximum 50 tasks can be updated in a single bulk operation',
      );
    });

    it('should return 403 for unauthorised project access', async () => {
      const bulkUpdateDto = {
        updates: [
          {
            taskId: testTasks[0]!.id,
            updateData: {
              status: 'COMPLETED',
            },
          },
        ],
      };

      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .send(bulkUpdateDto)
        .expect(403);
    });
  });

  describe('DELETE /projects/:projectId/tasks/bulk - Bulk Delete Tasks', () => {
    let testTasks: Task[];

    beforeEach(async () => {
      // Create multiple test tasks for bulk deletion
      testTasks = await Promise.all([
        prismaService.task.create({
          data: {
            title: 'Delete Test Task 1',
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Delete Test Task 2',
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Delete Test Task 3',
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
        prismaService.task.create({
          data: {
            title: 'Delete Test Task 4',
            project_id: testProject.id,
            creator_id: testUser.id,
          },
        }),
      ]);
    });

    it('should bulk delete multiple tasks successfully', async () => {
      const taskIdsToDelete = [testTasks[0]!.id, testTasks[1]!.id, testTasks[2]!.id];
      const bulkDeleteDto = {
        taskIds: taskIdsToDelete,
      };

      const response = await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(200);

      expect(response.body).toMatchObject({
        totalProcessed: 3,
        successCount: 3,
        failureCount: 0,
      });

      expect(response.body.results).toHaveLength(3);
      response.body.results.forEach((result: any) => {
        expect(result).toMatchObject({
          success: true,
        });
        expect(taskIdsToDelete).toContain(result.taskId);
      });

      // Verify the tasks were deleted
      for (const taskId of taskIdsToDelete) {
        const deletedTask = await prismaService.task.findUnique({
          where: { id: taskId },
        });
        expect(deletedTask).toBeNull();
      }

      // Verify remaining task still exists
      const remainingTask = await prismaService.task.findUnique({
        where: { id: testTasks[3]!.id },
      });
      expect(remainingTask).toBeTruthy();
    });

    it('should handle partial success when some tasks fail to delete', async () => {
      const bulkDeleteDto = {
        taskIds: [
          testTasks[0]!.id,
          '00000000-0000-0000-0000-000000000000', // Non-existent task
          testTasks[1]!.id,
        ],
      };

      const response = await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(200);

      expect(response.body).toMatchObject({
        totalProcessed: 3,
        successCount: 2,
        failureCount: 1,
      });

      // Find the failed result
      const failedResult = response.body.results.find(
        (result: any) => !result.success,
      );
      expect(failedResult).toMatchObject({
        taskId: '00000000-0000-0000-0000-000000000000',
        success: false,
        error: expect.any(String),
      });

      // Verify successful deletions
      const deletedTask1 = await prismaService.task.findUnique({
        where: { id: testTasks[0]!.id },
      });
      expect(deletedTask1).toBeNull();

      const deletedTask2 = await prismaService.task.findUnique({
        where: { id: testTasks[1]!.id },
      });
      expect(deletedTask2).toBeNull();
    });

    it('should return 400 for invalid task IDs', async () => {
      const bulkDeleteDto = {
        taskIds: ['invalid-uuid', 'another-invalid-uuid'],
      };

      const response = await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(400);

      expect(response.body.message).toContain(
        'Each task ID must be a valid UUID format',
      );
    });

    it('should return 400 for empty taskIds array', async () => {
      const bulkDeleteDto = {
        taskIds: [],
      };

      const response = await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(400);

      expect(response.body.message).toContain(
        'At least one task ID must be provided',
      );
    });

    it('should return 400 for too many task IDs', async () => {
      const tooManyTaskIds = Array.from(
        { length: 51 },
        (_, i) => `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
      );

      const bulkDeleteDto = {
        taskIds: tooManyTaskIds,
      };

      const response = await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(400);

      expect(response.body.message).toContain(
        'Maximum 50 tasks can be deleted in a single bulk operation',
      );
    });

    it('should return 403 for unauthorised project access', async () => {
      const bulkDeleteDto = {
        taskIds: [testTasks[0]!.id],
      };

      await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}/tasks/bulk`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .send(bulkDeleteDto)
        .expect(403);
    });

    it('should return 403 for non-existent project', async () => {
      const bulkDeleteDto = {
        taskIds: [testTasks[0]!.id],
      };

      const response = await request(app.getHttpServer())
        .delete('/projects/00000000-0000-0000-0000-000000000000/tasks/bulk')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(bulkDeleteDto)
        .expect(403);

      expect(response.body.message).toBe(
        'You do not have access to this project',
      );
    });
  });

  describe('Authentication', () => {
    it('should return 401 for requests without token', async () => {
      await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .send({ title: 'Unauthorized Task' })
        .expect(401);
    });

    it('should return 401 for invalid token', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${testProject.id}/tasks`)
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });

  describe('GET /api/v1/tasks - Cross-Project Task Listing', () => {
    let secondProject: Project;
    let secondProjectTask: Task;
    let thirdUser: User;
    let thirdUserProject: Project;
    let thirdAccessToken: string;

    beforeAll(async () => {
      // Create a second project for the main user
      secondProject = await databaseHelper.createProject({
        name: 'Second Test Project',
        description: 'Another project for testing',
        color: '#ff5722',
        owner_id: testUser.id,
      });

      // Create a task in the second project
      secondProjectTask = await databaseHelper.createTask({
        title: 'Task in Second Project',
        description: 'A task in the second project',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        position: 1,
        project_id: secondProject.id,
        creator_id: testUser.id,
        assignee_id: testUser.id,
      });

      // Create a third user with their own project
      thirdUser = await databaseHelper.createUser({
        email: 'third@example.com',
        username: 'thirduser',
        first_name: 'Third',
        last_name: 'User',
        password: 'hashedpassword',
        is_verified: true,
      });

      thirdUserProject = await databaseHelper.createProject({
        name: 'Third User Project',
        description: 'Project owned by third user',
        color: '#9c27b0',
        owner_id: thirdUser.id,
      });

      await databaseHelper.createTask({
        title: 'Third User Task',
        description: 'Task only accessible to third user',
        status: 'TODO',
        priority: 'MEDIUM',
        position: 1,
        project_id: thirdUserProject.id,
        creator_id: thirdUser.id,
      });

      // Get access token for third user
      const loginResponse = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'third@example.com',
          password: 'SecurePassword123!',
        });
      thirdAccessToken = loginResponse.body.access_token;
    });

    it('should return tasks from all accessible projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('tasks');
      expect(response.body).toHaveProperty('meta');
      expect(response.body).toHaveProperty('filters_applied');

      // Should have tasks from both projects
      expect(response.body.tasks).toHaveLength(2);

      const taskTitles = response.body.tasks.map((task: any) => task.title);
      expect(taskTitles).toContain(testTasks[0]!.title);
      expect(taskTitles).toContain('Task in Second Project');

      // Verify project information is included
      const projectIds = response.body.tasks.map((task: any) => task.project.id);
      expect(projectIds).toContain(testProject.id);
      expect(projectIds).toContain(secondProject.id);
    });

    it('should filter tasks by status across all projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?status=IN_PROGRESS')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.tasks[0].title).toBe('Task in Second Project');
      expect(response.body.tasks[0].status).toBe('IN_PROGRESS');
      expect(response.body.filters_applied).toHaveProperty('status');
    });

    it('should filter tasks by priority across all projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?priority=HIGH')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.tasks[0].title).toBe('Task in Second Project');
      expect(response.body.tasks[0].priority).toBe('HIGH');
    });

    it('should support pagination across all projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?limit=1&page=1')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.meta.limit).toBe(1);
      expect(response.body.meta.page).toBe(1);
      expect(response.body.meta.total).toBe(2);
      expect(response.body.meta.has_next).toBe(true);
    });

    it('should only return tasks from accessible projects', async () => {
      // Third user should only see their own project's tasks
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${thirdAccessToken}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.tasks[0].title).toBe('Third User Task');
      expect(response.body.tasks[0].project.id).toBe(thirdUserProject.id);
    });

    it('should return empty array when user has no accessible projects', async () => {
      // Create a user with no projects
      const isolatedUser = await databaseHelper.createUser({
        email: 'isolated@example.com',
        username: 'isolateduser',
        first_name: 'Isolated',
        last_name: 'User',
        password: 'hashedpassword',
        is_verified: true,
      });

      const loginResponse = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'isolated@example.com',
          password: 'SecurePassword123!',
        });

      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${loginResponse.body.access_token}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(0);
      expect(response.body.meta.total).toBe(0);
    });

    it('should include project membership for member access', async () => {
      // Add third user as a member to the main project
      await databaseHelper.createProjectMember({
        project_id: testProject.id,
        user_id: thirdUser.id,
        role: 'MEMBER',
      });

      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${thirdAccessToken}`)
        .expect(200);

      // Should now see tasks from both their own project and the one they're a member of
      expect(response.body.tasks).toHaveLength(2);

      const projectIds = response.body.tasks.map((task: any) => task.project.id);
      expect(projectIds).toContain(thirdUserProject.id);
      expect(projectIds).toContain(testProject.id);
    });

    it('should handle search across all projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?search=Second')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.tasks).toHaveLength(1);
      expect(response.body.tasks[0].title).toContain('Second');
      expect(response.body.filters_applied.search).toBe('Second');
    });

    it('should require authentication', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .expect(401);
    });

    it('should reject invalid tokens', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });
});
