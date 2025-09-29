import type { EnvironmentConfig } from '../configuration.interface';

/**
 * Test environment configuration
 * These values are optimised for automated testing
 */
export const testConfig: EnvironmentConfig = {
  NODE_ENV: 'test',
  PORT: 3001, // Different port to avoid conflicts

  // Disable query logging in tests for cleaner output
  DATABASE_LOG_QUERIES: false,

  // Test-specific CORS origins
  CORS_ORIGINS: 'http://localhost:3001',

  // Disable rate limiting in tests
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX_REQUESTS: 10000,

  // Test JWT secrets (deterministic for testing)
  JWT_SECRET: 'test-jwt-secret-key-that-is-32-characters-long-for-testing',
  JWT_REFRESH_SECRET:
    'test-refresh-secret-key-that-is-32-characters-long-for-testing',
  JWT_ACCESS_TOKEN_EXPIRY: '1h', // Longer expiry for tests
  JWT_REFRESH_TOKEN_EXPIRY: '1d',
  SESSION_SECRET:
    'test-session-secret-key-that-is-32-characters-long-for-testing',

  // Test Redis settings (use different DB to avoid conflicts)
  REDIS_HOST: 'localhost',
  REDIS_PORT: 6379,
  REDIS_DB: 1, // Different DB from development

  // Disable email in tests
  EMAIL_HOST: 'localhost',
  EMAIL_PORT: 1025,
  EMAIL_SECURE: false,
  EMAIL_FROM: 'test@taskmanagement.test',

  // Fast security settings for tests
  BCRYPT_ROUNDS: 4, // Minimum for faster tests
  COOKIE_MAX_AGE: 60 * 60 * 1000, // 1 hour
};
