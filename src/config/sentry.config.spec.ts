import { sentryConfig } from './sentry.config';

describe('SentryConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('sentryConfig', () => {
    it('should return default configuration when no environment variables are set', () => {
      delete process.env.SENTRY_DSN;
      delete process.env.SENTRY_ENABLED;
      delete process.env.NODE_ENV;
      delete process.env.SENTRY_TRACES_SAMPLE_RATE;
      delete process.env.SENTRY_PROFILES_SAMPLE_RATE;
      delete process.env.SENTRY_DEBUG;

      const config = sentryConfig();

      expect(config.dsn).toBe('');
      expect(config.enabled).toBe(false);
      expect(config.environment).toBe('development');
      expect(config.tracesSampleRate).toBe(0.1);
      expect(config.profilesSampleRate).toBe(0.1);
      expect(config.debug).toBe(false);
      expect(config.attachStacktrace).toBe(true);
      expect(config.autoSessionTracking).toBe(true);
    });

    it('should enable Sentry when SENTRY_ENABLED is true', () => {
      process.env.SENTRY_ENABLED = 'true';

      const config = sentryConfig();

      expect(config.enabled).toBe(true);
    });

    it('should enable Sentry when NODE_ENV is production', () => {
      process.env.NODE_ENV = 'production';

      const config = sentryConfig();

      expect(config.enabled).toBe(true);
      expect(config.environment).toBe('production');
    });

    it('should enable Sentry when both SENTRY_ENABLED is true and NODE_ENV is production', () => {
      process.env.SENTRY_ENABLED = 'true';
      process.env.NODE_ENV = 'production';

      const config = sentryConfig();

      expect(config.enabled).toBe(true);
      expect(config.environment).toBe('production');
    });

    it('should not enable Sentry when SENTRY_ENABLED is false and NODE_ENV is not production', () => {
      process.env.SENTRY_ENABLED = 'false';
      process.env.NODE_ENV = 'development';

      const config = sentryConfig();

      expect(config.enabled).toBe(false);
    });

    it('should use custom DSN when provided', () => {
      process.env.SENTRY_DSN = 'https://example@sentry.io/123456';

      const config = sentryConfig();

      expect(config.dsn).toBe('https://example@sentry.io/123456');
    });

    it('should use custom trace sample rate when provided', () => {
      process.env.SENTRY_TRACES_SAMPLE_RATE = '0.5';

      const config = sentryConfig();

      expect(config.tracesSampleRate).toBe(0.5);
    });

    it('should use custom profiles sample rate when provided', () => {
      process.env.SENTRY_PROFILES_SAMPLE_RATE = '0.3';

      const config = sentryConfig();

      expect(config.profilesSampleRate).toBe(0.3);
    });

    it('should enable debug when SENTRY_DEBUG is true', () => {
      process.env.SENTRY_DEBUG = 'true';

      const config = sentryConfig();

      expect(config.debug).toBe(true);
    });

    it('should disable debug when SENTRY_DEBUG is false or not set', () => {
      process.env.SENTRY_DEBUG = 'false';

      const config = sentryConfig();

      expect(config.debug).toBe(false);
    });

    it('should parse sample rates as floats correctly', () => {
      process.env.SENTRY_TRACES_SAMPLE_RATE = '0.75';
      process.env.SENTRY_PROFILES_SAMPLE_RATE = '0.25';

      const config = sentryConfig();

      expect(config.tracesSampleRate).toBe(0.75);
      expect(config.profilesSampleRate).toBe(0.25);
    });

    it('should handle invalid sample rate strings gracefully', () => {
      process.env.SENTRY_TRACES_SAMPLE_RATE = 'invalid';
      process.env.SENTRY_PROFILES_SAMPLE_RATE = 'also-invalid';

      const config = sentryConfig();

      expect(config.tracesSampleRate).toBeNaN();
      expect(config.profilesSampleRate).toBeNaN();
    });

    describe('integrations', () => {
      it('should configure integrations with defaults', () => {
        delete process.env.NODE_ENV;

        const config = sentryConfig();

        expect(config.integrations.http).toBe(true);
        expect(config.integrations.console).toBe(true); // default development
        expect(config.integrations.linkedErrors).toBe(true);
      });

      it('should disable console integration in production', () => {
        process.env.NODE_ENV = 'production';

        const config = sentryConfig();

        expect(config.integrations.http).toBe(true);
        expect(config.integrations.console).toBe(false);
        expect(config.integrations.linkedErrors).toBe(true);
      });

      it('should enable console integration in development', () => {
        process.env.NODE_ENV = 'development';

        const config = sentryConfig();

        expect(config.integrations.console).toBe(true);
      });

      it('should enable console integration in test environment', () => {
        process.env.NODE_ENV = 'test';

        const config = sentryConfig();

        expect(config.integrations.console).toBe(true);
      });
    });

    it('should use custom environment when provided', () => {
      process.env.NODE_ENV = 'staging';

      const config = sentryConfig();

      expect(config.environment).toBe('staging');
    });

    it('should have correct static configuration values', () => {
      const config = sentryConfig();

      expect(config.attachStacktrace).toBe(true);
      expect(config.autoSessionTracking).toBe(true);
    });
  });
});
