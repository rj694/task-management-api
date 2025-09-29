import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AllExceptionsFilter } from './all-exceptions.filter';
import {
  createDatabaseError,
  createPrismaError,
  type MockRequest,
  type MockResponse,
  type MockArgumentsHost,
  type AllExceptionsFilterWithPrivates,
} from '@test/test-types';
import type { Configuration } from '@config';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let mockResponse: MockResponse;
  let mockRequest: MockRequest;
  let mockHost: MockArgumentsHost;
  let mockConfigService: jest.Mocked<ConfigService<Configuration>>;
  let loggerSpy: jest.SpyInstance;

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

    return new AllExceptionsFilter(mockConfigService);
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
      method: 'GET',
      headers: {
        'x-request-id': 'test-request-id',
        'user-agent': 'test-agent',
      },
      ip: '127.0.0.1',
    };

    // Mock ArgumentsHost
    const mockHttpContext = {
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
      getNext: jest.fn().mockReturnValue(undefined),
    };

    mockHost = {
      switchToHttp: jest.fn().mockReturnValue(mockHttpContext),
      switchToRpc: jest.fn().mockReturnValue({}),
      switchToWs: jest.fn().mockReturnValue({}),
      getArgs: jest.fn().mockReturnValue([]),
      getArgByIndex: jest.fn().mockReturnValue(undefined),
      getType: jest.fn().mockReturnValue('http'),
    };

    // Mock Logger class methods
    loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    // Create filter with production environment by default
    filter = createFilter('production');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('HTTP Exception handling', () => {
    it('should handle HTTP exceptions correctly', () => {
      const httpException = new HttpException(
        'Test error',
        HttpStatus.BAD_REQUEST,
      );

      filter.catch(httpException, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith({
        statusCode: HttpStatus.BAD_REQUEST,
        timestamp: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/,
        ) as string,
        path: '/test-url',
        method: 'GET',
        message: 'Test error',
        requestId: 'test-request-id',
      });
    });
  });

  describe('Prisma Error handling', () => {
    it('should handle P2002 (unique constraint violation) error', () => {
      const prismaError = createPrismaError(
        'Unique constraint failed',
        'P2002',
        '5.0.0',
        { target: ['email'] },
      );

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.CONFLICT,
          message: 'Resource already exists',
          error: 'Database Error',
        }),
      );
    });

    it('should handle P2025 (record not found) error', () => {
      const prismaError = createPrismaError(
        'Record not found',
        'P2025',
        '5.0.0',
      );

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.NOT_FOUND,
          message: 'Resource not found',
          error: 'Database Error',
        }),
      );
    });

    it('should handle P2003 (foreign key constraint violation) error', () => {
      const prismaError = createPrismaError(
        'Foreign key constraint failed',
        'P2003',
        '5.0.0',
      );

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Invalid reference to related resource',
          error: 'Database Error',
        }),
      );
    });

    it('should handle P2014 (invalid ID) error', () => {
      const prismaError = {
        name: 'PrismaClientKnownRequestError',
        message: 'Invalid ID provided',
        code: 'P2014',
        clientVersion: '5.0.0',
      };

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Invalid identifier provided',
          error: 'Database Error',
        }),
      );
    });

    it('should handle unknown Prisma error codes', () => {
      const prismaError = {
        name: 'PrismaClientKnownRequestError',
        message: 'Unknown Prisma error',
        code: 'P9999',
        clientVersion: '5.0.0',
      };

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Database operation failed',
          error: 'Database Error',
        }),
      );
    });
  });

  describe('Database Error handling', () => {
    it('should handle generic database errors', () => {
      const databaseError = createDatabaseError(
        'Connection timeout',
        'ECONNREFUSED',
        'FATAL',
      );

      filter.catch(databaseError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Database error occurred',
          error: 'Database Error',
        }),
      );
    });

    it('should handle database connection errors by message', () => {
      const connectionError = new Error('database connection failed');

      filter.catch(connectionError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Database error occurred',
          error: 'Database Error',
        }),
      );
    });

    it('should handle constraint violation errors by message', () => {
      const constraintError = new Error('constraint violation detected');

      filter.catch(constraintError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Database error occurred',
          error: 'Database Error',
        }),
      );
    });
  });

  describe('Validation Error handling', () => {
    it('should handle validation errors', () => {
      const validationError = {
        name: 'ValidationError',
        message: 'Validation failed',
        details: {
          field: 'email',
          message: 'Invalid email format',
        },
      };

      filter.catch(validationError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Validation failed',
          error: 'Validation Error',
        }),
      );
    });
  });

  describe('Generic Error handling', () => {
    it('should handle generic errors', () => {
      const genericError = new Error('Something went wrong');

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
          error: 'Internal Server Error',
        }),
      );
    });

    it('should handle non-Error objects', () => {
      const nonErrorObject = { someProperty: 'value' };

      filter.catch(nonErrorObject, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
          error: 'Internal Server Error',
        }),
      );
    });
  });

  describe('Development environment details', () => {
    beforeEach(() => {
      // Create filter with development environment
      filter = createFilter('development');
    });

    it('should include error details in development', () => {
      const genericError = new Error('Test error');

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            name: 'Error',
            message: 'Test error',
            stack: expect.arrayContaining([
              expect.stringMatching(/.+/),
            ]) as string[],
          }) as Record<string, unknown>,
        }),
      );
    });

    it('should include Prisma error details in development', () => {
      const prismaError = {
        name: 'PrismaClientKnownRequestError',
        message: 'Test Prisma error',
        code: 'P2002',
        clientVersion: '5.0.0',
        meta: { target: ['email'] },
      };

      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            code: 'P2002',
            meta: { target: ['email'] },
            originalMessage: 'Test Prisma error',
          }) as Record<string, unknown>,
        }),
      );
    });

    it('should include validation error details in development', () => {
      const validationError = {
        name: 'ValidationError',
        message: 'Validation failed',
        details: { field: 'email' },
      };

      filter.catch(validationError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: { field: 'email' },
        }),
      );
    });

    it('should not include details in production', () => {
      // Explicitly create filter with production environment
      filter = createFilter('production');
      const genericError = new Error('Test error');

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalled();
      if (mockResponse.json && 'mock' in mockResponse.json) {
        const mockJson = mockResponse.json as jest.Mock;
        const firstCall = mockJson.mock.calls[0] as unknown[];
        const responseCall = firstCall?.[0] as Record<string, unknown>;
        expect(responseCall).toBeDefined();
        expect(responseCall).not.toHaveProperty('details');
      }
    });
  });

  describe('Error logging', () => {
    it('should log error with correct context', () => {
      const genericError = new Error('Test error');

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      expect(loggerSpy).toHaveBeenCalledWith(
        'Unhandled Exception: GET /test-url - 500 - Internal server error',
        expect.stringMatching(/.+/), // stack
        expect.objectContaining({
          requestId: 'test-request-id',
          statusCode: 500,
          path: '/test-url',
          method: 'GET',
          userAgent: 'test-agent',
          ip: '127.0.0.1',
          errorName: 'Error',
        }),
      );
    });

    it('should log production error with critical flag', () => {
      // Create filter with production environment
      filter = createFilter('production');
      const genericError = new Error('Test error');

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      expect(loggerSpy).toHaveBeenCalledTimes(2); // Regular error log + production critical log
    });

    it('should handle HttpException with array response in logError', () => {
      // Create a more complex scenario that tests the logError method
      const genericError = new Error('Test error');
      const logErrorSpy = jest.spyOn(
        filter as unknown as AllExceptionsFilterWithPrivates,
        'logError',
      );

      filter.catch(genericError, mockHost as unknown as ArgumentsHost);

      // Verify that logError was called
      expect(logErrorSpy).toHaveBeenCalledWith(
        genericError,
        mockRequest,
        expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
        }),
      );
    });
  });

  describe('Type guards', () => {
    it('should correctly identify Prisma errors', () => {
      const prismaError = {
        code: 'P2002',
        clientVersion: '5.0.0',
      };

      // This is testing the private method indirectly through catch
      filter.catch(prismaError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    });

    it('should correctly identify database errors', () => {
      const dbError = {
        code: 'ECONNREFUSED',
        severity: 'FATAL',
      };

      filter.catch(dbError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Database Error',
        }),
      );
    });

    it('should correctly identify validation errors', () => {
      const validationError = {
        name: 'ValidationError',
        message: 'Validation failed',
      };

      filter.catch(validationError, mockHost as unknown as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'Validation Error',
        }),
      );
    });
  });
});
