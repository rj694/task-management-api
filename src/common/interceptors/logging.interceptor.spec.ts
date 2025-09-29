import { ExecutionContext, CallHandler } from '@nestjs/common';
import { Request, Response } from 'express';
import type { Socket } from 'net';
import { of, throwError } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';
import { WinstonLoggingService } from '../logging';
import { createMockWinstonLoggingService } from '@test/mock-factories';

describe('LoggingInterceptor', () => {
  let interceptor: LoggingInterceptor;
  let mockRequest: Partial<Request>;
  let mockResponse: jest.Mocked<Response>;
  let mockContext: jest.Mocked<ExecutionContext>;
  let mockCallHandler: jest.Mocked<CallHandler>;
  let mockLogger: jest.Mocked<WinstonLoggingService>;

  const mockRequestData = {
    method: 'POST',
    url: '/api/test',
    body: { field1: 'value1', password: 'secret123' },
    query: { param: 'value' },
    params: { id: '123' },
    headers: {
      'user-agent': 'test-browser',
      'x-request-id': 'test-req-id-123',
      'content-type': 'application/json',
    },
    ip: '192.168.1.100',
    socket: { remoteAddress: '192.168.1.100' },
  };

  beforeEach(() => {
    mockLogger = createMockWinstonLoggingService();

    interceptor = new LoggingInterceptor(mockLogger);

    // Setup request mock
    mockRequest = {
      ...mockRequestData,
      requestId: 'test-req-id-123',
      user: { id: 'user-123' },
    } as unknown as Request & { requestId: string; user: { id: string } };

    // Setup response mock
    mockResponse = {
      statusCode: 200,
    } as jest.Mocked<Response>;

    // Setup execution context mock
    const mockHttpContext = {
      getRequest: jest.fn().mockReturnValue(mockRequest),
      getResponse: jest.fn().mockReturnValue(mockResponse),
    };

    mockContext = {
      switchToHttp: jest.fn().mockReturnValue(mockHttpContext),
    } as unknown as jest.Mocked<ExecutionContext>;

    // Setup call handler mock
    mockCallHandler = {
      handle: jest.fn(),
    };

    // Mock Date.now for consistent timing tests
    jest.spyOn(Date, 'now').mockReturnValue(1000);
    jest
      .spyOn(Date.prototype, 'toISOString')
      .mockReturnValue('2023-01-01T12:00:00.000Z');
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('Request logging', () => {
    const originalEnv = process.env.NODE_ENV;

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
    });

    it('should log incoming requests in development', done => {
      process.env.NODE_ENV = 'development';
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Incoming Request: POST /api/test',
            expect.objectContaining({
              requestId: 'test-req-id-123',
              method: 'POST',
              url: '/api/test',
              userAgent: 'test-browser',
              ip: '192.168.1.100',
              userId: 'user-123',
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should log request body in development', done => {
      process.env.NODE_ENV = 'development';
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Request Body:',
            expect.objectContaining({
              requestId: 'test-req-id-123',
              body: expect.objectContaining({
                field1: 'value1',
                password: '[REDACTED]',
              }) as Record<string, unknown>,
              query: { param: 'value' },
              params: { id: '123' },
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should not log requests for skip paths', done => {
      mockRequest.url = '/health';
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).not.toHaveBeenCalledWith(
            expect.stringMatching(/Incoming Request:/),
            expect.any(Object),
          );
          done();
        },
        error: done,
      });
    });

    it('should skip health check endpoints', done => {
      const skipPaths = ['/health', '/metrics', '/favicon.ico'];
      let completed = 0;

      skipPaths.forEach(path => {
        mockRequest.url = path;
        mockCallHandler.handle.mockReturnValue(of('success'));

        const result$ = interceptor.intercept(mockContext, mockCallHandler);

        result$.subscribe({
          next: () => {
            completed++;
            if (completed === skipPaths.length) {
              expect(mockLogger.debug).not.toHaveBeenCalledWith(
                expect.stringMatching(/Incoming Request:/),
                expect.any(Object),
              );
              done();
            }
          },
          error: done,
        });
      });
    });

    it('should not log body for multipart content', done => {
      process.env.NODE_ENV = 'development';
      mockRequest.headers!['content-type'] = 'multipart/form-data';
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).not.toHaveBeenCalledWith(
            'Request Body:',
            expect.any(Object),
          );
          done();
        },
        error: done,
      });
    });

    it('should not log body for binary content', done => {
      process.env.NODE_ENV = 'development';
      mockRequest.headers!['content-type'] = 'application/octet-stream';
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).not.toHaveBeenCalledWith(
            'Request Body:',
            expect.any(Object),
          );
          done();
        },
        error: done,
      });
    });

    it('should not log large request bodies', done => {
      process.env.NODE_ENV = 'development';
      mockRequest.body = { data: 'x'.repeat(2000) }; // Large body
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).not.toHaveBeenCalledWith(
            'Request Body:',
            expect.any(Object),
          );
          done();
        },
        error: done,
      });
    });
  });

  describe('Response logging', () => {
    it('should log successful responses', done => {
      mockResponse.statusCode = 200;
      mockCallHandler.handle.mockReturnValue(of({ result: 'success' }));

      // Mock timing
      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000) // Start time
        .mockReturnValueOnce(1150); // End time (150ms duration)

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.log).toHaveBeenCalledWith(
            'POST /api/test - 200 - 150ms',
            expect.objectContaining({
              statusCode: 200,
              duration: 150,
              responseSize: expect.any(Number) as number,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should log 4xx responses as warnings', done => {
      mockResponse.statusCode = 400;
      mockCallHandler.handle.mockReturnValue(of({ error: 'Bad Request' }));

      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(1100);

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.warn).toHaveBeenCalledWith(
            'POST /api/test - 400 - 100ms',
            expect.objectContaining({
              statusCode: 400,
              duration: 100,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should log 5xx responses as errors', done => {
      mockResponse.statusCode = 500;
      mockCallHandler.handle.mockReturnValue(
        of({ error: 'Internal Server Error' }),
      );

      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(1200);

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.error).toHaveBeenCalledWith(
            'POST /api/test - 500 - 200ms',
            expect.objectContaining({
              statusCode: 500,
              duration: 200,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should log slow responses as warnings', done => {
      mockResponse.statusCode = 200;
      mockCallHandler.handle.mockReturnValue(of('success'));

      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(7000); // 6 second duration (> 5000ms threshold)

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.warn).toHaveBeenCalledWith(
            'POST /api/test - 200 - 6000ms',
            expect.objectContaining({
              statusCode: 200,
              duration: 6000,
            }),
          );
          done();
        },
        error: done,
      });
    });
  });

  describe('Error response logging', () => {
    it('should log error responses', done => {
      const testError = new Error('Test error message');
      delete (mockResponse as unknown as { statusCode?: number }).statusCode; // Simulate error response without explicit status
      mockCallHandler.handle.mockReturnValue(throwError(() => testError));

      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(1250);

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          done(new Error('Should not reach here'));
        },
        error: (): void => {
          expect(mockLogger.error).toHaveBeenCalledWith(
            'POST /api/test - 500 - 250ms - ERROR',
            expect.objectContaining({
              // Request data fields
              requestId: 'test-req-id-123',
              method: 'POST',
              url: '/api/test',
              userAgent: 'test-browser',
              ip: '192.168.1.100',
              userId: 'user-123',
              timestamp: '2023-01-01T12:00:00.000Z',
              body: { field1: 'value1', password: 'secret123' },
              query: { param: 'value' },
              params: { id: '123' },
              // Response data fields
              statusCode: 500,
              duration: 250,
              error: 'Test error message',
              // Note: errorStack and errorDetails are only included in development environment
            }),
          );
          done();
        },
      });
    });

    it('should log non-Error exceptions', done => {
      const testError = 'String error';
      delete (mockResponse as unknown as { statusCode?: number }).statusCode; // Simulate error response without explicit status
      mockCallHandler.handle.mockReturnValue(throwError(() => testError));

      jest
        .spyOn(Date, 'now')
        .mockReturnValueOnce(1000)
        .mockReturnValueOnce(1100);

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          done(new Error('Should not reach here'));
        },
        error: (): void => {
          expect(mockLogger.error).toHaveBeenCalledWith(
            'POST /api/test - 500 - 100ms - ERROR',
            expect.objectContaining({
              statusCode: 500,
              duration: 100,
              error: 'String error', // The interceptor wraps non-Error in Error(String(error))
            }),
          );
          done();
        },
      });
    });

    it('should use response status code if available', done => {
      const testError = new Error('Test error');
      mockResponse.statusCode = 400;
      mockCallHandler.handle.mockReturnValue(throwError(() => testError));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          done(new Error('Should not reach here'));
        },
        error: (): void => {
          expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('- 400 -'),
            expect.objectContaining({
              statusCode: 400,
            }),
          );
          done();
        },
      });
    });
  });

  describe('Development environment features', () => {
    const originalEnv = process.env.NODE_ENV;

    beforeEach(() => {
      process.env.NODE_ENV = 'development';
    });

    afterEach(() => {
      process.env.NODE_ENV = originalEnv;
    });

    it('should log response body for 4xx errors in development', done => {
      mockResponse.statusCode = 404;
      const responseBody = { error: 'Not found', details: 'Resource missing' };
      mockCallHandler.handle.mockReturnValue(of(responseBody));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Response Body:',
            expect.objectContaining({
              requestId: 'test-req-id-123',
              body: responseBody,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should not log response body for 2xx responses in development', done => {
      mockResponse.statusCode = 200;
      const responseBody = { result: 'success' };
      mockCallHandler.handle.mockReturnValue(of(responseBody));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).not.toHaveBeenCalledWith(
            'Response Body:',
            expect.any(Object),
          );
          done();
        },
        error: done,
      });
    });

    it('should include error stack in development', done => {
      const testError = new Error('Test error');
      testError.stack = 'Error: Test error\n    at test.js:1:1';
      mockCallHandler.handle.mockReturnValue(throwError(() => testError));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          done(new Error('Should not reach here'));
        },
        error: (): void => {
          expect(mockLogger.error).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              errorStack: 'Error: Test error\n    at test.js:1:1',
              errorDetails: testError,
            }),
          );
          done();
        },
      });
    });

    it('should not include error details in production', done => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const testError = new Error('Test error');
      delete (mockResponse as unknown as { statusCode?: number }).statusCode; // Simulate error response without explicit status
      mockCallHandler.handle.mockReturnValue(throwError(() => testError));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          process.env.NODE_ENV = originalEnv;
          done(new Error('Should not reach here'));
        },
        error: (): void => {
          expect(mockLogger.error).toHaveBeenCalled();
          const mockCalls = mockLogger.error.mock.calls as unknown[][];
          const errorCall = mockCalls[0]?.[1] as
            | Record<string, unknown>
            | undefined;
          if (!errorCall) {
            process.env.NODE_ENV = originalEnv;
            done(new Error('Expected error call not found'));
            return;
          }
          expect(errorCall).not.toHaveProperty('errorStack');
          expect(errorCall).not.toHaveProperty('errorDetails');
          process.env.NODE_ENV = originalEnv;
          done();
        },
      });
    });
  });

  describe('Data sanitisation', () => {
    it('should sanitise sensitive fields in request body', done => {
      process.env.NODE_ENV = 'development';
      mockRequest.body = {
        username: 'testuser',
        password: 'secretpassword',
        token: 'secrettoken',
        secret: 'secretvalue',
        key: 'secretkey',
        authorization: 'Bearer token',
        normalField: 'normalvalue',
      };
      mockRequest.headers = { 'content-type': 'application/json' }; // Ensure it should log body
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Request Body:',
            expect.objectContaining({
              body: {
                username: 'testuser',
                password: '[REDACTED]',
                token: '[REDACTED]',
                secret: '[REDACTED]',
                key: '[REDACTED]',
                authorization: '[REDACTED]',
                normalField: 'normalvalue',
              },
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle nested objects in response sanitisation', done => {
      process.env.NODE_ENV = 'development';
      mockResponse.statusCode = 400;
      const responseBody = {
        user: {
          name: 'Test User',
          password: 'secret123',
          tokens: ['token1', 'token2'],
        },
        data: {
          apiKey: 'secret-key',
          normalField: 'value',
        },
      };
      mockCallHandler.handle.mockReturnValue(of(responseBody));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: (): void => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Response Body:',
            expect.objectContaining({
              body: expect.objectContaining({
                user: expect.objectContaining({
                  name: 'Test User',
                  password: '[REDACTED]',
                }),

                data: expect.objectContaining({
                  apiKey: '[REDACTED]',
                  normalField: 'value',
                }),
              }),
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle arrays in response sanitisation', done => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      mockResponse.statusCode = 400;
      const responseBody = [
        { name: 'User1', password: 'secret1' },
        { name: 'User2', token: 'secret2' },
      ];
      mockCallHandler.handle.mockReturnValue(of(responseBody));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Response Body:',
            expect.objectContaining({
              body: {
                0: { name: 'User1', password: '[REDACTED]' },
                1: { name: 'User2', token: '[REDACTED]' },
              },
            }),
          );
          process.env.NODE_ENV = originalEnv;
          done();
        },
        error: error => {
          process.env.NODE_ENV = originalEnv;
          done(error);
        },
      });
    });

    it('should handle non-object bodies', done => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      mockRequest.body = 'string body';
      mockRequest.headers = { 'content-type': 'text/plain' }; // Non-multipart content type
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            'Request Body:',
            expect.objectContaining({
              body: 'string body',
            }),
          );
          process.env.NODE_ENV = originalEnv;
          done();
        },
        error: error => {
          process.env.NODE_ENV = originalEnv;
          done(error);
        },
      });
    });
  });

  describe('Response size calculation', () => {
    it('should calculate response size for objects', done => {
      const responseBody = { message: 'Hello', data: [1, 2, 3] };
      mockCallHandler.handle.mockReturnValue(of(responseBody));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          const expectedSize = JSON.stringify(responseBody).length;
          expect(mockLogger.log).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              responseSize: expectedSize,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle undefined response body', done => {
      mockCallHandler.handle.mockReturnValue(of(undefined));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.log).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              responseSize: undefined,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle circular references in response size calculation', done => {
      const circularObj: { name: string; self?: unknown } = { name: 'test' };
      circularObj.self = circularObj; // Create circular reference
      mockCallHandler.handle.mockReturnValue(of(circularObj));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.log).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              responseSize: undefined, // Should be undefined due to JSON.stringify error
            }),
          );
          done();
        },
        error: done,
      });
    });
  });

  describe('Edge cases', () => {
    it('should handle missing user in request', done => {
      mockRequest.user = undefined;
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              userId: undefined,
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle missing request ID', done => {
      mockRequest.requestId = undefined;
      delete mockRequest.headers!['x-request-id'];
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              requestId: 'unknown',
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should handle missing IP address', done => {
      delete (mockRequest as unknown as { ip?: string }).ip;
      mockRequest.socket = { remoteAddress: undefined } as unknown as Socket;
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              ip: 'unknown',
            }),
          );
          done();
        },
        error: done,
      });
    });

    it('should use socket.remoteAddress when request.ip is unavailable', done => {
      delete (mockRequest as unknown as { ip?: string }).ip;
      mockRequest.socket = { remoteAddress: '10.0.0.1' } as unknown as Socket;
      mockCallHandler.handle.mockReturnValue(of('success'));

      const result$ = interceptor.intercept(mockContext, mockCallHandler);

      result$.subscribe({
        next: () => {
          expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
              ip: '10.0.0.1',
            }),
          );
          done();
        },
        error: done,
      });
    });
  });
});
