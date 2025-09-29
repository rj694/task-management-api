import * as Joi from 'joi';
import type {
  AppConfig,
  Configuration,
  ValidatedEnvVars,
} from './configuration.interface';

/**
 * Joi validation schema for application configuration
 */
export const appConfigSchema = Joi.object({
  // Application settings
  PORT: Joi.number().port().default(3000),
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  API_PREFIX: Joi.string().default('api'),
  APP_URL: Joi.string().uri().default('http://localhost:3000'),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3001'),
  CORS_ORIGINS: Joi.string().default(
    'http://localhost:3000,http://localhost:3001',
  ),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: Joi.number()
    .positive()
    .default(15 * 60 * 1000), // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: Joi.number().positive().default(100),

  // Health endpoint rate limiting
  HEALTH_RATE_LIMIT_WINDOW_MS: Joi.number()
    .positive()
    .default(15 * 60 * 1000), // 15 minutes
  HEALTH_RATE_LIMIT_MAX_REQUESTS: Joi.number().positive().default(1000), // Generous limit for monitoring tools

  // Database
  DATABASE_URL: Joi.string().uri().required(),
  DATABASE_MAX_CONNECTIONS: Joi.number().positive().default(10),
  DATABASE_CONNECTION_TIMEOUT: Joi.number().positive().default(30000),
  DATABASE_LOG_QUERIES: Joi.boolean().default(false),

  // Connection Pool Configuration
  DATABASE_POOL_MIN_CONNECTIONS: Joi.number().min(0).default(2),
  DATABASE_POOL_MAX_CONNECTIONS: Joi.number().positive().default(10),
  DATABASE_POOL_ACQUIRE_TIMEOUT: Joi.number().positive().default(60000), // 60 seconds
  DATABASE_POOL_IDLE_TIMEOUT: Joi.number().positive().default(600000), // 10 minutes
  DATABASE_POOL_MAX_LIFETIME: Joi.number().positive().default(1800000), // 30 minutes
  DATABASE_POOL_VALIDATION_ENABLED: Joi.boolean().default(true),
  DATABASE_POOL_VALIDATION_TIMEOUT: Joi.number().positive().default(5000), // 5 seconds
  DATABASE_POOL_LEAK_DETECTION_THRESHOLD: Joi.number().min(0).default(30000), // 30 seconds, 0 to disable
  DATABASE_POOL_ALLOW_EXIT_ON_IDLE: Joi.boolean().default(true),
  DATABASE_POOL_EVICTION_INTERVAL: Joi.number().positive().default(30000), // 30 seconds
  DATABASE_POOL_NUM_TESTS_PER_RUN: Joi.number().min(1).default(3),

  // JWT Configuration
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TOKEN_EXPIRY: Joi.string().default('15m'),
  JWT_REFRESH_TOKEN_EXPIRY: Joi.string().default('7d'),
  JWT_SLIDING_SESSION_ENABLED: Joi.boolean().default(true),
  JWT_SLIDING_WINDOW_SECONDS: Joi.number().positive().default(300), // 5 minutes
  JWT_SLIDING_ON_ACTIVITY: Joi.boolean().default(true),

  // Redis Configuration
  REDIS_URL: Joi.string().uri().default('redis://localhost:6379'),
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: Joi.string().optional().allow(''),
  REDIS_DB: Joi.number().min(0).max(15).default(0),
  CACHE_TTL: Joi.number().min(1).default(300),
  REDIS_MAX_RETRIES: Joi.number().min(0).default(3),
  REDIS_ENABLE_READY_CHECK: Joi.boolean().default(true),
  REDIS_KEY_PREFIX: Joi.string().default('taskapp:'),
  REDIS_MAX_CONNECTIONS: Joi.number().min(1).default(50),
  REDIS_MIN_CONNECTIONS: Joi.number().min(0).default(5),
  REDIS_RETRY_ATTEMPTS: Joi.number().min(0).default(3),
  REDIS_RETRY_FACTOR: Joi.number().min(1).default(2),
  REDIS_RETRY_MIN_TIMEOUT: Joi.number().min(100).default(1000),
  REDIS_RETRY_MAX_TIMEOUT: Joi.number().min(1000).default(3000),
  CACHE_DEFAULT_TTL: Joi.number().min(1).default(300),
  CACHE_MAX_ITEMS: Joi.number().min(1).default(1000),
  CACHE_CHECK_PERIOD: Joi.number().min(60).default(600),

  // Queue resilience configuration
  QUEUES_ENABLED: Joi.boolean().default(true),
  QUEUES_STARTUP_TIMEOUT: Joi.number().min(1000).max(60000).default(10000),
  QUEUES_OFFLINE_QUEUE_ENABLED: Joi.boolean().default(true),
  QUEUES_MAX_RETRY_ATTEMPTS: Joi.number().min(0).max(20).default(5),
  QUEUES_CIRCUIT_BREAKER_THRESHOLD: Joi.number().min(1).max(50).default(5),
  QUEUES_CIRCUIT_BREAKER_TIMEOUT: Joi.number()
    .min(5000)
    .max(300000)
    .default(30000),
  REDIS_LAZY_CONNECT: Joi.boolean().default(true),
  REDIS_CONNECTION_TIMEOUT: Joi.number().min(1000).max(30000).default(5000),
  REDIS_COMMAND_TIMEOUT: Joi.number().min(1000).max(15000).default(3000),

  // Security
  BCRYPT_ROUNDS: Joi.number().min(10).max(15).default(12),
  SESSION_SECRET: Joi.string().min(32).required(),
  COOKIE_MAX_AGE: Joi.number()
    .positive()
    .default(24 * 60 * 60 * 1000), // 24 hours

  // Login Attempts
  LOGIN_MAX_ATTEMPTS: Joi.number().min(3).max(10).default(5),
  LOGIN_LOCKOUT_DURATION_MINUTES: Joi.number().min(5).max(60).default(15),
  LOGIN_RESET_WINDOW_MINUTES: Joi.number().min(5).max(60).default(15),
  LOGIN_PROGRESSIVE_DELAY_MS: Joi.number().min(500).max(5000).default(2000),
  LOGIN_TRACK_BY_EMAIL: Joi.boolean().default(true),
  LOGIN_TRACK_BY_IP: Joi.boolean().default(true),

  // Content-Type Validation
  CONTENT_TYPE_VALIDATION_ENABLED: Joi.boolean().default(true),
  CONTENT_TYPE_VALIDATION_STRICT: Joi.boolean().when('NODE_ENV', {
    is: 'production',
    then: Joi.boolean().default(true),
    otherwise: Joi.boolean().default(false),
  }),
  CONTENT_TYPE_VALIDATION_ALLOWED_TYPES: Joi.string().default(
    'application/json,multipart/form-data',
  ),
  CONTENT_TYPE_VALIDATION_EXEMPT_PATHS: Joi.string().default(
    '/health,/health/live,/health/ready,/health/detailed,/metrics,/docs,/favicon.ico',
  ),
  CONTENT_TYPE_VALIDATION_DEVELOPMENT_MODE: Joi.boolean().when('NODE_ENV', {
    is: 'development',
    then: Joi.boolean().default(true),
    otherwise: Joi.boolean().default(false),
  }),

  // Email Configuration (optional for development)
  EMAIL_ENABLED: Joi.boolean().default(false),
  AUTO_VERIFY_WHEN_EMAIL_DISABLED: Joi.boolean().default(true),
  EMAIL_SERVICE: Joi.string().optional(),
  EMAIL_HOST: Joi.string().default('localhost'),
  EMAIL_PORT: Joi.number().port().default(587),
  EMAIL_SECURE: Joi.boolean().default(false),
  EMAIL_USER: Joi.string().optional(),
  EMAIL_PASS: Joi.string().optional(),
  EMAIL_FROM: Joi.string().default(
    'Task Management <noreply@taskmanagement.com>',
  ),
  EMAIL_REJECT_UNAUTHORIZED: Joi.boolean().default(true),
  EMAIL_RATE_LIMIT_MAX: Joi.number().min(1).default(100),
  EMAIL_RATE_LIMIT_WINDOW: Joi.number().min(60000).default(3600000),
  EMAIL_RETRY_ATTEMPTS: Joi.number().min(0).max(10).default(3),
  EMAIL_RETRY_DELAY: Joi.number().min(1000).default(5000),
  EMAIL_TEMPLATES_PATH: Joi.string().default('src/modules/email/templates'),
  EMAIL_TEMPLATES_CACHE: Joi.boolean().default(true),
  TASK_REMINDER_HOURS: Joi.number().min(1).max(168).default(24),
  DAILY_SUMMARY_TIME: Joi.string()
    .pattern(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .default('09:00'),
  OVERDUE_CHECK_INTERVAL: Joi.number().min(3600000).default(86400000),

  // File Upload Configuration
  FILE_UPLOAD_MAX_SIZE: Joi.number()
    .positive()
    .default(10 * 1024 * 1024), // 10MB default
  FILE_UPLOAD_ALLOWED_TYPES: Joi.string().default(
    'image/jpeg,image/png,image/gif,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ),
  FILE_UPLOAD_PATH: Joi.string().default('uploads/tasks'),
  FILE_UPLOAD_MAX_FILES_PER_TASK: Joi.number().positive().default(10),
  FILE_UPLOAD_ENABLE_VIRUS_SCAN: Joi.boolean().default(false),
  FILE_UPLOAD_PRESERVE_ORIGINAL_NAME: Joi.boolean().default(true),
  FILE_UPLOAD_GENERATE_THUMBNAILS: Joi.boolean().default(false),

  // Sentry Configuration
  SENTRY_DSN: Joi.string().uri().optional().allow(''),
  SENTRY_ENABLED: Joi.boolean().default(false),
  SENTRY_TRACES_SAMPLE_RATE: Joi.number().min(0).max(1).default(0.1),
  SENTRY_PROFILES_SAMPLE_RATE: Joi.number().min(0).max(1).default(0.1),
  SENTRY_DEBUG: Joi.boolean().default(false),

  // OAuth Configuration
  OAUTH_STATE_SECRET: Joi.string()
    .min(32)
    .default('change-this-to-a-secure-random-string-in-production'),
  OAUTH_SUCCESS_REDIRECT: Joi.string()
    .uri()
    .default('http://localhost:3000/dashboard'),
  OAUTH_FAILURE_REDIRECT: Joi.string()
    .uri()
    .default('http://localhost:3000/login'),

  // Google OAuth
  GOOGLE_CLIENT_ID: Joi.string().optional().allow(''),
  GOOGLE_CLIENT_SECRET: Joi.string().optional().allow(''),
  GOOGLE_CALLBACK_URL: Joi.string()
    .uri()
    .default('http://localhost:3000/auth/google/callback'),
  GOOGLE_OAUTH_ENABLED: Joi.boolean().default(false),

  // GitHub OAuth
  GITHUB_CLIENT_ID: Joi.string().optional().allow(''),
  GITHUB_CLIENT_SECRET: Joi.string().optional().allow(''),
  GITHUB_CALLBACK_URL: Joi.string()
    .uri()
    .default('http://localhost:3000/auth/github/callback'),
  GITHUB_OAUTH_ENABLED: Joi.boolean().default(false),
}).options({
  // Strip unknown keys and allow empty values to be replaced with defaults
  stripUnknown: true,
  allowUnknown: false,
});

/**
 * Configuration factory function that validates and transforms environment variables
 */
export const appConfigFactory = (): Configuration => {
  const validationResult = appConfigSchema.validate(process.env);

  if (validationResult.error) {
    throw new Error(
      `Configuration validation error: ${validationResult.error.message}`,
    );
  }

  const value = validationResult.value as ValidatedEnvVars;

  return {
    app: {
      port: value.PORT,
      environment: value.NODE_ENV,
      apiPrefix: value.API_PREFIX,
      appUrl: value.APP_URL,
      frontendUrl: value.FRONTEND_URL,
      corsOrigins: value.CORS_ORIGINS.split(',').map((origin: string) =>
        origin.trim(),
      ),
      rateLimitWindowMs: value.RATE_LIMIT_WINDOW_MS,
      rateLimitMaxRequests: value.RATE_LIMIT_MAX_REQUESTS,
      healthRateLimitWindowMs: value.HEALTH_RATE_LIMIT_WINDOW_MS,
      healthRateLimitMaxRequests: value.HEALTH_RATE_LIMIT_MAX_REQUESTS,
    },
    database: {
      url: value.DATABASE_URL,
      maxConnections: value.DATABASE_MAX_CONNECTIONS,
      connectionTimeout: value.DATABASE_CONNECTION_TIMEOUT,
      logQueries:
        value.DATABASE_LOG_QUERIES || value.NODE_ENV === 'development',
      connectionPool: {
        minConnections: value.DATABASE_POOL_MIN_CONNECTIONS,
        maxConnections: value.DATABASE_POOL_MAX_CONNECTIONS,
        acquireTimeout: value.DATABASE_POOL_ACQUIRE_TIMEOUT,
        idleTimeout: value.DATABASE_POOL_IDLE_TIMEOUT,
        maxLifetime: value.DATABASE_POOL_MAX_LIFETIME,
        connectionValidation: value.DATABASE_POOL_VALIDATION_ENABLED,
        validationTimeout: value.DATABASE_POOL_VALIDATION_TIMEOUT,
        leakDetectionThreshold: value.DATABASE_POOL_LEAK_DETECTION_THRESHOLD,
        allowExitOnIdle: value.DATABASE_POOL_ALLOW_EXIT_ON_IDLE,
        evictionRunIntervalMillis: value.DATABASE_POOL_EVICTION_INTERVAL,
        numTestsPerRun: value.DATABASE_POOL_NUM_TESTS_PER_RUN,
      },
    },
    jwt: {
      secret: value.JWT_SECRET,
      refreshSecret: value.JWT_REFRESH_SECRET,
      accessTokenExpiry: value.JWT_ACCESS_TOKEN_EXPIRY,
      refreshTokenExpiry: value.JWT_REFRESH_TOKEN_EXPIRY,
      slidingSession: {
        enabled: value.JWT_SLIDING_SESSION_ENABLED,
        windowSeconds: value.JWT_SLIDING_WINDOW_SECONDS,
        onActivity: value.JWT_SLIDING_ON_ACTIVITY,
      },
    },
    redis: {
      url: value.REDIS_URL,
      host: value.REDIS_HOST,
      port: value.REDIS_PORT,
      password: value.REDIS_PASSWORD,
      db: value.REDIS_DB,
      ttl: value.CACHE_TTL,
      maxRetriesPerRequest: value.REDIS_MAX_RETRIES,
      enableReadyCheck: value.REDIS_ENABLE_READY_CHECK,
      keyPrefix: value.REDIS_KEY_PREFIX,
      maxConnections: value.REDIS_MAX_CONNECTIONS,
      minConnections: value.REDIS_MIN_CONNECTIONS,
      retryStrategy: {
        retries: value.REDIS_RETRY_ATTEMPTS,
        factor: value.REDIS_RETRY_FACTOR,
        minTimeout: value.REDIS_RETRY_MIN_TIMEOUT,
        maxTimeout: value.REDIS_RETRY_MAX_TIMEOUT,
      },
      cache: {
        defaultTtl: value.CACHE_DEFAULT_TTL,
        maxItems: value.CACHE_MAX_ITEMS,
        checkPeriod: value.CACHE_CHECK_PERIOD,
      },
      queues: {
        enabled: value.QUEUES_ENABLED,
        startupTimeout: value.QUEUES_STARTUP_TIMEOUT,
        offlineQueueEnabled: value.QUEUES_OFFLINE_QUEUE_ENABLED,
        maxRetryAttempts: value.QUEUES_MAX_RETRY_ATTEMPTS,
        circuitBreakerThreshold: value.QUEUES_CIRCUIT_BREAKER_THRESHOLD,
        circuitBreakerTimeout: value.QUEUES_CIRCUIT_BREAKER_TIMEOUT,
        lazyConnect: value.REDIS_LAZY_CONNECT,
        connectionTimeout: value.REDIS_CONNECTION_TIMEOUT,
        commandTimeout: value.REDIS_COMMAND_TIMEOUT,
      },
    },
    security: {
      bcryptRounds: value.BCRYPT_ROUNDS,
      sessionSecret: value.SESSION_SECRET,
      cookieMaxAge: value.COOKIE_MAX_AGE,
      loginAttempts: {
        maxAttempts: value.LOGIN_MAX_ATTEMPTS,
        lockoutDurationMinutes: value.LOGIN_LOCKOUT_DURATION_MINUTES,
        resetWindowMinutes: value.LOGIN_RESET_WINDOW_MINUTES,
        progressiveDelayMs: value.LOGIN_PROGRESSIVE_DELAY_MS,
        trackByEmail: value.LOGIN_TRACK_BY_EMAIL,
        trackByIp: value.LOGIN_TRACK_BY_IP,
      },
      contentTypeValidation: {
        enabled: value.CONTENT_TYPE_VALIDATION_ENABLED,
        strict: value.CONTENT_TYPE_VALIDATION_STRICT,
        allowedTypes: value.CONTENT_TYPE_VALIDATION_ALLOWED_TYPES.split(
          ',',
        ).map((type: string) => type.trim()),
        exemptPaths: value.CONTENT_TYPE_VALIDATION_EXEMPT_PATHS.split(',').map(
          (path: string) => path.trim(),
        ),
        developmentMode: value.CONTENT_TYPE_VALIDATION_DEVELOPMENT_MODE,
      },
    },
    email: {
      enabled: value.EMAIL_ENABLED,
      autoVerifyWhenDisabled: value.AUTO_VERIFY_WHEN_EMAIL_DISABLED,
      service: value.EMAIL_SERVICE,
      host: value.EMAIL_HOST,
      port: value.EMAIL_PORT,
      secure: value.EMAIL_SECURE,
      auth: {
        user: value.EMAIL_USER,
        pass: value.EMAIL_PASS,
      },
      from: value.EMAIL_FROM,
      rejectUnauthorized: value.EMAIL_REJECT_UNAUTHORIZED,
      rateLimit: {
        maxEmails: value.EMAIL_RATE_LIMIT_MAX,
        windowMs: value.EMAIL_RATE_LIMIT_WINDOW,
      },
      retry: {
        attempts: value.EMAIL_RETRY_ATTEMPTS,
        delay: value.EMAIL_RETRY_DELAY,
      },
      templates: {
        path: value.EMAIL_TEMPLATES_PATH,
        cache: value.EMAIL_TEMPLATES_CACHE,
      },
      notifications: {
        taskReminderHours: value.TASK_REMINDER_HOURS,
        dailySummaryTime: value.DAILY_SUMMARY_TIME,
        overdueCheckInterval: value.OVERDUE_CHECK_INTERVAL,
      },
    },
    fileUpload: {
      maxFileSize: value.FILE_UPLOAD_MAX_SIZE,
      allowedMimeTypes: value.FILE_UPLOAD_ALLOWED_TYPES.split(',').map(
        (type: string) => type.trim(),
      ),
      uploadPath: value.FILE_UPLOAD_PATH,
      maxFilesPerTask: value.FILE_UPLOAD_MAX_FILES_PER_TASK,
      enableVirusScan: value.FILE_UPLOAD_ENABLE_VIRUS_SCAN,
      preserveOriginalName: value.FILE_UPLOAD_PRESERVE_ORIGINAL_NAME,
      generateThumbnails: value.FILE_UPLOAD_GENERATE_THUMBNAILS,
    },
    sentry: {
      dsn: value.SENTRY_DSN || '',
      enabled: value.SENTRY_ENABLED || value.NODE_ENV === 'production',
      environment: value.NODE_ENV,
      tracesSampleRate: value.SENTRY_TRACES_SAMPLE_RATE,
      profilesSampleRate: value.SENTRY_PROFILES_SAMPLE_RATE,
      debug: value.SENTRY_DEBUG,
      attachStacktrace: true,
      autoSessionTracking: true,
      integrations: {
        http: true,
        console: value.NODE_ENV !== 'production',
        linkedErrors: true,
      },
    },
    oauth: {
      google: {
        clientId: value.GOOGLE_CLIENT_ID || '',
        clientSecret: value.GOOGLE_CLIENT_SECRET || '',
        callbackUrl: value.GOOGLE_CALLBACK_URL,
        scope: ['email', 'profile'],
        enabled: value.GOOGLE_OAUTH_ENABLED,
      },
      github: {
        clientId: value.GITHUB_CLIENT_ID || '',
        clientSecret: value.GITHUB_CLIENT_SECRET || '',
        callbackUrl: value.GITHUB_CALLBACK_URL,
        scope: ['user:email'],
        enabled: value.GITHUB_OAUTH_ENABLED,
      },
      stateSecret: value.OAUTH_STATE_SECRET,
      successRedirect: value.OAUTH_SUCCESS_REDIRECT,
      failureRedirect: value.OAUTH_FAILURE_REDIRECT,
    },
    cache: {
      warming: {
        enabled: true,
        strategies: {
          projects: true,
          recentTasks: true,
          activeUsers: true,
          popularTags: true,
        },
        intervals: {
          projects: '0 */6 * * *',
          recentTasks: '0 */2 * * *',
          activeUsers: '0 8 * * *',
          popularTags: '0 */12 * * *',
        },
        limits: {
          projectsPerBatch: 50,
          tasksPerProject: 100,
          activeUsersPeriodDays: 7,
          popularTagsLimit: 100,
        },
      },
    },
  };
};

/**
 * Get a specific app configuration value with type safety
 */
export const getAppConfig = (config: Configuration): AppConfig => config.app;
