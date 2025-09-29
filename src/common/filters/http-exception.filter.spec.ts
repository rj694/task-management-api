import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpExceptionFilter } from './http-exception.filter';
import {
  type MockRequest,
  type MockResponse,
  type MockArgumentsHost,
} from '@test/test-types';
import { type StructuredValidationError } from '../types/validation-error.types';
import type { Configuration } from '@config';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let mockResponse: MockResponse;
  let mockRequest: MockRequest;
  let mockHost: MockArgumentsHost;
  let mockConfigService: jest.Mocked<ConfigService<Configuration>>;
  let loggerSpy: jest.SpyInstance;
  let loggerWarnSpy: jest.SpyInstance;

  const createFilter = (
    environment: 'development' | 'test' | 'production' = 'production',
  ) => {
    mockConfigService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'app.environment') {
          return environment;
        }
        return undefined;
      }),
    } as unknown as jest.Mocked<ConfigService<Configuration>>;

    return new HttpExceptionFilter(mockConfigService);
  };

  beforeEach(() => {
    // Mock Response
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    // Mock Request
    mockRequest = {
      url: '/test-url',
      method: 'POST',
      headers: {
        'x-request-id': 'test-request-id',
        'user-agent': 'test-agent',
      },
      ip: '192.168.1.1',
    };

    // Mock ArgumentsHost
    const mockHttpContext = {
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
    };

    mockHost = {
      switchToHttp: jest.fn().mockReturnValue(mockHttpContext),
      switchToRpc: jest.fn().mockReturnValue({
        getData: jest.fn(),
        getContext: jest.fn(),
      }),
      switchToWs: jest.fn().mockReturnValue({
        getClient: jest.fn(),
        getData: jest.fn(),
        getPattern: jest.fn(),
      }),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      getType: jest.fn().mockReturnValue('http'),
    };

    // Mock Logger class methods
    loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    // Create filter with production environment by default
    filter = createFilter('production');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Basic HTTP Exception handling', () => {
    it('should handle simple string exception', () => {
      const exception = new HttpException(
        'Test error message',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        timestamp: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/,
        ) as string,
        path: '/test-url',
        method: 'POST',
        message: 'Test error message',
        requestId: 'test-request-id',
      });
      expect(loggerWarnSpy).toHaveBeenCalled();
    });

    it('should handle exception with object response', () => {
      const exceptionResponse = {
        error: 'Bad Request',
        message: 'Validation failed',
      };
      const exception = new HttpException(
        exceptionResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        timestamp: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/,
        ) as string,
        path: '/test-url',
        method: 'POST',
        message: 'Validation failed',
        error: 'Bad Request',
        requestId: 'test-request-id',
      });
    });

    it('should handle exception with array message', () => {
      const exceptionResponse = {
        error: 'Bad Request',
        message: ['Field 1 is required', 'Field 2 must be valid'],
      };
      const exception = new HttpException(
        exceptionResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: ['Field 1 is required', 'Field 2 must be valid'],
          error: 'Bad Request',
        }),
      );
    });
  });

  describe('Structured Validation Error handling', () => {
    it('should handle structured validation errors from ValidationPipe', () => {
      const structuredValidationError: StructuredValidationError = {
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [
          {
            field: 'email',
            messages: ['must be a valid email address', 'email is required'],
            value: 'invalid-email',
          },
          {
            field: 'password',
            messages: ['must be at least 8 characters long'],
            value: 'weak',
          },
        ],
        summary:
          'email: must be a valid email address, email is required; password: must be at least 8 characters long',
      };

      const exception = new HttpException(
        structuredValidationError,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Validation failed',
          error: 'Bad Request',
          validationErrors: [
            {
              field: 'email',
              messages: ['must be a valid email address', 'email is required'],
              value: 'invalid-email',
            },
            {
              field: 'password',
              messages: ['must be at least 8 characters long'],
              value: 'weak',
            },
          ],
          summary:
            'email: must be a valid email address, email is required; password: must be at least 8 characters long',
        }),
      );
    });

    it('should handle structured validation errors with nested field paths', () => {
      const structuredValidationError: StructuredValidationError = {
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [
          {
            field: 'user.profile.first_name',
            messages: ['first name is required'],
            value: null,
            path: 'user.profile.first_name',
          },
          {
            field: 'user.settings.emailNotifications',
            messages: ['must be a boolean value'],
            value: 'invalid',
            path: 'user.settings.emailNotifications',
          },
        ],
        summary:
          'user.profile.firstName: first name is required; user.settings.emailNotifications: must be a boolean value',
      };

      const exception = new HttpException(
        structuredValidationError,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          validationErrors: [
            {
              field: 'user.profile.first_name',
              messages: ['first name is required'],
              value: null,
              path: 'user.profile.first_name',
            },
            {
              field: 'user.settings.emailNotifications',
              messages: ['must be a boolean value'],
              value: 'invalid',
              path: 'user.settings.emailNotifications',
            },
          ],
          summary:
            'user.profile.firstName: first name is required; user.settings.emailNotifications: must be a boolean value',
        }),
      );
    });

    it('should handle structured validation errors with multiple constraints per field', () => {
      const structuredValidationError: StructuredValidationError = {
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [
          {
            field: 'password',
            messages: [
              'must be at least 8 characters long',
              'must contain an uppercase letter',
              'must contain a number',
              'must contain a special character',
            ],
            value: 'weak',
          },
        ],
        summary:
          'password: must be at least 8 characters long, must contain an uppercase letter, must contain a number, must contain a special character',
      };

      const exception = new HttpException(
        structuredValidationError,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          validationErrors: [
            {
              field: 'password',
              messages: [
                'must be at least 8 characters long',
                'must contain an uppercase letter',
                'must contain a number',
                'must contain a special character',
              ],
              value: 'weak',
            },
          ],
        }),
      );
    });

    it('should handle empty structured validation errors', () => {
      const structuredValidationError: StructuredValidationError = {
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [],
        summary: '',
      };

      const exception = new HttpException(
        structuredValidationError,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          validationErrors: [],
          summary: '',
        }),
      );
    });
  });

  describe('Legacy Validation Error handling', () => {
    it('should handle class-validator validation errors', () => {
      const validationErrorResponse = {
        message: 'Validation failed',
        error: [
          {
            messages: {
              isEmail: 'email must be a valid email',
              isNotEmpty: 'email should not be empty',
            },
          },
          {
            messages: {
              minLength:
                'password must be longer than or equal to 8 characters',
            },
          },
        ],
      };
      const exception = new HttpException(
        validationErrorResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: [
            'email must be a valid email, email should not be empty',
            'password must be longer than or equal to 8 characters',
          ],
        }),
      );
    });

    it('should handle validation errors with empty constraints', () => {
      const validationErrorResponse = {
        error: [
          {
            messages: {},
          },
        ],
      };
      const exception = new HttpException(
        validationErrorResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: [],
        }),
      );
    });

    it('should handle validation errors without constraints', () => {
      const validationErrorResponse = {
        error: [{}],
      };
      const exception = new HttpException(
        validationErrorResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: [],
        }),
      );
    });
  });

  describe('Error message extraction', () => {
    it('should handle exception with no message', () => {
      const exceptionResponse = {
        error: 'Bad Request',
      };
      const exception = new HttpException(
        exceptionResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'An error occurred',
        }),
      );
    });

    it('should handle null response object', () => {
      const exception = new HttpException(
        null as unknown as string,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'An error occurred',
        }),
      );
    });

    it('should handle undefined response', () => {
      const exception = new HttpException(
        undefined as unknown as string,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'An error occurred',
        }),
      );
    });
  });

  describe('Development environment details', () => {
    beforeEach(() => {
      // Create filter with development environment
      filter = createFilter('development');
    });

    it('should include error details in development for object response', () => {
      const exceptionResponse = {
        error: 'Bad Request',
        message: 'Validation failed',
        additionalInfo: 'Extra context',
      };
      const exception = new HttpException(
        exceptionResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            error: 'Bad Request',
            message: 'Validation failed',
            additionalInfo: 'Extra context',
            stack: expect.any(Array) as string[],
          }) as Record<string, unknown>,
        }),
      );
    });

    it('should include error details in development for string response', () => {
      const exception = new HttpException(
        'Simple error',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            originalMessage: 'Simple error',
            stack: expect.any(Array) as string[],
          }) as Record<string, unknown>,
        }),
      );
    });

    it('should not include details in production', () => {
      // Explicitly create filter with production environment
      filter = createFilter('production');
      const exception = new HttpException(
        'Error message',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalled();
      if (mockResponse.json && 'mock' in mockResponse.json) {
        const mockJson = mockResponse.json as jest.Mock;
        const firstCall = mockJson.mock.calls[0] as unknown[];
        const responseCall = firstCall?.[0] as Record<string, unknown>;
        expect(responseCall).toBeDefined();
        expect(responseCall).not.toHaveProperty('details');
      }
    });

    it('should limit stack trace length', () => {
      // Filter already created with development environment in beforeEach
      const exception = new HttpException(
        'Error message',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalled();
      if (mockResponse.json && 'mock' in mockResponse.json) {
        const mockJson = mockResponse.json as jest.Mock;
        const firstCall = mockJson.mock.calls[0] as unknown[];
        const responseCall = firstCall?.[0] as Record<string, unknown>;
        expect(responseCall).toBeDefined();
        const details = responseCall?.details as
          | { stack?: unknown[] }
          | undefined;
        if (details?.stack) {
          expect(details.stack).toHaveLength(10);
        }
      }
    });
  });

  describe('Logging behaviour', () => {
    it('should log 4xx errors as warnings', () => {
      const exception = new HttpException(
        'Client error',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        'POST /test-url - 400 - Client error',
        expect.objectContaining({
          requestId: 'test-request-id',
          statusCode: 400,
          path: '/test-url',
          method: 'POST',
          userAgent: 'test-agent',
          ip: '192.168.1.1',
          exception: 'HttpException',
        }),
      );
    });

    it('should log 5xx errors as errors', () => {
      const exception = new HttpException(
        'Server error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(loggerSpy).toHaveBeenCalledWith(
        'POST /test-url - 500 - Server error',
        expect.any(String), // stack trace
        expect.objectContaining({
          requestId: 'test-request-id',
          statusCode: 500,
          path: '/test-url',
          method: 'POST',
          userAgent: 'test-agent',
          ip: '192.168.1.1',
          exception: 'HttpException',
        }),
      );
    });

    it('should handle array messages in logging', () => {
      const exceptionResponse = {
        message: ['Error 1', 'Error 2', 'Error 3'],
      };
      const exception = new HttpException(
        exceptionResponse,
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(loggerWarnSpy).toHaveBeenCalledWith(
        'POST /test-url - 400 - Error 1; Error 2; Error 3',
        expect.any(Object),
      );
    });

    it('should handle missing request headers gracefully', () => {
      mockRequest.headers = {} as Record<string, string>;
      const exception = new HttpException('Test error', HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: undefined,
        }),
      );
    });
  });

  describe('Edge cases', () => {
    it('should handle exceptions without stack trace', () => {
      process.env.NODE_ENV = 'development';
      const exception = new HttpException(
        'Error message',
        HttpStatus.BAD_REQUEST,
      );
      exception.stack = undefined;

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalled();
      if (mockResponse.json && 'mock' in mockResponse.json) {
        const mockJson = mockResponse.json as jest.Mock;
        const firstCall = mockJson.mock.calls[0] as unknown[];
        const responseCall = firstCall?.[0] as Record<string, unknown>;
        expect(responseCall).toBeDefined();
        if (responseCall?.details) {
          expect(
            (responseCall.details as { stack?: unknown }).stack,
          ).toBeUndefined();
        }
      }
    });

    it('should handle missing request URL', () => {
      mockRequest.url = undefined;
      const exception = new HttpException('Test error', HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          path: undefined,
        }),
      );
    });

    it('should handle missing request method', () => {
      mockRequest.method = undefined;
      const exception = new HttpException('Test error', HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          method: undefined,
        }),
      );
    });

    it('should generate timestamp', () => {
      const beforeTime = Date.now();
      const exception = new HttpException('Test error', HttpStatus.BAD_REQUEST);

      filter.catch(exception, mockHost as unknown as ArgumentsHost);

      const afterTime = Date.now();
      expect(mockResponse.json).toHaveBeenCalled();
      if (mockResponse.json && 'mock' in mockResponse.json) {
        const mockJson = mockResponse.json as jest.Mock;
        const firstCall = mockJson.mock.calls[0] as unknown[];
        const responseCall = firstCall?.[0] as Record<string, unknown>;
        expect(responseCall).toBeDefined();

        if (responseCall) {
          const timestamp = responseCall.timestamp as string;
          expect(timestamp).toMatch(
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
          );

          const responseTime = new Date(timestamp).getTime();
          expect(responseTime).toBeGreaterThanOrEqual(beforeTime - 1000); // Allow 1s tolerance
          expect(responseTime).toBeLessThanOrEqual(afterTime + 1000);
        }
      }
    });
  });
});
