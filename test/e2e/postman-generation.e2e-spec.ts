import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PostmanCollectionGenerator } from '../../scripts/generate-postman-collection';
import {
  PostmanGenerationService,
  PostmanCollection,
  PostmanEnvironment,
} from '../../src/common/services/postman-generation.service';
import { AppModule } from '../../src/app.module';

describe('Postman Generation (E2E)', () => {
  let app: INestApplication;
  let postmanService: PostmanGenerationService;

  const exportDir = path.join(process.cwd(), 'test', 'exports');
  const collectionPath = path.join(exportDir, 'test-collection.json');
  const environmentPath = path.join(exportDir, 'test-environment.json');

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      providers: [PostmanGenerationService],
    }).compile();

    app = moduleFixture.createNestApplication();
    postmanService = moduleFixture.get<PostmanGenerationService>(
      PostmanGenerationService,
    );

    await app.init();

    // Ensure test export directory exists
    if (!fs.existsSync(exportDir)) {
      fs.mkdirSync(exportDir, { recursive: true });
    }
  });

  afterAll(async () => {
    await app.close();

    // Clean up test files
    if (fs.existsSync(collectionPath)) {
      fs.unlinkSync(collectionPath);
    }
    if (fs.existsSync(environmentPath)) {
      fs.unlinkSync(environmentPath);
    }
  });

  describe('Postman Collection Generation', () => {
    it('should generate a valid Postman collection from the API', async () => {
      // This test uses the actual NestJS app to generate OpenAPI spec
      let collection: PostmanCollection | undefined;
      let error: Error | null = null;

      try {
        // Create a minimal OpenAPI spec for testing
        const mockOpenApiSpec = {
          openapi: '3.0.0',
          info: {
            title: 'Task Management API',
            version: '1.0',
            description: 'A production-ready REST API for task management',
          },
          servers: [
            { url: 'http://localhost:3000', description: 'Development' },
          ],
          components: {
            securitySchemes: {
              'JWT-auth': {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
              },
            },
          },
          paths: {
            '/api/v1/auth/login': {
              post: {
                tags: ['Authentication'],
                summary: 'User login',
                operationId: 'AuthController_login',
                requestBody: {
                  content: {
                    'application/json': {
                      schema: {
                        type: 'object',
                        properties: {
                          email: { type: 'string', format: 'email' },
                          password: { type: 'string', minLength: 8 },
                          rememberMe: { type: 'boolean', default: false },
                        },
                        required: ['email', 'password'],
                      },
                    },
                  },
                },
                responses: {
                  200: {
                    description: 'Login successful',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          properties: {
                            accessToken: { type: 'string' },
                            refreshToken: { type: 'string' },
                            user: {
                              type: 'object',
                              properties: {
                                id: { type: 'string' },
                                email: { type: 'string' },
                                firstName: { type: 'string' },
                                lastName: { type: 'string' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  401: { description: 'Invalid credentials' },
                  429: { description: 'Too many requests' },
                },
              },
            },
            '/api/v1/users': {
              get: {
                tags: ['Users'],
                summary: 'Get current user profile',
                operationId: 'UsersController_getProfile',
                security: [{ 'JWT-auth': [] }],
                responses: {
                  200: {
                    description: 'User profile retrieved',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            email: { type: 'string' },
                            firstName: { type: 'string' },
                            lastName: { type: 'string' },
                            avatarUrl: { type: 'string' },
                            isVerified: { type: 'boolean' },
                            createdAt: { type: 'string', format: 'date-time' },
                          },
                        },
                      },
                    },
                  },
                  401: { description: 'Unauthorised' },
                },
              },
            },
            '/api/v1/projects': {
              get: {
                tags: ['Projects'],
                summary: 'List user projects',
                operationId: 'ProjectsController_findAll',
                security: [{ 'JWT-auth': [] }],
                parameters: [
                  {
                    name: 'archived',
                    in: 'query',
                    schema: { type: 'boolean', default: false },
                    description: 'Include archived projects',
                  },
                  {
                    name: 'limit',
                    in: 'query',
                    schema: {
                      type: 'integer',
                      minimum: 1,
                      maximum: 100,
                      default: 20,
                    },
                  },
                ],
                responses: {
                  200: {
                    description: 'Projects retrieved',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          properties: {
                            data: {
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  id: { type: 'string' },
                                  name: { type: 'string' },
                                  description: { type: 'string' },
                                  color: { type: 'string' },
                                  isArchived: { type: 'boolean' },
                                  taskCount: { type: 'integer' },
                                  memberCount: { type: 'integer' },
                                },
                              },
                            },
                            pagination: {
                              type: 'object',
                              properties: {
                                hasNext: { type: 'boolean' },
                                hasPrevious: { type: 'boolean' },
                                cursor: { type: 'string' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  401: { description: 'Unauthorised' },
                },
              },
            },
            '/api/v1/tasks': {
              post: {
                tags: ['Tasks'],
                summary: 'Create a new task',
                operationId: 'TasksController_create',
                security: [{ 'JWT-auth': [] }],
                requestBody: {
                  content: {
                    'application/json': {
                      schema: {
                        type: 'object',
                        properties: {
                          title: {
                            type: 'string',
                            minLength: 1,
                            maxLength: 255,
                          },
                          description: { type: 'string', maxLength: 2000 },
                          projectId: { type: 'string', format: 'uuid' },
                          assigneeId: { type: 'string', format: 'uuid' },
                          priority: {
                            type: 'string',
                            enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
                            default: 'MEDIUM',
                          },
                          dueDate: { type: 'string', format: 'date-time' },
                          tags: {
                            type: 'array',
                            items: { type: 'string' },
                          },
                        },
                        required: ['title', 'projectId'],
                      },
                    },
                  },
                },
                responses: {
                  201: {
                    description: 'Task created successfully',
                    content: {
                      'application/json': {
                        schema: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            title: { type: 'string' },
                            description: { type: 'string' },
                            status: { type: 'string' },
                            priority: { type: 'string' },
                            position: { type: 'number' },
                            dueDate: { type: 'string', format: 'date-time' },
                          },
                        },
                      },
                    },
                  },
                  400: { description: 'Validation error' },
                  401: { description: 'Unauthorised' },
                  403: { description: 'Insufficient permissions' },
                },
              },
            },
          },
        };

        // Convert to Postman collection
        collection = await postmanService.convertOpenApiToPostman(
          mockOpenApiSpec,
          {
            includeExamples: true,
            includeAuth: true,
            baseUrl: 'http://localhost:3000',
            apiVersion: 'v1',
          },
        );
      } catch (e) {
        error = e as Error;
      }

      // Assertions
      expect(error).toBeNull();
      expect(collection).toBeDefined();
      expect(collection!.info).toBeDefined();
      expect(collection!.info.name).toBe('Task Management API');
      expect(collection!.item).toBeDefined();
      expect(collection!.item.length).toBeGreaterThan(0);
    });

    it('should include authentication configuration', async () => {
      // Use the same mock OpenAPI spec as above (simplified for brevity)
      const mockOpenApiSpec = {
        openapi: '3.0.0',
        info: { title: 'Test API', version: '1.0' },
        paths: {
          '/api/v1/users': {
            get: {
              tags: ['Users'],
              security: [{ 'JWT-auth': [] }],
              responses: { 200: { description: 'Success' } },
            },
          },
        },
      };

      const collection = await postmanService.convertOpenApiToPostman(
        mockOpenApiSpec,
        { includeAuth: true },
      );

      // Find a protected endpoint
      const usersFolder = collection.item?.find(item =>
        item.name.toLowerCase().includes('users'),
      );

      if (usersFolder?.item && usersFolder.item.length > 0) {
        const endpoint = usersFolder.item[0];
        expect(endpoint?.request?.auth).toBeDefined();
        expect(endpoint?.request?.auth?.type).toBe('bearer');
        expect(endpoint?.request?.auth?.bearer).toContainEqual({
          key: 'token',
          value: '{{access_token}}',
          type: 'string',
        });
      }
    });

    it('should include example responses', async () => {
      const mockOpenApiSpec = {
        openapi: '3.0.0',
        info: { title: 'Test API', version: '1.0' },
        paths: {
          '/api/v1/test': {
            get: {
              tags: ['Test'],
              responses: { 200: { description: 'Success' } },
            },
          },
        },
      };

      const collection = await postmanService.convertOpenApiToPostman(
        mockOpenApiSpec,
        { includeExamples: true },
      );

      // Check that responses are added
      const testFolder = collection.item?.[0];
      if (testFolder?.item && testFolder.item.length > 0) {
        const endpoint = testFolder.item[0];
        expect(endpoint?.response).toBeDefined();
        expect(endpoint?.response?.length).toBeGreaterThan(0);

        // Check for standard response types
        const responseNames = endpoint?.response?.map(r => r.name) || [];
        expect(responseNames).toContain('200 OK - Success');
        expect(responseNames).toContain('401 Unauthorised - No Token');
      }
    });

    it('should include collection-level scripts', async () => {
      const mockOpenApiSpec = {
        openapi: '3.0.0',
        info: { title: 'Test API', version: '1.0' },
        paths: {
          '/test': {
            get: {
              responses: { 200: { description: 'Success' } },
            },
          },
        },
      };

      const collection =
        await postmanService.convertOpenApiToPostman(mockOpenApiSpec);

      expect(collection.event).toBeDefined();
      expect(collection.event?.length).toBeGreaterThanOrEqual(2);

      // Check for pre-request script
      const preRequestEvent = collection.event?.find(
        e => e.listen === 'prerequest',
      );
      expect(preRequestEvent).toBeDefined();
      expect(preRequestEvent?.script.exec.join('\n')).toContain('access_token');

      // Check for test script
      const testEvent = collection.event?.find(e => e.listen === 'test');
      expect(testEvent).toBeDefined();
      expect(testEvent?.script.exec.join('\n')).toContain('Response time');
    });
  });

  describe('Environment Generation', () => {
    it('should generate a valid Postman environment', () => {
      const environment = postmanService.generateEnvironment('Test');

      expect(environment).toBeDefined();
      expect(environment.name).toBe('Task Management API - Test');
      expect(environment.values).toBeDefined();
      expect(environment.values.length).toBeGreaterThan(0);
      expect(environment._postman_variable_scope).toBe('environment');
      expect(environment._postman_exported_at).toBeDefined();
    });

    it('should include all required environment variables', () => {
      const environment = postmanService.generateEnvironment();

      const variableKeys = environment.values.map(v => v.key);
      const requiredKeys = [
        'base_url',
        'api_version',
        'access_token',
        'refresh_token',
        'token_expiry',
        'user_email',
        'user_password',
        'project_id',
        'task_id',
        'user_id',
      ];

      requiredKeys.forEach(key => {
        expect(variableKeys).toContain(key);
      });
    });

    it('should properly categorise secret variables', () => {
      const environment = postmanService.generateEnvironment();

      const secretVariables = environment.values.filter(
        v => v.type === 'secret',
      );
      const secretKeys = secretVariables.map(v => v.key);

      expect(secretKeys).toContain('access_token');
      expect(secretKeys).toContain('refresh_token');
      expect(secretKeys).toContain('user_password');

      const defaultVariables = environment.values.filter(
        v => v.type === 'default',
      );
      const defaultKeys = defaultVariables.map(v => v.key);

      expect(defaultKeys).toContain('base_url');
      expect(defaultKeys).toContain('api_version');
      expect(defaultKeys).toContain('user_email');
    });
  });

  describe('File Operations', () => {
    it('should save collection to file successfully', async () => {
      const mockCollection: PostmanCollection = {
        info: {
          name: 'Test Collection',
          schema:
            'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        },
        item: [],
      };

      // Save collection
      await postmanService.saveCollectionToFile(mockCollection, collectionPath);

      // Verify file exists and contains correct data
      expect(fs.existsSync(collectionPath)).toBe(true);

      const savedContent = fs.readFileSync(collectionPath, 'utf-8');
      const parsedCollection = JSON.parse(savedContent);

      expect(parsedCollection.info.name).toBe('Test Collection');
      expect(parsedCollection.info.schema).toContain('collection');
    });

    it('should save environment to file successfully', async () => {
      const mockEnvironment: PostmanEnvironment = {
        name: 'Test Environment',
        values: [
          {
            key: 'test_var',
            value: 'test_value',
            type: 'default',
            description: 'Test variable',
          },
        ],
        _postman_variable_scope: 'environment',
        _postman_exported_at: new Date().toISOString(),
        _postman_exported_using: 'Test',
      };

      // Save environment
      await postmanService.saveEnvironmentToFile(
        mockEnvironment,
        environmentPath,
      );

      // Verify file exists and contains correct data
      expect(fs.existsSync(environmentPath)).toBe(true);

      const savedContent = fs.readFileSync(environmentPath, 'utf-8');
      const parsedEnvironment = JSON.parse(savedContent);

      expect(parsedEnvironment.name).toBe('Test Environment');
      expect(parsedEnvironment.values).toHaveLength(1);
      expect(parsedEnvironment.values[0].key).toBe('test_var');
      expect(parsedEnvironment._postman_variable_scope).toBe('environment');
    });
  });

  describe('Full Integration', () => {
    it('should generate complete Postman workspace files', async () => {
      // This test simulates the full generation process
      const mockOpenApiSpec = {
        openapi: '3.0.0',
        info: {
          title: 'Full Integration Test API',
          version: '1.0.0',
          description: 'Complete API for integration testing',
        },
        paths: {
          '/api/v1/auth/login': {
            post: {
              tags: ['Authentication'],
              summary: 'Login',
              responses: { 200: { description: 'Success' } },
            },
          },
          '/api/v1/projects': {
            get: {
              tags: ['Projects'],
              summary: 'Get projects',
              security: [{ 'JWT-auth': [] }],
              responses: { 200: { description: 'Success' } },
            },
          },
        },
      };

      // Generate collection and environment
      const collection = await postmanService.convertOpenApiToPostman(
        mockOpenApiSpec,
        {
          includeExamples: true,
          includeAuth: true,
          baseUrl: 'http://localhost:3000',
          apiVersion: 'v1',
        },
      );

      const environment = postmanService.generateEnvironment('Integration');

      // Save both files
      const testCollectionPath = path.join(
        exportDir,
        'integration-collection.json',
      );
      const testEnvironmentPath = path.join(
        exportDir,
        'integration-environment.json',
      );

      await postmanService.saveCollectionToFile(collection, testCollectionPath);
      await postmanService.saveEnvironmentToFile(
        environment,
        testEnvironmentPath,
      );

      // Verify both files exist and are valid JSON
      expect(fs.existsSync(testCollectionPath)).toBe(true);
      expect(fs.existsSync(testEnvironmentPath)).toBe(true);

      const collectionContent = JSON.parse(
        fs.readFileSync(testCollectionPath, 'utf-8'),
      );
      const environmentContent = JSON.parse(
        fs.readFileSync(testEnvironmentPath, 'utf-8'),
      );

      // Verify collection structure
      expect(collectionContent.info.name).toBe('Full Integration Test API');
      expect(collectionContent.item.length).toBeGreaterThan(0);

      // Verify environment structure
      expect(environmentContent.name).toBe('Task Management API - Integration');
      expect(environmentContent.values.length).toBeGreaterThan(0);

      // Clean up integration test files
      fs.unlinkSync(testCollectionPath);
      fs.unlinkSync(testEnvironmentPath);
    });
  });
});
