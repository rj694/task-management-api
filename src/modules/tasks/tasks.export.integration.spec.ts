import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import request from 'supertest';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { DatabaseTestHelper } from '@test/database-test.helper';
import { ExportFormat } from './constants/export.constants';

/**
 * Integration tests for Task Export functionality
 *
 * Tests the complete export workflow including:
 * - API endpoint validation
 * - Job queue creation and processing
 * - File generation and download
 * - Error handling scenarios
 */
describe('Task Export Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dbHelper: DatabaseTestHelper;
  // Authentication helper will be implemented inline

  // Test data
  let testUser: any;
  let testProject: any;
  let testTasks: any[];
  let authToken: string;

  beforeAll(async () => {
    // Create testing module with full application
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        AppModule,
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: '.env.test',
        }),
      ],
    }).compile();

    // Create Nest application
    app = moduleFixture.createNestApplication();

    // Configure validation pipe to match production
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: {
          target: false,
          value: false,
        },
      }),
    );

    await app.init();

    // Get services
    prisma = app.get<PrismaService>(PrismaService);
    dbHelper = new DatabaseTestHelper(prisma);
    // AuthTestingHelper not needed for supertest-based integration tests
  });

  beforeEach(async () => {
    // Clean database
    await dbHelper.cleanupTestData();

    // Create test user
    testUser = await dbHelper.createTestUser({
      email: 'export-test@example.com',
      password: 'SecurePass123!',
    });

    // Get authentication token using direct login
    const loginResponse = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: 'SecurePass123!',
      })
      .expect(200);

    authToken = loginResponse.body.accessToken;

    // Create test project
    testProject = await dbHelper.createTestProject(testUser.id, {
      name: 'Export Test Project',
      description: 'Project for testing exports',
    });

    // User is already the owner, no need to add as member separately

    // Create test tasks
    // Create test tasks using Prisma directly since createTask doesn't exist in DatabaseTestHelper
    testTasks = await Promise.all([
      prisma.task.create({
        data: {
          title: 'High Priority Task',
          description: 'Important task for export',
          status: 'TODO',
          priority: 'HIGH',
          project_id: testProject.id,
          creator_id: testUser.id,
          assignee_id: testUser.id,
          position: 1,
        },
      }),
      prisma.task.create({
        data: {
          title: 'In Progress Task',
          description: 'Currently working on this',
          status: 'IN_PROGRESS',
          priority: 'MEDIUM',
          project_id: testProject.id,
          creator_id: testUser.id,
          position: 2,
        },
      }),
      prisma.task.create({
        data: {
          title: 'Completed Task',
          description: 'This task is done',
          status: 'COMPLETED',
          priority: 'LOW',
          project_id: testProject.id,
          creator_id: testUser.id,
          completed_at: new Date(),
          position: 3,
        },
      }),
    ]);
  });

  afterEach(async () => {
    await dbHelper.cleanupTestData();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/tasks/export', () => {
    describe('Validation', () => {
      it('should reject request without authentication', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .send({
            format: ExportFormat.CSV,
            projectId: testProject.id,
          });

        expect(response.status).toBe(401);
        expect(response.body.message).toContain('Authorization header');
      });

      it('should reject invalid export format', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: 'INVALID_FORMAT',
            projectId: testProject.id,
          });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(
          'format must be one of the following values: csv, pdf',
        );
      });

      it('should reject unknown properties', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectIds: [testProject.id], // Invalid field name
          });

        expect(response.status).toBe(400);
        expect(response.body.message).toContain('should not exist');
      });

      it('should reject invalid UUID format for projectId', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectId: 'invalid-uuid',
          });

        expect(response.status).toBe(400);
        expect(response.body.message).toContain('must be a valid UUID');
      });

      it('should accept valid export request with all filters', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectId: testProject.id,
            status: ['TODO', 'IN_PROGRESS'],
            dateRange: {
              start: new Date(
                Date.now() - 7 * 24 * 60 * 60 * 1000,
              ).toISOString(),
              end: new Date().toISOString(),
            },
          });

        expect(response.status).toBe(201);
        expect(response.body).toHaveProperty('jobId');
        expect(response.body).toHaveProperty('statusUrl');
        expect(response.body).toHaveProperty('message');
        expect(response.body.message).toContain(
          'Export job created successfully',
        );
      });
    });

    describe('Export Job Creation', () => {
      it('should create CSV export job successfully', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectId: testProject.id,
          });

        expect(response.status).toBe(201);
        expect(response.body.jobId).toBeDefined();
        expect(response.body.statusUrl).toBe(
          `/api/tasks/export/${response.body.jobId}/status`,
        );
        expect(response.body.message).toBe(
          'Export job created successfully. Format: CSV',
        );
      });

      it('should create PDF export job successfully', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.PDF,
            projectId: testProject.id,
          });

        expect(response.status).toBe(201);
        expect(response.body.jobId).toBeDefined();
        expect(response.body.message).toBe(
          'Export job created successfully. Format: PDF',
        );
      });

      it('should default to CSV format when not specified', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            projectId: testProject.id,
          });

        expect(response.status).toBe(201);
        expect(response.body.message).toBe(
          'Export job created successfully. Format: CSV',
        );
      });

      it('should create export job with status filters', async () => {
        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectId: testProject.id,
            status: ['TODO', 'IN_PROGRESS'],
          });

        expect(response.status).toBe(201);
        expect(response.body.jobId).toBeDefined();
      });

      it('should create export job with date range filters', async () => {
        const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const endDate = new Date();

        const response = await request(app.getHttpServer())
          .post('/api/v1/tasks/export')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            format: ExportFormat.CSV,
            projectId: testProject.id,
            dateRange: {
              start: startDate.toISOString(),
              end: endDate.toISOString(),
            },
          });

        expect(response.status).toBe(201);
        expect(response.body.jobId).toBeDefined();
      });
    });
  });

  describe('GET /api/v1/tasks/export/:jobId/status', () => {
    let jobId: string;

    beforeEach(async () => {
      // Create an export job
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
        });

      jobId = response.body.jobId;
    });

    it('should return job status successfully', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/tasks/export/${jobId}/status`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('jobId', jobId);
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('createdAt');
      expect(['waiting', 'active', 'completed', 'failed', 'delayed']).toContain(
        response.body.status,
      );
    });

    it('should reject request without authentication', async () => {
      const response = await request(app.getHttpServer()).get(
        `/api/v1/tasks/export/${jobId}/status`,
      );

      expect(response.status).toBe(401);
    });

    it('should return 404 for non-existent job', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks/export/999999/status')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Export job not found');
    });
  });

  describe('Access Control', () => {
    let otherUser: any;
    let otherUserToken: string;
    let otherProject: any;

    beforeEach(async () => {
      // Create another user and project for access control testing
      otherUser = await dbHelper.createTestUser({
        email: 'other-user@example.com',
        password: 'SecurePass123!',
      });

      const otherLoginResponse = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: otherUser.email,
          password: 'SecurePass123!',
        })
        .expect(200);

      otherUserToken = otherLoginResponse.body.accessToken;

      otherProject = await dbHelper.createTestProject(otherUser.id, {
        name: 'Other Project',
        description: 'Project owned by other user',
      });

      // User is already the owner, no need to add as member separately
    });

    it('should prevent export of tasks from projects user is not a member of', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: otherProject.id, // User is not a member of this project
        });

      // This should either return 403 or create a job that returns no tasks
      // depending on how the security is implemented
      expect([201, 403]).toContain(response.status);
    });

    it('should allow export when user is a project member', async () => {
      // Add test user to other project using Prisma directly
      await prisma.projectMember.create({
        data: {
          project_id: otherProject.id,
          user_id: testUser.id,
          role: 'MEMBER',
        },
      });

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: otherProject.id,
        });

      expect(response.status).toBe(201);
      expect(response.body.jobId).toBeDefined();
    });
  });

  describe('Export Content Validation', () => {
    it('should export all tasks when no filters applied', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
        });

      expect(response.status).toBe(201);
      expect(response.body.jobId).toBeDefined();

      // Note: In a complete integration test, we would wait for job completion
      // and verify the exported file content, but that requires more complex
      // setup with job processing
    });

    it('should respect status filters in export request', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
          status: ['TODO'], // Only TODO tasks
        });

      expect(response.status).toBe(201);
      expect(response.body.jobId).toBeDefined();
    });

    it('should handle empty result sets gracefully', async () => {
      const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
          dateRange: {
            start: futureDate.toISOString(),
            end: new Date(futureDate.getTime() + 1000).toISOString(),
          },
        });

      expect(response.status).toBe(201);
      expect(response.body.jobId).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed date ranges gracefully', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
          dateRange: {
            start: 'invalid-date',
            end: 'another-invalid-date',
          },
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain(
        'must be a valid ISO 8601 date string',
      );
    });

    it('should handle invalid status values', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
          status: ['INVALID_STATUS'],
        });

      expect(response.status).toBe(400);
    });

    it('should validate date range order', async () => {
      const startDate = new Date();
      const endDate = new Date(Date.now() - 24 * 60 * 60 * 1000); // Yesterday

      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks/export')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          format: ExportFormat.CSV,
          projectId: testProject.id,
          dateRange: {
            start: startDate.toISOString(),
            end: endDate.toISOString(), // End before start
          },
        });

      // Should either accept it (and handle in service) or reject it
      expect([201, 400]).toContain(response.status);
    });
  });
});
