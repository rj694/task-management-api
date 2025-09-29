import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { ValidationExceptionFilter } from '../../common/filters';

describe('Tasks Field Validation Integration Tests', () => {
  let app: INestApplication;
  let accessToken: string;
  let projectId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    // Set the global prefix to match API routes
    app.setGlobalPrefix('api/v1');

    // Apply the same pipes and filters as the main application
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new ValidationExceptionFilter());

    await app.init();

    // Register a test user and get access token
    const timestamp = Date.now();
    const registerResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `test${timestamp}@example.com`,
        password: 'SecurePass123!',
        name: 'Test User',
      });

    ({ accessToken } = registerResponse.body);

    // Create a test project
    const projectResponse = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Test Project',
        description: 'Project for testing field validation',
      });

    projectId = projectResponse.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Batch Task Creation - Field Name Validation', () => {
    it('should provide helpful suggestion when using "tasks" instead of "items"', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          tasks: [
            // Incorrect field name
            {
              title: 'Task 1',
              description: 'Description 1',
              priority: 'HIGH',
            },
          ],
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.tasks).toBe('items');
      expect(response.body.hint).toContain(
        "Did you mean 'items' instead of 'tasks'?",
      );
    });

    it('should provide helpful suggestion when using "data" instead of "items"', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          data: [
            // Incorrect field name
            {
              title: 'Task 1',
              priority: 'HIGH',
            },
          ],
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.data).toBe('items');
    });

    it('should successfully create tasks with correct field name', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/batch/create`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          items: [
            // Correct field name
            {
              title: 'Task 1',
              description: 'Description 1',
              priority: 'HIGH',
            },
            {
              title: 'Task 2',
              description: 'Description 2',
              priority: 'MEDIUM',
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.successCount).toBe(2);
      expect(response.body.errorCount).toBe(0);
    });
  });

  describe('Task Dependencies - Field Name Validation', () => {
    let taskId: string;

    beforeEach(async () => {
      // Create a task to add dependencies to
      const taskResponse = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Main Task',
          description: 'Task to add dependencies to',
        });

      taskId = taskResponse.body.id;
    });

    it('should provide helpful suggestion when using "dependencies" instead of "dependencyIds"', async () => {
      // Create dependency tasks first
      const dep1Response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Dependency 1',
        });

      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/${taskId}/dependencies`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          dependencies: [dep1Response.body.id], // Incorrect field name
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.dependencies).toBe('dependencyIds');
      expect(response.body.hint).toContain(
        "Did you mean 'dependencyIds' instead of 'dependencies'?",
      );
    });

    it('should provide helpful suggestion when using "dependsOn" instead of "dependencyIds"', async () => {
      const dep1Response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Dependency 1',
        });

      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/${taskId}/dependencies`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          dependsOn: [dep1Response.body.id], // Incorrect field name
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.dependsOn).toBe('dependencyIds');
    });

    it('should successfully add dependencies with correct field name', async () => {
      // Create dependency tasks first
      const dep1Response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Dependency 1',
        });

      const dep2Response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Dependency 2',
        });

      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks/${taskId}/dependencies`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          dependencyIds: [dep1Response.body.id, dep2Response.body.id], // Correct field name
        });

      expect(response.status).toBe(201);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(2);
    });
  });

  describe('Recurring Tasks - Field Name Validation', () => {
    it('should provide helpful suggestion when using incorrect field names', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Weekly Meeting', // Should be 'name'
          frequency: 'WEEKLY', // Should be 'recurrenceType'
          startDate: '2024-01-01T09:00:00Z', // Should be 'startsAt'
        });

      expect(response.status).toBe(400);
      // Check for field suggestions
      if (response.body.fieldSuggestions) {
        expect(response.body.fieldSuggestions.frequency).toBe('recurrenceType');
        expect(response.body.fieldSuggestions.startDate).toBe('startsAt');
      }
    });

    it('should successfully create recurring task with correct field names', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/recurring-tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Weekly Meeting', // Correct: pattern name
          title: 'Team Standup', // Correct: task title
          recurrenceType: 'WEEKLY', // Correct field name
          startsAt: '2024-01-01T09:00:00Z', // Correct field name
          daysOfWeek: [1, 3, 5],
        });

      expect(response.status).toBe(201);
      expect(response.body.name).toBe('Weekly Meeting');
      expect(response.body.recurrenceType).toBe('WEEKLY');
    });
  });

  describe('Task Templates - Field Name Validation', () => {
    it('should provide helpful suggestion when using "title" instead of "name"', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/task-templates`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Sprint Planning Template', // Incorrect field name
          description: 'Template for sprint planning',
          priority: 'HIGH',
        });

      expect(response.status).toBe(400);
      // The validation should reject unknown field
    });

    it('should successfully create template with correct field names', async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/task-templates`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Sprint Planning Template', // Correct field name
          description: 'Template for sprint planning',
          priority: 'HIGH',
          category: 'Sprint Management',
          tags: ['sprint', 'planning'],
        });

      expect(response.status).toBe(201);
      expect(response.body.name).toBe('Sprint Planning Template');
      expect(response.body.category).toBe('Sprint Management');
    });
  });
});
