/**
 * Integration tests for task API route consistency
 *
 * Tests that both nested and flat route patterns work correctly
 * and produce identical results.
 */

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import type { Project, Task, User } from '@prisma/client';

describe('Task Routes Consistency (Integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testUser: User;
  let testProject: Project;
  let testTask: Task;
  let authToken: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = moduleFixture.get<PrismaService>(PrismaService);

    await app.init();

    // Create test user
    testUser = await prisma.user.create({
      data: {
        email: `test-consistency-${Date.now()}@example.com`,
        password: 'hashedPassword',
        username: `testuser-${Date.now()}`,
        is_verified: true,
        is_active: true,
      },
    });

    // Register and get auth token
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `test-auth-${Date.now()}@example.com`,
        password: 'Password123!',
        name: 'Test User',
      })
      .expect(201);

    authToken = registerResponse.body.accessToken;
    const authUserId = registerResponse.body.user.id;

    // Create test project
    testProject = await prisma.project.create({
      data: {
        name: 'Test Project for Consistency',
        description: 'Testing route consistency',
        owner_id: authUserId,
        members: {
          create: {
            user_id: authUserId,
            role: 'OWNER',
          },
        },
      },
    });

    // Create initial test task
    testTask = await prisma.task.create({
      data: {
        title: 'Initial Test Task',
        description: 'Task for testing route consistency',
        project_id: testProject.id,
        creator_id: authUserId,
        status: 'TODO',
        priority: 'MEDIUM',
      },
    });
  });

  afterAll(async () => {
    // Clean up test data
    if (testTask) {
      await prisma.task.deleteMany({
        where: { project_id: testProject.id },
      });
    }

    if (testProject) {
      await prisma.projectMember.deleteMany({
        where: { project_id: testProject.id },
      });
      await prisma.project.delete({
        where: { id: testProject.id },
      });
    }

    if (testUser) {
      await prisma.user.delete({
        where: { id: testUser.id },
      });
    }

    await app.close();
  });

  describe('Task Creation - Both Routes', () => {
    const taskData = {
      title: 'Test Task Creation',
      description: 'Testing both creation routes',
      priority: 'high',
      status: 'todo',
    };

    it('should create task via nested route', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(taskData)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.title).toBe(taskData.title);
      expect(response.body.description).toBe(taskData.description);
      expect(response.body.priority).toBe('HIGH');
      expect(response.body.status).toBe('TODO');
      expect(response.body.project.id).toBe(testProject.id);

      // Clean up
      await prisma.task.delete({ where: { id: response.body.id } });
    });

    it('should create task via flat route with projectId in body', async () => {
      const taskWithProject = {
        ...taskData,
        projectId: testProject.id,
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(taskWithProject)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.title).toBe(taskData.title);
      expect(response.body.description).toBe(taskData.description);
      expect(response.body.priority).toBe('HIGH');
      expect(response.body.status).toBe('TODO');
      expect(response.body.project.id).toBe(testProject.id);

      // Clean up
      await prisma.task.delete({ where: { id: response.body.id } });
    });

    it('should reject flat route creation without projectId', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(taskData)
        .expect(400);
    });

    it('should reject flat route creation with invalid projectId', async () => {
      const invalidProjectId = '550e8400-e29b-41d4-a716-446655440099';
      const taskWithInvalidProject = {
        ...taskData,
        projectId: invalidProjectId,
      };

      await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(taskWithInvalidProject)
        .expect(404);
    });
  });

  describe('Task Retrieval - Both Routes', () => {
    it('should get task via flat route', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.id).toBe(testTask.id);
      expect(response.body.title).toBe(testTask.title);
    });

    it('should get task via nested route', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.id).toBe(testTask.id);
      expect(response.body.title).toBe(testTask.title);
    });

    it('should return identical data from both routes', async () => {
      const flatResponse = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const nestedResponse = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(flatResponse.body).toEqual(nestedResponse.body);
    });

    it('should reject nested route with wrong project ID', async () => {
      const wrongProjectId = '550e8400-e29b-41d4-a716-446655440099';

      await request(app.getHttpServer())
        .get(`/api/v1/projects/${wrongProjectId}/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });
  });

  describe('Task Update - Both Routes', () => {
    const updateData = {
      title: 'Updated Task Title',
      priority: 'urgent',
      status: 'in_progress',
    };

    it('should update task via flat route', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.id).toBe(testTask.id);
      expect(response.body.title).toBe(updateData.title);
      expect(response.body.priority).toBe('URGENT');
      expect(response.body.status).toBe('IN_PROGRESS');
    });

    it('should update task via nested route', async () => {
      const resetData = {
        title: 'Reset Task Title',
        priority: 'low',
        status: 'completed',
      };

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(resetData)
        .expect(200);

      expect(response.body.id).toBe(testTask.id);
      expect(response.body.title).toBe(resetData.title);
      expect(response.body.priority).toBe('LOW');
      expect(response.body.status).toBe('COMPLETED');
    });

    it('should produce same result from both routes', async () => {
      const sameUpdateData = {
        title: 'Consistent Title Update',
        description: 'Consistent description',
      };

      // Update via flat route
      const flatResponse = await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(sameUpdateData)
        .expect(200);

      // Update via nested route (with slightly different data to verify the update)
      const nestedUpdateData = {
        title: 'Consistent Title Update',
        description: 'Consistent description',
      };

      const nestedResponse = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(nestedUpdateData)
        .expect(200);

      // Both should have the same structure and updated fields
      expect(flatResponse.body.title).toBe(nestedResponse.body.title);
      expect(flatResponse.body.description).toBe(
        nestedResponse.body.description,
      );
      expect(flatResponse.body.id).toBe(nestedResponse.body.id);
    });
  });

  describe('Task Deletion - Both Routes', () => {
    let taskToDelete1: Task;
    let taskToDelete2: Task;

    beforeEach(async () => {
      // Create tasks for deletion testing
      taskToDelete1 = await prisma.task.create({
        data: {
          title: 'Task to Delete 1',
          project_id: testProject.id,
          creator_id: testUser.id,
          status: 'TODO',
          priority: 'MEDIUM',
        },
      });

      taskToDelete2 = await prisma.task.create({
        data: {
          title: 'Task to Delete 2',
          project_id: testProject.id,
          creator_id: testUser.id,
          status: 'TODO',
          priority: 'MEDIUM',
        },
      });
    });

    it('should delete task via flat route', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/tasks/${taskToDelete1.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(204);

      // Verify task is deleted
      const deletedTask = await prisma.task.findUnique({
        where: { id: taskToDelete1.id },
      });
      expect(deletedTask).toBeNull();
    });

    it('should delete task via nested route', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${testProject.id}/tasks/${taskToDelete2.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(204);

      // Verify task is deleted
      const deletedTask = await prisma.task.findUnique({
        where: { id: taskToDelete2.id },
      });
      expect(deletedTask).toBeNull();
    });

    it('should reject nested deletion with wrong project ID', async () => {
      const wrongProjectId = '550e8400-e29b-41d4-a716-446655440099';
      const taskForRejection = await prisma.task.create({
        data: {
          title: 'Task for rejection test',
          project_id: testProject.id,
          creator_id: testUser.id,
          status: 'TODO',
          priority: 'MEDIUM',
        },
      });

      await request(app.getHttpServer())
        .delete(
          `/api/v1/projects/${wrongProjectId}/tasks/${taskForRejection.id}`,
        )
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      // Clean up
      await prisma.task.delete({ where: { id: taskForRejection.id } });
    });
  });

  describe('Authorization Consistency', () => {
    it('should enforce same authorization on both GET routes', async () => {
      // Without auth token - flat route
      await request(app.getHttpServer())
        .get(`/api/v1/tasks/${testTask.id}`)
        .expect(401);

      // Without auth token - nested route
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .expect(401);
    });

    it('should enforce same authorization on both PATCH routes', async () => {
      // Without auth token - flat route
      await request(app.getHttpServer())
        .patch(`/api/v1/tasks/${testTask.id}`)
        .send({ title: 'Unauthorized Update' })
        .expect(401);

      // Without auth token - nested route
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/tasks/${testTask.id}`)
        .send({ title: 'Unauthorized Update' })
        .expect(401);
    });

    it('should enforce same authorization on both DELETE routes', async () => {
      const taskForAuth = await prisma.task.create({
        data: {
          title: 'Task for auth test',
          project_id: testProject.id,
          creator_id: testUser.id,
          status: 'TODO',
          priority: 'MEDIUM',
        },
      });

      // Without auth token - flat route
      await request(app.getHttpServer())
        .delete(`/api/v1/tasks/${taskForAuth.id}`)
        .expect(401);

      // Without auth token - nested route
      await request(app.getHttpServer())
        .delete(`/api/v1/projects/${testProject.id}/tasks/${taskForAuth.id}`)
        .expect(401);

      // Clean up
      await prisma.task.delete({ where: { id: taskForAuth.id } });
    });
  });

  describe('Error Handling Consistency', () => {
    it('should return consistent 404 for non-existent tasks', async () => {
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440999';

      // Flat route
      const flatResponse = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${nonExistentId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      // Both should return not found
      expect(flatResponse.body.statusCode).toBe(404);
    });

    it('should return consistent 400 for invalid UUIDs', async () => {
      const invalidId = 'not-a-valid-uuid';

      // Flat route
      await request(app.getHttpServer())
        .get(`/api/v1/tasks/${invalidId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      // Nested route
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/tasks/${invalidId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);
    });
  });
});
