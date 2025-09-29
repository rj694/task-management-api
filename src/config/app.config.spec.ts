import { appConfigFactory, appConfigSchema } from './app.config';
import { ConfigUtils } from './index';
import type { ValidatedEnvVars } from './configuration.interface';

describe('AppConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('appConfigSchema', () => {
    it('should validate with minimum required environment variables', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.DATABASE_URL).toBe(testEnv.DATABASE_URL);
      expect(value.JWT_SECRET).toBe(testEnv.JWT_SECRET);
      expect(value.PORT).toBe(3000); // Default value
      expect(value.NODE_ENV).toBe('development'); // Default value
    });

    it('should fail validation when required fields are missing', () => {
      const testEnv = {
        // Missing DATABASE_URL, JWT secrets, and SESSION_SECRET
        PORT: '3000',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeDefined();
      expect(validationResult.error?.details.length).toBeGreaterThan(0); // Multiple required fields missing
    });

    it('should fail validation when JWT secrets are too short', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'short', // Too short
        JWT_REFRESH_SECRET: 'also-short', // Too short
        SESSION_SECRET: 'still-short', // Too short
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeDefined();
      expect(validationResult.error?.details.length).toBeGreaterThan(0); // Secrets are too short
    });

    it('should validate custom port numbers', () => {
      const testEnv = {
        PORT: '8080',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.PORT).toBe(8080);
    });

    it('should parse CORS_ORIGINS correctly', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        CORS_ORIGINS: 'http://localhost:3000,https://app.example.com',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.CORS_ORIGINS).toBe(
        'http://localhost:3000,https://app.example.com',
      );
    });

    it('should validate AUTO_VERIFY_WHEN_EMAIL_DISABLED with default value', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.AUTO_VERIFY_WHEN_EMAIL_DISABLED).toBe(true); // Default value
    });

    it('should validate AUTO_VERIFY_WHEN_EMAIL_DISABLED when explicitly set', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        AUTO_VERIFY_WHEN_EMAIL_DISABLED: 'false',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.AUTO_VERIFY_WHEN_EMAIL_DISABLED).toBe(false);
    });

    it('should validate JWT configuration consistency', () => {
      const testEnv = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        JWT_ACCESS_TOKEN_EXPIRY: '15m',
        JWT_REFRESH_TOKEN_EXPIRY: '7d',
      };

      const validationResult = appConfigSchema.validate(testEnv);

      expect(validationResult.error).toBeUndefined();
      if (validationResult.error) {
        throw new Error('Validation should not have errors');
      }

      const value = validationResult.value as ValidatedEnvVars;
      expect(value.JWT_SECRET).toBe(testEnv.JWT_SECRET);
      expect(value.JWT_REFRESH_SECRET).toBe(testEnv.JWT_REFRESH_SECRET);
      expect(value.JWT_ACCESS_TOKEN_EXPIRY).toBe('15m');
      expect(value.JWT_REFRESH_TOKEN_EXPIRY).toBe('7d');
    });
  });

  describe('appConfigFactory', () => {
    it('should create configuration object with valid environment', () => {
      process.env = {
        ...process.env,
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        PORT: '4000',
        CORS_ORIGINS: 'http://localhost:3000,https://app.example.com',
      };

      const config = appConfigFactory();

      expect(config).toBeDefined();
      expect(config.app.port).toBe(4000);
      expect(config.database.url).toBe(
        'postgresql://user:pass@localhost:5432/testdb',
      );
      expect(config.jwt.secret).toBe(
        'test-jwt-secret-key-that-is-at-least-32-characters-long',
      );
      expect(config.app.corsOrigins).toEqual([
        'http://localhost:3000',
        'https://app.example.com',
      ]);
    });

    it('should throw error with invalid environment', () => {
      process.env = {
        // Missing required variables
        PORT: '3000',
      };

      expect(() => appConfigFactory()).toThrow(
        'Configuration validation error',
      );
    });

    it('should set database.logQueries to true in development', () => {
      process.env = {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        DATABASE_LOG_QUERIES: 'false', // Explicitly set to false
      };

      const config = appConfigFactory();

      // Should be true because NODE_ENV is development
      expect(config.database.logQueries).toBe(true);
    });

    it('should create JWT configuration correctly', () => {
      process.env = {
        ...process.env,
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        JWT_ACCESS_TOKEN_EXPIRY: '30m',
        JWT_REFRESH_TOKEN_EXPIRY: '14d',
      };

      const config = appConfigFactory();

      expect(config.jwt).toBeDefined();
      expect(config.jwt.secret).toBe(
        'test-jwt-secret-key-that-is-at-least-32-characters-long',
      );
      expect(config.jwt.refreshSecret).toBe(
        'test-refresh-secret-key-that-is-at-least-32-characters-long',
      );
      expect(config.jwt.accessTokenExpiry).toBe('30m');
      expect(config.jwt.refreshTokenExpiry).toBe('14d');
    });

    it('should create email configuration with AUTO_VERIFY_WHEN_EMAIL_DISABLED', () => {
      process.env = {
        ...process.env,
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
        EMAIL_ENABLED: 'false',
        AUTO_VERIFY_WHEN_EMAIL_DISABLED: 'true',
      };

      const config = appConfigFactory();

      expect(config.email).toBeDefined();
      expect(config.email.enabled).toBe(false);
      expect(config.email.autoVerifyWhenDisabled).toBe(true);
    });
  });

  describe('ConfigUtils', () => {
    it('should validate configuration successfully', () => {
      process.env = {
        ...process.env,
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
        JWT_SECRET: 'test-jwt-secret-key-that-is-at-least-32-characters-long',
        JWT_REFRESH_SECRET:
          'test-refresh-secret-key-that-is-at-least-32-characters-long',
        SESSION_SECRET:
          'test-session-secret-key-that-is-at-least-32-characters-long',
      };

      const result = ConfigUtils.validateConfig();

      expect(result.isValid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should return validation errors', () => {
      process.env = {
        // Missing required variables
        PORT: '3000',
      };

      const result = ConfigUtils.validateConfig();

      expect(result.isValid).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toHaveLength(1);
    });
  });
});
