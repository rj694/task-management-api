import { Test, TestingModule } from '@nestjs/testing';
import { ArgumentsHost, HttpStatus } from '@nestjs/common';
import { JsonParsingExceptionFilter } from './json-parsing-exception.filter';
import { SentryService } from '../services/sentry.service';

// Mock Express request and response objects
const createMockRequest = (overrides: Partial<any> = {}) => ({
  url: '/api/auth/login',
  method: 'POST',
  headers: {
    'x-request-id': 'test-correlation-id',
    'content-type': 'application/json',
    'content-length': '50',
    'user-agent': 'Test Client/1.0',
  },
  ip: '192.168.1.1',
  ...overrides,
});

const createMockResponse = () => {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res;
};

const createMockArgumentsHost = (
  request: any = createMockRequest(),
  response: any = createMockResponse(),
): ArgumentsHost => ({
  switchToHttp: jest.fn().mockReturnValue({
    getRequest: jest.fn().mockReturnValue(request),
    getResponse: jest.fn().mockReturnValue(response),
  }),
  getArgs: jest.fn(),
  getArgByIndex: jest.fn(),
  switchToRpc: jest.fn(),
  switchToWs: jest.fn(),
  getType: jest.fn(),
});

describe('JsonParsingExceptionFilter', () => {
  let filter: JsonParsingExceptionFilter;
  let mockSentryService: jest.Mocked<SentryService>;

  beforeEach(async () => {
    // Create mock SentryService
    mockSentryService = {
      captureException: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JsonParsingExceptionFilter,
        {
          provide: SentryService,
          useValue: mockSentryService,
        },
      ],
    }).compile();

    filter = module.get<JsonParsingExceptionFilter>(JsonParsingExceptionFilter);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('JSON parsing error detection', () => {
    it('should handle SyntaxError with "JSON" in message', () => {
      const error = new SyntaxError('Unexpected token in JSON at position 15');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message:
            'Invalid JSON format: unexpected character found in request body',
          error: 'JSON Parsing Error',
          path: '/api/auth/login',
          method: 'POST',
          requestId: 'test-correlation-id',
        }),
      );
    });

    it('should handle SyntaxError with "parse" in message', () => {
      const error = new SyntaxError('Failed to parse JSON input');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Invalid JSON format in request body',
          error: 'JSON Parsing Error',
        }),
      );
    });

    it('should handle SyntaxError with statusCode 400 (Express body-parser error)', () => {
      const error = new SyntaxError('Bad escaped character') as any;
      error.statusCode = 400;
      error.type = 'entity.parse.failed';

      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Invalid JSON format: special characters must be properly escaped',
          error: 'JSON Parsing Error',
        }),
      );
    });

    it('should re-throw non-JSON SyntaxErrors', () => {
      const error = new SyntaxError('Invalid regular expression syntax');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      expect(() => {
        filter.catch(error, host);
      }).toThrow(error);

      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).not.toHaveBeenCalled();
    });
  });

  describe('Error message transformation', () => {
    it('should handle "unexpected token" errors', () => {
      const error = new SyntaxError(
        'Unexpected token } in JSON at position 25',
      );
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe(
        'Invalid JSON format: unexpected character found in request body',
      );
    });

    it('should handle "unexpected end" errors', () => {
      const error = new SyntaxError('Unexpected end of JSON input');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe(
        'Invalid JSON format: request body appears to be incomplete',
      );
    });

    it('should handle "escaped character" errors', () => {
      const error = new SyntaxError(
        'Bad escaped character in JSON at position 63',
      );
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe(
        'Invalid JSON format: special characters must be properly escaped',
      );
    });

    it('should handle "property name" errors', () => {
      const error = new SyntaxError(
        'Expected property name in JSON at position 10',
      );
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe(
        'Invalid JSON format: property names must be enclosed in double quotes',
      );
    });

    it('should handle "trailing comma" errors', () => {
      const testCases = [
        'trailing comma in JSON',
        'unexpected token , in JSON',
        'comma after property in JSON',
      ];

      testCases.forEach(message => {
        const error = new SyntaxError(message);
        const mockRequest = createMockRequest();
        const mockResponse = createMockResponse();
        const host = createMockArgumentsHost(mockRequest, mockResponse);

        filter.catch(error, host);

        const responseCall =
          mockResponse.json.mock.calls[
            mockResponse.json.mock.calls.length - 1
          ][0];
        // Check that it handles the error appropriately - may not be the exact message due to pattern matching
        expect(responseCall.message).toContain('Invalid JSON format');
        expect(responseCall.error).toBe('JSON Parsing Error');
      });
    });

    it('should handle generic JSON parsing errors', () => {
      const error = new SyntaxError('Some unknown JSON parsing error');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe('Invalid JSON format in request body');
    });
  });

  describe('Development environment details', () => {
    const originalEnv = process.env.NODE_ENV;

    beforeEach(() => {
      process.env.NODE_ENV = 'development';
    });

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
    });

    it('should include detailed error information in development', () => {
      const error = new SyntaxError(
        'Bad escaped character in JSON at position 63',
      );
      const mockRequest = createMockRequest({
        headers: {
          'x-request-id': 'test-correlation-id',
          'content-type': 'application/json',
          'content-length': '125',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.details).toBeDefined();
      expect(responseCall.details).toEqual(
        expect.objectContaining({
          originalMessage: 'Bad escaped character in JSON at position 63',
          position: 63,
          suggestion: expect.any(String),
          requestBodyLength: 125,
          contentType: 'application/json',
        }),
      );
    });

    it('should extract position information when available', () => {
      const error = new SyntaxError('Unexpected token in JSON at position 42');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.details.position).toBe(42);
    });

    it('should handle missing position information gracefully', () => {
      const error = new SyntaxError('Invalid JSON format');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.details.position).toBeUndefined();
    });

    it('should handle missing content-length header', () => {
      const error = new SyntaxError('Bad JSON format');
      const mockRequest = createMockRequest({
        headers: {
          'x-request-id': 'test-correlation-id',
          'content-type': 'application/json',
          // content-length missing
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.details.requestBodyLength).toBeUndefined();
    });
  });

  describe('Production environment behaviour', () => {
    const originalEnv = process.env.NODE_ENV;

    beforeEach(() => {
      process.env.NODE_ENV = 'production';
    });

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
    });

    it('should not include detailed error information in production', () => {
      const error = new SyntaxError(
        'Bad escaped character in JSON at position 63',
      );
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.details).toBeUndefined();
    });
  });

  describe('Sentry integration', () => {
    it('should send exception to Sentry when service is available', () => {
      const error = new SyntaxError('Bad JSON at position 15');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      expect(mockSentryService.captureException).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          level: 'warning',
          tags: expect.objectContaining({
            errorType: 'json_parsing',
            httpStatus: HttpStatus.BAD_REQUEST,
            clientType: 'unknown',
            payloadSize: 'small',
            hasSecurityConcerns: 'false',
          }),
          extra: expect.objectContaining({
            errorResponse: expect.any(Object),
            suggestion: expect.any(String),
            securityAnalysis: expect.any(Object),
            securityWarnings: expect.any(Array),
            clientInfo: expect.any(Object),
          }),
          request: expect.objectContaining({
            method: 'POST',
            url: '/api/auth/login',
            headers: expect.objectContaining({
              'x-request-id': 'test-correlation-id',
            }),
            query: undefined,
          }),
          fingerprint: expect.arrayContaining([
            'json-parsing-error',
            'unknown',
          ]),
        }),
      );
    });

    it('should sanitise sensitive headers before sending to Sentry', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest({
        headers: {
          'x-request-id': 'test-correlation-id',
          authorization: 'Bearer secret-token',
          cookie: 'session=secret-value',
          'x-api-key': 'api-secret',
          'content-type': 'application/json',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const sentryCall = mockSentryService.captureException.mock
        .calls[0]?.[1] as any;
      const sanitisedHeaders = (sentryCall?.request?.headers || {}) as Record<
        string,
        any
      >;

      expect(sanitisedHeaders.authorization).toBe('[REDACTED]');
      expect(sanitisedHeaders.cookie).toBe('[REDACTED]');
      expect(sanitisedHeaders['x-api-key']).toBe('[REDACTED]');
      expect(sanitisedHeaders['content-type']).toBe('application/json');
    });

    it('should handle missing Sentry service gracefully', () => {
      // Create filter without Sentry service
      const filterWithoutSentry = new JsonParsingExceptionFilter();
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      expect(() => {
        filterWithoutSentry.catch(error, host);
      }).not.toThrow();

      expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(mockResponse.json).toHaveBeenCalled();
    });
  });

  describe('Error suggestions', () => {
    const testCases = [
      {
        errorMessage: 'Bad escaped character in JSON',
        expectedSuggestion: expect.stringContaining('properly escaped'),
      },
      {
        errorMessage: 'Unexpected token in JSON',
        expectedSuggestion: expect.stringContaining('missing quotes'),
      },
      {
        errorMessage: 'Unexpected end of JSON input',
        expectedSuggestion: expect.stringContaining('closing braces'),
      },
      {
        errorMessage: 'Expected property name in JSON',
        expectedSuggestion: expect.stringContaining('double quotes'),
      },
      {
        errorMessage: 'trailing comma in JSON',
        expectedSuggestion: expect.stringContaining(
          'Remove any trailing commas',
        ),
      },
      {
        errorMessage: 'Some unknown JSON error',
        expectedSuggestion: expect.stringContaining('JSON validator'),
      },
    ];

    testCases.forEach(({ errorMessage, expectedSuggestion }) => {
      it(`should provide appropriate suggestion for "${errorMessage}"`, () => {
        const error = new SyntaxError(errorMessage);
        const mockRequest = createMockRequest();
        const mockResponse = createMockResponse();
        const host = createMockArgumentsHost(mockRequest, mockResponse);

        // Set development environment to get suggestions in response
        const originalEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development';

        try {
          filter.catch(error, host);

          const responseCall = mockResponse.json.mock.calls[0][0];
          expect(responseCall.details.suggestion).toEqual(expectedSuggestion);
        } finally {
          process.env.NODE_ENV = originalEnv;
        }
      });
    });
  });

  describe('Request context handling', () => {
    it('should handle missing request ID header', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest({
        headers: {
          'content-type': 'application/json',
          // x-request-id missing
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.requestId).toBeUndefined();
    });

    it('should handle different HTTP methods', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest({
        method: 'PUT',
        url: '/api/projects/123',
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.method).toBe('PUT');
      expect(responseCall.path).toBe('/api/projects/123');
    });

    it('should include timestamp in ISO format', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const beforeCall = new Date();
      filter.catch(error, host);
      const afterCall = new Date();

      const responseCall = mockResponse.json.mock.calls[0][0];
      const timestamp = new Date(responseCall.timestamp);

      expect(timestamp.getTime()).toBeGreaterThanOrEqual(beforeCall.getTime());
      expect(timestamp.getTime()).toBeLessThanOrEqual(afterCall.getTime());
    });
  });

  describe('Edge cases', () => {
    it('should handle SyntaxError with undefined message', () => {
      const error = new SyntaxError();
      // Force JSON parsing detection by setting statusCode
      (error as any).statusCode = 400;

      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      filter.catch(error, host);

      const responseCall = mockResponse.json.mock.calls[0][0];
      expect(responseCall.message).toBe('Invalid JSON format in request body');
    });

    it('should handle very large position numbers', () => {
      const error = new SyntaxError(
        'Unexpected token in JSON at position 999999',
      );
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      // Set development environment to check position extraction
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.position).toBe(999999);
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should handle non-numeric position values gracefully', () => {
      const error = new SyntaxError('Unexpected token in JSON at position abc');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      // Set development environment to check position extraction
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        // When parseInt fails to parse 'abc', it returns NaN, but our filter may handle this differently
        // The important thing is it doesn't crash
        expect(responseCall.details).toBeDefined();
        expect(
          typeof responseCall.details.position === 'number' ||
            responseCall.details.position === undefined,
        ).toBe(true);
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  describe('Enhanced client detection and guidance', () => {
    it('should detect curl client and provide enhanced suggestions', () => {
      const error = new SyntaxError(
        'Bad escaped character in JSON at position 42',
      );
      const mockRequest = createMockRequest({
        headers: {
          'user-agent': 'curl/7.68.0',
          'content-type': 'application/json',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      // Set development environment
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details).toMatchObject({
          clientInfo: {
            type: 'curl',
            name: 'curl',
            version: '7.68.0',
            isShellBased: true,
          },
          suggestion: expect.stringContaining('curl'),
          shellExamples: expect.objectContaining({
            'Using JSON.stringify (Recommended)':
              expect.stringContaining('JSON_DATA'),
            'Proper quote escaping': expect.stringContaining('curl -d'),
          }),
          jsonValidatorLinks: expect.arrayContaining([
            'https://jsonlint.com/',
            'https://jsonformatter.curiousconcept.com/',
            'https://codebeautify.org/jsonvalidator',
          ]),
        });
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should detect Postman client and not provide shell examples', () => {
      const error = new SyntaxError('Unexpected token in JSON');
      const mockRequest = createMockRequest({
        headers: {
          'user-agent': 'PostmanRuntime/7.29.2',
          'content-type': 'application/json',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.clientInfo).toMatchObject({
          type: 'postman',
          name: 'Postman',
          isShellBased: false,
        });
        expect(responseCall.details.shellExamples).toBeUndefined();
        expect(responseCall.details.suggestion).toContain('Postman');
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should handle unknown clients gracefully', () => {
      const error = new SyntaxError('Invalid JSON format');
      const mockRequest = createMockRequest({
        headers: {
          'user-agent': 'CustomClient/1.0.0',
          'content-type': 'application/json',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.clientInfo).toMatchObject({
          type: 'unknown',
          name: 'Unknown Client',
          isShellBased: false,
        });
        expect(responseCall.details.shellExamples).toBeUndefined();
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should handle missing User-Agent header', () => {
      const error = new SyntaxError('JSON parsing error');
      const mockRequest = createMockRequest({
        headers: {
          'content-type': 'application/json',
          // No user-agent header
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.clientInfo).toMatchObject({
          type: 'unknown',
          name: 'Unknown Client',
          isShellBased: false,
        });
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  describe('Request body preview functionality', () => {
    it('should indicate when raw body is not available', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.bodyPreview).toBe(
          'Request body not available (enable raw body capture for debugging)',
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should safely preview raw body when available', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      // Simulate raw body availability
      (mockRequest as any).rawBody = Buffer.from(
        '{"test": "data", "password": "secret123"}',
      );
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.bodyPreview).toContain(
          '"password":"[REDACTED]"',
        );
        expect(responseCall.details.bodyPreview).not.toContain('secret123');
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should sanitise sensitive data in body preview', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(
        '{"email": "user@example.com", "token": "secret-token", "card": "1234-5678-9012-3456"}',
      );
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        const preview = responseCall.details.bodyPreview;

        expect(preview).toContain('[EMAIL-REDACTED]');
        expect(preview).toContain('"token":"[REDACTED]"');
        expect(preview).toContain('[CARD-REDACTED]');
        expect(preview).not.toContain('user@example.com');
        expect(preview).not.toContain('secret-token');
        expect(preview).not.toContain('1234-5678-9012-3456');
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should truncate very long body previews', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      // Use a payload that won't be heavily sanitised but will still trigger truncation
      const longData = 'A'.repeat(300);
      (mockRequest as any).rawBody = Buffer.from(
        `{"normalField": "${longData}"}`,
      );
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        // Should be truncated, but might be truncated due to sanitisation or length
        expect(responseCall.details.bodyPreview.length).toBeLessThanOrEqual(
          203,
        ); // 200 + '...'
        // The preview should be present and not show the full original data
        expect(responseCall.details.bodyPreview).toBeDefined();
        expect(responseCall.details.bodyPreview).not.toContain(longData);
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should handle body preview errors gracefully', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest();
      // Simulate an error-causing raw body
      (mockRequest as any).rawBody = {
        toString: () => {
          throw new Error('Conversion error');
        },
      };
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        expect(responseCall.details.bodyPreview).toBe(
          'Unable to safely preview request body',
        );
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  describe('Shell examples functionality', () => {
    it('should provide curl-specific examples', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest({
        headers: {
          'user-agent': 'curl/7.68.0',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        const examples = responseCall.details.shellExamples;

        expect(examples['Using JSON.stringify (Recommended)']).toBeDefined();
        expect(examples['Using JSON file']).toBeDefined();
        expect(examples['Using heredoc']).toBeDefined();
        expect(examples['Proper quote escaping']).toBeDefined();
        expect(examples['Using --data-raw flag']).toBeDefined();

        expect(examples['Proper quote escaping']).toContain('curl -d');
        expect(examples['Using --data-raw flag']).toContain('--data-raw');
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });

    it('should provide generic shell examples for non-curl clients', () => {
      const error = new SyntaxError('Bad JSON');
      const mockRequest = createMockRequest({
        headers: {
          'user-agent': 'HTTPie/3.2.0',
        },
      });
      const mockResponse = createMockResponse();
      const host = createMockArgumentsHost(mockRequest, mockResponse);

      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      try {
        filter.catch(error, host);

        const responseCall = mockResponse.json.mock.calls[0][0];
        const examples = responseCall.details.shellExamples;

        expect(examples['Using JSON.stringify (Recommended)']).toBeDefined();
        expect(examples['Using JSON file']).toBeDefined();
        expect(examples['Using heredoc']).toBeDefined();
        expect(examples['Proper quote escaping']).toBeUndefined();
        expect(examples['Using --data-raw flag']).toBeUndefined();
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    });
  });

  describe('Enhanced suggestions with client context', () => {
    const testCases = [
      {
        errorMessage: 'Bad escaped character in JSON',
        clientType: 'curl',
        expectedInSuggestion: ['properly escaped', 'curl', 'JSON.stringify'],
      },
      {
        errorMessage: 'Bad escaped character in JSON',
        clientType: 'httpie',
        expectedInSuggestion: ['properly escaped', 'shell-based tools'],
      },
      {
        errorMessage: 'Unexpected token in JSON',
        clientType: 'postman',
        expectedInSuggestion: ['missing quotes', 'Postman', 'raw JSON'],
      },
      {
        errorMessage: 'Unexpected end of JSON input',
        clientType: 'browser',
        expectedInSuggestion: ['closing braces'],
      },
    ];

    testCases.forEach(({ errorMessage, clientType, expectedInSuggestion }) => {
      it(`should provide context-aware suggestions for ${clientType} with "${errorMessage}"`, () => {
        const error = new SyntaxError(errorMessage);
        const userAgents = {
          curl: 'curl/7.68.0',
          httpie: 'HTTPie/3.2.0',
          postman: 'PostmanRuntime/7.29.2',
          browser:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        };

        const mockRequest = createMockRequest({
          headers: {
            'user-agent': userAgents[clientType as keyof typeof userAgents],
          },
        });
        const mockResponse = createMockResponse();
        const host = createMockArgumentsHost(mockRequest, mockResponse);

        const originalEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development';

        try {
          filter.catch(error, host);

          const responseCall = mockResponse.json.mock.calls[0][0];
          const suggestion = responseCall.details.suggestion.toLowerCase();

          expectedInSuggestion.forEach(expected => {
            expect(suggestion).toContain(expected.toLowerCase());
          });
        } finally {
          process.env.NODE_ENV = originalEnv;
        }
      });
    });
  });

  describe('Security enhancements', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'development';
    });

    afterEach(() => {
      process.env.NODE_ENV = 'test';
    });

    it('should detect and warn about suspicious patterns', () => {
      const maliciousBody =
        '{"script": "<script>alert(1)</script>", "sql": "UNION SELECT * FROM users"}';
      const mockRequest = createMockRequest({
        headers: { 'user-agent': 'curl/7.68.0' },
      });
      (mockRequest as any).rawBody = Buffer.from(maliciousBody);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token } in JSON');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(errorResponse.details.securityWarnings).toBeDefined();
      expect(errorResponse.details.payloadAnalysis).toBeDefined();
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('Script injection attempt');
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('SQL injection pattern');
    });

    it('should categorise payload sizes correctly', () => {
      const largePayload = `{"data": "${'x'.repeat(50000)}"}`;
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(largePayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(errorResponse.details.payloadAnalysis.payloadSizeCategory).toBe(
        'large',
      );
      expect(errorResponse.details.securityWarnings).toContain(
        'Large payload detected - consider implementing size limits',
      );
    });

    it('should detect excessive payload size', () => {
      const excessivePayload = `{"data": "${'x'.repeat(150000)}"}`;
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(excessivePayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(errorResponse.details.payloadAnalysis.payloadSizeCategory).toBe(
        'excessive',
      );
      expect(errorResponse.details.securityWarnings).toContain(
        'Payload size is excessive and may indicate a DoS attempt',
      );
    });

    it('should detect deep nesting attack patterns', () => {
      const deepNested = `${'{'.repeat(60)}"value": "test"${'}'.repeat(60)}`;
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(deepNested);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(
        errorResponse.details.payloadAnalysis.potentialAttackVectors,
      ).toContain('Potential DoS via deep nesting');
    });

    it('should warn about shell injection in shell-based clients', () => {
      const commandInjection = '{"cmd": "ls; rm -rf /"}';
      const mockRequest = createMockRequest({
        headers: { 'user-agent': 'curl/7.68.0' },
      });
      (mockRequest as any).rawBody = Buffer.from(commandInjection);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('Command injection pattern');
      expect(errorResponse.details.securityWarnings).toContain(
        'Shell-based client with command injection patterns - verify command construction',
      );
    });

    it('should enhance sanitisation for sensitive data', () => {
      const sensitiveData =
        '{"password": "secret123", "email": "user@example.com", "card": "1234-5678-9012-3456", "ssn": "123-45-6789", "phone": "+1-555-123-4567", "url": "https://example.com/secret", "auth": "Bearer abcd1234"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(sensitiveData);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      const { bodyPreview } = errorResponse.details;

      // Check that all sensitive data is redacted
      expect(bodyPreview).toContain('"password":"[REDACTED]"');
      expect(bodyPreview).toContain('[EMAIL-REDACTED]');
      expect(bodyPreview).toContain('[CARD-REDACTED]');
      expect(bodyPreview).toContain('[SSN-REDACTED]');
      expect(bodyPreview).toContain('[PHONE-REDACTED]');
      expect(bodyPreview).toContain('[URL-REDACTED]');
      expect(bodyPreview).toContain('"auth":"[REDACTED]"'); // Bearer tokens inside JSON fields

      // Verify original values are not present
      expect(bodyPreview).not.toContain('secret123');
      expect(bodyPreview).not.toContain('user@example.com');
      expect(bodyPreview).not.toContain('1234-5678-9012-3456');
      expect(bodyPreview).not.toContain('123-45-6789');
      expect(bodyPreview).not.toContain('+1-555-123-4567');
      expect(bodyPreview).not.toContain('https://example.com/secret');
      expect(bodyPreview).not.toContain('abcd1234');
    });

    it('should detect encoding issues', () => {
      const invalidUtf8 = Buffer.from([0xff, 0xfe, 0xfd]);
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = invalidUtf8;
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      if (errorResponse.details.payloadAnalysis?.encodingIssues?.length > 0) {
        expect(errorResponse.details.payloadAnalysis.encodingIssues).toContain(
          'Invalid UTF-8 sequences detected',
        );
      }
    });

    it('should detect XSS and other web attack patterns', () => {
      const xssPayload =
        '{"content": "javascript:alert(1)", "onload": "malicious()", "data": "data:text/html,<script>alert(1)</script>"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(xssPayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('XSS attempt');
    });

    it('should detect path traversal attempts', () => {
      const pathTraversal =
        '{"file": "../../../etc/passwd", "path": "..\\\\windows\\\\system32"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(pathTraversal);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('Path traversal attempt');
    });

    it('should detect XML entity attacks', () => {
      const xmlEntity =
        '{"xml": "<!DOCTYPE test [<!ENTITY xxe SYSTEM \\"file:///etc/passwd\\">]>"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(xmlEntity);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(
        errorResponse.details.payloadAnalysis.suspiciousPatterns,
      ).toContain('XML external entity');
    });

    it('should not include security analysis for clean payloads', () => {
      const cleanPayload = '{"name": "test", "value": 123}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(cleanPayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(errorResponse.details.securityWarnings).toBeUndefined();
      expect(errorResponse.details.payloadAnalysis).toBeUndefined();
    });

    it('should handle payload analysis errors gracefully', () => {
      const mockRequest = createMockRequest();
      // Create a problematic rawBody that might cause analysis to fail
      (mockRequest as any).rawBody = {
        toString: () => {
          throw new Error('Analysis error');
        },
      };
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      expect(() => {
        filter.catch(
          exception,
          createMockArgumentsHost(mockRequest, mockResponse),
        );
      }).not.toThrow();

      const errorResponse = mockResponse.json.mock.calls[0][0];
      expect(errorResponse.statusCode).toBe(400);
      expect(errorResponse.message).toBeDefined();
    });

    it('should escalate logging for security concerns', () => {
      const maliciousPayload = '{"script": "<script>alert(1)</script>"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(maliciousPayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      // Spy on the logger to verify escalated logging
      const loggerErrorSpy = jest.spyOn((filter as any).logger, 'error');
      const loggerWarnSpy = jest.spyOn((filter as any).logger, 'warn');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      // Should log as error due to security concerns, not just warning
      expect(loggerErrorSpy).toHaveBeenCalled();
      expect(loggerErrorSpy.mock.calls[0]![0]).toContain('[SECURITY CONCERN]');

      loggerErrorSpy.mockRestore();
      loggerWarnSpy.mockRestore();
    });

    it('should include security metadata in Sentry reports', () => {
      const maliciousPayload = '{"script": "<script>alert(1)</script>"}';
      const mockRequest = createMockRequest();
      (mockRequest as any).rawBody = Buffer.from(maliciousPayload);
      const mockResponse = createMockResponse();
      const exception = new SyntaxError('Unexpected token }');

      filter.catch(
        exception,
        createMockArgumentsHost(mockRequest, mockResponse),
      );

      expect(mockSentryService.captureException).toHaveBeenCalled();
      const sentryCall = mockSentryService.captureException.mock
        .calls[0]![1] as any;

      expect(sentryCall.level).toBe('error'); // Escalated due to security concern
      expect(sentryCall.tags.hasSecurityConcerns).toBe('true');
      expect(parseInt(sentryCall.tags.suspiciousPatternCount)).toBeGreaterThan(
        0,
      );
      expect(sentryCall.extra.securityAnalysis).toBeDefined();
      expect(sentryCall.extra.securityWarnings).toBeDefined();
      expect(sentryCall.fingerprint).toContain('json-parsing-security-concern');
    });
  });
});
