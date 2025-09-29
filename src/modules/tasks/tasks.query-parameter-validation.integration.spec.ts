/* eslint-disable */
// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { ValidationExceptionFilter } from '../../common/filters';

describe('Tasks Query Parameter Validation Integration Tests', () => {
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
        description: 'A project for query parameter testing',
      });

    projectId = projectResponse.body.id;

    // Create some test tasks for filtering
    const testTasks = [
      { title: 'High Priority Task', priority: 'HIGH', status: 'TODO' },
      { title: 'Medium Priority Task', priority: 'MEDIUM', status: 'IN_PROGRESS' },
      { title: 'Completed Task', priority: 'LOW', status: 'COMPLETED' },
    ];

    for (const task of testTasks) {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(task);
    }
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Query Parameter Suggestions for /api/v1/tasks endpoint', () => {
    describe('Sorting parameter validation', () => {
      it('should suggest correct parameter for "sort" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?sort=created_at')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body).toHaveProperty('statusCode', 400);
        expect(response.body).toHaveProperty('error', 'Invalid Query Parameters');
        expect(response.body).toHaveProperty('details');
        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'sort\'. Did you mean: sort_by, sort_order?'),
          ]),
        );
        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Example: ?sort_by=created_at&sort_order=desc'),
          ]),
        );
      });

      it('should suggest correct parameter for "sortBy" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?sortBy=created_at')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'sortBy\'. Did you mean: sort_by?'),
          ]),
        );
      });

      it('should suggest correct parameter for "order" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?order=desc')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'order\'. Did you mean: sort_order?'),
          ]),
        );
      });

      it('should suggest correct parameter for "sortOrder" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?sortOrder=desc')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'sortOrder\'. Did you mean: sort_order?'),
          ]),
        );
      });

      it('should suggest correct parameter for "direction" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?direction=asc')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'direction\'. Did you mean: sort_order?'),
          ]),
        );
      });
    });

    describe('Pagination parameter validation', () => {
      it('should suggest correct parameter for "pageSize" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?pageSize=10')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'pageSize\'. Did you mean: limit?'),
          ]),
        );
      });

      it('should suggest correct parameter for "perPage" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?perPage=20')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'perPage\'. Did you mean: limit?'),
          ]),
        );
      });

      it('should suggest correct parameter for "size" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?size=15')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'size\'. Did you mean: limit?'),
          ]),
        );
      });

      it('should suggest correct parameter for "offset" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?offset=10')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'offset\'. Did you mean: page?'),
          ]),
        );
      });
    });

    describe('Search parameter validation', () => {
      it('should suggest correct parameter for "q" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?q=test')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'q\'. Did you mean: search?'),
          ]),
        );
      });

      it('should suggest correct parameter for "query" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?query=test')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'query\'. Did you mean: search?'),
          ]),
        );
      });

      it('should suggest correct parameter for "keyword" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?keyword=bug')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'keyword\'. Did you mean: search?'),
          ]),
        );
      });
    });

    describe('Date parameter validation', () => {
      it('should suggest correct parameter for "createdAt" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?createdAt=2024-01-01')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'createdAt\'. Did you mean: created_after, created_before?'),
          ]),
        );
      });

      it('should suggest correct parameter for "dueDate" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?dueDate=2024-12-31')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'dueDate\'. Did you mean: due_after, due_before?'),
          ]),
        );
      });
    });

    describe('Assignment parameter validation', () => {
      it('should suggest correct parameter for "assignee" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?assignee=123')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'assignee\'. Did you mean: assigneeId?'),
          ]),
        );
      });

      it('should suggest correct parameter for "assignedTo" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?assignedTo=123')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'assignedTo\'. Did you mean: assigneeId?'),
          ]),
        );
      });

      it('should suggest correct parameter for "creator" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?creator=123')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'creator\'. Did you mean: creatorId?'),
          ]),
        );
      });
    });

    describe('Boolean field parameter validation', () => {
      it('should suggest correct parameter for "archived" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?archived=true')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'archived\'. Did you mean: include_archived?'),
          ]),
        );
      });

      it('should suggest correct parameter for "subtasks" mistake', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?subtasks=true')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'subtasks\'. Did you mean: include_subtasks?'),
          ]),
        );
      });
    });

    describe('Multiple parameter mistakes', () => {
      it('should provide suggestions for multiple invalid parameters', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?sort=created_at&pageSize=10&q=test')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameter \'sort\'. Did you mean: sort_by, sort_order?'),
            expect.stringContaining('Unknown parameter \'pageSize\'. Did you mean: limit?'),
            expect.stringContaining('Unknown parameter \'q\'. Did you mean: search?'),
          ]),
        );
      });
    });

    describe('Fuzzy matching for unknown parameters', () => {
      it('should provide fuzzy suggestions for similar parameter names', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?statu=TODO') // Missing 's' from 'status'
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('statu'),
          ]),
        );
      });

      it('should provide fallback message for completely unknown parameters', async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/tasks?randomParam=value')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(400);

        expect(response.body.details).toEqual(
          expect.arrayContaining([
            expect.stringContaining('Unknown parameters: randomParam'),
            expect.stringContaining('Valid parameters are:'),
          ]),
        );
      });
    });

    describe('Valid parameters should work correctly', () => {
      it('should accept correct parameter names', async () => {
        await request(app.getHttpServer())
          .get('/api/v1/tasks?status=TODO&sort_by=created_at&sort_order=desc&limit=10&page=1')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);
      });

      it('should accept search parameter correctly', async () => {
        await request(app.getHttpServer())
          .get('/api/v1/tasks?search=priority&priority=HIGH')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);
      });
    });
  });

  describe('Query Parameter Suggestions for project-scoped tasks endpoint', () => {
    it('should validate parameters for project-scoped filter endpoint', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter?sort=created_at&pageSize=10`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Unknown parameter \'sort\'. Did you mean: sort_by, sort_order?'),
          expect.stringContaining('Unknown parameter \'pageSize\'. Did you mean: limit?'),
        ]),
      );
    });

    it('should accept valid parameters for project-scoped filter endpoint', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks/filter?status=TODO&sort_by=priority&sort_order=asc`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });
  });

  describe('Helpful examples in error responses', () => {
    it('should include helpful examples in error responses', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?invalidParam=value')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Common examples:'),
          expect.stringContaining('Example: ?status=TODO&priority=HIGH'),
          expect.stringContaining('Example: ?sort_by=created_at&sort_order=desc'),
          expect.stringContaining('Example: ?page=1&limit=20'),
        ]),
      );
      expect(response.body).toHaveProperty('hint', 'Check the API documentation for valid parameter names and examples');
    });
  });
});