/**
 * Test configuration helper for setting up environment variables and mocking ConfigService
 *
 * This helper ensures all required environment variables are properly
 * configured for integration and E2E testing, following industry best practices
 * for test isolation and deterministic test behaviour.
 */

import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration.interface';

/**
 * Set up complete test environment configuration
 *
 * This function must be called before importing any modules that depend
 * on configuration validation (typically at the top of test files).
 */
export function setupTestEnvironment(): void {
  // Set NODE_ENV first to ensure test environment is recognised
  process.env.NODE_ENV = 'test';

  // Application settings
  process.env.PORT = '3001';
  process.env.API_PREFIX = 'api';
  process.env.CORS_ORIGINS = 'http://localhost:3001';

  // Rate limiting (relaxed for tests)
  process.env.RATE_LIMIT_WINDOW_MS = '900000'; // 15 minutes
  process.env.RATE_LIMIT_MAX_REQUESTS = '10000'; // High limit for tests

  // Health endpoint rate limiting (generous for monitoring)
  process.env.HEALTH_RATE_LIMIT_WINDOW_MS = '900000'; // 15 minutes
  process.env.HEALTH_RATE_LIMIT_MAX_REQUESTS = '1000'; // Generous limit for monitoring

  // Database configuration
  process.env.DATABASE_URL =
    process.env.DATABASE_URL_TEST ||
    process.env.DATABASE_URL ||
    'postgresql://user:password@localhost:5433/taskdb_test';
  process.env.DATABASE_MAX_CONNECTIONS = '10';
  process.env.DATABASE_CONNECTION_TIMEOUT = '30000';
  process.env.DATABASE_LOG_QUERIES = 'false'; // Reduce noise in test output

  // JWT configuration (deterministic for testing)
  process.env.JWT_SECRET =
    'test-jwt-secret-key-that-is-32-characters-long-for-testing';
  process.env.JWT_REFRESH_SECRET =
    'test-refresh-secret-key-that-is-32-characters-long-for-testing';
  process.env.JWT_ACCESS_TOKEN_EXPIRY = '15m';
  process.env.JWT_REFRESH_TOKEN_EXPIRY = '7d';

  // Security settings
  process.env.SESSION_SECRET =
    'test-session-secret-key-that-is-32-characters-long-for-testing';
  process.env.BCRYPT_ROUNDS = '10'; // Minimum allowed by validation

  // Redis configuration (separate database for tests)
  process.env.REDIS_URL = 'redis://localhost:6379/1'; // Use DB 1 for tests
  process.env.REDIS_HOST = 'localhost';
  process.env.REDIS_PORT = '6379';
  process.env.REDIS_DB = '1';

  // Cookie settings
  process.env.COOKIE_MAX_AGE = '3600000'; // 1 hour

  // Email configuration (safe test values)
  process.env.EMAIL_HOST = 'localhost';
  process.env.EMAIL_PORT = '1025'; // Typical test SMTP port
  process.env.EMAIL_SECURE = 'false';
  process.env.EMAIL_FROM = 'test@example.com'; // RFC-compliant test email
  process.env.EMAIL_USER = 'test@example.com'; // Optional but valid
  process.env.EMAIL_PASSWORD = 'test-password'; // Optional
}

/**
 * Reset environment to clean state after tests
 *
 * This is useful for test cleanup to prevent test pollution.
 */
export function resetTestEnvironment(): void {
  const testEnvVars = [
    'NODE_ENV',
    'PORT',
    'API_PREFIX',
    'CORS_ORIGINS',
    'RATE_LIMIT_WINDOW_MS',
    'RATE_LIMIT_MAX_REQUESTS',
    'HEALTH_RATE_LIMIT_WINDOW_MS',
    'HEALTH_RATE_LIMIT_MAX_REQUESTS',
    'DATABASE_URL',
    'DATABASE_MAX_CONNECTIONS',
    'DATABASE_CONNECTION_TIMEOUT',
    'DATABASE_LOG_QUERIES',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'JWT_ACCESS_TOKEN_EXPIRY',
    'JWT_REFRESH_TOKEN_EXPIRY',
    'SESSION_SECRET',
    'BCRYPT_ROUNDS',
    'REDIS_URL',
    'REDIS_HOST',
    'REDIS_PORT',
    'REDIS_DB',
    'COOKIE_MAX_AGE',
    'EMAIL_HOST',
    'EMAIL_PORT',
    'EMAIL_SECURE',
    'EMAIL_FROM',
    'EMAIL_USER',
    'EMAIL_PASSWORD',
  ];

  testEnvVars.forEach(key => {
    delete process.env[key];
  });
}

/**
 * Get test database URL with optional override
 *
 * @param override - Optional database URL override
 * @returns Properly formatted test database URL
 */
export function getTestDatabaseUrl(override?: string): string {
  return (
    override ||
    process.env.DATABASE_URL_TEST ||
    'postgresql://user:password@localhost:5433/taskdb_test'
  );
}

/**
 * Validate that all required environment variables are set
 *
 * @throws Error if any required environment variable is missing
 */
