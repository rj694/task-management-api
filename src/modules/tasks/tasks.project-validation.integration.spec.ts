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
import type { User, Project } from '@prisma/client';

interface AuthResponse {
  accessToken: string;
}

/**
 * Integration tests for task creation project validation
 *
 * These tests specifically target the missing projectId validation issue where
 * POST /api/v1/tasks without projectId returns 500 instead of 400.
 *
 * Test Coverage:
 * - Flat endpoint validation (`POST /api/v1/tasks`)
 * - Project-scoped endpoint validation (`POST /projects/:projectId/tasks`)
 * - Edge cases with malformed projectId values
 * - Proper error response formats and status codes
 */
describe('Tasks Project Validation Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user and project data
  let testUser: User;
  let testProject: Project;
  let accessToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure global pipes to match production setup exactly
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

    // Create test user with unique email to avoid conflicts
    testUser = await testHelper.createTestUser({
      firstName: 'Test',
      lastName: 'User',
    });

    // Get access token for authentication
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);

    const loginResponseBody = loginResponse.body as AuthResponse;
    accessToken = loginResponseBody.accessToken;

    // Create test project for successful validation tests
    testProject = await prismaService.project.create({
      data: {
        name: 'Test Project',
        description: 'A test project for validation tests',
        color: '#3b82f6',
        owner_id: testUser.id,
      },
    });
  });

  afterAll(async () => {
    await testHelper.cleanupTestData();
    await app.close();
  });

  describe('POST /api/v1/tasks - Flat Endpoint Validation', () => {
    describe('Missing projectId Validation', () => {
      it('should return 400 (not 500) when projectId is missing from request body', async () => {
        const createTaskDto = {
          title: 'Task Without Project ID',
          description: 'This task is missing the required projectId field',
          priority: 'HIGH',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400); // Should be 400 Bad Request, not 500 Internal Server Error

        // Verify error response structure
        expect(response.body).toHaveProperty('message');
        expect(response.body).toHaveProperty('error');
        expect(response.body).toHaveProperty('statusCode', 400);

        // Verify error message mentions projectId requirement
        expect(response.body.message).toContain('projectId');
        expect(response.body.message).toContain('required');
      });

      it('should return 400 when projectId is null', async () => {
        const createTaskDto = {
          title: 'Task With Null Project ID',
          projectId: null,
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
        expect(response.body.message).toContain('projectId');
      });

      it('should return 400 when projectId is undefined', async () => {
        const createTaskDto = {
          title: 'Task With Undefined Project ID',
          projectId: undefined,
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
        expect(response.body.message).toContain('projectId');
      });

      it('should return 400 when projectId is empty string', async () => {
        const createTaskDto = {
          title: 'Task With Empty Project ID',
          projectId: '',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
        expect(response.body.message).toContain('projectId');
      });
    });

    describe('Invalid projectId Format Validation', () => {
      it('should return 400 when projectId is not a valid UUID', async () => {
        const createTaskDto = {
          title: 'Task With Invalid UUID',
          projectId: 'invalid-uuid-format',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
        expect(response.body.message).toContain('UUID');
      });

      it('should return 400 when projectId is a number instead of string', async () => {
        const createTaskDto = {
          title: 'Task With Numeric Project ID',
          projectId: 123456,
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
        expect(response.body.message).toContain('string');
      });

      it('should return 400 when projectId is an object', async () => {
        const createTaskDto = {
          title: 'Task With Object Project ID',
          projectId: { id: testProject.id },
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(400);

        expect(response.body.statusCode).toBe(400);
      });
    });

    describe('Valid projectId Success Cases', () => {
      it('should create task successfully when projectId is valid', async () => {
        const createTaskDto = {
          title: 'Valid Task Creation',
          description: 'This task has a valid projectId',
          projectId: testProject.id,
          priority: 'MEDIUM',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(201);

        expect(response.body).toMatchObject({
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: createTaskDto.priority,
          projectId: testProject.id,
        });

        expect(response.body.project).toMatchObject({
          id: testProject.id,
          name: testProject.name,
        });
      });

      it('should handle non-existent projectId with appropriate error', async () => {
        const createTaskDto = {
          title: 'Task For Non-existent Project',
          projectId: '00000000-0000-0000-0000-000000000000',
        };

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(createTaskDto)
          .expect(403); // Should be 403 for access control, not validation error

        expect(response.body.message).toBe(
          'You do not have access to this project',
        );
      });
    });
  });

  describe('POST /projects/:projectId/tasks - Project-scoped Endpoint Validation', () => {
    it('should reject projectId in request body for project-scoped endpoint', async () => {
      const createTaskDto = {
        title: 'Task With Forbidden Project ID',
        projectId: testProject.id, // Should not be allowed in project-scoped endpoint
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(400);

      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('projectId');
      expect(response.body.message).toContain('should not exist');
    });

    it('should create task successfully without projectId in body', async () => {
      const createTaskDto = {
        title: 'Project-scoped Task',
        description: 'Task created via project-scoped endpoint',
        priority: 'HIGH',
      };

      const response = await request(app.getHttpServer())
        .post(`/projects/${testProject.id}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(201);

      expect(response.body).toMatchObject({
        title: createTaskDto.title,
        description: createTaskDto.description,
        priority: createTaskDto.priority,
        projectId: testProject.id,
      });
    });
  });

  describe('Error Response Format Consistency', () => {
    it('should return consistent error format for validation failures', async () => {
      const createTaskDto = {
        title: '', // Invalid title
        // Missing projectId
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(400);

      // Verify error response structure matches NestJS ValidationPipe format
      expect(response.body).toHaveProperty('message');
      expect(response.body).toHaveProperty('error', 'Bad Request');
      expect(response.body).toHaveProperty('statusCode', 400);

      // Message should be an array for multiple validation errors
      expect(Array.isArray(response.body.message)).toBe(true);
      expect(response.body.message.length).toBeGreaterThan(0);

      // Check that both title and projectId validation errors are present
      const messages = response.body.message.join(' ');
      expect(messages).toContain('title');
      expect(messages).toContain('projectId');
    });

    it('should handle single validation error consistently', async () => {
      const createTaskDto = {
        title: 'Valid Title',
        projectId: 'invalid-uuid',
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createTaskDto)
        .expect(400);

      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Bad Request');
      expect(Array.isArray(response.body.message)).toBe(true);
    });
  });

  describe('Authentication and Authorisation', () => {
    it('should require authentication for task creation', async () => {
      const createTaskDto = {
        title: 'Unauthorised Task',
        projectId: testProject.id,
      };

      await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .send(createTaskDto)
        .expect(401);
    });

    it('should reject invalid authentication tokens', async () => {
      const createTaskDto = {
        title: 'Task With Invalid Token',
        projectId: testProject.id,
      };

      await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', 'Bearer invalid-token-here')
        .send(createTaskDto)
        .expect(401);
    });
  });
});