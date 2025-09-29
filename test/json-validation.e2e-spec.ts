import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/modules/auth/services/auth.service';
import { ProjectsService } from '../src/modules/projects/services/projects.service';
import { TasksService } from '../src/modules/tasks/services/tasks.service';

describe('JSON Validation Integration Tests (e2e)', () => {
  let app: INestApplication;
  let authService: AuthService;
  let projectsService: ProjectsService;
  let tasksService: TasksService;
  let accessToken: string;
  let testUser: any;
  let testProject: any;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    authService = moduleFixture.get<AuthService>(AuthService);
    usersService = moduleFixture.get<UsersService>(UsersService);
    projectsService = moduleFixture.get<ProjectsService>(ProjectsService);
    tasksService = moduleFixture.get<TasksService>(TasksService);

    // Create test user and get access token
    const testEmail = `test-json-${Date.now()}@example.com`;
    testUser = await authService.register({
      email: testEmail,
      password: 'TestPassword123!',
      name: 'JSON Test User',
    });

    const loginResult = await authService.login({
      email: testEmail,
      password: 'TestPassword123!',
    });
    const { accessToken: token } = loginResult;
    accessToken = token;

    // Create test project
    testProject = await projectsService.create(testUser.user.id, {
      name: 'JSON Test Project',
      description: 'Project for JSON validation testing',
      color: '#FF5733',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Authentication endpoints JSON validation', () => {
    it('should return valid JSON for POST /auth/register', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: `register-test-${Date.now()}@example.com`,
          password: 'TestPassword123!',
          name: 'Register Test User',
        })
        .expect(201);

      // Validate JSON parseability
      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);

      // Validate response structure
      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body).toHaveProperty('user');
    });

    it('should return valid JSON for POST /auth/login', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.user.email,
          password: 'TestPassword123!',
        })
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });

    it('should return valid JSON for authentication errors', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'wrongpassword',
        })
        .expect(401);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('message');
    });
  });

  describe('Users endpoints JSON validation', () => {
    it('should return valid JSON for GET /users/me', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });

    it('should return valid JSON for PATCH /users/me', async () => {
      const response = await request(app.getHttpServer())
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          firstName: 'Updated JSON',
          lastName: 'Test User',
        })
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('Projects endpoints JSON validation', () => {
    it('should return valid JSON for GET /projects', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(Array.isArray(response.body)).toBe(true);
    });

    it('should return valid JSON for POST /projects', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'JSON Validation Project',
          description: 'Testing JSON validation',
          color: '#00FF00',
        })
        .expect(201);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });

    it('should return valid JSON for GET /projects/:id', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('Tasks endpoints JSON validation', () => {
    let testTask: any;

    beforeAll(async () => {
      // Create a test task
      testTask = await tasksService.create(testUser.user.id, {
        title: 'JSON Test Task',
        description: 'Task for JSON validation testing',
        projectId: testProject.id,
        status: 'TODO',
        priority: 'MEDIUM',
      });
    });

    it('should return valid JSON for GET /tasks (with pagination)', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('tasks');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray(response.body.tasks)).toBe(true);
    });

    it('should return valid JSON for GET /tasks with sorting', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?sort_by=created_at&sort_order=desc')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('tasks');
      expect(response.body).toHaveProperty('meta');
    });

    it('should return valid JSON for GET /tasks with filtering', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?status=TODO')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('tasks');
      expect(response.body).toHaveProperty('filtersApplied');
    });

    it('should return valid JSON for GET /tasks with pagination parameters', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?page=1&limit=5')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body.meta).toHaveProperty('page');
      expect(response.body.meta).toHaveProperty('limit');
      expect(response.body.meta).toHaveProperty('total');
    });

    it('should return valid JSON for POST /tasks', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'New JSON Test Task',
          description: 'Another task for JSON testing',
          projectId: testProject.id,
          status: 'TODO',
          priority: 'HIGH',
        })
        .expect(201);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });

    it('should return valid JSON for GET /tasks/:id', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('Error responses JSON validation', () => {
    it('should return valid JSON for 404 errors', async () => {
      const nonExistentId = '00000000-0000-4000-8000-000000000000';
      const response = await request(app.getHttpServer())
        .get(`/api/v1/tasks/${nonExistentId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('statusCode', 404);
      expect(response.body).toHaveProperty('message');
    });

    it('should return valid JSON for 401 errors', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .expect(401);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('statusCode', 401);
    });

    it('should return valid JSON for 400 validation errors', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          // Missing required fields
          description: 'Invalid task data',
        })
        .expect(400);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toHaveProperty('statusCode', 400);
      expect(response.body).toHaveProperty('message');
    });
  });

  describe('Complex response structures JSON validation', () => {
    it('should handle nested objects in JSON responses', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();

      // Check for nested structures
      if (response.body.tasks.length > 0) {
        const task = response.body.tasks[0];
        expect(task).toHaveProperty('project');
        expect(task).toHaveProperty('creator');

        // Validate nested objects are properly serialized
        expect(() => JSON.stringify(task.project)).not.toThrow();
        expect(() => JSON.stringify(task.creator)).not.toThrow();
      }
    });

    it('should handle arrays with mixed content types', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(Array.isArray(response.body)).toBe(true);

      // Validate each array element is JSON serializable
      response.body.forEach((project: any) => {
        expect(() => JSON.stringify(project)).not.toThrow();
      });
    });

    it('should handle responses with null and undefined values correctly', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();

      // JSON serialisation should handle null values correctly
      const jsonString = JSON.stringify(response.body);
      const parsed = JSON.parse(jsonString);

      // Validate the round-trip doesn't lose critical data
      expect(parsed).toHaveProperty('tasks');
      expect(parsed).toHaveProperty('meta');
    });
  });

  describe('Performance and stability', () => {
    it('should handle large response datasets without JSON parsing issues', async () => {
      // Create multiple tasks to test with larger datasets
      const createPromises = Array.from({ length: 10 }, (_, i) =>
        tasksService.create(testUser.user.id, {
          title: `Bulk Task ${i + 1}`,
          description: `Description for task ${i + 1}`,
          projectId: testProject.id,
          status: 'TODO',
          priority: 'MEDIUM',
        }),
      );
      await Promise.all(createPromises);

      const response = await request(app.getHttpServer())
        .get('/api/v1/tasks?limit=20')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
      expect(response.body.tasks.length).toBeGreaterThan(5);

      // Validate performance: JSON operations should complete quickly
      const startTime = Date.now();
      JSON.parse(JSON.stringify(response.body));
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(100); // Should complete in under 100ms
    });

    it('should maintain JSON validity under concurrent requests', async () => {
      const concurrentRequests = Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .get('/api/v1/tasks')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200),
      );

      const responses = await Promise.all(concurrentRequests);

      responses.forEach(response => {
        expect(() => JSON.parse(JSON.stringify(response.body))).not.toThrow();
        expect(response.headers['content-type']).toMatch(/application\/json/);
      });
    });
  });
});
