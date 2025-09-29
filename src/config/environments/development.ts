import type { EnvironmentConfig } from '../configuration.interface';

/**
 * Development environment configuration
 * These values override the default values in app.config.ts for development
 */
export const developmentConfig: EnvironmentConfig = {
  NODE_ENV: 'development',
  PORT: 3000,

  // Enable detailed logging in development
  DATABASE_LOG_QUERIES: true,

  // Development-friendly CORS origins
  CORS_ORIGINS:
    'http://localhost:3000,http://localhost:3001,http://localhost:5173,http://127.0.0.1:3000',

  // More relaxed rate limiting for development
  RATE_LIMIT_WINDOW_MS: 60 * 1000, // 1 minute
  RATE_LIMIT_MAX_REQUESTS: 1000,

  // Development JWT secrets (should be overridden by .env)
  JWT_SECRET: 'development-jwt-secret-key-that-is-32-characters-long',
  JWT_REFRESH_SECRET:
    'development-refresh-secret-key-that-is-32-characters-long',
  SESSION_SECRET: 'development-session-secret-key-that-is-32-characters-long',

  // Development Redis settings
  REDIS_HOST: 'localhost',
  REDIS_PORT: 6379,
  REDIS_DB: 0,

  // Development email settings (use local SMTP or disable)
  EMAIL_HOST: 'localhost',
  EMAIL_PORT: 1025, // MailHog default port
  EMAIL_SECURE: false,
  EMAIL_FROM: 'dev@taskmanagement.local',

  // Security settings for development
  BCRYPT_ROUNDS: 10, // Faster for development
  COOKIE_MAX_AGE: 7 * 24 * 60 * 60 * 1000, // 7 days
};
