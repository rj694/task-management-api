import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../app.module';
import request from 'supertest';
import { createApiTestContext, ApiTestContext } from './api-testing.helper';

/**
 * Response Format Validation Tests
 *
 * These tests ensure that all API endpoints return consistently formatted
 * camelCase responses with no snake_case field leakage. This validates
 * the global ClassSerializerInterceptor configuration.
 */
describe('Response Format Validation', () => {
  let app: INestApplication;
  let apiTest: ApiTestContext;

  beforeAll(async () => {
    apiTest = await createApiTestContext();
    app = apiTest.app;
  });

  afterAll(async () => {
    await apiTest.cleanup();
  });

  beforeEach(async () => {
    await apiTest.resetTestState();
  });

  /**
   * Validates that a response object contains only camelCase fields
   * and no snake_case fields at any nesting level
   */
  const validateCamelCaseOnly = (obj: any, path = ''): string[] => {
    if (!obj || typeof obj !== 'object') {
      return [];
    }

    const violations: string[] = [];

    // Check array elements
    if (Array.isArray(obj)) {
      obj.forEach((item, index) => {
        violations.push(...validateCamelCaseOnly(item, `${path}[${index}]`));
      });
      return violations;
    }

    // Check object properties
    Object.keys(obj).forEach(key => {
      const currentPath = path ? `${path}.${key}` : key;

      // Check for snake_case pattern
      if (key.includes('_') && key !== '__typename') {
        violations.push(`Snake_case field found: ${currentPath}`);
      }

      // Recursively check nested objects
      violations.push(...validateCamelCaseOnly(obj[key], currentPath));
    });

    return violations;
  };

  describe('Authentication Endpoints', () => {
    it('should return only camelCase fields in registration response', async () => {
      const userData = {
        email: 'format-test@example.com',
        password: 'TestPassword123!',
        username: 'formattest',
      };

      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(userData)
        .expect(201);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in login response', async () => {
      // Create a user first
      const { user } = await apiTest.createAuthenticatedUser({
        email: 'login-format@example.com',
        password: 'TestPassword123!',
      });

      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'login-format@example.com',
          password: 'TestPassword123!',
        })
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in refresh token response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'refresh-format@example.com',
        password: 'TestPassword123!',
      });

      const response = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('User Endpoints', () => {
    it('should return only camelCase fields in user profile response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'profile-format@example.com',
        password: 'TestPassword123!',
      });

      const response = await request(app.getHttpServer())
        .get('/api/users/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('Project Endpoints', () => {
    it('should return only camelCase fields in project creation response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'project-format@example.com',
        password: 'TestPassword123!',
      });

      const response = await request(app.getHttpServer())
        .post('/api/projects')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          name: 'Format Test Project',
          description: 'Testing response format',
          color: '#3b82f6',
        })
        .expect(201);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in project list response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'projects-format@example.com',
        password: 'TestPassword123!',
      });

      // Create a project first
      await apiTest.createTestProject({
        name: 'Test Project',
        description: 'Test Description',
      });

      const response = await request(app.getHttpServer())
        .get('/api/projects')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('Task Endpoints', () => {
    it('should return only camelCase fields in task creation response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'task-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Task Format Project',
      });

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${project.id}/tasks`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          title: 'Format Test Task',
          description: 'Testing task response format',
          priority: 'MEDIUM',
          dueDate: '2024-12-31T23:59:59.000Z',
        })
        .expect(201);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in task filtering response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'task-filter-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Filter Format Project',
      });

      // Create a task first
      await apiTest.createTestTask(project.id, {
        title: 'Filter Test Task',
        description: 'Testing filter response format',
        priority: 'HIGH',
      });

      const response = await request(app.getHttpServer())
        .get(`/api/projects/${project.id}/tasks`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .query({
          status: 'TODO',
          priority: 'HIGH',
          page: 1,
          limit: 10,
        })
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);

      // Validate specific structure expected for filtered responses
      expect(response.body).toHaveProperty('tasks');
      expect(response.body).toHaveProperty('meta');
      expect(response.body.meta).toHaveProperty('totalPages'); // Not total_pages
      expect(response.body.meta).toHaveProperty('hasNext'); // Not has_next
      expect(response.body.meta).toHaveProperty('hasPrevious'); // Not has_previous
      expect(response.body).toHaveProperty('filtersApplied'); // Not filters_applied
    });
  });

  describe('Recurring Task Endpoints', () => {
    it('should return only camelCase fields in recurring task creation response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'recurring-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Recurring Format Project',
      });

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${project.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          name: 'Format Test Pattern',
          title: 'Recurring Format Task',
          taskDescription: 'Testing recurring task format',
          priority: 'MEDIUM',
          recurrenceType: 'DAILY',
          intervalValue: 1,
          startsAt: '2024-01-01T09:00:00.000Z',
        })
        .expect(201);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);

      // Validate specific recurring task camelCase fields
      expect(response.body).toHaveProperty('taskDescription'); // Not task_description
      expect(response.body).toHaveProperty('recurrenceType'); // Not recurrence_type
      expect(response.body).toHaveProperty('intervalValue'); // Not interval_value
      expect(response.body).toHaveProperty('startsAt'); // Not starts_at
      expect(response.body).toHaveProperty('isActive'); // Not is_active
      expect(response.body).toHaveProperty('isPaused'); // Not is_paused
      expect(response.body).toHaveProperty('createdAt'); // Not created_at
      expect(response.body).toHaveProperty('updatedAt'); // Not updated_at
    });

    it('should return only camelCase fields in recurring task list response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'recurring-list-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Recurring List Project',
      });

      // Create a recurring task first
      await request(app.getHttpServer())
        .post(`/api/projects/${project.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          name: 'List Format Pattern',
          title: 'List Format Task',
          recurrenceType: 'WEEKLY',
          intervalValue: 1,
          startsAt: '2024-01-01T09:00:00.000Z',
        })
        .expect(201);

      const response = await request(app.getHttpServer())
        .get(`/api/projects/${project.id}/recurring-tasks`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .expect(200);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('Batch Operations', () => {
    it('should return only camelCase fields in batch task creation response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'batch-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Batch Format Project',
      });

      const response = await request(app.getHttpServer())
        .post(`/api/projects/${project.id}/tasks/batch/create`)
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .send({
          items: [
            {
              title: 'Batch Task 1',
              description: 'First batch task',
              priority: 'HIGH',
            },
            {
              title: 'Batch Task 2',
              description: 'Second batch task',
              priority: 'MEDIUM',
            },
          ],
          metadata: {
            description: 'Format test batch',
          },
        })
        .expect(201);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('Error Response Format', () => {
    it('should return only camelCase fields in validation error responses', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          email: 'invalid-email',
          password: '123', // Too short
        })
        .expect(400);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in authentication error responses', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/users/me')
        .expect(401);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });

    it('should return only camelCase fields in not found error responses', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'notfound-format@example.com',
        password: 'TestPassword123!',
      });

      const response = await request(app.getHttpServer())
        .get('/api/projects/non-existent-id')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .expect(404);

      const violations = validateCamelCaseOnly(response.body);
      expect(violations).toEqual([]);
    });
  });

  describe('Comprehensive Format Validation', () => {
    it('should validate no snake_case fields exist in any endpoint response', async () => {
      const { tokens } = await apiTest.createAuthenticatedUser({
        email: 'comprehensive-format@example.com',
        password: 'TestPassword123!',
      });

      const project = await apiTest.createTestProject({
        name: 'Comprehensive Test Project',
        description: 'Testing all response formats',
      });

      const task = await apiTest.createTestTask(project.id, {
        title: 'Comprehensive Test Task',
        description: 'Testing comprehensive format validation',
        priority: 'HIGH',
        // dueDate: '2024-12-31T23:59:59.000Z',
      });

      // Test multiple endpoints and collect all violations
      const endpoints = [
        { method: 'get', url: '/api/users/me', expectedStatus: 200 },
        { method: 'get', url: '/api/projects', expectedStatus: 200 },
        {
          method: 'get',
          url: `/api/projects/${project.id}`,
          expectedStatus: 200,
        },
        {
          method: 'get',
          url: `/api/projects/${project.id}/tasks`,
          expectedStatus: 200,
        },
        { method: 'get', url: `/api/tasks/${task.id}`, expectedStatus: 200 },
        {
          method: 'get',
          url: `/api/projects/${project.id}/recurring-tasks`,
          expectedStatus: 200,
        },
      ];

      const allViolations: string[] = [];

      for (const endpoint of endpoints) {
        const response = await (request(app.getHttpServer()) as any)
          [endpoint.method](endpoint.url)
          .set('Authorization', `Bearer ${tokens.accessToken}`)
          .expect(endpoint.expectedStatus);

        const violations = validateCamelCaseOnly(response.body);
        if (violations.length > 0) {
          allViolations.push(
            `${endpoint.method.toUpperCase()} ${endpoint.url}: ${violations.join(', ')}`,
          );
        }
      }

      expect(allViolations).toEqual([]);
    });
  });
});
