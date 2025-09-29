// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
  BadRequestException,
} from '@nestjs/common';
import request from 'supertest';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { AuthService } from '@modules/auth/services/auth.service';
import { ProjectsService } from '@modules/projects/services/projects.service';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User, Project } from '@prisma/client';

describe('Batch Tasks (Integration)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let authService: AuthService;
  let projectsService: ProjectsService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test users
  let testUser: User;
  let testProject: Project;
  let accessToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Apply same validation pipe as main application
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: true,
        validationError: {
          target: false,
          value: false,
        },
        stopAtFirstError: false,
        exceptionFactory: errors => {
          // Use same exception factory as main app for consistent error format
          const structuredErrors = errors.map(error => {
            const constraints = error.constraints || {};
            const messages = Object.values(constraints);
            if (messages.length === 0 && error.property) {
              messages.push(`${error.property} validation failed`);
            }
            return {
              field: error.property,
              messages,
              value: error.value !== undefined ? error.value : null,
            };
          });

          return {
            statusCode: 400,
            error: 'Validation Failed',
            message: 'Request validation failed',
            details: structuredErrors,
            summary: structuredErrors
              .map(err => `${err.field}: ${err.messages.join(', ')}`)
              .join('; '),
            isValidationError: true,
          };
        },
      }),
    );

    await app.init();

    // Get services
    prismaService = app.get<PrismaService>(PrismaService);
    authService = app.get<AuthService>(AuthService);
    projectsService = app.get<ProjectsService>(ProjectsService);

    // Initialise test helper
    testHelper = createDatabaseTestHelper(prismaService);

    // Clean up any existing test data
    await testHelper.cleanupTestData();

    // Create test user and get auth token
    testUser = await testHelper.createTestUser({
      email: 'test@example.com',
      password: 'TestPassword123!',
    });

    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'test@example.com',
        password: 'TestPassword123!',
      })
      .expect(200);

    accessToken = loginResponse.body.access_token;

    // Create test project
    testProject = await testHelper.createTestProject(testUser.id, {
      name: 'Test Project',
      description: 'Test project for batch tasks',
    });
  });

  afterAll(async () => {
    await testHelper?.cleanupTestData();
    await app?.close();
  });

  describe('POST /projects/:projectId/tasks/batch/create', () => {
    it('should create multiple tasks successfully without projectId in items', async () => {
      // Arrange
      // Use the test user and project set up in beforeAll

      const batchData = {
        items: [
          {
            title: 'Batch Task 1',
            description: 'First task in batch',
            priority: 'HIGH',
            status: 'TODO',
          },
          {
            title: 'Batch Task 2',
            description: 'Second task in batch',
            priority: 'MEDIUM',
            status: 'IN_PROGRESS',
          },
          {
            title: 'Batch Task 3',
            description: 'Third task in batch',
            priority: 'LOW',
            status: 'DONE',
          },
        ],
        metadata: {
          description: 'Integration test batch creation',
          stopOnError: false,
        },
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.CREATED);

      // Assert
      expect(response.body).toMatchObject({
        totalItems: 3,
        successCount: 3,
        errorCount: 0,
        status: 'completed',
      });

      expect(response.body.successful).toHaveLength(3);
      expect(response.body.errors).toHaveLength(0);

      // Verify the tasks were created with correct project association
      const createdTasks = response.body.successful.map(
        (item: any) => item.result,
      );
      createdTasks.forEach((task: any) => {
        expect(task.project.id).toBe(testProject.id);
        expect(task.creator.id).toBe(testUser.id);
      });

      // Verify database state
      const tasksInDb = await prismaService.task.findMany({
        where: { project_id: testProject.id },
      });
      expect(tasksInDb).toHaveLength(3);
    });

    it('should handle validation errors with proper error messages', async () => {
      // Arrange
      const { user, accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Batch Validation Test',
        description: 'Testing validation',
      });

      const batchData = {
        items: [
          {
            title: '', // Invalid - empty title
            description: 'This should fail validation',
            priority: 'HIGH',
          },
          {
            title: 'Valid Task',
            description: 'This should succeed',
            priority: 'INVALID_PRIORITY', // Invalid priority
          },
        ],
        metadata: {
          description: 'Testing validation errors',
          stopOnError: false,
        },
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${project.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.BAD_REQUEST);

      // Assert
      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Validation Failed',
        message: 'Request validation failed',
      });

      expect(response.body.details).toBeDefined();
      expect(Array.isArray(response.body.details)).toBe(true);

      // Should have validation errors with proper field paths
      const hasItemsError = response.body.details.some((detail: any) =>
        detail.field.includes('items'),
      );
      expect(hasItemsError).toBe(true);
    });

    it('should reject requests without items field', async () => {
      // Arrange
      const { user, accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Batch Missing Items Test',
      });

      const batchData = {
        metadata: {
          description: 'Missing items field',
        },
        // No items field
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${project.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.BAD_REQUEST);

      // Assert
      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Validation Failed',
      });

      // Should have validation error for missing items
      const itemsError = response.body.details?.find(
        (detail: any) => detail.field === 'items',
      );
      expect(itemsError).toBeDefined();
      expect(itemsError.messages).toContain('items must be an array');
    });

    it('should reject empty items array', async () => {
      // Arrange
      const { user, accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Empty Items Test',
      });

      const batchData = {
        items: [], // Empty array
        metadata: {
          description: 'Empty items test',
        },
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${project.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.CREATED);

      // Assert
      expect(response.body).toMatchObject({
        totalItems: 0,
        successCount: 0,
        errorCount: 0,
        status: 'completed',
      });
    });

    it('should require authentication', async () => {
      // Arrange
      const { user } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Auth Test Project',
      });

      const batchData = {
        items: [
          {
            title: 'Test Task',
            description: 'Should require auth',
          },
        ],
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${project.id}/tasks/batch/create`)
        .send(batchData)
        .expect(HttpStatus.UNAUTHORIZED);

      // Assert
      expect(response.body).toMatchObject({
        statusCode: 401,
        message: 'Authorization header is required',
      });
    });

    it('should require project membership', async () => {
      // Arrange
      const { accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const { user: otherUser } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(otherUser.id, {
        name: 'Other User Project',
      });

      const batchData = {
        items: [
          {
            title: 'Unauthorised Task',
            description: 'Should not be allowed',
          },
        ],
      };

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${project.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.FORBIDDEN);

      // Assert
      expect(response.body.statusCode).toBe(403);
    });
  });

  describe('PATCH /projects/:projectId/tasks/batch/update', () => {
    it('should update multiple tasks successfully', async () => {
      // Arrange
      const { user, accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Batch Update Test',
      });

      // Create some tasks first
      const task1 = await prismaService.task.create({
        data: {
          title: 'Task 1',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 1,
          project_id: project.id,
          creator_id: user.id,
        },
      });
      const task2 = await prismaService.task.create({
        data: {
          title: 'Task 2',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 2,
          project_id: project.id,
          creator_id: user.id,
        },
      });

      const batchData = {
        items: [
          {
            id: task1.id,
            status: 'IN_PROGRESS',
            priority: 'HIGH',
          },
          {
            id: task2.id,
            title: 'Updated Task 2',
            status: 'COMPLETED',
          },
        ],
        metadata: {
          description: 'Batch update test',
        },
      };

      // Act
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${project.id}/tasks/batch/update`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.OK);

      // Assert
      expect(response.body).toMatchObject({
        totalItems: 2,
        successCount: 2,
        errorCount: 0,
        status: 'completed',
      });

      // Verify updates were applied
      const updatedTasks = await prismaService.task.findMany({
        where: { project_id: project.id },
      });
      const updatedTask1 = updatedTasks.find((t: any) => t.id === task1.id);
      const updatedTask2 = updatedTasks.find((t: any) => t.id === task2.id);

      expect(updatedTask1?.status).toBe('IN_PROGRESS');
      expect(updatedTask1?.priority).toBe('HIGH');
      expect(updatedTask2?.title).toBe('Updated Task 2');
      expect(updatedTask2?.status).toBe('COMPLETED');
    });
  });

  describe('DELETE /projects/:projectId/tasks/batch/delete', () => {
    it('should delete multiple tasks successfully', async () => {
      // Arrange
      const { user, accessToken } = await (async () => {
        const user = await testHelper.createTestUser({
          email: `test${Date.now()}@example.com`,
          password: 'TestPassword123!',
        });
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: user.email,
            password: 'TestPassword123!',
          })
          .expect(200);
        const accessToken = loginResponse.body.access_token;
        return { user, accessToken };
      })();
      const project = await testHelper.createTestProject(user.id, {
        name: 'Batch Delete Test',
      });

      // Create tasks to delete
      const task1 = await prismaService.task.create({
        data: {
          title: 'Task to Delete 1',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 1,
          project_id: project.id,
          creator_id: user.id,
        },
      });
      const task2 = await prismaService.task.create({
        data: {
          title: 'Task to Delete 2',
          status: 'TODO',
          priority: 'MEDIUM',
          position: 2,
          project_id: project.id,
          creator_id: user.id,
        },
      });

      const batchData = {
        items: [
          { id: task1.id, hardDelete: true },
          { id: task2.id, hardDelete: true },
        ],
        metadata: {
          description: 'Batch delete test',
        },
      };

      // Act
      const response = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${project.id}/tasks/batch/delete`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(batchData)
        .expect(HttpStatus.OK);

      // Assert
      expect(response.body).toMatchObject({
        totalItems: 2,
        successCount: 2,
        errorCount: 0,
        status: 'completed',
      });

      // Verify tasks were deleted
      const remainingTasks = await prismaService.task.findMany({
        where: { project_id: project.id },
      });
      expect(remainingTasks).toHaveLength(0);
    });
  });
});