export function validateTestEnvironment(): void {
  const required = [
    'NODE_ENV',
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'SESSION_SECRET',
  ];

  const missing = required.filter(key => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required test environment variables: ${missing.join(', ')}\n` +
        'Please ensure setupTestEnvironment() is called before importing modules.',
    );
  }
}

/**
 * Create a type-safe mock ConfigService for testing
 *
 * This utility creates a properly typed ConfigService mock that maintains
 * TypeScript compatibility with the Configuration interface.
 *
 * @param mockConfig - Optional configuration overrides
 * @returns Properly typed ConfigService mock
 */
export function createMockConfigService(
  mockConfig?: Partial<Configuration>,
): ConfigService<Configuration, false> {
  const defaultConfig: Configuration = {
    app: {
      port: 3001,
      apiPrefix: 'api',
      corsOrigins: ['http://localhost:3001'],
      rateLimitWindowMs: 60000,
      rateLimitMaxRequests: 100,
      healthRateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
      healthRateLimitMaxRequests: 1000, // Generous limit for monitoring
      environment: 'test',
      appUrl: 'http://localhost:3001',
      frontendUrl: 'http://localhost:3001',
    },
    database: {
      url: 'postgresql://user:password@localhost:5433/taskdb_test',
      maxConnections: 10,
      connectionTimeout: 30000,
      logQueries: false,
      connectionPool: {
        minConnections: 2,
        maxConnections: 10,
        acquireTimeout: 60000,
        idleTimeout: 600000,
        maxLifetime: 1800000,
        connectionValidation: true,
        validationTimeout: 5000,
        leakDetectionThreshold: 30000,
        allowExitOnIdle: true,
        evictionRunIntervalMillis: 30000,
        numTestsPerRun: 3,
      },
    },
    jwt: {
      secret: 'test-jwt-secret-key-that-is-32-characters-long-for-testing',
      refreshSecret:
        'test-refresh-secret-key-that-is-32-characters-long-for-testing',
      accessTokenExpiry: '15m',
      refreshTokenExpiry: '7d',
      slidingSession: {
        enabled: true,
        windowSeconds: 300,
        onActivity: true,
      },
    },
    redis: {
      url: 'redis://localhost:6379/1',
      host: 'localhost',
      port: 6379,
      password: '',
      db: 1,
      ttl: 300,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      keyPrefix: 'test:',
      maxConnections: 50,
      minConnections: 5,
      retryStrategy: {
        retries: 3,
        factor: 2,
        minTimeout: 1000,
        maxTimeout: 3000,
      },
      cache: {
        defaultTtl: 300,
        maxItems: 1000,
        checkPeriod: 600,
      },
      queues: {
        enabled: true,
        startupTimeout: 30000,
        offlineQueueEnabled: true,
        maxRetryAttempts: 3,
        circuitBreakerThreshold: 5,
        circuitBreakerTimeout: 60000,
        lazyConnect: false,
        connectionTimeout: 5000,
        commandTimeout: 10000,
      },
    },
    security: {
      bcryptRounds: 10,
      sessionSecret:
        'test-session-secret-key-that-is-32-characters-long-for-testing',
      cookieMaxAge: 3600000,
      loginAttempts: {
        maxAttempts: 5,
        lockoutDurationMinutes: 15,
        resetWindowMinutes: 15,
        progressiveDelayMs: 2000,
        trackByEmail: true,
        trackByIp: true,
      },
      contentTypeValidation: {
        enabled: true,
        strict: false,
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
        developmentMode: true,
      },
    },
    email: {
      enabled: false,
      autoVerifyWhenDisabled: true,
      service: undefined,
      host: 'localhost',
      port: 1025,
      secure: false,
      auth: {
        user: 'test@example.com',
        pass: 'test-password',
      },
      from: 'test@example.com',
      rejectUnauthorized: true,
      rateLimit: {
        maxEmails: 100,
        windowMs: 3600000,
      },
      retry: {
        attempts: 3,
        delay: 5000,
      },
      templates: {
        path: 'src/modules/email/templates',
        cache: true,
      },
      notifications: {
        taskReminderHours: 24,
        dailySummaryTime: '09:00',
        overdueCheckInterval: 3600000,
      },
    },
    fileUpload: {
      maxFileSize: 10485760,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
      uploadPath: 'uploads/test',
      maxFilesPerTask: 10,
      enableVirusScan: false,
      preserveOriginalName: true,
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
      autoSessionTracking: false,
      integrations: {
        http: true,
        console: false,
        linkedErrors: true,
      },
    },
    oauth: {
      stateSecret: 'test-oauth-state-secret',
      successRedirect: 'http://localhost:3001/dashboard',
      failureRedirect: 'http://localhost:3001/login',
      google: {
        clientId: '',
        clientSecret: '',
        callbackUrl: 'http://localhost:3001/auth/google/callback',
        scope: ['email', 'profile'],
        enabled: false,
      },
      github: {
        clientId: '',
        clientSecret: '',
        callbackUrl: 'http://localhost:3001/auth/github/callback',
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
          projects: '1h',
          recentTasks: '30m',
          activeUsers: '2h',
          popularTags: '4h',
        },
        limits: {
          projectsPerBatch: 100,
          tasksPerProject: 50,
          activeUsersPeriodDays: 30,
          popularTagsLimit: 100,
        },
      },
    },
  };

  // Merge with provided overrides
  const config = { ...defaultConfig, ...mockConfig };

  const mockConfigService = {
    get: jest
      .fn()
      .mockImplementation(
        (key: keyof Configuration, options?: { infer: boolean }) => {
          if (options?.infer) {
            return config[key];
          }
          return config[key];
        },
      ),
  } as unknown as ConfigService<Configuration, false>;

  return mockConfigService;
}
