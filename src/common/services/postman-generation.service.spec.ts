import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import {
  PostmanGenerationService,
  PostmanCollection,
  PostmanEnvironment,
  PostmanItem,
  GenerationOptions,
} from './postman-generation.service';

// Mock the openapi-to-postmanv2 module
jest.mock('openapi-to-postmanv2', () => ({
  convert: jest.fn(),
}));

// Mock fs module
jest.mock('fs', () => ({
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

// Mock path module
jest.mock('path', () => ({
  dirname: jest.fn(),
  join: jest.fn(),
}));

// Get access to the mocked converter
const mockConverter = require('openapi-to-postmanv2');

describe('PostmanGenerationService', () => {
  let service: PostmanGenerationService;
  let mockFs: jest.Mocked<typeof fs>;
  let mockPath: jest.Mocked<typeof path>;

  const mockOpenApiSpec = {
    openapi: '3.0.0',
    info: {
      title: 'Test API',
      version: '1.0.0',
      description: 'Test API Description',
    },
    paths: {
      '/auth/login': {
        post: {
          tags: ['Authentication'],
          summary: 'User login',
          responses: {
            200: { description: 'Success' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/users': {
        get: {
          tags: ['Users'],
          summary: 'Get users',
          security: [{ JWT: [] }],
          responses: {
            200: { description: 'Success' },
          },
        },
      },
    },
  };

  const mockPostmanCollection: PostmanCollection = {
    info: {
      name: 'Test API',
      description: 'Test API Description',
      schema:
        'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: [
      {
        name: 'Authentication',
        item: [
          {
            name: 'Login',
            request: {
              method: 'POST',
              url: 'http://localhost:3000/auth/login',
            },
          },
        ],
      },
      {
        name: 'Users',
        item: [
          {
            name: 'Get users',
            request: {
              method: 'GET',
              url: 'http://localhost:3000/users',
            },
          },
        ],
      },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PostmanGenerationService,
        {
          provide: Logger,
          useValue: {
            log: jest.fn(),
            error: jest.fn(),
            warn: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<PostmanGenerationService>(PostmanGenerationService);

    // Get the mocked modules
    mockFs = fs as jest.Mocked<typeof fs>;
    mockPath = path as jest.Mocked<typeof path>;

    // Reset all mocks
    jest.clearAllMocks();

    // Setup default mock implementations
    mockPath.dirname.mockReturnValue('/test/exports');
    mockPath.join.mockImplementation((...args) => args.join('/'));
    mockFs.existsSync.mockReturnValue(true);
  });

  describe('convertOpenApiToPostman', () => {
    it('should successfully convert OpenAPI spec to Postman collection', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec);

      // Assert
      expect(result).toBeDefined();
      expect(result.info.name).toBe('Test API');
      expect(result.item).toHaveLength(2);
      expect(mockConverter.convert).toHaveBeenCalledWith(
        { type: 'json', data: mockOpenApiSpec },
        expect.objectContaining({
          folderStrategy: 'Tags',
          includeAuthInfoInExample: true,
          exampleParametersResolution: 'Example',
          requestParametersResolution: 'Example',
          disableBodyPruning: true,
        }),
        expect.any(Function),
      );
    });

    it('should handle conversion errors', async () => {
      // Arrange
      const conversionError = new Error('Conversion failed');
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(conversionError, null);
        },
      );

      // Act & Assert
      await expect(
        service.convertOpenApiToPostman(mockOpenApiSpec),
      ).rejects.toThrow('Conversion failed');
    });

    it('should handle conversion failure result', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: false,
            reason: 'Invalid OpenAPI spec',
          });
        },
      );

      // Act & Assert
      await expect(
        service.convertOpenApiToPostman(mockOpenApiSpec),
      ).rejects.toThrow('Invalid OpenAPI spec');
    });

    it('should handle empty conversion output', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [],
          });
        },
      );

      // Act & Assert
      await expect(
        service.convertOpenApiToPostman(mockOpenApiSpec),
      ).rejects.toThrow('No output from conversion');
    });

    it('should apply generation options correctly', async () => {
      // Arrange
      const options: GenerationOptions = {
        includeExamples: false,
        includeAuth: false,
        baseUrl: 'https://api.example.com',
        apiVersion: 'v2',
      };

      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(
        mockOpenApiSpec,
        options,
      );

      // Assert
      expect(result).toBeDefined();
      expect(result.variable).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'base_url',
            value: 'https://api.example.com',
          }),
          expect.objectContaining({
            key: 'api_version',
            value: 'v2',
          }),
        ]),
      );
    });

    it('should add authentication to protected endpoints', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec, {
        includeAuth: true,
      });

      // Assert
      const usersEndpoint = result.item?.[1]?.item?.[0];
      expect(usersEndpoint?.request?.auth).toEqual({
        type: 'bearer',
        bearer: [
          {
            key: 'token',
            value: '{{access_token}}',
            type: 'string',
          },
        ],
      });
    });

    it('should not add authentication to public endpoints', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec, {
        includeAuth: true,
      });

      // Assert
      const loginEndpoint = result.item?.[0]?.item?.[0];
      expect(loginEndpoint?.request?.auth).toBeUndefined();
    });

    it('should add example responses when enabled', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec, {
        includeExamples: true,
      });

      // Assert
      const loginEndpoint = result.item?.[0]?.item?.[0];
      expect(loginEndpoint?.response).toBeDefined();
      expect(loginEndpoint?.response?.length).toBeGreaterThan(0);

      // Check for standard responses
      const responseNames = loginEndpoint?.response?.map(r => r.name) || [];
      expect(responseNames).toContain('200 OK - Success');
      expect(responseNames).toContain('401 Unauthorized - No Token');
    });

    it('should add pre-request scripts for token management', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec);

      // Assert
      expect(result.event).toBeDefined();
      const preRequestEvent = result.event?.find(
        e => e.listen === 'prerequest',
      );
      expect(preRequestEvent).toBeDefined();
      expect(preRequestEvent?.script.exec.join('\n')).toContain('access_token');
      expect(preRequestEvent?.script.exec.join('\n')).toContain(
        'refresh_token',
      );
    });

    it('should add test scripts for common validations', async () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec);

      // Assert
      expect(result.event).toBeDefined();
      const testEvent = result.event?.find(e => e.listen === 'test');
      expect(testEvent).toBeDefined();
      expect(testEvent?.script.exec.join('\n')).toContain('Response time');
      expect(testEvent?.script.exec.join('\n')).toContain('Content-Type');
    });
  });

  describe('generateEnvironment', () => {
    it('should generate default environment configuration', () => {
      // Act
      const environment = service.generateEnvironment();

      // Assert
      expect(environment.name).toBe('Task Management API - Development');
      expect(environment.values).toHaveLength(12);
      expect(environment._postman_variable_scope).toBe('environment');
      expect(environment._postman_exported_at).toBeDefined();
    });

    it('should generate environment with custom name', () => {
      // Act
      const environment = service.generateEnvironment('Production');

      // Assert
      expect(environment.name).toBe('Task Management API - Production');
    });

    it('should include all required environment variables', () => {
      // Act
      const environment = service.generateEnvironment();

      // Assert
      const variableKeys = environment.values.map(v => v.key);
      expect(variableKeys).toContain('base_url');
      expect(variableKeys).toContain('api_version');
      expect(variableKeys).toContain('access_token');
      expect(variableKeys).toContain('refresh_token');
      expect(variableKeys).toContain('token_expiry');
      expect(variableKeys).toContain('user_email');
      expect(variableKeys).toContain('user_password');
      expect(variableKeys).toContain('project_id');
      expect(variableKeys).toContain('task_id');
      expect(variableKeys).toContain('user_id');
    });

    it('should mark sensitive variables as secret', () => {
      // Act
      const environment = service.generateEnvironment();

      // Assert
      const accessTokenVar = environment.values.find(
        v => v.key === 'access_token',
      );
      const refreshTokenVar = environment.values.find(
        v => v.key === 'refresh_token',
      );
      const passwordVar = environment.values.find(
        v => v.key === 'user_password',
      );

      expect(accessTokenVar?.type).toBe('secret');
      expect(refreshTokenVar?.type).toBe('secret');
      expect(passwordVar?.type).toBe('secret');
    });
  });

  describe('saveCollectionToFile', () => {
    it('should save collection to specified file path', async () => {
      // Arrange
      const collection = mockPostmanCollection;
      const filePath = '/test/exports/collection.json';

      mockFs.existsSync.mockReturnValue(true);

      // Act
      await service.saveCollectionToFile(collection, filePath);

      // Assert
      expect(mockFs.writeFileSync).toHaveBeenCalledWith(
        filePath,
        JSON.stringify(collection, null, 2),
        'utf-8',
      );
    });

    it('should create directory if it does not exist', async () => {
      // Arrange
      const collection = mockPostmanCollection;
      const filePath = '/test/exports/collection.json';

      mockFs.existsSync.mockReturnValue(false);

      // Act
      await service.saveCollectionToFile(collection, filePath);

      // Assert
      expect(mockFs.mkdirSync).toHaveBeenCalledWith('/test/exports', {
        recursive: true,
      });
    });

    it('should handle file save errors', async () => {
      // Arrange
      const collection = mockPostmanCollection;
      const filePath = '/test/exports/collection.json';
      const saveError = new Error('Permission denied');

      mockFs.writeFileSync.mockImplementation(() => {
        throw saveError;
      });

      // Act & Assert
      await expect(
        service.saveCollectionToFile(collection, filePath),
      ).rejects.toThrow('Permission denied');
    });
  });

  describe('saveEnvironmentToFile', () => {
    it('should save environment to specified file path', async () => {
      // Arrange
      const environment = service.generateEnvironment();
      const filePath = '/test/exports/environment.json';

      mockFs.existsSync.mockReturnValue(true);

      // Act
      await service.saveEnvironmentToFile(environment, filePath);

      // Assert
      expect(mockFs.writeFileSync).toHaveBeenCalledWith(
        filePath,
        JSON.stringify(environment, null, 2),
        'utf-8',
      );
    });

    it('should create directory if it does not exist', async () => {
      // Arrange
      const environment = service.generateEnvironment();
      const filePath = '/test/exports/environment.json';

      mockFs.existsSync.mockReturnValue(false);

      // Act
      await service.saveEnvironmentToFile(environment, filePath);

      // Assert
      expect(mockFs.mkdirSync).toHaveBeenCalledWith('/test/exports', {
        recursive: true,
      });
    });

    it('should handle file save errors', async () => {
      // Arrange
      const environment = service.generateEnvironment();
      const filePath = '/test/exports/environment.json';
      const saveError = new Error('Disk full');

      mockFs.writeFileSync.mockImplementation(() => {
        throw saveError;
      });

      // Act & Assert
      await expect(
        service.saveEnvironmentToFile(environment, filePath),
      ).rejects.toThrow('Disk full');
    });
  });

  describe('private methods', () => {
    it('should generate enhanced description', () => {
      // Arrange
      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      return service.convertOpenApiToPostman(mockOpenApiSpec).then(result => {
        // Assert
        expect(result.info.description).toContain('Getting Started');
        expect(result.info.description).toContain('Authentication');
        expect(result.info.description).toContain('Environment Variables');
        expect(result.info.description).toContain('Rate Limiting');
      });
    });

    it('should generate global variables correctly', () => {
      // Arrange
      const options: GenerationOptions = {
        baseUrl: 'https://api.test.com',
        apiVersion: 'v3',
      };

      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: mockPostmanCollection }],
          });
        },
      );

      // Act
      return service
        .convertOpenApiToPostman(mockOpenApiSpec, options)
        .then(result => {
          // Assert
          expect(result.variable).toContainEqual({
            key: 'base_url',
            value: 'https://api.test.com',
            type: 'string',
            description: 'Base URL for the API',
          });
          expect(result.variable).toContainEqual({
            key: 'api_version',
            value: 'v3',
            type: 'string',
            description: 'API version',
          });
        });
    });
  });

  describe('edge cases', () => {
    it('should handle collection without items', async () => {
      // Arrange
      const emptyCollection: PostmanCollection = {
        info: {
          name: 'Empty API',
          schema:
            'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        },
        item: [],
      };

      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: emptyCollection }],
          });
        },
      );

      // Act
      const result = await service.convertOpenApiToPostman(mockOpenApiSpec);

      // Assert
      expect(result).toBeDefined();
      expect(result.item).toHaveLength(0);
    });

    it('should handle items without requests', async () => {
      // Arrange
      const collectionWithFolders: PostmanCollection = {
        info: {
          name: 'Folder API',
          schema:
            'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
        },
        item: [
          {
            name: 'Empty Folder',
            item: [],
          },
          {
            name: 'Folder with description only',
            description: 'Just a folder',
          },
        ],
      };

      mockConverter.convert.mockImplementation(
        (options: any, config: any, callback: Function) => {
          callback(null, {
            result: true,
            output: [{ type: 'collection', data: collectionWithFolders }],
          });
        },
      );

      // Act & Assert
      await expect(
        service.convertOpenApiToPostman(mockOpenApiSpec),
      ).resolves.toBeDefined();
    });
  });
});
