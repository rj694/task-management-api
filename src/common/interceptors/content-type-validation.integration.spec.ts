// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '@test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createIntegrationTestSetup,
  IntegrationTestSetup,
} from '@test/integration-test-setup';
import { AuthService } from '@modules/auth/services/auth.service';
import type { RegisterDto } from '@modules/auth/dto';
import type { CreateTaskDto } from '@modules/tasks/dto';

describe('Content-Type Validation Integration Tests', () => {
  let testSetup: IntegrationTestSetup;
  let authToken: string;
  let projectId: string;

  // Generate unique test user data
  const generateUniqueTestUser = () => ({
    email: `test_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
    password: 'SecurePass123!',
    username: `user_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    first_name: 'Test',
    last_name: 'User',
  });

  beforeAll(async () => {
    testSetup = await createIntegrationTestSetup();
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    // Ultra-fast database reset
    await testSetup.resetDatabase();

    // Create a test user and get authentication token
    const userData = generateUniqueTestUser();
    const authService = testSetup.getService<AuthService>(AuthService);
    const authResult = await authService.register(userData);
    authToken = authResult.accessToken;

    // Create a test project for task-related tests
    const projectResponse = await request(testSetup.app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Content-Type', 'application/json')
      .send({
        name: 'Test Project',
        description: 'Integration test project',
      })
      .expect(201);

    projectId = projectResponse.body.id;
  });

  describe('Valid Content-Type scenarios', () => {
    it('should accept valid application/json for JSON endpoints', async () => {
      const taskData: CreateTaskDto = {
        title: 'Test Task',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send(taskData)
        .expect(201);
    });

    it('should accept application/json with charset parameter', async () => {
      const taskData: CreateTaskDto = {
        title: 'Test Task with Charset',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json; charset=utf-8')
        .send(taskData)
        .expect(201);
    });

    it('should be case-insensitive for content-type validation', async () => {
      const taskData: CreateTaskDto = {
        title: 'Test Task Case Insensitive',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'APPLICATION/JSON')
        .send(taskData)
        .expect(201);
    });

    it('should accept multipart/form-data for file upload endpoints', async () => {
      // First create a task to attach files to
      const taskResponse = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          title: 'Task for File Upload',
          description: 'Test task for file upload',
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Test file upload with correct content-type
      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/${taskId}/attachments`)
        .set('Authorization', `Bearer ${authToken}`)
        .field('description', 'Test file attachment')
        .attach('file', Buffer.from('test file content'), 'test.txt')
        .expect(201);
    });
  });

  describe('Invalid Content-Type scenarios', () => {
    it('should reject missing Content-Type header for JSON endpoints', async () => {
      const taskData = {
        title: 'Test Task',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        // Intentionally omit Content-Type header
        .send(taskData)
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Invalid Content-Type',
        message: expect.stringContaining('Invalid Content-Type header'),
        details: expect.objectContaining({
          receivedContentType: 'missing',
          expectedContentTypes: ['application/json'],
          endpoint: expect.stringContaining('/tasks'),
          method: 'POST',
        }),
      });
    });

    it('should reject wrong Content-Type for JSON endpoints', async () => {
      const taskData = {
        title: 'Test Task',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify(taskData))
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Invalid Content-Type',
        message: expect.stringContaining('text/plain'),
        details: expect.objectContaining({
          receivedContentType: 'text/plain',
          expectedContentTypes: ['application/json'],
          suggestions: expect.arrayContaining([
            expect.stringContaining(
              'Change Content-Type header to application/json',
            ),
          ]),
        }),
      });
    });

    it('should reject application/json for file upload endpoints', async () => {
      // First create a task to attach files to
      const taskResponse = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          title: 'Task for File Upload Test',
          description: 'Test task for file upload error',
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Test file upload with wrong content-type
      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/${taskId}/attachments`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          file: 'invalid file data',
          description: 'Test file attachment',
        })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Invalid Content-Type',
        message: expect.stringContaining('multipart/form-data'),
        details: expect.objectContaining({
          receivedContentType: 'application/json',
          expectedContentTypes: ['multipart/form-data'],
          isFileUploadEndpoint: true,
          suggestions: expect.arrayContaining([
            expect.stringContaining('multipart/form-data'),
          ]),
        }),
      });
    });

    it('should reject unsupported Content-Type', async () => {
      const taskData = {
        title: 'Test Task',
        description: 'Test task description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/xml')
        .send('<task><title>Test Task</title></task>')
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Invalid Content-Type',
        message: expect.stringContaining('application/xml'),
        details: expect.objectContaining({
          receivedContentType: 'application/xml',
          expectedContentTypes: ['application/json'],
        }),
      });
    });
  });

  describe('HTTP method handling', () => {
    it('should skip validation for GET requests', async () => {
      await request(testSetup.app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        // No Content-Type header for GET request
        .expect(200);
    });

    it('should skip validation for DELETE requests', async () => {
      // First create a task
      const taskResponse = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          title: 'Task to Delete',
          description: 'Test task for deletion',
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Delete the task without Content-Type header
      await request(testSetup.app.getHttpServer())
        .delete(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authToken}`)
        // No Content-Type header for DELETE request
        .expect(200);
    });

    it('should validate PUT requests', async () => {
      // First create a task
      const taskResponse = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          title: 'Task to Update',
          description: 'Test task for updating',
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Try to update without proper Content-Type
      await request(testSetup.app.getHttpServer())
        .put(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'text/plain')
        .send('invalid update data')
        .expect(400);
    });

    it('should validate PATCH requests', async () => {
      // First create a task
      const taskResponse = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send({
          title: 'Task to Patch',
          description: 'Test task for patching',
          status: 'todo',
          priority: 'medium',
        })
        .expect(201);

      const taskId = taskResponse.body.id;

      // Try to patch without proper Content-Type
      await request(testSetup.app.getHttpServer())
        .patch(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${authToken}`)
        // Missing Content-Type header
        .send({ title: 'Updated Title' })
        .expect(400);
    });
  });

  describe('Exempt paths', () => {
    const exemptPaths = [
      '/health',
      '/health/live',
      '/health/ready',
      '/health/detailed',
      '/metrics',
    ];

    exemptPaths.forEach(path => {
      it(`should skip validation for exempt path: ${path}`, async () => {
        await request(testSetup.app.getHttpServer())
          .get(path)
          // No Content-Type header needed for exempt paths
          .expect(res => {
            // Health endpoints should return successful responses
            expect([200, 503]).toContain(res.status);
          });
      });
    });

    it('should skip validation for Swagger docs path', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/docs')
        // No Content-Type header needed for exempt paths
        .expect(res => {
          // Swagger docs should be accessible
          expect([200, 302, 404]).toContain(res.status);
        });
    });
  });

  describe('Authentication integration', () => {
    it('should validate Content-Type even for unauthenticated requests', async () => {
      // Test without authentication token
      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects`)
        .set('Content-Type', 'text/plain')
        .send('invalid project data')
        .expect(400);

      // Should get content-type error before authentication error
      expect(response.body.error).toBe('Invalid Content-Type');
    });

    it('should validate Content-Type for authenticated requests', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'text/plain')
        .send('invalid project data')
        .expect(400);

      expect(response.body.error).toBe('Invalid Content-Type');
    });
  });

  describe('Error response structure', () => {
    it('should provide structured error response matching existing format', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'text/plain')
        .send('invalid task data')
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        error: 'Invalid Content-Type',
        message: expect.any(String),
        details: expect.objectContaining({
          receivedContentType: expect.any(String),
          expectedContentTypes: expect.any(Array),
          endpoint: expect.any(String),
          method: expect.any(String),
          suggestions: expect.any(Array),
          guidance: expect.any(String),
        }),
        isContentTypeValidationError: true,
      });
    });

    it('should include helpful suggestions in error response', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        // Missing Content-Type header
        .send({ title: 'Test Task' })
        .expect(400);

      const { suggestions } = response.body.details;
      expect(Array.isArray(suggestions)).toBe(true);
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions).toEqual(
        expect.arrayContaining([expect.stringContaining('Content-Type')]),
      );
    });
  });

  describe('Performance impact', () => {
    it('should not significantly impact response time for valid requests', async () => {
      const taskData: CreateTaskDto = {
        title: 'Performance Test Task',
        description: 'Test task for performance validation',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      const startTime = process.hrtime.bigint();

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', 'application/json')
        .send(taskData)
        .expect(201);

      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1_000_000;

      // Ensure content-type validation doesn't add significant overhead
      // Allow for reasonable response time in test environment
      expect(durationMs).toBeLessThan(5000); // 5 seconds max in test environment
    });
  });

  describe('Content-Type edge cases', () => {
    it('should handle Content-Type with multiple parameters', async () => {
      const taskData: CreateTaskDto = {
        title: 'Edge Case Task',
        description: 'Test task for edge case handling',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set(
          'Content-Type',
          'application/json; charset=utf-8; boundary=something',
        )
        .send(taskData)
        .expect(201);
    });

    it('should handle Content-Type with extra whitespace', async () => {
      const taskData: CreateTaskDto = {
        title: 'Whitespace Test Task',
        description: 'Test task for whitespace handling',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      await request(testSetup.app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Content-Type', '  application/json  ')
        .send(taskData)
        .expect(201);
    });
  });
});
