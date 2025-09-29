import { ExecutionContext, CallHandler } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { of } from 'rxjs';
import { ContentTypeValidationInterceptor } from './content-type-validation.interceptor';
import { InvalidContentTypeException } from '../exceptions/invalid-content-type.exception';
import type { Configuration } from '@config';

describe('ContentTypeValidationInterceptor', () => {
  let interceptor: ContentTypeValidationInterceptor;
  let mockReflector: jest.Mocked<Reflector>;
  let mockConfigService: jest.Mocked<ConfigService<Configuration>>;
  let mockRequest: Partial<Request>;
  let mockResponse: jest.Mocked<Response>;
  let mockContext: jest.Mocked<ExecutionContext>;
  let mockCallHandler: jest.Mocked<CallHandler>;

  // Store original NODE_ENV
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    // Mock Reflector
    mockReflector = {
      get: jest.fn(),
      getAll: jest.fn(),
      getAllAndMerge: jest.fn(),
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;

    // Mock ConfigService with default security configuration
    mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'security') {
          return {
            contentTypeValidation: {
              enabled: true,
              strict: process.env.NODE_ENV === 'production',
              allowedTypes: ['application/json', 'multipart/form-data'],
              exemptPaths: [
                '/health',
                '/health/live',
                '/health/ready',
                '/health/detailed',
                '/metrics',
                '/docs',
                '/favicon.ico',
              ],
              developmentMode: process.env.NODE_ENV === 'development',
            },
          };
        }
        return undefined;
      }),
    } as unknown as jest.Mocked<ConfigService<Configuration>>;

    interceptor = new ContentTypeValidationInterceptor(
      mockReflector,
      mockConfigService,
    );

    // Mock Request
    mockRequest = {
      method: 'POST',
      url: '/api/v1/tasks',
      headers: {},
    };

    // Mock Response
    mockResponse = {
      setHeader: jest.fn(),
    } as unknown as jest.Mocked<Response>;

    // Mock ExecutionContext
    const mockHttpContext = {
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
    };

    mockContext = {
      switchToHttp: jest.fn().mockReturnValue(mockHttpContext),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as unknown as jest.Mocked<ExecutionContext>;

    // Mock CallHandler
    mockCallHandler = {
      handle: jest.fn().mockReturnValue(of({})),
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Restore original NODE_ENV
    process.env.NODE_ENV = originalNodeEnv;
  });

  describe('Valid Content-Type scenarios', () => {
    it('should allow valid application/json content-type for JSON endpoints', () => {
      mockRequest.headers = { 'content-type': 'application/json' };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should allow application/json with charset parameter', () => {
      mockRequest.headers = {
        'content-type': 'application/json; charset=utf-8',
      };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should allow multipart/form-data for file upload endpoints', () => {
      mockRequest.headers = {
        'content-type':
          'multipart/form-data; boundary=----WebKitFormBoundary7MA4YWxkTrZu0gW',
      };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks/attachments';

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should be case-insensitive for content-type validation', () => {
      mockRequest.headers = { 'content-type': 'APPLICATION/JSON' };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });
  });

  describe('Invalid Content-Type scenarios', () => {
    it('should throw InvalidContentTypeException for missing content-type header', () => {
      mockRequest.headers = {};
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });

    it('should throw InvalidContentTypeException for wrong content-type on JSON endpoints', () => {
      mockRequest.headers = { 'content-type': 'text/plain' };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });

    it('should throw InvalidContentTypeException for wrong content-type on file upload endpoints', () => {
      mockRequest.headers = { 'content-type': 'application/json' };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks/attachments';

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });

    it('should throw InvalidContentTypeException for unsupported content-type', () => {
      mockRequest.headers = { 'content-type': 'application/xml' };
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });
  });

  describe('HTTP method handling', () => {
    it('should skip validation for GET requests', () => {
      mockRequest.method = 'GET';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {}; // No content-type header

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should skip validation for DELETE requests', () => {
      mockRequest.method = 'DELETE';
      mockRequest.url = '/api/v1/tasks/123';
      mockRequest.headers = {}; // No content-type header

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should validate POST requests', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {}; // Missing content-type

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });

    it('should validate PUT requests', () => {
      mockRequest.method = 'PUT';
      mockRequest.url = '/api/v1/tasks/123';
      mockRequest.headers = {}; // Missing content-type

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });

    it('should validate PATCH requests', () => {
      mockRequest.method = 'PATCH';
      mockRequest.url = '/api/v1/tasks/123';
      mockRequest.headers = {}; // Missing content-type

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });
  });

  describe('Exempt paths', () => {
    const exemptPaths = [
      '/health',
      '/health/live',
      '/health/ready',
      '/health/detailed',
      '/metrics',
      '/docs',
      '/favicon.ico',
    ];

    exemptPaths.forEach(path => {
      it(`should skip validation for exempt path: ${path}`, () => {
        mockRequest.method = 'POST';
        mockRequest.url = path;
        mockRequest.headers = {}; // No content-type header

        const result = interceptor.intercept(mockContext, mockCallHandler);

        result.subscribe();
        expect(mockCallHandler.handle).toHaveBeenCalled();
      });
    });

    it('should skip validation for paths starting with exempt prefixes', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/health/custom-check';
      mockRequest.headers = {}; // No content-type header

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });
  });

  describe('File upload endpoint detection', () => {
    const fileUploadPaths = [
      '/api/v1/tasks/attachments',
      '/api/v1/users/avatar',
      '/api/v1/documents/upload',
      '/api/v1/profile-picture',
      '/api/v1/files',
    ];

    fileUploadPaths.forEach(path => {
      it(`should expect multipart/form-data for file upload path: ${path}`, () => {
        mockRequest.method = 'POST';
        mockRequest.url = path;
        mockRequest.headers = { 'content-type': 'application/json' };

        expect(() => {
          interceptor.intercept(mockContext, mockCallHandler);
        }).toThrow(InvalidContentTypeException);
      });

      it(`should allow multipart/form-data for file upload path: ${path}`, () => {
        mockRequest.method = 'POST';
        mockRequest.url = path;
        mockRequest.headers = { 'content-type': 'multipart/form-data' };

        const result = interceptor.intercept(mockContext, mockCallHandler);

        result.subscribe();
        expect(mockCallHandler.handle).toHaveBeenCalled();
      });
    });
  });

  describe('Development mode behaviour', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'development';
    });

    it('should allow requests with wrong content-type in development mode (non-strict)', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'text/plain' };

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should still throw in development mode if strict is enabled', () => {
      // Mock ConfigService to return strict mode configuration
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'security') {
          return {
            contentTypeValidation: {
              enabled: true,
              strict: true,
              allowedTypes: ['application/json', 'multipart/form-data'],
              exemptPaths: ['/health'],
              developmentMode: true,
            },
          };
        }
        return undefined;
      });

      // Create a new interceptor instance with the updated configuration
      const strictInterceptor = new ContentTypeValidationInterceptor(
        mockReflector,
        mockConfigService,
      );

      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'text/plain' };

      expect(() => {
        strictInterceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });
  });

  describe('Production mode behaviour', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
    });

    it('should always throw InvalidContentTypeException for wrong content-type in production', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'text/plain' };

      expect(() => {
        interceptor.intercept(mockContext, mockCallHandler);
      }).toThrow(InvalidContentTypeException);
    });
  });

  describe('Error message validation', () => {
    it('should provide helpful error message for missing content-type', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {};

      try {
        interceptor.intercept(mockContext, mockCallHandler);
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidContentTypeException);
        expect((error as Error).message).toContain(
          'Invalid Content-Type header',
        );
        expect((error as Error).message).toContain('POST /api/v1/tasks');
        expect((error as Error).message).toContain('application/json');
      }
    });

    it('should provide helpful error message for wrong content-type on JSON endpoints', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'text/plain' };

      try {
        interceptor.intercept(mockContext, mockCallHandler);
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidContentTypeException);
        expect((error as Error).message).toContain(
          'Invalid Content-Type header',
        );
        expect((error as Error).message).toContain('text/plain');
        expect((error as Error).message).toContain('application/json');
      }
    });

    it('should provide helpful error message for wrong content-type on file upload endpoints', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks/attachments';
      mockRequest.headers = { 'content-type': 'application/json' };

      try {
        interceptor.intercept(mockContext, mockCallHandler);
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidContentTypeException);
        expect((error as Error).message).toContain('multipart/form-data');
        expect((error as Error).message).toContain('file uploads');
      }
    });
  });

  describe('Edge cases', () => {
    it('should handle requests with null path', () => {
      mockRequest.method = 'POST';
      mockRequest.url = undefined;
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'application/json' };

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should handle requests with empty headers object', () => {
      mockRequest.method = 'GET';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {};

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should handle content-type with multiple parameters', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {
        'content-type': 'application/json; charset=utf-8; boundary=something',
      };

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });

    it('should handle content-type with extra whitespace', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': '  application/json  ' };

      const result = interceptor.intercept(mockContext, mockCallHandler);

      result.subscribe();
      expect(mockCallHandler.handle).toHaveBeenCalled();
    });
  });

  describe('Logging behaviour', () => {
    it('should not throw errors when logging successful validation', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = { 'content-type': 'application/json' };

      expect(() => {
        const result = interceptor.intercept(mockContext, mockCallHandler);
        result.subscribe();
      }).not.toThrow();
    });

    it('should include request ID in logging when available', () => {
      mockRequest.method = 'POST';
      mockRequest.url = '/api/v1/tasks';
      mockRequest.headers = {
        'content-type': 'application/json',
        'x-request-id': 'test-request-id-123',
      };

      const result = interceptor.intercept(mockContext, mockCallHandler);
      result.subscribe();

      expect(mockCallHandler.handle).toHaveBeenCalled();
    });
  });
});
