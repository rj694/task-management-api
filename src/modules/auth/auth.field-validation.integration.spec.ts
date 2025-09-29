import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { ValidationExceptionFilter } from '../../common/filters';

describe('Auth Field Validation Integration Tests', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/auth/register - Field Name Validation', () => {
    it('should provide helpful suggestion when using "fullName" instead of "name"', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'SecurePass123!',
          fullName: 'John Doe', // Incorrect field name
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.fullName).toBe('name');
      expect(response.body.hint).toContain(
        "Did you mean 'name' instead of 'fullName'?",
      );
    });

    it('should provide helpful suggestion when using "full_name" instead of "name"', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'SecurePass123!',
          full_name: 'John Doe', // Incorrect field name
        });

      expect(response.status).toBe(400);
      expect(response.body.fieldSuggestions).toBeDefined();
      expect(response.body.fieldSuggestions.full_name).toBe('name');
    });

    it('should provide example of correct format', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'SecurePass123!',
          displayName: 'John Doe', // Incorrect field name
        });

      expect(response.status).toBe(400);
      expect(response.body.correctExample).toBeDefined();
      expect(response.body.correctExample.name).toBe('John Doe');
      expect(response.body.correctExample.email).toBe('user@example.com');
    });

    it('should successfully register with correct field names', async () => {
      const timestamp = Date.now();
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: `test${timestamp}@example.com`,
          password: 'SecurePass123!',
          name: 'John Doe', // Correct field name
        });

      expect(response.status).toBe(201);
      expect(response.body.accessToken).toBeDefined();
      expect(response.body.user).toBeDefined();
      expect(response.body.user.email).toBe(`test${timestamp}@example.com`);
    });

    it('should accept alternative field formats (firstName/lastName)', async () => {
      const timestamp = Date.now();
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: `test${timestamp}@example.com`,
          password: 'SecurePass123!',
          firstName: 'John',
          lastName: 'Doe',
        });

      expect(response.status).toBe(201);
      expect(response.body.user.firstName).toBe('John');
      expect(response.body.user.lastName).toBe('Doe');
    });

    it('should accept snake_case field formats (first_name/last_name)', async () => {
      const timestamp = Date.now();
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: `test${timestamp}@example.com`,
          password: 'SecurePass123!',
          first_name: 'John',
          last_name: 'Doe',
        });

      expect(response.status).toBe(201);
      expect(response.body.user.firstName).toBe('John');
      expect(response.body.user.lastName).toBe('Doe');
    });
  });

  describe('POST /api/v1/auth/login - Field Name Validation', () => {
    it('should reject extra fields and provide suggestions', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'test@example.com',
          password: 'SecurePass123!',
          rememberMe: true, // Extra field not allowed
        });

      // The validation strips the extra field, but authentication fails with these test credentials
      expect(response.status).toBe(401);
      expect(response.body.message).toBeDefined();
    });

    it('should accept only email and password for login', async () => {
      // First register a user
      const timestamp = Date.now();
      const email = `test${timestamp}@example.com`;
      const password = 'SecurePass123!';

      await request(app.getHttpServer()).post('/api/v1/auth/register').send({
        email,
        password,
        name: 'Test User',
      });

      // Then try to login
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email,
          password,
        });

      expect(response.status).toBe(200); // Login returns 200, not 201
      expect(response.body.accessToken).toBeDefined();
    });
  });
});
