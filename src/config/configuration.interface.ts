/**
 * Configuration interfaces for type-safe environment variable access
 */

export interface DatabaseConfig {
  url: string;
  maxConnections: number;
  connectionTimeout: number;
  logQueries: boolean;
  connectionPool: {
    minConnections: number;
    maxConnections: number;
    acquireTimeout: number;
    idleTimeout: number;
    maxLifetime: number;
    connectionValidation: boolean;
    validationTimeout: number;
    leakDetectionThreshold: number;
    allowExitOnIdle: boolean;
    evictionRunIntervalMillis: number;
    numTestsPerRun: number;
  };
}

export interface JwtConfig {
  secret: string;
  refreshSecret: string;
  accessTokenExpiry: string;
  refreshTokenExpiry: string;
  slidingSession: {
    enabled: boolean;
    windowSeconds: number;
    onActivity: boolean;
  };
}

export interface RedisConfig {
  url: string;
  host: string;
  port: number;
  password?: string;
  db: number;
  ttl: number;
  maxRetriesPerRequest: number;
  enableReadyCheck: boolean;
  keyPrefix: string;
  maxConnections: number;
  minConnections: number;
  retryStrategy: {
    retries: number;
    factor: number;
    minTimeout: number;
    maxTimeout: number;
  };
  cache: {
    defaultTtl: number;
    maxItems: number;
    checkPeriod: number;
  };
  queues: {
    enabled: boolean;
    startupTimeout: number;
    offlineQueueEnabled: boolean;
    maxRetryAttempts: number;
    circuitBreakerThreshold: number;
    circuitBreakerTimeout: number;
    lazyConnect: boolean;
    connectionTimeout: number;
    commandTimeout: number;
  };
}

export interface AppConfig {
  port: number;
  environment: string;
  apiPrefix: string;
  appUrl: string;
  frontendUrl: string;
  corsOrigins: string[];
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  healthRateLimitWindowMs: number;
  healthRateLimitMaxRequests: number;
}

export interface SecurityConfig {
  bcryptRounds: number;
  sessionSecret: string;
  cookieMaxAge: number;
  loginAttempts: {
    maxAttempts: number;
    lockoutDurationMinutes: number;
    resetWindowMinutes: number;
    progressiveDelayMs: number;
    trackByEmail: boolean;
    trackByIp: boolean;
  };
  contentTypeValidation: {
    enabled: boolean;
    strict: boolean;
    allowedTypes: string[];
    exemptPaths: string[];
    developmentMode: boolean;
  };
}

export interface EmailConfig {
  enabled: boolean;
  autoVerifyWhenDisabled: boolean;
  service?: string;
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user?: string;
    pass?: string;
  };
  from: string;
  rejectUnauthorized: boolean;
  rateLimit: {
    maxEmails: number;
    windowMs: number;
  };
  retry: {
    attempts: number;
    delay: number;
  };
  templates: {
    path: string;
    cache: boolean;
  };
  notifications: {
    taskReminderHours: number;
    dailySummaryTime: string;
    overdueCheckInterval: number;
  };
}

export interface FileUploadConfig {
  maxFileSize: number;
  allowedMimeTypes: string[];
  uploadPath: string;
  maxFilesPerTask: number;
  enableVirusScan: boolean;
  preserveOriginalName: boolean;
  generateThumbnails: boolean;
}

export interface SentryConfig {
  dsn: string;
  enabled: boolean;
  environment: string;
  tracesSampleRate: number;
  profilesSampleRate: number;
  debug: boolean;
  attachStacktrace: boolean;
  autoSessionTracking: boolean;
  integrations: {
    http: boolean;
    console: boolean;
    linkedErrors: boolean;
  };
}

export interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  scope: string[];
  enabled: boolean;
}

export interface OAuthConfig {
  google: OAuthProviderConfig;
  github: OAuthProviderConfig;
  stateSecret: string;
  successRedirect: string;
  failureRedirect: string;
}

