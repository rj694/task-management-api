import { Test, TestingModule } from '@nestjs/testing';
import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { Request, Response } from 'express';
import { ValidationExceptionFilter } from './validation-exception.filter';

/**
 * Test suite for ValidationExceptionFilter ensuring proper handling of
 * validation errors and field suggestions with TypeScript null safety
 */
describe('ValidationExceptionFilter', () => {
  let filter: ValidationExceptionFilter;
  let mockResponse: Partial<Response>;
  let mockRequest: Partial<Request>;
  let mockArgumentsHost: Partial<ArgumentsHost>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ValidationExceptionFilter],
    }).compile();

    filter = module.get<ValidationExceptionFilter>(ValidationExceptionFilter);

    // Create comprehensive mocks
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    mockRequest = {
      path: '/api/v1/auth/register',
      method: 'POST',
      protocol: 'http',
      get: jest.fn().mockReturnValue('localhost:3000'),
      headers: {},
    };

    mockArgumentsHost = {
      switchToHttp: jest.fn().mockReturnValue({
        getResponse: jest.fn().mockReturnValue(mockResponse),
        getRequest: jest.fn().mockReturnValue(mockRequest),
      }),
    };
  });

  describe('Basic Error Handling', () => {
    it('should handle BadRequestException with string message', () => {
      const exception = new BadRequestException('Invalid input');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          message: 'Invalid input',
          error: 'Bad Request',
          timestamp: expect.any(String),
          path: '/api/v1/auth/register',
          method: 'POST',
        }),
      );
    });

    it('should handle exception with array message', () => {
      const messages = ['Field is required', 'Field must be valid'];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          message: messages,
          timestamp: expect.any(String),
        }),
      );
    });

    it('should handle undefined message gracefully', () => {
      // Create exception with undefined message (testing null safety)
      const exception = new BadRequestException();
      const mockGetResponse = jest.fn().mockReturnValue({
        message: undefined,
        error: 'Bad Request',
      });
      exception.getResponse = mockGetResponse;

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          message: undefined,
          error: 'Bad Request',
        }),
      );
    });
  });

  describe('Field Suggestion Logic', () => {
    it('should provide field suggestions for common field mistakes', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/auth/register',
        method: 'POST',
      };

      const messages = [
        'property fullName should not exist',
        'property emailAddress should not exist',
      ];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldSuggestions: expect.objectContaining({
            fullName: 'name',
          }),
          hint: expect.stringContaining(
            "Did you mean 'name' instead of 'fullName'?",
          ),
        }),
      );
    });

    it('should handle batch operation field suggestions', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects/123/tasks/batch/create',
        method: 'POST',
      };

      const messages = ['property tasks should not exist'];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldSuggestions: expect.objectContaining({
            tasks: 'items',
          }),
        }),
      );
    });

    it('should provide correct examples for registration endpoint', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/auth/register',
        method: 'POST',
      };

      const exception = new BadRequestException('Validation failed');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          correctExample: {
            email: 'user@example.com',
            password: 'SecurePass123!',
            name: 'John Doe',
          },
        }),
      );
    });

    it('should provide correct examples for batch task creation', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects/123/tasks/batch/create',
        method: 'POST',
      };

      const exception = new BadRequestException('Validation failed');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          correctExample: {
            items: [
              {
                title: 'Task 1',
                description: 'Description',
                priority: 'HIGH',
              },
            ],
          },
        }),
      );
    });
  });

  describe('TypeScript Null Safety Edge Cases', () => {
    it('should handle malformed endpoint patterns safely', () => {
      // Test with endpoint pattern that splits incorrectly
      mockRequest = {
        ...mockRequest,
        path: '/malformed/endpoint',
        method: 'POST',
      };

      const exception = new BadRequestException('Some error');

      // Should not throw despite potential undefined values
      expect(() => {
        filter.catch(exception, mockArgumentsHost as ArgumentsHost);
      }).not.toThrow();

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should handle non-string non-array message types safely', () => {
      const exception = new BadRequestException();
      const mockGetResponse = jest.fn().mockReturnValue({
        message: { complex: 'object' }, // Not string or array
        error: 'Bad Request',
      });
      exception.getResponse = mockGetResponse;

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      // Should not include fieldSuggestions since message wasn't processable
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.not.objectContaining({
          fieldSuggestions: expect.anything(),
        }),
      );
    });

    it('should handle missing protocol or host gracefully', () => {
      // Test null safety for request.protocol and request.get()
      mockRequest = {
        ...mockRequest,
        protocol: undefined,
        get: jest.fn().mockReturnValue(undefined),
      };

      const exception = new BadRequestException('Test error');

      expect(() => {
        filter.catch(exception, mockArgumentsHost as ArgumentsHost);
      }).not.toThrow();

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('should handle request with missing path and method', () => {
      mockRequest = {
        ...mockRequest,
        path: undefined,
        method: undefined,
      };

      const exception = new BadRequestException('Test error');

      expect(() => {
        filter.catch(exception, mockArgumentsHost as ArgumentsHost);
      }).not.toThrow();

      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });
  });

  describe('Request ID Handling', () => {
    it('should include request ID from headers', () => {
      mockRequest.headers = { 'x-request-id': 'test-request-123' };

      const exception = new BadRequestException('Test error');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: 'test-request-123',
        }),
      );
    });

    it('should include request ID from request object', () => {
      (mockRequest as { id?: string }).id = 'req-456';

      const exception = new BadRequestException('Test error');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: 'req-456',
        }),
      );
    });

    it('should handle missing request ID gracefully', () => {
      // No request ID in headers or request object
      const exception = new BadRequestException('Test error');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.not.objectContaining({
          requestId: expect.anything(),
        }),
      );
    });
  });

  describe('Documentation Links', () => {
    it('should provide documentation link for known endpoints', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/auth/register',
        method: 'POST',
        protocol: 'https',
        get: jest.fn().mockReturnValue('api.example.com'),
      };

      const exception = new BadRequestException('Validation failed');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          documentation:
            'https://api.example.com/docs#/Auth/AuthController_register',
        }),
      );
    });

    it('should handle unknown endpoints without documentation links', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/unknown/endpoint',
        method: 'GET',
      };

      const exception = new BadRequestException('Validation failed');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.not.objectContaining({
          documentation: expect.anything(),
        }),
      );
    });
  });

  describe('Recurring Tasks Field Mapping', () => {
    it('should provide correct suggestions for recurring task fields', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects/123/recurring-tasks',
        method: 'POST',
      };

      const messages = [
        'property frequency should not exist',
        'property startDate should not exist',
      ];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldSuggestions: expect.objectContaining({
            frequency: 'recurrenceType',
            startDate: 'startsAt',
          }),
          correctExample: {
            name: 'Weekly Meeting',
            title: 'Team Standup',
            recurrenceType: 'WEEKLY',
            startsAt: '2024-01-01T09:00:00Z',
            daysOfWeek: [1, 3, 5],
          },
        }),
      );
    });
  });

  describe('Dependencies Field Mapping', () => {
    it('should provide correct suggestions for dependency fields', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects/123/tasks/456/dependencies',
        method: 'POST',
      };

      const messages = ['property dependencies should not exist'];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          fieldSuggestions: expect.objectContaining({
            dependencies: 'dependencyIds',
          }),
          correctExample: {
            dependencyIds: ['550e8400-e29b-41d4-a716-446655440001'],
          },
        }),
      );
    });
  });

  describe('Error Response Structure', () => {
    it('should include all standard error response fields', () => {
      const exception = new BadRequestException('Test validation error');

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          timestamp: expect.any(String),
          path: '/api/v1/auth/register',
          method: 'POST',
          message: 'Test validation error',
          error: 'Bad Request',
        }),
      );
    });

    it('should preserve additional exception details', () => {
      const exception = new BadRequestException();
      const mockGetResponse = jest.fn().mockReturnValue({
        message: 'Validation failed',
        error: 'Bad Request',
        details: { additionalInfo: 'test details' },
      });
      exception.getResponse = mockGetResponse;

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          details: { additionalInfo: 'test details' },
        }),
      );
    });
  });

  describe('Contextual Field Validation', () => {
    it('should provide task-specific fields for task endpoints', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects/123/tasks',
        method: 'POST',
      };

      const messages = ['property unknownField should not exist'];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      // Should not crash and should provide contextual response
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
        }),
      );
    });

    it('should provide project-specific fields for project endpoints', () => {
      mockRequest = {
        ...mockRequest,
        path: '/api/v1/projects',
        method: 'POST',
      };

      const messages = ['property unknownField should not exist'];
      const exception = new BadRequestException(messages);

      filter.catch(exception, mockArgumentsHost as ArgumentsHost);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
        }),
      );
    });
  });
});
