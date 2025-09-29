import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, HttpStatus } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../src/database';
import { SharedModule } from '../src/common/shared';
import { AuthModule } from '../src/modules/auth';
import { UsersModule } from '../src/modules/users';
import { ProjectsModule } from '../src/modules/projects';
import { AppConfigModule } from '../src/config';
import { JsonParsingExceptionFilter } from '../src/common/filters/json-parsing-exception.filter';
import request from 'supertest';
import * as express from 'express';

describe('JSON Parsing Integration Tests (e2e)', () => {
  let app: INestApplication;
  let httpServer: any;

  beforeAll(async () => {
    // Create test application with minimal required modules
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        AppConfigModule, // Configuration module
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: false,
        }),
        SharedModule, // Required for ConnectionManagerService
        DatabaseModule, // Database connection
        AuthModule, // Authentication endpoints to test
        UsersModule, // User endpoints to test
        ProjectsModule, // Project endpoints to test
      ],
      providers: [
        // Register the JSON parsing exception filter globally
        {
          provide: 'APP_FILTER',
          useClass: JsonParsingExceptionFilter,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Apply the same JSON parser configuration as in main.ts
    app.use(
      express.json({
        limit: '1mb',
        strict: true,
      }),
    );
    app.use(
      express.urlencoded({
        extended: true,
        limit: '1mb',
      }),
    );

    await app.init();
    httpServer = app.getHttpServer();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Authentication endpoints with malformed JSON', () => {
    const authEndpoints = [
      { method: 'post', path: '/auth/login', description: 'User login' },
      {
        method: 'post',
        path: '/auth/register',
        description: 'User registration',
      },
      {
        method: 'post',
        path: '/auth/forgot-password',
        description: 'Forgot password',
      },
    ];

    authEndpoints.forEach(({ method, path, description }) => {
      describe(`${method.toUpperCase()} ${path} (${description})`, () => {
        it('should handle unescaped special characters in JSON strings', async () => {
          const malformedJson = `{"email": "test@example.com", "password": "password with "quotes" inside"}`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringMatching(/Invalid JSON format/),
            path,
            method: method.toUpperCase(),
            timestamp: expect.any(String),
          });

          // Should contain correlation ID if present
          if (response.body.requestId) {
            expect(response.body.requestId).toBeDefined();
          }
        });

        it('should handle malformed escape sequences', async () => {
          const malformedJson = `{"email": "test@example.com", "password": "password\\x"}`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringContaining('Invalid JSON format'),
          });
        });

        it('should handle incomplete JSON structures', async () => {
          const malformedJson = `{"email": "test@example.com", "password": "password123"`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringContaining('Invalid JSON format'),
          });
        });

        it('should handle trailing commas in JSON objects', async () => {
          const malformedJson = `{"email": "test@example.com", "password": "password123",}`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringContaining('Invalid JSON format'),
          });
        });

        it('should handle unquoted property names', async () => {
          const malformedJson = `{email: "test@example.com", password: "password123"}`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringContaining('Invalid JSON format'),
          });
        });

        it('should handle single quotes instead of double quotes', async () => {
          const malformedJson = `{'email': 'test@example.com', 'password': 'password123'}`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
          });
        });

        it('should handle completely invalid JSON content', async () => {
          const malformedJson = `this is not json at all`;

          const response = await request(httpServer)
            .post(path)
            .set('Content-Type', 'application/json')
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body).toMatchObject({
            statusCode: HttpStatus.BAD_REQUEST,
            error: 'JSON Parsing Error',
            message: expect.stringContaining('Invalid JSON format'),
          });
        });
      });
    });

    it('should handle the original "exclamation mark in password" scenario', async () => {
      // This tests the original issue discovered during API testing
      const jsonWithExclamationMark = JSON.stringify({
        email: 'test@example.com',
        password: 'SecurePass123!', // Exclamation mark should be fine in properly formed JSON
      });

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(jsonWithExclamationMark);

      // This should NOT trigger a JSON parsing error (the original issue was curl escaping)
      // Instead, it should be processed normally and return a 401 (invalid credentials)
      // or a validation error if the user doesn't exist
      expect(response.status).not.toBe(HttpStatus.BAD_REQUEST);
      expect(response.body.error).not.toBe('JSON Parsing Error');
    });
  });

  describe('Project endpoints with malformed JSON', () => {
    // Note: These endpoints would normally require authentication
    // but we're testing JSON parsing which occurs before authentication

    it('should handle malformed JSON in project creation', async () => {
      const malformedJson = `{"name": "Test Project", "description": "A project with unescaped quote"}`;

      const response = await request(httpServer)
        .post('/projects')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
        path: '/projects',
        method: 'POST',
      });
    });

    it('should handle malformed JSON in project updates', async () => {
      const malformedJson = `{"name": "Updated Name", "description": }`;

      const response = await request(httpServer)
        .patch('/projects/550e8400-e29b-41d4-a716-446655440000')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
        method: 'PATCH',
      });
    });
  });

  describe('User endpoints with malformed JSON', () => {
    it('should handle malformed JSON in profile updates', async () => {
      const malformedJson = `{"firstName": "John", "lastName": "Doe",}`;

      const response = await request(httpServer)
        .patch('/users/me')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
      });
    });
  });

  describe('Error response structure validation', () => {
    it('should return consistent error response structure', async () => {
      const malformedJson = `{"invalid": json}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      // Validate complete error response structure
      expect(response.body).toEqual({
        statusCode: HttpStatus.BAD_REQUEST,
        timestamp: expect.stringMatching(
          /\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z/,
        ),
        path: '/auth/login',
        method: 'POST',
        message: expect.any(String),
        error: 'JSON Parsing Error',
        // requestId is optional and depends on request ID middleware
        ...(response.body.requestId && { requestId: expect.any(String) }),
      });
    });

    it('should not include sensitive details in production-like environment', async () => {
      const malformedJson = `{"test": invalid}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      // Should not include debugging details unless in development
      expect(response.body.details).toBeUndefined();
      expect(response.body.stack).toBeUndefined();
    });
  });

  describe('Content-Type header handling', () => {
    it('should still handle malformed JSON with correct Content-Type', async () => {
      const malformedJson = `{"email": test@example.com}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json; charset=utf-8')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.error).toBe('JSON Parsing Error');
    });

    it('should handle malformed JSON without Content-Type header', async () => {
      const malformedJson = `{"email": invalid}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.error).toBe('JSON Parsing Error');
    });
  });

  describe('Large payload handling', () => {
    it('should handle JSON parsing errors in large payloads', async () => {
      // Create a reasonably large malformed JSON payload
      const largeDescription = 'A'.repeat(1000);
      const malformedJson = `{"name": "Test", "description": "${largeDescription}", "invalid": }`;

      const response = await request(httpServer)
        .post('/projects')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
      });
    });

    it('should handle payload size limits gracefully', async () => {
      // Create a payload that exceeds the 1MB limit
      const hugeData = 'x'.repeat(2 * 1024 * 1024); // 2MB
      const hugeJson = `{"data": "${hugeData}"}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(hugeJson);

      // Should get a 413 Payload Too Large or similar error
      // This tests that our size limits are working
      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('Unicode and special character handling', () => {
    it('should handle valid JSON with Unicode characters correctly', async () => {
      const unicodeJson = JSON.stringify({
        email: 'user@example.com',
        password: 'password123',
        name: 'José María 🌟',
      });

      const response = await request(httpServer)
        .post('/auth/register')
        .set('Content-Type', 'application/json')
        .send(unicodeJson);

      // Should NOT return JSON parsing error - this is valid JSON
      expect(response.body.error).not.toBe('JSON Parsing Error');
    });

    it('should handle malformed Unicode escape sequences', async () => {
      const malformedJson = `{"name": "User\\uXXXX", "email": "test@example.com"}`;

      const response = await request(httpServer)
        .post('/auth/register')
        .set('Content-Type', 'application/json')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
      });
    });
  });

  describe('HTTP methods and endpoints coverage', () => {
    const endpointTests = [
      { method: 'post', path: '/auth/login' },
      { method: 'post', path: '/auth/register' },
      { method: 'post', path: '/projects' },
      { method: 'patch', path: '/users/me' },
      { method: 'put', path: '/projects/550e8400-e29b-41d4-a716-446655440000' },
    ];

    endpointTests.forEach(({ method, path }) => {
      it(`should handle malformed JSON on ${method.toUpperCase()} ${path}`, async () => {
        const malformedJson = `{"test": malformed json}`;

        const response = await (request(httpServer) as any)
          [method](path)
          .set('Content-Type', 'application/json')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body).toMatchObject({
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'JSON Parsing Error',
          path,
          method: method.toUpperCase(),
        });
      });
    });
  });

  describe('Edge cases and robustness', () => {
    it('should handle empty malformed JSON', async () => {
      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('{')
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.error).toBe('JSON Parsing Error');
    });

    it('should handle null bytes in JSON', async () => {
      const malformedJson = `{"email": "test@example.com\\u0000", "password": "test"}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(malformedJson);

      // This might or might not cause a JSON parsing error depending on implementation
      // The important thing is that it handles it gracefully
      expect(response.status).toBeGreaterThanOrEqual(400);
    });

    it('should handle JSON with control characters', async () => {
      const malformedJson = `{"email": "test@example.com", "password": "test\\n\\r\\t"}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send(malformedJson);

      // This is actually valid JSON, so should not cause parsing error
      expect(response.body.error).not.toBe('JSON Parsing Error');
    });
  });

  describe('Performance and stability', () => {
    it('should handle multiple malformed requests without degradation', async () => {
      const requests = Array(10)
        .fill(null)
        .map(() =>
          request(httpServer)
            .post('/auth/login')
            .set('Content-Type', 'application/json')
            .send('{"malformed": json}')
            .expect(HttpStatus.BAD_REQUEST),
        );

      const responses = await Promise.all(requests);

      responses.forEach(response => {
        expect(response.body).toMatchObject({
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'JSON Parsing Error',
        });
      });
    });

    it('should maintain fast response times for JSON parsing errors', async () => {
      const startTime = Date.now();

      await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"invalid": syntax}')
        .expect(HttpStatus.BAD_REQUEST);

      const responseTime = Date.now() - startTime;

      // Should respond quickly (less than 100ms for parsing errors)
      expect(responseTime).toBeLessThan(100);
    });
  });

  describe('Enhanced client detection and guidance', () => {
    beforeAll(() => {
      // Ensure we're in development mode for detailed error responses
      process.env.NODE_ENV = 'development';
    });

    afterAll(() => {
      // Reset environment
      process.env.NODE_ENV = 'test';
    });

    describe('curl client detection', () => {
      it('should detect curl and provide shell-specific guidance', async () => {
        const malformedJson = `{"email": "test@example.com", "password": "invalid}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'curl/7.68.0')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body).toMatchObject({
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'JSON Parsing Error',
          details: expect.objectContaining({
            clientInfo: expect.objectContaining({
              type: 'curl',
              name: 'curl',
              isShellBased: true,
            }),
            suggestion: expect.stringContaining('curl'),
            shellExamples: expect.objectContaining({
              'Using JSON.stringify (Recommended)':
                expect.stringContaining('JSON_DATA'),
              'Proper quote escaping': expect.stringContaining('curl -d'),
            }),
          }),
        });
      });

      it('should provide version information when available', async () => {
        const malformedJson = `{"invalid": json}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'curl/8.1.2')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.clientInfo).toMatchObject({
          type: 'curl',
          name: 'curl',
          version: '8.1.2',
          isShellBased: true,
        });
      });
    });

    describe('Postman client detection', () => {
      it('should detect Postman and provide appropriate guidance', async () => {
        const malformedJson = `{"email": "test@example.com", "password": }`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'PostmanRuntime/7.29.2')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details).toMatchObject({
          clientInfo: expect.objectContaining({
            type: 'postman',
            name: 'Postman',
            isShellBased: false,
          }),
          suggestion: expect.stringContaining('Postman'),
        });

        // Postman should not get shell examples
        expect(response.body.details.shellExamples).toBeUndefined();
      });
    });

    describe('HTTPie client detection', () => {
      it('should detect HTTPie and provide shell guidance', async () => {
        const malformedJson = `{"test": invalid}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'HTTPie/3.2.0')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details).toMatchObject({
          clientInfo: expect.objectContaining({
            type: 'api-client',
            name: 'HTTPie',
            version: '3.2.0',
            isShellBased: true,
          }),
          shellExamples: expect.objectContaining({
            'Using JSON.stringify (Recommended)': expect.any(String),
          }),
        });
      });
    });

    describe('Browser client detection', () => {
      it('should detect browser clients', async () => {
        const malformedJson = `{"invalid": syntax}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set(
            'User-Agent',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          )
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.clientInfo).toMatchObject({
          type: 'browser',
          name: 'Browser',
          isShellBased: false,
        });

        expect(response.body.details.shellExamples).toBeUndefined();
      });
    });

    describe('Unknown client handling', () => {
      it('should handle unknown clients gracefully', async () => {
        const malformedJson = `{"test": malformed}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'CustomClient/1.0.0')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.clientInfo).toMatchObject({
          type: 'unknown',
          name: 'Unknown Client',
          isShellBased: false,
        });
      });

      it('should handle missing User-Agent header', async () => {
        const malformedJson = `{"missing": userAgent}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.clientInfo).toMatchObject({
          type: 'unknown',
          name: 'Unknown Client',
          isShellBased: false,
        });
      });
    });
  });

  describe('Enhanced error messages and suggestions', () => {
    beforeAll(() => {
      process.env.NODE_ENV = 'development';
    });

    afterAll(() => {
      process.env.NODE_ENV = 'test';
    });

    describe('Escaped character errors', () => {
      it('should provide curl-specific guidance for escape character errors', async () => {
        const malformedJson = `{"password": "test\\x"}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'curl/7.68.0')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.suggestion).toMatch(
          /properly escaped.*curl.*JSON\.stringify/s,
        );
      });

      it('should provide generic shell guidance for non-curl clients', async () => {
        const malformedJson = `{"password": "test\\x"}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .set('User-Agent', 'wget/1.20.3')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.suggestion).toMatch(
          /properly escaped.*shell-based tools/s,
        );
      });
    });

    describe('JSON validator links', () => {
      it('should include JSON validator links in development mode', async () => {
        const malformedJson = `{"invalid": json}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.details.jsonValidatorLinks).toEqual([
          'https://jsonlint.com/',
          'https://jsonformatter.curiousconcept.com/',
          'https://codebeautify.org/jsonvalidator',
        ]);
      });
    });

    describe('Request body preview', () => {
      it('should indicate when body preview is not available', async () => {
        const malformedJson = `{"test": invalid}`;

        const response = await request(httpServer)
          .post('/auth/login')
          .set('Content-Type', 'application/json')
          .send(malformedJson)
          .expect(HttpStatus.BAD_REQUEST);

        // Since we don't have raw body capture middleware in tests
        expect(response.body.details.bodyPreview).toBe(
          'Request body not available (enable raw body capture for debugging)',
        );
      });
    });
  });

  describe('Production mode behaviour', () => {
    beforeAll(() => {
      process.env.NODE_ENV = 'production';
    });

    afterAll(() => {
      process.env.NODE_ENV = 'test';
    });

    it('should not include detailed debugging information in production', async () => {
      const malformedJson = `{"production": test}`;

      const response = await request(httpServer)
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .set('User-Agent', 'curl/7.68.0')
        .send(malformedJson)
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.details).toBeUndefined();
      expect(response.body).toMatchObject({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'JSON Parsing Error',
        message: expect.stringContaining('Invalid JSON format'),
      });
    });
  });

  describe('Comprehensive client scenarios', () => {
    beforeAll(() => {
      process.env.NODE_ENV = 'development';
    });

    afterAll(() => {
      process.env.NODE_ENV = 'test';
    });

    const clientScenarios = [
      {
        name: 'curl with version',
        userAgent: 'curl/7.81.0',
        expectedType: 'curl',
        shouldHaveShellExamples: true,
      },
      {
        name: 'HTTPie',
        userAgent: 'HTTPie/3.2.0',
        expectedType: 'api-client',
        shouldHaveShellExamples: true,
      },
      {
        name: 'wget',
        userAgent: 'Wget/1.20.3 (linux-gnu)',
        expectedType: 'api-client',
        shouldHaveShellExamples: true,
      },
      {
        name: 'Postman',
        userAgent: 'PostmanRuntime/7.29.2',
        expectedType: 'postman',
        shouldHaveShellExamples: false,
      },
      {
        name: 'Insomnia',
        userAgent: 'insomnia/2022.6.0',
        expectedType: 'api-client',
        shouldHaveShellExamples: false,
      },
      {
        name: 'Chrome browser',
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Safari/537.36',
        expectedType: 'browser',
        shouldHaveShellExamples: false,
      },
      {
        name: 'Mobile Safari',
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
        expectedType: 'mobile',
        shouldHaveShellExamples: false,
      },
    ];

    clientScenarios.forEach(
      ({ name, userAgent, expectedType, shouldHaveShellExamples }) => {
        it(`should correctly detect and handle ${name}`, async () => {
          const malformedJson = `{"client": "${name.replace(/\s+/g, '_')}"}`;

          const response = await request(httpServer)
            .post('/auth/login')
            .set('Content-Type', 'application/json')
            .set('User-Agent', userAgent)
            .send(malformedJson)
            .expect(HttpStatus.BAD_REQUEST);

          expect(response.body.details.clientInfo.type).toBe(expectedType);

          if (shouldHaveShellExamples) {
            expect(response.body.details.shellExamples).toBeDefined();
            expect(typeof response.body.details.shellExamples).toBe('object');
          } else {
            expect(response.body.details.shellExamples).toBeUndefined();
          }
        });
      },
    );
  });
});