export interface CacheWarmingConfig {
  enabled: boolean;
  strategies: {
    projects: boolean;
    recentTasks: boolean;
    activeUsers: boolean;
    popularTags: boolean;
  };
  intervals: {
    projects: string;
    recentTasks: string;
    activeUsers: string;
    popularTags: string;
  };
  limits: {
    projectsPerBatch: number;
    tasksPerProject: number;
    activeUsersPeriodDays: number;
    popularTagsLimit: number;
  };
}

export interface CacheConfig {
  warming: CacheWarmingConfig;
}

export interface Configuration {
  app: AppConfig;
  database: DatabaseConfig;
  jwt: JwtConfig;
  redis: RedisConfig;
  security: SecurityConfig;
  email: EmailConfig;
  fileUpload: FileUploadConfig;
  sentry: SentryConfig;
  oauth: OAuthConfig;
  cache: CacheConfig;
}

/**
 * Environment-specific configuration type
 */
export interface EnvironmentConfig {
  [key: string]: string | number | boolean | undefined;
}

/**
 * Validated environment variables interface
 * This represents the structure after Joi validation
 */
export interface ValidatedEnvVars {
  // Application settings
  PORT: number;
  NODE_ENV: 'development' | 'test' | 'production';
  API_PREFIX: string;
  APP_URL: string;
  FRONTEND_URL: string;
  CORS_ORIGINS: string;

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_MAX_REQUESTS: number;

  // Health endpoint rate limiting
  HEALTH_RATE_LIMIT_WINDOW_MS: number;
  HEALTH_RATE_LIMIT_MAX_REQUESTS: number;

  // Database
  DATABASE_URL: string;
  DATABASE_MAX_CONNECTIONS: number;
  DATABASE_CONNECTION_TIMEOUT: number;
  DATABASE_LOG_QUERIES: boolean;

  // Connection Pool Configuration
  DATABASE_POOL_MIN_CONNECTIONS: number;
  DATABASE_POOL_MAX_CONNECTIONS: number;
  DATABASE_POOL_ACQUIRE_TIMEOUT: number;
  DATABASE_POOL_IDLE_TIMEOUT: number;
  DATABASE_POOL_MAX_LIFETIME: number;
  DATABASE_POOL_VALIDATION_ENABLED: boolean;
  DATABASE_POOL_VALIDATION_TIMEOUT: number;
  DATABASE_POOL_LEAK_DETECTION_THRESHOLD: number;
  DATABASE_POOL_ALLOW_EXIT_ON_IDLE: boolean;
  DATABASE_POOL_EVICTION_INTERVAL: number;
  DATABASE_POOL_NUM_TESTS_PER_RUN: number;

  // JWT Configuration
  JWT_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_TOKEN_EXPIRY: string;
  JWT_REFRESH_TOKEN_EXPIRY: string;
  JWT_SLIDING_SESSION_ENABLED: boolean;
  JWT_SLIDING_WINDOW_SECONDS: number;
  JWT_SLIDING_ON_ACTIVITY: boolean;

  // Redis Configuration
  REDIS_URL: string;
  REDIS_HOST: string;
  REDIS_PORT: number;
  REDIS_PASSWORD?: string;
  REDIS_DB: number;
  CACHE_TTL: number;
  REDIS_MAX_RETRIES: number;
  REDIS_ENABLE_READY_CHECK: boolean;
  REDIS_KEY_PREFIX: string;
  REDIS_MAX_CONNECTIONS: number;
  REDIS_MIN_CONNECTIONS: number;
  REDIS_RETRY_ATTEMPTS: number;
  REDIS_RETRY_FACTOR: number;
  REDIS_RETRY_MIN_TIMEOUT: number;
  REDIS_RETRY_MAX_TIMEOUT: number;
  CACHE_DEFAULT_TTL: number;
  CACHE_MAX_ITEMS: number;
  CACHE_CHECK_PERIOD: number;

