import { emailConfig, emailValidationSchema } from './email.config';

describe('EmailConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('emailConfig', () => {
    it('should return default configuration when no environment variables are set', () => {
      delete process.env.EMAIL_ENABLED;
      delete process.env.EMAIL_SERVICE;
      delete process.env.EMAIL_HOST;
      delete process.env.EMAIL_PORT;
      delete process.env.EMAIL_SECURE;
      delete process.env.EMAIL_USER;
      delete process.env.EMAIL_PASS;
      delete process.env.EMAIL_FROM;
      delete process.env.EMAIL_REJECT_UNAUTHORIZED;

      const config = emailConfig();

      expect(config.enabled).toBe(false);
      expect(config.service).toBeUndefined();
      expect(config.host).toBe('localhost');
      expect(config.port).toBe(587);
      expect(config.secure).toBe(false);
      expect(config.auth.user).toBeUndefined();
      expect(config.auth.pass).toBeUndefined();
      expect(config.from).toBe('Task Management <noreply@taskmanagement.com>');
      expect(config.rejectUnauthorized).toBe(true);
    });

    it('should use environment variables when provided', () => {
      process.env.EMAIL_ENABLED = 'true';
      process.env.EMAIL_SERVICE = 'gmail';
      process.env.EMAIL_HOST = 'smtp.gmail.com';
      process.env.EMAIL_PORT = '465';
      process.env.EMAIL_SECURE = 'true';
      process.env.EMAIL_USER = 'test@example.com';
      process.env.EMAIL_PASS = 'password123';
      process.env.EMAIL_FROM = 'Custom <custom@example.com>';
      process.env.EMAIL_REJECT_UNAUTHORIZED = 'false';

      const config = emailConfig();

      expect(config.enabled).toBe(true);
      expect(config.service).toBe('gmail');
      expect(config.host).toBe('smtp.gmail.com');
      expect(config.port).toBe(465);
      expect(config.secure).toBe(true);
      expect(config.auth.user).toBe('test@example.com');
      expect(config.auth.pass).toBe('password123');
      expect(config.from).toBe('Custom <custom@example.com>');
      expect(config.rejectUnauthorized).toBe(false);
    });

    it('should parse rate limit configuration with defaults', () => {
      const config = emailConfig();

      expect(config.rateLimit.maxEmails).toBe(100);
      expect(config.rateLimit.windowMs).toBe(3600000);
    });

    it('should parse rate limit configuration from environment', () => {
      process.env.EMAIL_RATE_LIMIT_MAX = '50';
      process.env.EMAIL_RATE_LIMIT_WINDOW = '1800000';

      const config = emailConfig();

      expect(config.rateLimit.maxEmails).toBe(50);
      expect(config.rateLimit.windowMs).toBe(1800000);
    });

    it('should parse retry configuration with defaults', () => {
      const config = emailConfig();

      expect(config.retry.attempts).toBe(3);
      expect(config.retry.delay).toBe(5000);
    });

    it('should parse retry configuration from environment', () => {
      process.env.EMAIL_RETRY_ATTEMPTS = '5';
      process.env.EMAIL_RETRY_DELAY = '10000';

      const config = emailConfig();

      expect(config.retry.attempts).toBe(5);
      expect(config.retry.delay).toBe(10000);
    });

    it('should parse templates configuration with defaults', () => {
      const config = emailConfig();

      expect(config.templates.path).toBe('src/modules/email/templates');
      expect(config.templates.cache).toBe(false);
    });

    it('should parse templates configuration from environment', () => {
      process.env.EMAIL_TEMPLATES_PATH = '/custom/templates';
      process.env.EMAIL_TEMPLATES_CACHE = 'true';

      const config = emailConfig();

      expect(config.templates.path).toBe('/custom/templates');
      expect(config.templates.cache).toBe(true);
    });

    it('should parse notifications configuration with defaults', () => {
      const config = emailConfig();

      expect(config.notifications.taskReminderHours).toBe(24);
      expect(config.notifications.dailySummaryTime).toBe('09:00');
      expect(config.notifications.overdueCheckInterval).toBe(86400000);
    });

    it('should parse notifications configuration from environment', () => {
      process.env.TASK_REMINDER_HOURS = '12';
      process.env.DAILY_SUMMARY_TIME = '08:30';
      process.env.OVERDUE_CHECK_INTERVAL = '43200000';

      const config = emailConfig();

      expect(config.notifications.taskReminderHours).toBe(12);
      expect(config.notifications.dailySummaryTime).toBe('08:30');
      expect(config.notifications.overdueCheckInterval).toBe(43200000);
    });
  });

  describe('emailValidationSchema', () => {
    it('should validate email configuration when enabled', () => {
      const validConfig = {
        EMAIL_ENABLED: true,
        EMAIL_HOST: 'smtp.example.com',
        EMAIL_USER: 'user@example.com',
        EMAIL_PASS: 'password',
        EMAIL_FROM: 'test@example.com',
      };

      const { error } = emailValidationSchema.validate(validConfig);
      expect(error).toBeUndefined();
    });

    it('should require host, user, and pass when email is enabled', () => {
      const invalidConfig = {
        EMAIL_ENABLED: true,
      };

      const { error } = emailValidationSchema.validate(invalidConfig, {
        abortEarly: false,
      });
      expect(error).toBeDefined();
      expect(error?.details.length).toBeGreaterThanOrEqual(3);
      const errorPaths = error?.details.map(d => d.path[0]);
      expect(errorPaths).toContain('EMAIL_HOST');
      expect(errorPaths).toContain('EMAIL_USER');
      expect(errorPaths).toContain('EMAIL_PASS');
    });

    it('should allow optional fields when email is disabled', () => {
      const validConfig = {
        EMAIL_ENABLED: false,
      };

      const { error } = emailValidationSchema.validate(validConfig);
      expect(error).toBeUndefined();
    });

    it('should validate daily summary time format', () => {
      const validConfigs = [
        { DAILY_SUMMARY_TIME: '09:00' },
        { DAILY_SUMMARY_TIME: '23:59' },
        { DAILY_SUMMARY_TIME: '00:00' },
      ];

      validConfigs.forEach(config => {
        const { error } = emailValidationSchema.validate(config);
        expect(error).toBeUndefined();
      });
    });

    it('should reject invalid daily summary time format', () => {
      const invalidConfigs = [
        { DAILY_SUMMARY_TIME: '25:00' },
        { DAILY_SUMMARY_TIME: '09:60' },
        { DAILY_SUMMARY_TIME: '9:00' },
        { DAILY_SUMMARY_TIME: 'invalid' },
      ];

      invalidConfigs.forEach(config => {
        const { error } = emailValidationSchema.validate(config);
        expect(error).toBeDefined();
      });
    });

    it('should validate port range', () => {
      const { error } = emailValidationSchema.validate({
        EMAIL_PORT: 65536,
      });

      expect(error).toBeDefined();
      expect(error?.details[0]?.type).toBe('number.port');
    });

    it('should validate retry attempts range', () => {
      const { error: errorMin } = emailValidationSchema.validate({
        EMAIL_RETRY_ATTEMPTS: -1,
      });
      expect(errorMin).toBeDefined();

      const { error: errorMax } = emailValidationSchema.validate({
        EMAIL_RETRY_ATTEMPTS: 11,
      });
      expect(errorMax).toBeDefined();

      const { error: errorValid } = emailValidationSchema.validate({
        EMAIL_RETRY_ATTEMPTS: 5,
      });
      expect(errorValid).toBeUndefined();
    });

    it('should validate task reminder hours range', () => {
      const { error: errorMin } = emailValidationSchema.validate({
        TASK_REMINDER_HOURS: 0,
      });
      expect(errorMin).toBeDefined();

      const { error: errorMax } = emailValidationSchema.validate({
        TASK_REMINDER_HOURS: 169,
      });
      expect(errorMax).toBeDefined();

      const { error: errorValid } = emailValidationSchema.validate({
        TASK_REMINDER_HOURS: 48,
      });
      expect(errorValid).toBeUndefined();
    });
  });
});
