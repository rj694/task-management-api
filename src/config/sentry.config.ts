import { registerAs } from '@nestjs/config';

/**
 * Sentry configuration for error tracking and monitoring
 */
export const sentryConfig = registerAs('sentry', () => ({
  dsn: process.env.SENTRY_DSN || '',
  enabled:
    process.env.SENTRY_ENABLED === 'true' ||
    process.env.NODE_ENV === 'production',
  environment: process.env.NODE_ENV || 'development',
  tracesSampleRate: parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.1'),
  profilesSampleRate: parseFloat(
    process.env.SENTRY_PROFILES_SAMPLE_RATE || '0.1',
  ),
  debug: process.env.SENTRY_DEBUG === 'true',
  attachStacktrace: true,
  autoSessionTracking: true,
  integrations: {
    http: true,
    console: process.env.NODE_ENV !== 'production',
    linkedErrors: true,
  },
}));
