import {
  getDatabaseConfig,
  getPrismaConfig,
  getDatabaseUrl,
  validateDatabaseUrl,
  getDatabaseConnectionInfo,
  getDatabaseUrlWithPooling,
  getConnectionPoolConfig,
  validateConnectionPoolConfig,
} from './database.config';
import type { Configuration } from './configuration.interface';

describe('DatabaseConfig', () => {
  const mockConfiguration: Configuration = {
    app: {
      port: 3000,
      environment: 'test',
      apiPrefix: 'api',
      appUrl: 'http://localhost:3000',
      frontendUrl: 'http://localhost:3001',
      corsOrigins: ['http://localhost:3000'],
      rateLimitWindowMs: 900000,
      rateLimitMaxRequests: 100,
      healthRateLimitWindowMs: 900000,
      healthRateLimitMaxRequests: 500,
    },
    database: {
      url: 'postgresql://testuser:testpass@localhost:5432/testdb',
      maxConnections: 10,
      connectionTimeout: 30000,
      logQueries: true,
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
      secret: 'test-secret-key-that-is-at-least-32-characters-long',
      refreshSecret:
        'test-refresh-secret-key-that-is-at-least-32-characters-long',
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
      db: 0,
      ttl: 300,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      keyPrefix: 'taskapp:',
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
      sessionSecret:
        'test-session-secret-key-that-is-at-least-32-characters-long',
      cookieMaxAge: 86400000,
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
        exemptPaths: ['/health'],
        developmentMode: true,
      },
    },
    email: {
      enabled: true,
      autoVerifyWhenDisabled: true,
      host: 'localhost',
      port: 587,
      secure: false,
      auth: {
        user: 'test@example.com',
        pass: 'password',
      },
      from: 'noreply@test.com',
      rejectUnauthorized: false,
      rateLimit: {
        maxEmails: 100,
        windowMs: 3600000,
      },
      retry: {
        attempts: 3,
        delay: 1000,
      },
      templates: {
        path: './src/templates',
        cache: true,
      },
      notifications: {
        taskReminderHours: 24,
        dailySummaryTime: '09:00',
        overdueCheckInterval: 3600000,
      },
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
        console: false,
        linkedErrors: true,
      },
    },
    fileUpload: {
      maxFileSize: 10485760,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
      uploadPath: 'uploads/tasks',
      maxFilesPerTask: 10,
      enableVirusScan: false,
      preserveOriginalName: true,
      generateThumbnails: false,
    },
    oauth: {
      google: {
        clientId: '',
        clientSecret: '',
        callbackUrl: 'http://localhost:3000/auth/google/callback',
        scope: ['email', 'profile'],
        enabled: false,
      },
      github: {
        clientId: '',
        clientSecret: '',
        callbackUrl: 'http://localhost:3000/auth/github/callback',
        scope: ['user:email'],
        enabled: false,
      },
      stateSecret: 'test-oauth-state-secret-32-chars-long',
      successRedirect: 'http://localhost:3000/dashboard',
      failureRedirect: 'http://localhost:3000/login',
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

  describe('getDatabaseConfig', () => {
    it('should return database configuration', () => {
      const dbConfig = getDatabaseConfig(mockConfiguration);

      expect(dbConfig).toEqual(mockConfiguration.database);
      expect(dbConfig.url).toBe(
        'postgresql://testuser:testpass@localhost:5432/testdb',
      );
      expect(dbConfig.maxConnections).toBe(10);
      expect(dbConfig.logQueries).toBe(true);
    });
  });

  describe('getPrismaConfig', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
      delete process.env.DATABASE_URL_TEST; // Ensure clean state
    });

    afterAll(() => {
      process.env = originalEnv;
    });

    it('should return Prisma configuration with query logging enabled', () => {
      const prismaConfig = getPrismaConfig(mockConfiguration);

      expect(prismaConfig).toHaveProperty('datasources');
      expect(prismaConfig.datasources.db.url).toContain('connection_limit=10');
      expect(prismaConfig.datasources.db.url).toContain('pool_timeout=60');
      expect(prismaConfig.log).toHaveLength(4); // query, error, info, warn
      expect(prismaConfig.errorFormat).toBe('colorless');
    });

    it('should return Prisma configuration with minimal logging when logQueries is false', () => {
      const configWithoutQueryLogs = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          logQueries: false,
        },
      };

      const prismaConfig = getPrismaConfig(configWithoutQueryLogs);

      expect(prismaConfig.log).toHaveLength(1); // Only error
      expect(prismaConfig.log[0]).toEqual({ emit: 'event', level: 'error' });
    });
  });

  describe('getDatabaseUrl', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
      delete process.env.DATABASE_URL_TEST; // Ensure test env var is not set
    });

    afterAll(() => {
      process.env = originalEnv;
    });

    it('should return regular database URL for non-test environments', () => {
      const url = getDatabaseUrl(mockConfiguration);

      expect(url).toBe(mockConfiguration.database.url);
    });

    it('should return test database URL when in test environment and TEST_DATABASE_URL is set', () => {
      const testConfiguration = {
        ...mockConfiguration,
        app: {
          ...mockConfiguration.app,
          environment: 'test',
        },
      };

      process.env.DATABASE_URL_TEST =
        'postgresql://testuser:testpass@localhost:5432/testdb_test';

      const url = getDatabaseUrl(testConfiguration);

      expect(url).toBe(
        'postgresql://testuser:testpass@localhost:5432/testdb_test',
      );
    });

    it('should return regular URL in test environment when TEST_DATABASE_URL is not set', () => {
      const testConfiguration = {
        ...mockConfiguration,
        app: {
          ...mockConfiguration.app,
          environment: 'test',
        },
      };

      delete process.env.DATABASE_URL_TEST;

      const url = getDatabaseUrl(testConfiguration);

      expect(url).toBe(mockConfiguration.database.url);
    });
  });

  describe('validateDatabaseUrl', () => {
    it('should validate correct PostgreSQL URLs', () => {
      const validUrls = [
        'postgresql://user:pass@localhost:5432/dbname',
        'postgres://user:pass@localhost:5432/dbname',
        'postgresql://user@localhost/dbname',
        'postgres://localhost:5432/dbname',
      ];

      validUrls.forEach(url => {
        expect(validateDatabaseUrl(url)).toBe(true);
      });
    });

    it('should reject invalid URLs', () => {
      const invalidUrls = [
        'mysql://user:pass@localhost:3306/dbname', // Wrong protocol
        'not-a-url',
        '',
        'http://localhost:5432/dbname', // Wrong protocol
      ];

      invalidUrls.forEach(url => {
        expect(validateDatabaseUrl(url)).toBe(false);
      });
    });
  });

  describe('getDatabaseConnectionInfo', () => {
    it('should extract connection information from valid URL including connection pool info', () => {
      const info = getDatabaseConnectionInfo(mockConfiguration);

      expect(info).toEqual({
        host: 'localhost',
        port: '5432',
        database: 'testdb',
        protocol: 'postgresql:',
        connectionPool: {
          minConnections: 2,
          maxConnections: 10,
          acquireTimeout: 60000,
          idleTimeout: 600000,
          maxLifetime: 1800000,
          validationEnabled: true,
        },
      });
    });

    it('should handle URL without explicit port', () => {
      const configWithoutPort = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          url: 'postgresql://user:pass@localhost/testdb',
        },
      };

      const info = getDatabaseConnectionInfo(configWithoutPort);

      expect(info.port).toBe('5432'); // Default PostgreSQL port
      expect(info.connectionPool).toBeDefined();
    });

    it('should return error for invalid URL', () => {
      const configWithInvalidUrl = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          url: 'invalid-url',
        },
      };

      const info = getDatabaseConnectionInfo(configWithInvalidUrl);

      expect(info).toEqual({
        error: 'Invalid database URL format',
      });
    });
  });

  describe('getDatabaseUrlWithPooling', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
      delete process.env.DATABASE_URL_TEST; // Ensure clean state
    });

    afterAll(() => {
      process.env = originalEnv;
    });

    it('should add connection pooling parameters to database URL', () => {
      const pooledUrl = getDatabaseUrlWithPooling(mockConfiguration);
      const url = new URL(pooledUrl);

      expect(url.searchParams.get('connection_limit')).toBe('10');
      expect(url.searchParams.get('pool_timeout')).toBe('60'); // 60000ms / 1000
      expect(url.searchParams.get('schema')).toBe('public'); // Default schema
    });

    it('should preserve existing query parameters', () => {
      const configWithParams = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          url: 'postgresql://testuser:testpass@localhost:5432/testdb?schema=custom&sslmode=require',
        },
      };

      const pooledUrl = getDatabaseUrlWithPooling(configWithParams);
      const url = new URL(pooledUrl);

      expect(url.searchParams.get('schema')).toBe('custom'); // Preserve existing
      expect(url.searchParams.get('sslmode')).toBe('require');
      expect(url.searchParams.get('connection_limit')).toBe('10');
      expect(url.searchParams.get('pool_timeout')).toBe('60');
    });

    it('should fallback to original URL for invalid URLs', () => {
      const configWithInvalidUrl = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          url: 'invalid-url',
        },
      };

      const pooledUrl = getDatabaseUrlWithPooling(configWithInvalidUrl);
      expect(pooledUrl).toBe('invalid-url');
    });
  });

  describe('getConnectionPoolConfig', () => {
    it('should return formatted connection pool configuration', () => {
      const poolConfig = getConnectionPoolConfig(mockConfiguration);

      expect(poolConfig).toEqual({
        min: 2,
        max: 10,
        acquireTimeoutMillis: 60000,
        idleTimeoutMillis: 600000,
        maxLifetimeMillis: 1800000,
        validation: {
          enabled: true,
          timeout: 5000,
        },
        leakDetectionThreshold: 30000,
        allowExitOnIdle: true,
        evictionRunIntervalMillis: 30000,
        numTestsPerEvictionRun: 3,
      });
    });
  });

  describe('validateConnectionPoolConfig', () => {
    it('should validate correct connection pool configuration', () => {
      const validation = validateConnectionPoolConfig(mockConfiguration);

      expect(validation.isValid).toBe(true);
      expect(validation.errors).toBeUndefined();
    });

    it('should detect when minConnections > maxConnections', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            minConnections: 15,
            maxConnections: 10,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'minConnections cannot be greater than maxConnections',
      );
    });

    it('should detect negative minConnections', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            minConnections: -1,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'minConnections must be non-negative',
      );
    });

    it('should detect maxConnections < 1', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            maxConnections: 0,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('maxConnections must be at least 1');
    });

    it('should detect acquireTimeout < 1000ms', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            acquireTimeout: 500,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'acquireTimeout should be at least 1000ms',
      );
    });

    it('should detect idleTimeout < acquireTimeout', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            acquireTimeout: 60000,
            idleTimeout: 30000,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'idleTimeout should be greater than acquireTimeout',
      );
    });

    it('should detect maxLifetime < idleTimeout', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            idleTimeout: 600000,
            maxLifetime: 300000,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'maxLifetime should be greater than idleTimeout',
      );
    });

    it('should detect invalid validation timeout when validation is enabled', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            connectionValidation: true,
            validationTimeout: 500,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain(
        'validationTimeout should be at least 1000ms when validation is enabled',
      );
    });

    it('should allow multiple validation errors', () => {
      const invalidConfig = {
        ...mockConfiguration,
        database: {
          ...mockConfiguration.database,
          connectionPool: {
            ...mockConfiguration.database.connectionPool,
            minConnections: -1,
            maxConnections: 0,
            acquireTimeout: 500,
          },
        },
      };

      const validation = validateConnectionPoolConfig(invalidConfig);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toHaveLength(3);
      expect(validation.errors).toContain(
        'minConnections must be non-negative',
      );
      expect(validation.errors).toContain('maxConnections must be at least 1');
      expect(validation.errors).toContain(
        'acquireTimeout should be at least 1000ms',
      );
    });
  });
});
