import { ExecutionContext, CallHandler } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { of, throwError } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsInterceptor } from './metrics.interceptor';
import { MetricsService } from '@modules/health/services/metrics.service';

// Mock objects
const mockMetricsService = {
  recordEndpointMetrics: jest.fn(),
};

const mockRequest = {
  method: 'GET',
  url: '/api/v1/tasks',
  route: {
    path: '/api/v1/tasks',
  },
};

const mockResponse = {
  statusCode: 200,
};

const mockExecutionContext = {
  switchToHttp: jest.fn().mockReturnValue({
    getRequest: jest.fn().mockReturnValue(mockRequest),
    getResponse: jest.fn().mockReturnValue(mockResponse),
  }),
} as unknown as ExecutionContext;

const mockCallHandler: CallHandler = {
  handle: jest.fn(),
};

describe('MetricsInterceptor', () => {
  let interceptor: MetricsInterceptor;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MetricsInterceptor,
        {
          provide: MetricsService,
          useValue: mockMetricsService,
        },
      ],
    }).compile();

    interceptor = module.get<MetricsInterceptor>(MetricsInterceptor);

    // Clear all mocks before each test
    jest.clearAllMocks();

    // Mock the logger methods to prevent console noise during tests
    jest.spyOn(interceptor['logger'], 'error').mockImplementation();
    jest.spyOn(interceptor['logger'], 'warn').mockImplementation();
    jest.spyOn(interceptor['logger'], 'debug').mockImplementation();
  });

  afterEach(() => {
    // Restore all mocks
    jest.restoreAllMocks();
  });

  describe('intercept', () => {
    it('should record metrics for successful API requests', done => {
      const responseData = { data: 'success' };
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of(responseData));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        next: data => {
          expect(data).toEqual(responseData);
          expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
            'GET',
            '/api/v1/tasks',
            expect.any(Number),
            false, // Not an error
          );
          done();
        },
      });
    });

    it('should record metrics for failed API requests', done => {
      const error = new Error('Test error');
      (mockCallHandler.handle as jest.Mock).mockReturnValue(
        throwError(() => error),
      );

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        error: thrownError => {
          expect(thrownError).toBe(error);
          expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
            'GET',
            '/api/v1/tasks',
            expect.any(Number),
            true, // Is an error
          );
          done();
        },
      });
    });

    it('should measure response time accurately', done => {
      // Mock a delayed observable
      const delayedObservable = of('delayed response').pipe(
        // Use a simple delay mechanism
        tap(() => {
          // Simulate some processing time
          const start = Date.now();
          while (Date.now() - start < 50) {
            // Busy wait for ~50ms
          }
        }),
      );

      (mockCallHandler.handle as jest.Mock).mockReturnValue(delayedObservable);

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        next: () => {
          const callArgs = mockMetricsService.recordEndpointMetrics.mock
            .calls[0] as [string, string, number, boolean];
          const responseTime = callArgs[2];

          expect(responseTime).toBeGreaterThan(40); // Should be at least ~50ms
          expect(responseTime).toBeLessThan(200); // But reasonable upper bound
          done();
        },
      });
    });

    it('should skip metrics for health check endpoints', () => {
      const healthRequest = {
        ...mockRequest,
        url: '/health',
        route: { path: '/health' },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(healthRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('health data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).not.toHaveBeenCalled();
      });
    });

    it('should skip metrics for non-API endpoints', () => {
      const staticRequest = {
        ...mockRequest,
        url: '/favicon.ico',
        route: { path: '/favicon.ico' },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(staticRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(
        of('static content'),
      );

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).not.toHaveBeenCalled();
      });
    });

    it('should handle metrics service errors gracefully', done => {
      // Ensure the request mock is properly set for this test
      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue({
        method: 'GET',
        url: '/api/v1/tasks',
        route: {
          path: '/api/v1/tasks',
        },
      });

      mockMetricsService.recordEndpointMetrics.mockImplementation(() => {
        throw new Error('Metrics service error');
      });

      const responseData = { data: 'success' };
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of(responseData));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        next: data => {
          // Should still return the response data even if metrics fail
          expect(data).toEqual(responseData);

          // Verify that the metrics service was called (and failed)
          expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalled();

          done();
        },
        error: (error: Error) => {
          // This should not be called - errors should be handled gracefully
          done.fail(`Unexpected error: ${error.message}`);
        },
      });
    });
  });

  describe('endpoint normalisation', () => {
    it('should normalise UUID parameters', () => {
      const uuidRequest = {
        method: 'GET',
        url: '/api/v1/tasks/550e8400-e29b-41d4-a716-446655440000',
        route: {
          path: '/api/v1/tasks/550e8400-e29b-41d4-a716-446655440000',
        },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(uuidRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('task data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
          'GET',
          '/api/v1/tasks/:id',
          expect.any(Number),
          false,
        );
      });
    });

    it('should normalise numeric ID parameters', () => {
      const numericRequest = {
        method: 'GET',
        url: '/api/v1/tasks/12345',
        route: {
          path: '/api/v1/tasks/12345',
        },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(numericRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('task data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
          'GET',
          '/api/v1/tasks/:id',
          expect.any(Number),
          false,
        );
      });
    });

    it('should handle missing route information', () => {
      const noRouteRequest = {
        method: 'POST',
        url: '/api/v1/projects',
        route: null, // No route information
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(noRouteRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('project data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
          'POST',
          '/api/v1/projects',
          expect.any(Number),
          false,
        );
      });
    });
  });

  describe('API endpoint detection', () => {
    it('should track /api/ endpoints', () => {
      const apiRequest = {
        method: 'PUT',
        url: '/api/v1/users/profile',
        route: { path: '/api/v1/users/profile' },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(apiRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('user data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalled();
      });
    });

    it('should track /auth/ endpoints', () => {
      const authRequest = {
        method: 'POST',
        url: '/auth/login',
        route: { path: '/auth/login' },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(authRequest);
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of('auth data'));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(() => {
        expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalled();
      });
    });

    it('should track RESTful resource endpoints', () => {
      const resourceEndpoints = [
        '/users',
        '/projects',
        '/tasks',
        '/notifications',
      ];

      resourceEndpoints.forEach(endpoint => {
        const resourceRequest = {
          method: 'GET',
          url: endpoint,
          route: { path: endpoint },
        };

        (
          mockExecutionContext.switchToHttp().getRequest as jest.Mock
        ).mockReturnValue(resourceRequest);
        (mockCallHandler.handle as jest.Mock).mockReturnValue(
          of('resource data'),
        );

        const result = interceptor.intercept(
          mockExecutionContext,
          mockCallHandler,
        );

        result.subscribe(() => {
          expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
            'GET',
            endpoint,
            expect.any(Number),
            false,
          );
        });

        // Reset mock for next iteration
        jest.clearAllMocks();
      });
    });
  });

  describe('error handling', () => {
    it('should handle different HTTP status codes correctly', done => {
      // Reset request mock to ensure clean state
      const errorRequest = {
        method: 'GET',
        url: '/api/v1/tasks',
        route: {
          path: '/api/v1/tasks',
        },
      };

      (
        mockExecutionContext.switchToHttp().getRequest as jest.Mock
      ).mockReturnValue(errorRequest);
      mockResponse.statusCode = 404;
      const error = new Error('Not found');
      (mockCallHandler.handle as jest.Mock).mockReturnValue(
        throwError(() => error),
      );

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        error: () => {
          expect(mockMetricsService.recordEndpointMetrics).toHaveBeenCalledWith(
            'GET',
            '/api/v1/tasks',
            expect.any(Number),
            true,
          );
          done();
        },
      });
    });

    it('should propagate original errors', done => {
      const originalError = new Error('Original error message');
      (mockCallHandler.handle as jest.Mock).mockReturnValue(
        throwError(() => originalError),
      );

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        error: (thrownError: Error) => {
          expect(thrownError).toBe(originalError);
          expect(thrownError.message).toBe('Original error message');
          done();
        },
      });
    });
  });

  describe('performance', () => {
    it('should have minimal overhead for successful requests', done => {
      const largeData = { data: 'x'.repeat(10000) }; // Large response
      (mockCallHandler.handle as jest.Mock).mockReturnValue(of(largeData));

      const startTime = Date.now();
      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe({
        next: data => {
          const endTime = Date.now();
          const overhead = endTime - startTime;

          expect(data).toEqual(largeData);
          expect(overhead).toBeLessThan(10); // Should add minimal overhead
          done();
        },
      });
    });

    it('should not affect response data', () => {
      const complexData = {
        users: [{ id: 1, name: 'test' }],
        metadata: { total: 1, page: 1 },
        nested: { deep: { value: true } },
      };

      (mockCallHandler.handle as jest.Mock).mockReturnValue(of(complexData));

      const result = interceptor.intercept(
        mockExecutionContext,
        mockCallHandler,
      );

      result.subscribe(data => {
        expect(data).toEqual(complexData);
        expect(data).toBe(complexData); // Same reference
      });
    });
  });

  describe('skip patterns', () => {
    const skipPatterns = [
      '/health',
      '/health/live',
      '/health/ready',
      '/health/detailed',
      '/health/metrics',
      '/metrics',
      '/favicon.ico',
      '/robots.txt',
      '/docs',
    ];

    skipPatterns.forEach(pattern => {
      it(`should skip tracking for ${pattern}`, () => {
        const skipRequest = {
          method: 'GET',
          url: pattern,
          route: { path: pattern },
        };

        (
          mockExecutionContext.switchToHttp().getRequest as jest.Mock
        ).mockReturnValue(skipRequest);
        (mockCallHandler.handle as jest.Mock).mockReturnValue(
          of('skipped data'),
        );

        const result = interceptor.intercept(
          mockExecutionContext,
          mockCallHandler,
        );

        result.subscribe(() => {
          expect(
            mockMetricsService.recordEndpointMetrics,
          ).not.toHaveBeenCalled();
        });

        // Reset mock for next iteration
        jest.clearAllMocks();
      });
    });
  });
});
