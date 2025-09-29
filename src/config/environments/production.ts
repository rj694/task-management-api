import type { EnvironmentConfig } from '../configuration.interface';

/**
 * Production environment configuration
 * These values are optimised for production deployment
 */
export const productionConfig: EnvironmentConfig = {
  NODE_ENV: 'production',
  PORT: 3000,

  // Disable query logging in production for performance
  DATABASE_LOG_QUERIES: false,

  // Production CORS origins (should be set via environment variables)
  // This is just a fallback - actual values should come from env vars
  CORS_ORIGINS: process.env.CORS_ORIGINS || '',

  // Production rate limiting
  RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: 100,

  // Production JWT settings (expiry times)
  JWT_ACCESS_TOKEN_EXPIRY: '15m',
  JWT_REFRESH_TOKEN_EXPIRY: '7d',

  // Production Redis settings
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT || '6379', 10),
  REDIS_DB: 0,

  // Production email settings
  EMAIL_SECURE: true, // Always use TLS in production
  EMAIL_PORT: 587,

  // Strong security settings for production
  BCRYPT_ROUNDS: 12,
  COOKIE_MAX_AGE: 24 * 60 * 60 * 1000, // 24 hours

  // Additional production-specific settings
  DATABASE_MAX_CONNECTIONS: 20, // Higher connection pool
  DATABASE_CONNECTION_TIMEOUT: 30000,
};