  // Queue resilience configuration
  QUEUES_ENABLED: boolean;
  QUEUES_STARTUP_TIMEOUT: number;
  QUEUES_OFFLINE_QUEUE_ENABLED: boolean;
  QUEUES_MAX_RETRY_ATTEMPTS: number;
  QUEUES_CIRCUIT_BREAKER_THRESHOLD: number;
  QUEUES_CIRCUIT_BREAKER_TIMEOUT: number;
  REDIS_LAZY_CONNECT: boolean;
  REDIS_CONNECTION_TIMEOUT: number;
  REDIS_COMMAND_TIMEOUT: number;

  // Security
  BCRYPT_ROUNDS: number;
  SESSION_SECRET: string;
  COOKIE_MAX_AGE: number;

  // Login Attempts
  LOGIN_MAX_ATTEMPTS: number;
  LOGIN_LOCKOUT_DURATION_MINUTES: number;
  LOGIN_RESET_WINDOW_MINUTES: number;
  LOGIN_PROGRESSIVE_DELAY_MS: number;
  LOGIN_TRACK_BY_EMAIL: boolean;
  LOGIN_TRACK_BY_IP: boolean;

  // Content-Type Validation
  CONTENT_TYPE_VALIDATION_ENABLED: boolean;
  CONTENT_TYPE_VALIDATION_STRICT: boolean;
  CONTENT_TYPE_VALIDATION_ALLOWED_TYPES: string;
  CONTENT_TYPE_VALIDATION_EXEMPT_PATHS: string;
  CONTENT_TYPE_VALIDATION_DEVELOPMENT_MODE: boolean;

  // Email Configuration
  EMAIL_ENABLED: boolean;
  AUTO_VERIFY_WHEN_EMAIL_DISABLED: boolean;
  EMAIL_SERVICE?: string;
  EMAIL_HOST: string;
  EMAIL_PORT: number;
  EMAIL_SECURE: boolean;
  EMAIL_USER?: string;
  EMAIL_PASS?: string;
  EMAIL_FROM: string;
  EMAIL_REJECT_UNAUTHORIZED: boolean;
  EMAIL_RATE_LIMIT_MAX: number;
  EMAIL_RATE_LIMIT_WINDOW: number;
  EMAIL_RETRY_ATTEMPTS: number;
  EMAIL_RETRY_DELAY: number;
  EMAIL_TEMPLATES_PATH: string;
  EMAIL_TEMPLATES_CACHE: boolean;
  TASK_REMINDER_HOURS: number;
  DAILY_SUMMARY_TIME: string;
  OVERDUE_CHECK_INTERVAL: number;

  // File Upload Configuration
  FILE_UPLOAD_MAX_SIZE: number;
  FILE_UPLOAD_ALLOWED_TYPES: string;
  FILE_UPLOAD_PATH: string;
  FILE_UPLOAD_MAX_FILES_PER_TASK: number;
  FILE_UPLOAD_ENABLE_VIRUS_SCAN: boolean;
  FILE_UPLOAD_PRESERVE_ORIGINAL_NAME: boolean;
  FILE_UPLOAD_GENERATE_THUMBNAILS: boolean;

  // Sentry Configuration
  SENTRY_DSN?: string;
  SENTRY_ENABLED: boolean;
  SENTRY_TRACES_SAMPLE_RATE: number;
  SENTRY_PROFILES_SAMPLE_RATE: number;
  SENTRY_DEBUG: boolean;

  // OAuth Configuration
  OAUTH_STATE_SECRET: string;
  OAUTH_SUCCESS_REDIRECT: string;
  OAUTH_FAILURE_REDIRECT: string;

  // Google OAuth
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_CALLBACK_URL: string;
  GOOGLE_OAUTH_ENABLED: boolean;

  // GitHub OAuth
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_CALLBACK_URL: string;
  GITHUB_OAUTH_ENABLED: boolean;
}
