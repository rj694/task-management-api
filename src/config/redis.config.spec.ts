import { redisConfig, redisValidationSchema } from './redis.config';

describe('RedisConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('redisConfig', () => {
    it('should return default configuration when no environment variables are set', () => {
      delete process.env.REDIS_HOST;
      delete process.env.REDIS_PORT;
      delete process.env.REDIS_PASSWORD;
      delete process.env.REDIS_DB;
      delete process.env.CACHE_TTL;
      delete process.env.REDIS_MAX_RETRIES;
      delete process.env.REDIS_ENABLE_READY_CHECK;
      delete process.env.REDIS_KEY_PREFIX;

      const config = redisConfig();

      expect(config.host).toBe('localhost');
      expect(config.port).toBe(6379);
      expect(config.password).toBeUndefined();
      expect(config.db).toBe(0);
      expect(config.ttl).toBe(300);
      expect(config.maxRetriesPerRequest).toBe(3);
      expect(config.enableReadyCheck).toBe(true);
      expect(config.keyPrefix).toBe('taskapp:');
    });

    it('should use environment variables when provided', () => {
      process.env.REDIS_HOST = 'redis.example.com';
      process.env.REDIS_PORT = '6380';
      process.env.REDIS_PASSWORD = 'secretpassword';
      process.env.REDIS_DB = '1';
      process.env.CACHE_TTL = '600';
      process.env.REDIS_MAX_RETRIES = '5';
      process.env.REDIS_ENABLE_READY_CHECK = 'false';
      process.env.REDIS_KEY_PREFIX = 'myapp:';

      const config = redisConfig();

      expect(config.host).toBe('redis.example.com');
      expect(config.port).toBe(6380);
      expect(config.password).toBe('secretpassword');
      expect(config.db).toBe(1);
      expect(config.ttl).toBe(600);
      expect(config.maxRetriesPerRequest).toBe(5);
      expect(config.enableReadyCheck).toBe(false);
      expect(config.keyPrefix).toBe('myapp:');
    });

    it('should parse connection pool settings with defaults', () => {
      const config = redisConfig();

      expect(config.maxConnections).toBe(50);
      expect(config.minConnections).toBe(5);
    });

    it('should parse connection pool settings from environment', () => {
      process.env.REDIS_MAX_CONNECTIONS = '100';
      process.env.REDIS_MIN_CONNECTIONS = '10';

      const config = redisConfig();

      expect(config.maxConnections).toBe(100);
      expect(config.minConnections).toBe(10);
    });

    it('should parse retry strategy with defaults', () => {
      const config = redisConfig();

      expect(config.retryStrategy.retries).toBe(3);
      expect(config.retryStrategy.factor).toBe(2);
      expect(config.retryStrategy.minTimeout).toBe(1000);
      expect(config.retryStrategy.maxTimeout).toBe(3000);
    });

    it('should parse retry strategy from environment', () => {
      process.env.REDIS_RETRY_ATTEMPTS = '5';
      process.env.REDIS_RETRY_FACTOR = '1.5';
      process.env.REDIS_RETRY_MIN_TIMEOUT = '500';
      process.env.REDIS_RETRY_MAX_TIMEOUT = '5000';

      const config = redisConfig();

      expect(config.retryStrategy.retries).toBe(5);
      expect(config.retryStrategy.factor).toBe(1.5);
      expect(config.retryStrategy.minTimeout).toBe(500);
      expect(config.retryStrategy.maxTimeout).toBe(5000);
    });

    it('should parse cache settings with defaults', () => {
      const config = redisConfig();

      expect(config.cache.defaultTtl).toBe(300);
      expect(config.cache.maxItems).toBe(1000);
      expect(config.cache.checkPeriod).toBe(600);
    });

    it('should parse cache settings from environment', () => {
      process.env.CACHE_DEFAULT_TTL = '120';
      process.env.CACHE_MAX_ITEMS = '2000';
      process.env.CACHE_CHECK_PERIOD = '300';

      const config = redisConfig();

      expect(config.cache.defaultTtl).toBe(120);
      expect(config.cache.maxItems).toBe(2000);
      expect(config.cache.checkPeriod).toBe(300);
    });

    it('should handle enable ready check as string false', () => {
      process.env.REDIS_ENABLE_READY_CHECK = 'false';

      const config = redisConfig();

      expect(config.enableReadyCheck).toBe(false);
    });

    it('should handle enable ready check as truthy value', () => {
      process.env.REDIS_ENABLE_READY_CHECK = 'true';

      const config = redisConfig();

      expect(config.enableReadyCheck).toBe(true);
    });
  });

  describe('redisValidationSchema', () => {
    it('should validate default Redis configuration', () => {
      const config = {};
      const { error } = redisValidationSchema.validate(config);
      expect(error).toBeUndefined();
    });

    it('should validate Redis configuration with all fields', () => {
      const config = {
        REDIS_HOST: 'localhost',
        REDIS_PORT: 6379,
        REDIS_PASSWORD: 'password',
        REDIS_DB: 1,
        CACHE_TTL: 300,
        REDIS_MAX_RETRIES: 3,
        REDIS_ENABLE_READY_CHECK: true,
        REDIS_KEY_PREFIX: 'app:',
        REDIS_MAX_CONNECTIONS: 50,
        REDIS_MIN_CONNECTIONS: 5,
      };

      const { error } = redisValidationSchema.validate(config);
      expect(error).toBeUndefined();
    });

    it('should validate port range', () => {
      const invalidPort = { REDIS_PORT: 70000 };
      const { error } = redisValidationSchema.validate(invalidPort);
      expect(error).toBeDefined();
      expect(error?.details[0]?.type).toBe('number.port');

      const validPort = { REDIS_PORT: 6379 };
      const { error: validError } = redisValidationSchema.validate(validPort);
      expect(validError).toBeUndefined();
    });

    it('should validate Redis database number range', () => {
      const invalidDbMin = { REDIS_DB: -1 };
      const { error: errorMin } = redisValidationSchema.validate(invalidDbMin);
      expect(errorMin).toBeDefined();

      const invalidDbMax = { REDIS_DB: 16 };
      const { error: errorMax } = redisValidationSchema.validate(invalidDbMax);
      expect(errorMax).toBeDefined();

      const validDb = { REDIS_DB: 8 };
      const { error: validError } = redisValidationSchema.validate(validDb);
      expect(validError).toBeUndefined();
    });

    it('should validate cache TTL minimum', () => {
      const invalidTtl = { CACHE_TTL: 0 };
      const { error } = redisValidationSchema.validate(invalidTtl);
      expect(error).toBeDefined();

      const validTtl = { CACHE_TTL: 1 };
      const { error: validError } = redisValidationSchema.validate(validTtl);
      expect(validError).toBeUndefined();
    });

    it('should validate retry configuration', () => {
      const invalidRetryMin = { REDIS_RETRY_MIN_TIMEOUT: 50 };
      const { error: errorMin } =
        redisValidationSchema.validate(invalidRetryMin);
      expect(errorMin).toBeDefined();

      const invalidRetryMax = { REDIS_RETRY_MAX_TIMEOUT: 500 };
      const { error: errorMax } =
        redisValidationSchema.validate(invalidRetryMax);
      expect(errorMax).toBeDefined();

      const validRetry = {
        REDIS_RETRY_MIN_TIMEOUT: 500,
        REDIS_RETRY_MAX_TIMEOUT: 2000,
      };
      const { error: validError } = redisValidationSchema.validate(validRetry);
      expect(validError).toBeUndefined();
    });

    it('should validate connection pool settings', () => {
      const invalidMaxConnections = { REDIS_MAX_CONNECTIONS: 0 };
      const { error: errorMax } = redisValidationSchema.validate(
        invalidMaxConnections,
      );
      expect(errorMax).toBeDefined();

      const invalidMinConnections = { REDIS_MIN_CONNECTIONS: -1 };
      const { error: errorMin } = redisValidationSchema.validate(
        invalidMinConnections,
      );
      expect(errorMin).toBeDefined();

      const validConnections = {
        REDIS_MAX_CONNECTIONS: 100,
        REDIS_MIN_CONNECTIONS: 10,
      };
      const { error: validError } =
        redisValidationSchema.validate(validConnections);
      expect(validError).toBeUndefined();
    });

    it('should validate cache settings', () => {
      const invalidCacheItems = { CACHE_MAX_ITEMS: 0 };
      const { error: errorItems } =
        redisValidationSchema.validate(invalidCacheItems);
      expect(errorItems).toBeDefined();

      const invalidCachePeriod = { CACHE_CHECK_PERIOD: 30 };
      const { error: errorPeriod } =
        redisValidationSchema.validate(invalidCachePeriod);
      expect(errorPeriod).toBeDefined();

      const validCache = {
        CACHE_MAX_ITEMS: 500,
        CACHE_CHECK_PERIOD: 120,
      };
      const { error: validError } = redisValidationSchema.validate(validCache);
      expect(validError).toBeUndefined();
    });

    it('should allow empty password string', () => {
      const config = { REDIS_PASSWORD: '' };
      const { error } = redisValidationSchema.validate(config);
      expect(error).toBeUndefined();
    });
  });
});
