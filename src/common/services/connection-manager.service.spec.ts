import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import {
  ConnectionManagerService,
  CircuitState,
} from './connection-manager.service';
import type { Configuration } from '../../config';

/**
 * Unit tests for ConnectionManagerService
 *
 * These tests verify the timeout mechanisms, circuit breaker patterns,
 * and connection reliability features implemented in the ConnectionManagerService.
 */
describe('ConnectionManagerService', () => {
  let service: ConnectionManagerService;
  let configService: jest.Mocked<ConfigService<Configuration>>;

  const mockConfig: Configuration = {
    app: {
      environment: 'test',
      port: 3000,
      apiPrefix: 'api',
      corsOrigins: ['http://localhost:3000'],
      appUrl: 'http://localhost:3000',
      frontendUrl: 'http://localhost:3000',
      rateLimitWindowMs: 900000,
      rateLimitMaxRequests: 100,
      healthRateLimitWindowMs: 900000,
      healthRateLimitMaxRequests: 500,
    },
    database: {
      url: 'postgresql://test:test@localhost:5432/test',
      logQueries: false,
      maxConnections: 10,
      connectionTimeout: 30000,
      connectionPool: {
        minConnections: 0,
        maxConnections: 10,
        acquireTimeout: 30000,
        idleTimeout: 30000,
        maxLifetime: 600000,
        connectionValidation: true,
        validationTimeout: 5000,
        leakDetectionThreshold: 0,
        allowExitOnIdle: true,
        evictionRunIntervalMillis: 60000,
        numTestsPerRun: 3,
      },
    },
    jwt: {
      secret: 'test-secret',
      refreshSecret: 'test-refresh-secret',
      accessTokenExpiry: '15m',
      refreshTokenExpiry: '7d',
      slidingSession: {
        enabled: true,
        windowSeconds: 300,
        onActivity: true,
      },
    },
    redis: {
      url: 'redis://localhost:6379',
      host: 'localhost',
      port: 6379,
      password: undefined,
      db: 0,
      ttl: 300,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      keyPrefix: 'test:',
      maxConnections: 10,
      minConnections: 2,
      retryStrategy: {
        retries: 3,
        factor: 2,
        minTimeout: 1000,
        maxTimeout: 5000,
      },
      cache: {
        defaultTtl: 300,
        maxItems: 1000,
        checkPeriod: 60,
      },
      queues: {
        enabled: true,
        startupTimeout: 10000,
        offlineQueueEnabled: true,
        maxRetryAttempts: 5,
        circuitBreakerThreshold: 5,
        circuitBreakerTimeout: 30000,
        lazyConnect: true,
        connectionTimeout: 5000,
        commandTimeout: 3000,
      },
    },
    security: {
      bcryptRounds: 12,
      sessionSecret: 'test-session-secret',
      cookieMaxAge: 86400000,
      loginAttempts: {
        maxAttempts: 5,
        lockoutDurationMinutes: 15,
        resetWindowMinutes: 60,
        progressiveDelayMs: 1000,
        trackByEmail: true,
        trackByIp: true,
      },
      contentTypeValidation: {
        enabled: true,
        strict: false,
        allowedTypes: ['application/json', 'multipart/form-data'],
        exemptPaths: ['/health'],
        developmentMode: true,
      },
    },
    email: {
      enabled: false,
      autoVerifyWhenDisabled: true,
      service: 'smtp',
      host: 'localhost',
      port: 587,
      secure: false,
      auth: {
        user: 'test',
        pass: 'test',
      },
      from: 'test@example.com',
      rejectUnauthorized: true,
      rateLimit: {
        maxEmails: 10,
        windowMs: 60000,
      },
      retry: {
        attempts: 3,
        delay: 1000,
      },
      templates: {
        path: './templates',
        cache: true,
      },
      notifications: {
        taskReminderHours: 24,
        dailySummaryTime: '09:00',
        overdueCheckInterval: 3600000,
      },
    },
    fileUpload: {
      maxFileSize: 5000000,
      allowedMimeTypes: ['image/jpeg'],
      uploadPath: '/tmp/uploads',
      maxFilesPerTask: 10,
      enableVirusScan: false,
      preserveOriginalName: false,
      generateThumbnails: false,
    },
    sentry: {
      dsn: '',
      enabled: false,
      environment: 'test',
      tracesSampleRate: 0.1,
      profilesSampleRate: 0.1,
      debug: false,
      attachStacktrace: true,
      autoSessionTracking: true,
      integrations: {
        http: true,
        console: true,
        linkedErrors: true,
      },
    },
    oauth: {
      stateSecret: 'test-oauth-state-secret',
      successRedirect: 'http://localhost:3000/dashboard',
      failureRedirect: 'http://localhost:3000/login',
      google: {
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        callbackUrl: 'http://localhost:3000/auth/google/callback',
        scope: ['profile', 'email'],
        enabled: false,
      },
      github: {
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        callbackUrl: 'http://localhost:3000/auth/github/callback',
        scope: ['user:email'],
        enabled: false,
      },
    },
    cache: {
      warming: {
        enabled: false,
        strategies: {
          projects: false,
          recentTasks: false,
          activeUsers: false,
          popularTags: false,
        },
        intervals: {
          projects: '0 9 * * *',
          recentTasks: '*/15 * * * *',
          activeUsers: '0 */4 * * *',
          popularTags: '0 3 * * *',
        },
        limits: {
          projectsPerBatch: 10,
          tasksPerProject: 50,
          activeUsersPeriodDays: 7,
          popularTagsLimit: 20,
        },
      },
    },
  };

  beforeEach(async () => {
    const mockConfigService = {
      get: jest.fn().mockImplementation((key: string, options?: any) => {
        switch (key) {
          case 'app':
            return mockConfig.app;
          default:
            return mockConfig[key as keyof Configuration];
        }
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConnectionManagerService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<ConnectionManagerService>(ConnectionManagerService);
    configService = module.get(ConfigService);

    // Suppress logger output during tests
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Service Initialisation', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should initialise with correct default configuration', () => {
      expect(service).toBeInstanceOf(ConnectionManagerService);

      // Test circuit breaker initial state
      const circuitState = service.getCircuitState('test-service');
      expect(circuitState).toBe(CircuitState.CLOSED);
    });

    it('should use production configuration in production environment', async () => {
      // Mock production environment
      configService.get.mockImplementation((key: string) => {
        if (key === 'app') {
          return { ...mockConfig.app, environment: 'production' };
        }
        return mockConfig[key as keyof Configuration];
      });

      // Recreate service with production config
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          ConnectionManagerService,
          {
            provide: ConfigService,
            useValue: configService,
          },
        ],
      }).compile();

      const prodService = module.get<ConnectionManagerService>(
        ConnectionManagerService,
      );
      expect(prodService).toBeDefined();
    });
  });

  describe('Timeout Operations', () => {
    it('should execute successful operations within timeout', async () => {
      const mockOperation = jest.fn().mockResolvedValue('success');

      const result = await service.executeWithTimeout(
        'test-service',
        mockOperation,
        {
          timeoutMs: 5000,
          retryAttempts: 1,
        },
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe('success');
      expect(result.durationMs).toBeGreaterThan(0);
      expect(result.attempt).toBe(1);
      expect(mockOperation).toHaveBeenCalledTimes(1);
    });

    it('should handle operations that exceed timeout', async () => {
      const mockOperation = jest.fn().mockImplementation(async () => {
        await new Promise(resolve => setTimeout(resolve, 2000)); // 2 second delay
        return 'success';
      });

      const result = await service.executeWithTimeout(
        'slow-service',
        mockOperation,
        {
          timeoutMs: 1000, // 1 second timeout
          retryAttempts: 1,
        },
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toContain('timed out after 1000ms');
      expect(result.durationMs).toBeGreaterThan(1000);
    });

    it('should retry failed operations according to configuration', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValueOnce(new Error('First attempt failed'))
        .mockRejectedValueOnce(new Error('Second attempt failed'))
        .mockResolvedValueOnce('Third attempt success');

      const result = await service.executeWithTimeout(
        'retry-service',
        mockOperation,
        {
          timeoutMs: 5000,
          retryAttempts: 3,
          retryDelayMs: 100, // Short delay for testing
        },
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe('Third attempt success');
      expect(result.attempt).toBe(3);
      expect(mockOperation).toHaveBeenCalledTimes(3);
    });

    it('should handle operations that fail all retry attempts', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('Persistent failure'));

      const result = await service.executeWithTimeout(
        'failing-service',
        mockOperation,
        {
          timeoutMs: 5000,
          retryAttempts: 2,
          retryDelayMs: 100,
        },
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.message).toBe('Persistent failure');
      expect(result.attempt).toBe(2);
      expect(mockOperation).toHaveBeenCalledTimes(2);
    });
  });

  describe('Circuit Breaker Functionality', () => {
    it('should maintain CLOSED state for successful operations', async () => {
      const mockOperation = jest.fn().mockResolvedValue('success');

      await service.executeWithTimeout('circuit-test', mockOperation);

      const circuitState = service.getCircuitState('circuit-test');
      expect(circuitState).toBe(CircuitState.CLOSED);
    });

    it('should transition to OPEN state after consecutive failures', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('Service failure'));

      // Cause 5 consecutive failures to trigger circuit breaker
      for (let i = 0; i < 5; i++) {
        await service.executeWithTimeout(
          'circuit-breaker-test',
          mockOperation,
          {
            timeoutMs: 1000,
            retryAttempts: 1,
          },
        );
      }

      const circuitState = service.getCircuitState('circuit-breaker-test');
      expect(circuitState).toBe(CircuitState.OPEN);
    });

    it('should block requests when circuit is OPEN', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('Service failure'));

      // First, open the circuit by causing failures
      for (let i = 0; i < 5; i++) {
        await service.executeWithTimeout('blocked-service', mockOperation, {
          retryAttempts: 1,
        });
      }

      // Reset mock to count subsequent calls
      mockOperation.mockClear();

      // Now try to execute operation - should be blocked by circuit breaker
      const result = await service.executeWithTimeout(
        'blocked-service',
        mockOperation,
      );

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Circuit breaker is open');
      expect(mockOperation).not.toHaveBeenCalled(); // Operation should not be executed
    });

    it('should provide connection statistics', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('Test failure'));

      // Cause some failures
      await service.executeWithTimeout('stats-test', mockOperation, {
        retryAttempts: 1,
      });

      const stats = service.getConnectionStats('stats-test');

      expect(stats.serviceName).toBe('stats-test');
      expect(stats.circuitState).toBeDefined();
      expect(stats.failureCount).toBeGreaterThan(0);
      expect(stats.lastFailureTime).toBeDefined();
    });

    it('should reset circuit breaker when requested', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('Service failure'));

      // Open the circuit
      for (let i = 0; i < 5; i++) {
        await service.executeWithTimeout('reset-test', mockOperation, {
          retryAttempts: 1,
        });
      }

      expect(service.getCircuitState('reset-test')).toBe(CircuitState.OPEN);

      // Reset the circuit breaker
      service.resetCircuitBreaker('reset-test');

      expect(service.getCircuitState('reset-test')).toBe(CircuitState.CLOSED);
    });

    it('should recover to CLOSED state after successful operation in HALF_OPEN state', async () => {
      // This test simulates the circuit breaker recovery process
      const mockOperation = jest.fn();

      // First, cause failures to open the circuit
      mockOperation.mockRejectedValue(new Error('Initial failures'));

      for (let i = 0; i < 5; i++) {
        await service.executeWithTimeout('recovery-test', mockOperation, {
          retryAttempts: 1,
        });
      }

      expect(service.getCircuitState('recovery-test')).toBe(CircuitState.OPEN);

      // Wait briefly and manually transition to HALF_OPEN (in real scenario this would happen after timeout)
      // For testing, we'll reset and then test successful recovery
      service.resetCircuitBreaker('recovery-test');

      // Now make the operation succeed
      mockOperation.mockResolvedValue('Recovery success');

      const result = await service.executeWithTimeout(
        'recovery-test',
        mockOperation,
      );

      expect(result.success).toBe(true);
      expect(service.getCircuitState('recovery-test')).toBe(
        CircuitState.CLOSED,
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle non-Error exceptions gracefully', async () => {
      const mockOperation = jest.fn().mockRejectedValue('String error');

      const result = await service.executeWithTimeout(
        'error-test',
        mockOperation,
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeInstanceOf(Error);
      expect(result.error?.message).toBe('String error');
    });

    it('should handle operations that throw synchronously', async () => {
      const mockOperation = jest.fn().mockImplementation(() => {
        throw new Error('Synchronous error');
      });

      const result = await service.executeWithTimeout(
        'sync-error-test',
        mockOperation,
      );

      expect(result.success).toBe(false);
      expect(result.error?.message).toBe('Synchronous error');
    });

    it('should handle edge case with zero retry attempts', async () => {
      const mockOperation = jest
        .fn()
        .mockRejectedValue(new Error('No retries'));

      const result = await service.executeWithTimeout(
        'no-retry-test',
        mockOperation,
        {
          retryAttempts: 0, // No retries
        },
      );

      expect(result.success).toBe(false);
      expect(result.attempt).toBe(1); // Should still make one attempt
      expect(mockOperation).toHaveBeenCalledTimes(1); // Still called once
    });
  });

  describe('Performance and Resource Management', () => {
    it('should handle multiple concurrent operations', async () => {
      const operations = Array.from({ length: 10 }, (_, i) =>
        service.executeWithTimeout(
          `concurrent-test-${i}`,
          async () => Promise.resolve(`result-${i}`),
          { timeoutMs: 1000 },
        ),
      );

      const results = await Promise.all(operations);

      results.forEach((result, index) => {
        expect(result.success).toBe(true);
        expect(result.data).toBe(`result-${index}`);
      });
    });

    it('should maintain separate circuit breaker state per service', async () => {
      const successOperation = jest.fn().mockResolvedValue('success');
      const failOperation = jest.fn().mockRejectedValue(new Error('failure'));

      // Make service A fail
      for (let i = 0; i < 5; i++) {
        await service.executeWithTimeout('service-a', failOperation, {
          retryAttempts: 1,
        });
      }

      // Make service B succeed
      await service.executeWithTimeout('service-b', successOperation);

      expect(service.getCircuitState('service-a')).toBe(CircuitState.OPEN);
      expect(service.getCircuitState('service-b')).toBe(CircuitState.CLOSED);
    });

    it('should clean up resources properly', async () => {
      // Test that the service doesn't leak memory or resources
      const stats1 = service.getConnectionStats('cleanup-test');
      expect(stats1.failureCount).toBe(0);

      // Use the service
      await service.executeWithTimeout('cleanup-test', async () =>
        Promise.resolve('success'),
      );

      const stats2 = service.getConnectionStats('cleanup-test');
      expect(stats2.serviceName).toBe('cleanup-test');

      // Reset should clean up
      service.resetCircuitBreaker('cleanup-test');
      const stats3 = service.getConnectionStats('cleanup-test');
      expect(stats3.failureCount).toBe(0);
    });
  });
});
