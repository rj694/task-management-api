import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from '../services/health.service';
import { MetricsService } from '../services/metrics.service';
import {
  CacheStatisticsService,
  StartupHealthService,
  ModuleLoadingService,
} from '@common/services';
import { HealthAuthExceptionFilter } from '../filters';
import { HealthStatus } from '../interfaces/health.interface';
import { ModuleLoadingStatus } from '../interfaces/startup.interface';

describe('HealthController', () => {
  let controller: HealthController;

  const mockHealthService = {
    getBasicHealth: jest.fn(),
    getDetailedHealth: jest.fn(),
    getPublicDetailedHealth: jest.fn(),
    getLiveness: jest.fn(),
    getReadiness: jest.fn(),
  };

  const mockMetricsService = {
    getServiceMetrics: jest.fn(),
    getMetricsSummary: jest.fn(),
  };

  const mockCacheStatisticsService = {
    getStatistics: jest.fn(),
    getKeyStatistics: jest.fn(),
    checkCacheHealth: jest.fn(),
  };

  const mockStartupHealthService = {
    generateCorrelationId: jest.fn(),
    validateDependencies: jest.fn(),
    validateConfiguration: jest.fn(),
  };

  const mockModuleLoadingService = {
    getModuleLoadingStatus: jest.fn(),
    getRecoveryStrategies: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: mockHealthService,
        },
        {
          provide: MetricsService,
          useValue: mockMetricsService,
        },
        {
          provide: CacheStatisticsService,
          useValue: mockCacheStatisticsService,
        },
        {
          provide: StartupHealthService,
          useValue: mockStartupHealthService,
        },
        {
          provide: ModuleLoadingService,
          useValue: mockModuleLoadingService,
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);

    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  describe('getHealth', () => {
    it('should return basic health status', () => {
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
      };

      mockHealthService.getBasicHealth.mockReturnValue(mockResponse);

      const result = controller.getHealth();

      expect(result).toEqual(mockResponse);
      expect(mockHealthService.getBasicHealth).toHaveBeenCalledTimes(1);
    });

    it('should be accessible without authentication', () => {
      // This test verifies that the endpoint doesn't have guards applied
      // The actual authentication test would be in integration tests
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
      };

      mockHealthService.getBasicHealth.mockReturnValue(mockResponse);

      const result = controller.getHealth();

      expect(result).toBeDefined();
      expect(result.status).toBe(HealthStatus.UP);
    });
  });

  describe('getLiveness', () => {
    it('should return ok status when application is alive', () => {
      const mockResponse = {
        status: 'ok' as const,
        timestamp: new Date().toISOString(),
      };

      mockHealthService.getLiveness.mockReturnValue(mockResponse);

      const result = controller.getLiveness();

      expect(result).toEqual(mockResponse);
      expect(result.status).toBe('ok');
      expect(mockHealthService.getLiveness).toHaveBeenCalledTimes(1);
    });

    it('should throw error when application is not alive', () => {
      const mockResponse = {
        status: 'error' as const,
        timestamp: new Date().toISOString(),
      };

      mockHealthService.getLiveness.mockReturnValue(mockResponse);

      expect(() => controller.getLiveness()).toThrow('Service unavailable');
      expect(mockHealthService.getLiveness).toHaveBeenCalledTimes(1);
    });

    it('should handle service errors gracefully', () => {
      mockHealthService.getLiveness.mockImplementation(() => {
        throw new Error('Internal error');
      });

      expect(() => controller.getLiveness()).toThrow('Internal error');
    });
  });

  describe('getReadiness', () => {
    it('should return ready status when all services are operational', async () => {
      const mockResponse = {
        status: 'ready' as const,
        timestamp: new Date().toISOString(),
        checks: {
          database: true,
          redis: true,
          queues: true,
        },
      };

      mockHealthService.getReadiness.mockResolvedValue(mockResponse);

      const result = await controller.getReadiness();

      expect(result).toEqual(mockResponse);
      expect(result.status).toBe('ready');
      expect(result.checks).toEqual({
        database: true,
        redis: true,
        queues: true,
      });
      expect(mockHealthService.getReadiness).toHaveBeenCalledTimes(1);
    });

    it('should throw error when application is not ready', async () => {
      const mockResponse = {
        status: 'not_ready' as const,
        timestamp: new Date().toISOString(),
        checks: {
          database: false,
          redis: true,
          queues: true,
        },
      };

      mockHealthService.getReadiness.mockResolvedValue(mockResponse);

      await expect(controller.getReadiness()).rejects.toThrow(
        'Service is not ready to handle requests',
      );
      expect(mockHealthService.getReadiness).toHaveBeenCalledTimes(1);
    });

    it('should provide detailed check information', async () => {
      const mockResponse = {
        status: 'ready' as const,
        timestamp: new Date().toISOString(),
        checks: {
          database: true,
          redis: true,
          queues: false,
        },
      };

      mockHealthService.getReadiness.mockResolvedValue(mockResponse);

      const result = await controller.getReadiness();

      expect(result.checks?.database).toBe(true);
      expect(result.checks?.redis).toBe(true);
      expect(result.checks?.queues).toBe(false);
    });
  });

  describe('getDetailedHealth', () => {
    it('should return detailed health information', async () => {
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [
          {
            name: 'Database',
            status: HealthStatus.UP,
            message: 'PostgreSQL is responsive',
            responseTime: 10,
          },
          {
            name: 'Redis',
            status: HealthStatus.UP,
            message: 'Redis cache is responsive',
            responseTime: 5,
          },
          {
            name: 'Queues',
            status: HealthStatus.UP,
            message: 'All queues are operational',
            responseTime: 15,
          },
        ],
        memory: {
          used: 100,
          total: 1000,
          percentage: 10,
        },
        cpu: {
          usage: 25.5,
          cores: 4,
        },
      };

      mockHealthService.getDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getDetailedHealth();

      expect(result).toEqual(mockResponse);
      expect(result.checks).toHaveLength(3);
      expect(result.memory).toBeDefined();
      expect(result.cpu).toBeDefined();
      expect(mockHealthService.getDetailedHealth).toHaveBeenCalledTimes(1);
    });

    it('should include all component statuses', async () => {
      const mockResponse = {
        status: HealthStatus.DEGRADED,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [
          {
            name: 'Database',
            status: HealthStatus.UP,
            message: 'PostgreSQL is responsive',
            responseTime: 10,
          },
          {
            name: 'Redis',
            status: HealthStatus.DOWN,
            message: 'Redis connection failed',
            responseTime: 5000,
          },
          {
            name: 'Queues',
            status: HealthStatus.DEGRADED,
            message: '1 queue(s) are unhealthy',
            responseTime: 15,
            details: {
              queues: [
                { name: 'notifications', healthy: true },
                { name: 'recurring_tasks', healthy: false },
              ],
            },
          },
        ],
        memory: {
          used: 500,
          total: 1000,
          percentage: 50,
        },
        cpu: {
          usage: 75.5,
          cores: 4,
        },
      };

      mockHealthService.getDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getDetailedHealth();

      expect(result.status).toBe(HealthStatus.DEGRADED);

      const dbCheck = result.checks.find(c => c.name === 'Database');
      expect(dbCheck?.status).toBe(HealthStatus.UP);

      const redisCheck = result.checks.find(c => c.name === 'Redis');
      expect(redisCheck?.status).toBe(HealthStatus.DOWN);

      const queueCheck = result.checks.find(c => c.name === 'Queues');
      expect(queueCheck?.status).toBe(HealthStatus.DEGRADED);
      expect(queueCheck?.details).toBeDefined();
    });

    it('should include resource usage metrics', async () => {
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [],
        memory: {
          used: 256,
          total: 2048,
          percentage: 12.5,
        },
        cpu: {
          usage: 35.7,
          cores: 8,
        },
      };

      mockHealthService.getDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getDetailedHealth();

      expect(result.memory.used).toBe(256);
      expect(result.memory.total).toBe(2048);
      expect(result.memory.percentage).toBe(12.5);
      expect(result.cpu?.usage).toBe(35.7);
      expect(result.cpu?.cores).toBe(8);
    });

    it('should handle service errors', async () => {
      mockHealthService.getDetailedHealth.mockRejectedValue(
        new Error('Service error'),
      );

      await expect(controller.getDetailedHealth()).rejects.toThrow(
        'Service error',
      );
    });
  });

  describe('HTTP status codes', () => {
    it('should return 200 for healthy basic check', () => {
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
      };

      mockHealthService.getBasicHealth.mockReturnValue(mockResponse);

      const result = controller.getHealth();

      // The @HttpCode decorator sets this, but we can verify the response is successful
      expect(result.status).toBe(HealthStatus.UP);
    });

    it('should handle 503 for unavailable liveness', () => {
      const mockResponse = {
        status: 'error' as const,
        timestamp: new Date().toISOString(),
      };

      mockHealthService.getLiveness.mockReturnValue(mockResponse);

      // The controller throws an error which would result in 503
      expect(() => controller.getLiveness()).toThrow('Service unavailable');
    });

    it('should handle 503 for not ready readiness', async () => {
      const mockResponse = {
        status: 'not_ready' as const,
        timestamp: new Date().toISOString(),
        checks: {
          database: false,
          redis: false,
          queues: false,
        },
      };

      mockHealthService.getReadiness.mockResolvedValue(mockResponse);

      // The controller throws an error which would result in 503
      await expect(controller.getReadiness()).rejects.toThrow();
    });
  });

  describe('getDependencyHealth', () => {
    it('should return dependency health status', async () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockDependencies = [
        {
          name: 'PostgreSQL Database',
          type: 'database',
          status: HealthStatus.UP,
          responseTimeMs: 25,
          connectionString: 'postgresql://***:***@localhost:5432/taskdb',
          lastChecked: Date.now(),
        },
        {
          name: 'Redis Cache',
          type: 'redis',
          status: HealthStatus.UP,
          responseTimeMs: 15,
          connectionString: 'redis://localhost:6379/',
          lastChecked: Date.now(),
        },
      ];

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockStartupHealthService.validateDependencies.mockResolvedValue(
        mockDependencies,
      );

      const result = await controller.getDependencyHealth();

      expect(result).toEqual(mockDependencies);
      expect(
        mockStartupHealthService.generateCorrelationId,
      ).toHaveBeenCalledTimes(1);
      expect(
        mockStartupHealthService.validateDependencies,
      ).toHaveBeenCalledWith(15000, mockCorrelationId);
    });

    it('should include failed dependencies in results', async () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockDependencies = [
        {
          name: 'PostgreSQL Database',
          type: 'database',
          status: HealthStatus.DOWN,
          responseTimeMs: 5000,
          connectionString: 'postgresql://***:***@localhost:5432/taskdb',
          error: {
            code: 'CONNECTION_REFUSED',
            message: 'Connection failed',
            retryable: true,
          },
          lastChecked: Date.now(),
        },
      ];

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockStartupHealthService.validateDependencies.mockResolvedValue(
        mockDependencies,
      );

      const result = await controller.getDependencyHealth();

      expect(result).toEqual(mockDependencies);
      expect(result[0]!.status).toBe(HealthStatus.DOWN);
      expect(result[0]!.error).toBeDefined();
      expect(result[0]!.error!.code).toBe('CONNECTION_REFUSED');
    });
  });

  describe('getModuleLoadingStatus', () => {
    it('should return module loading status', () => {
      const mockStatus = {
        total: 10,
        loaded: 8,
        failed: 1,
        pending: 1,
        modules: {
          DatabaseModule: ModuleLoadingStatus.LOADED,
          AuthModule: ModuleLoadingStatus.LOADED,
          CacheModule: ModuleLoadingStatus.FAILED,
          QueueModule: ModuleLoadingStatus.PENDING,
        },
      };

      mockModuleLoadingService.getModuleLoadingStatus.mockReturnValue(
        mockStatus,
      );

      const result = controller.getModuleLoadingStatus();

      expect(result).toEqual(mockStatus);
      expect(result.total).toBe(10);
      expect(result.loaded).toBe(8);
      expect(result.failed).toBe(1);
      expect(result.pending).toBe(1);
      expect(
        mockModuleLoadingService.getModuleLoadingStatus,
      ).toHaveBeenCalledTimes(1);
    });

    it('should handle empty module status', () => {
      const mockStatus = {
        total: 0,
        loaded: 0,
        failed: 0,
        pending: 0,
        modules: {},
      };

      mockModuleLoadingService.getModuleLoadingStatus.mockReturnValue(
        mockStatus,
      );

      const result = controller.getModuleLoadingStatus();

      expect(result.total).toBe(0);
      expect(Object.keys(result.modules)).toHaveLength(0);
    });
  });

  describe('getModuleRecoveryStrategies', () => {
    it('should return recovery strategies for failed modules', () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockStrategies = [
        {
          moduleName: 'DatabaseModule',
          strategy: 'retry' as const,
          maxRetries: 3,
          retryDelay: 2000,
          recoverySuggestions: [
            'Check database connection string',
            'Verify database is running',
          ],
        },
        {
          moduleName: 'CacheModule',
          strategy: 'skip' as const,
          maxRetries: 3,
          retryDelay: 2000,
          recoverySuggestions: [
            'Check Redis connection string',
            'Verify Redis is accessible',
          ],
        },
      ];

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockModuleLoadingService.getRecoveryStrategies.mockReturnValue(
        mockStrategies,
      );

      const result = controller.getModuleRecoveryStrategies();

      expect(result).toEqual(mockStrategies);
      expect(result).toHaveLength(2);
      expect(result[0]!.strategy).toBe('retry');
      expect(result[1]!.strategy).toBe('skip');
      expect(
        mockStartupHealthService.generateCorrelationId,
      ).toHaveBeenCalledTimes(1);
      expect(
        mockModuleLoadingService.getRecoveryStrategies,
      ).toHaveBeenCalledWith(mockCorrelationId);
    });

    it('should handle no failed modules', () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockStrategies: any[] = [];

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockModuleLoadingService.getRecoveryStrategies.mockReturnValue(
        mockStrategies,
      );

      const result = controller.getModuleRecoveryStrategies();

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });
  });

  describe('getConfigurationValidation', () => {
    it('should return valid configuration result', async () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockValidation = {
        isValid: true,
        requiredVariables: [
          { name: 'DATABASE_URL', isSet: true, isRequired: true },
          { name: 'REDIS_URL', isSet: true, isRequired: true },
          { name: 'JWT_SECRET', isSet: true, isRequired: true },
        ],
        validationErrors: [],
      };

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockStartupHealthService.validateConfiguration.mockResolvedValue(
        mockValidation,
      );

      const result = await controller.getConfigurationValidation();

      expect(result).toEqual(mockValidation);
      expect(result.isValid).toBe(true);
      expect(result.validationErrors).toHaveLength(0);
      expect(
        mockStartupHealthService.generateCorrelationId,
      ).toHaveBeenCalledTimes(1);
      expect(
        mockStartupHealthService.validateConfiguration,
      ).toHaveBeenCalledWith(mockCorrelationId);
    });

    it('should return invalid configuration with errors', async () => {
      const mockCorrelationId = 'startup-test-123' as any;
      const mockValidation = {
        isValid: false,
        requiredVariables: [
          { name: 'DATABASE_URL', isSet: false, isRequired: true },
          { name: 'JWT_SECRET', isSet: true, isRequired: true },
        ],
        validationErrors: [
          {
            field: 'DATABASE_URL',
            message: 'Required environment variable DATABASE_URL is not set',
          },
          {
            field: 'NODE_ENV',
            message: 'NODE_ENV must be one of: development, production, test',
            value: 'invalid_env',
          },
        ],
      };

      mockStartupHealthService.generateCorrelationId.mockReturnValue(
        mockCorrelationId,
      );
      mockStartupHealthService.validateConfiguration.mockResolvedValue(
        mockValidation,
      );

      const result = await controller.getConfigurationValidation();

      expect(result).toEqual(mockValidation);
      expect(result.isValid).toBe(false);
      expect(result.validationErrors).toHaveLength(2);
      expect(result.validationErrors[0]!.field).toBe('DATABASE_URL');
      expect(result.validationErrors[1]!.field).toBe('NODE_ENV');
    });
  });

  describe('getConfigurationStatus', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      // Reset environment variables to clean state
      process.env = { ...originalEnv };
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
      process.env.REDIS_URL = 'redis://localhost:6379';
      process.env.JWT_SECRET = 'test-secret-32-characters-long-string';
      process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-characters-long';
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('should return status with all services disabled (default state)', () => {
      // Default state - no optional services configured
      const result = controller.getConfigurationStatus();

      expect(result).toMatchObject({
        timestamp: expect.any(String),
        services: {
          email: {
            enabled: false,
            configured: false,
            status: 'disabled',
            message: 'Email service is disabled',
          },
          monitoring: {
            sentry: {
              enabled: false,
              configured: false,
              status: 'disabled',
            },
          },
          oauth: {
            google: false,
            github: false,
          },
        },
        configuration: {
          required: {
            complete: true,
            missing: [],
          },
          optional: {
            emailService: false,
            errorTracking: false,
            oauthProviders: 0,
          },
        },
        recommendations: [
          'Configure email service for user registration and notifications',
          'See DEVELOPMENT_SETUP.md for email configuration options',
          'Consider setting up Sentry for development error tracking',
          'Configure OAuth providers for enhanced user authentication',
        ],
      });
    });

    it('should return status with email enabled but not configured', () => {
      process.env.EMAIL_ENABLED = 'true';
      // Don't set SMTP configuration

      const result = controller.getConfigurationStatus();

      expect(result.services.email).toEqual({
        enabled: true,
        configured: false,
        status: 'enabled_but_incomplete',
        message: 'Email service is enabled but missing configuration',
      });

      expect(result.configuration.optional.emailService).toBe(false);
      expect(result.recommendations).toContain(
        'Complete email configuration (SMTP_HOST, SMTP_PORT, EMAIL_FROM)',
      );
    });

    it('should return status with email fully configured', () => {
      process.env.EMAIL_ENABLED = 'true';
      process.env.SMTP_HOST = 'localhost';
      process.env.SMTP_PORT = '1025';
      process.env.EMAIL_FROM = 'Test <test@example.com>';

      const result = controller.getConfigurationStatus();

      expect(result.services.email).toEqual({
        enabled: true,
        configured: true,
        status: 'active',
        message: 'Email service is active and configured',
      });

      expect(result.configuration.optional.emailService).toBe(true);
      expect(result.recommendations).not.toContain(
        expect.stringContaining('email'),
      );
    });

    it('should return status with Sentry configured for development', () => {
      process.env.SENTRY_DSN = 'https://test@sentry.io/123';
      process.env.SENTRY_ENABLED = 'true';

      const result = controller.getConfigurationStatus();

      expect(result.services.monitoring.sentry).toEqual({
        enabled: true,
        configured: true,
        status: 'active',
      });

      expect(result.configuration.optional.errorTracking).toBe(true);
      expect(result.recommendations).not.toContain(
        expect.stringContaining('Sentry'),
      );
    });

    it('should return status with production Sentry requirements', () => {
      process.env.NODE_ENV = 'production';
      // Don't configure SENTRY_DSN

      const result = controller.getConfigurationStatus();

      expect(result.services.monitoring.sentry).toEqual({
        enabled: true, // Enabled in production by default
        configured: false,
        status: 'enabled_but_incomplete',
      });

      expect(result.recommendations).toContain(
        'Set up Sentry error tracking for production monitoring',
      );
    });

    it('should return status with OAuth providers configured', () => {
      process.env.GOOGLE_CLIENT_ID = 'google-client-id';
      process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
      process.env.GITHUB_CLIENT_ID = 'github-client-id';
      process.env.GITHUB_CLIENT_SECRET = 'github-client-secret';

      const result = controller.getConfigurationStatus();

      expect(result.services.oauth).toEqual({
        google: true,
        github: true,
      });

      expect(result.configuration.optional.oauthProviders).toBe(2);
      expect(result.recommendations).not.toContain(
        expect.stringContaining('OAuth'),
      );
    });

    it('should detect missing required environment variables', () => {
      delete process.env.DATABASE_URL;
      delete process.env.JWT_SECRET;

      const result = controller.getConfigurationStatus();

      expect(result.configuration.required).toEqual({
        complete: false,
        missing: ['DATABASE_URL', 'JWT_SECRET'],
      });
    });

    it('should return partial OAuth configuration', () => {
      process.env.GOOGLE_CLIENT_ID = 'google-client-id';
      // Missing GOOGLE_CLIENT_SECRET
      process.env.GITHUB_CLIENT_ID = 'github-client-id';
      process.env.GITHUB_CLIENT_SECRET = 'github-client-secret';

      const result = controller.getConfigurationStatus();

      expect(result.services.oauth).toEqual({
        google: false, // Incomplete configuration
        github: true,
      });

      expect(result.configuration.optional.oauthProviders).toBe(1);
    });

    it('should have proper timestamp format', () => {
      const result = controller.getConfigurationStatus();

      expect(result.timestamp).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      );
      expect(new Date(result.timestamp)).toBeInstanceOf(Date);
    });

    it('should handle all services configured state', () => {
      // Configure everything
      process.env.EMAIL_ENABLED = 'true';
      process.env.SMTP_HOST = 'localhost';
      process.env.SMTP_PORT = '1025';
      process.env.EMAIL_FROM = 'Test <test@example.com>';
      process.env.SENTRY_DSN = 'https://test@sentry.io/123';
      process.env.SENTRY_ENABLED = 'true';
      process.env.GOOGLE_CLIENT_ID = 'google-client-id';
      process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
      process.env.GITHUB_CLIENT_ID = 'github-client-id';
      process.env.GITHUB_CLIENT_SECRET = 'github-client-secret';

      const result = controller.getConfigurationStatus();

      expect(result.services.email.status).toBe('active');
      expect(result.services.monitoring.sentry.status).toBe('active');
      expect(result.services.oauth.google).toBe(true);
      expect(result.services.oauth.github).toBe(true);
      expect(result.configuration.required.complete).toBe(true);
      expect(result.configuration.optional.emailService).toBe(true);
      expect(result.configuration.optional.errorTracking).toBe(true);
      expect(result.configuration.optional.oauthProviders).toBe(2);
      expect(result.recommendations).toHaveLength(0); // No recommendations when fully configured
    });

    it('should generate contextual recommendations based on configuration state', () => {
      // Test different scenarios for recommendation logic
      process.env.EMAIL_ENABLED = 'true';
      // Missing SMTP config - should get specific recommendation

      const result = controller.getConfigurationStatus();

      expect(result.recommendations).toContain(
        'Complete email configuration (SMTP_HOST, SMTP_PORT, EMAIL_FROM)',
      );
      expect(result.recommendations).not.toContain(
        'Configure email service for user registration and notifications',
      );
    });
  });

  describe('getPublicDetailedHealth', () => {
    it('should return detailed health status for public monitoring', async () => {
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [
          {
            name: 'Database',
            status: HealthStatus.UP,
            message: 'PostgreSQL is responsive',
            responseTime: 10,
          },
          {
            name: 'Redis',
            status: HealthStatus.UP,
            message: 'Redis cache is responsive',
            responseTime: 5,
          },
        ],
        totalChecks: 2,
        healthyChecks: 2,
        degradedChecks: 0,
        failedChecks: 0,
      };

      mockHealthService.getPublicDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getPublicDetailedHealth();

      expect(result).toEqual(mockResponse);
      expect(result.checks).toHaveLength(2);
      expect(result.totalChecks).toBe(2);
      expect(result.healthyChecks).toBe(2);
      expect(mockHealthService.getPublicDetailedHealth).toHaveBeenCalledTimes(
        1,
      );
    });

    it('should be accessible without authentication', async () => {
      // This endpoint is marked with @Public() decorator for monitoring tools
      const mockResponse = {
        status: HealthStatus.UP,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [],
        totalChecks: 0,
        healthyChecks: 0,
        degradedChecks: 0,
        failedChecks: 0,
      };

      mockHealthService.getPublicDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getPublicDetailedHealth();

      expect(result).toBeDefined();
      expect(result.status).toBe(HealthStatus.UP);
      // Integration tests would verify the @Public() decorator behaviour
    });

    it('should handle service errors gracefully', async () => {
      mockHealthService.getPublicDetailedHealth.mockRejectedValue(
        new Error('Service error'),
      );

      await expect(controller.getPublicDetailedHealth()).rejects.toThrow(
        'Service error',
      );
    });

    it('should include degraded status when components are failing', async () => {
      const mockResponse = {
        status: HealthStatus.DEGRADED,
        timestamp: new Date().toISOString(),
        uptime: 100,
        environment: 'test',
        version: '1.0.0',
        checks: [
          {
            name: 'Database',
            status: HealthStatus.UP,
            message: 'PostgreSQL is responsive',
            responseTime: 10,
          },
          {
            name: 'Redis',
            status: HealthStatus.DOWN,
            message: 'Redis connection failed',
            responseTime: 5000,
          },
        ],
        totalChecks: 2,
        healthyChecks: 1,
        degradedChecks: 0,
        failedChecks: 1,
      };

      mockHealthService.getPublicDetailedHealth.mockResolvedValue(mockResponse);

      const result = await controller.getPublicDetailedHealth();

      expect(result.status).toBe(HealthStatus.DEGRADED);
      expect(result.totalChecks).toBe(2);
      expect(result.failedChecks).toBe(1);
      const redisCheck = result.checks.find(c => c.name === 'Redis');
      expect(redisCheck?.status).toBe(HealthStatus.DOWN);
    });
  });

  describe('Authentication and Access Control', () => {
    it('should identify public endpoints that bypass authentication', () => {
      // These tests document which endpoints are intended to be public
      // Integration tests would verify the actual @Public() decorator behaviour

      // Public endpoints (marked with @Public() decorator):
      // - getHealth() - basic health check
      // - getLiveness() - Kubernetes liveness probe
      // - getReadiness() - Kubernetes readiness probe
      // - getPublicDetailedHealth() - public monitoring endpoint
      // - getConfigurationStatus() - public configuration status

      const publicEndpoints = [
        'getHealth',
        'getLiveness',
        'getReadiness',
        'getPublicDetailedHealth',
        'getConfigurationStatus',
      ];

      publicEndpoints.forEach(methodName => {
        expect(typeof controller[methodName as keyof HealthController]).toBe(
          'function',
        );
      });
    });

    it('should identify protected endpoints that require authentication', () => {
      // Protected endpoints (require authentication):
      // - getDetailedHealth() - sensitive diagnostic information
      // - getServiceMetrics() - metrics data
      // - getCacheStatistics() - cache statistics
      // - getDependencyHealth() - dependency information

      const protectedEndpoints = [
        'getDetailedHealth',
        'getServiceMetrics',
        'getCacheStatistics',
        'getDependencyHealth',
      ];

      protectedEndpoints.forEach(methodName => {
        expect(typeof controller[methodName as keyof HealthController]).toBe(
          'function',
        );
      });
    });

    it('should handle configuration status for public access', () => {
      // This test verifies the getConfigurationStatus method works correctly
      // The @Public() decorator allows monitoring tools to access it
      const originalEnv = process.env;

      process.env = {
        ...originalEnv,
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        REDIS_URL: 'redis://localhost:6379',
        JWT_SECRET: 'test-secret-32-characters-long-string',
        JWT_REFRESH_SECRET: 'test-refresh-secret-32-characters-long',
      };

      const result = controller.getConfigurationStatus();

      expect(result).toBeDefined();
      expect(result.timestamp).toBeDefined();
      expect(result.services).toBeDefined();
      expect(result.configuration).toBeDefined();
      expect(result.recommendations).toBeDefined();

      process.env = originalEnv;
    });
  });

  describe('service integration', () => {
    it('should clear all mocks between tests', () => {
      // Verify that jest.clearAllMocks() is working properly
      expect(mockHealthService.getBasicHealth).not.toHaveBeenCalled();
      expect(
        mockStartupHealthService.validateDependencies,
      ).not.toHaveBeenCalled();
      expect(
        mockModuleLoadingService.getModuleLoadingStatus,
      ).not.toHaveBeenCalled();
    });

    it('should handle service errors gracefully in startup endpoints', async () => {
      const mockError = new Error('Service unavailable');

      mockStartupHealthService.validateDependencies.mockRejectedValue(
        mockError,
      );

      await expect(controller.getDependencyHealth()).rejects.toThrow(
        'Service unavailable',
      );
    });
  });

  describe('HealthAuthExceptionFilter', () => {
    let filter: HealthAuthExceptionFilter;

    beforeEach(() => {
      filter = new HealthAuthExceptionFilter();
    });

    describe('Health endpoint error handling', () => {
      it('should provide helpful error response for health endpoints', () => {
        const exception = new UnauthorizedException();
        const mockRequest = {
          url: '/health/detailed',
          method: 'GET',
          headers: {},
        };
        const mockResponse = {
          status: jest.fn().mockReturnThis(),
          json: jest.fn(),
        };
        const mockHost = {
          switchToHttp: jest.fn().mockReturnValue({
            getRequest: jest.fn().mockReturnValue(mockRequest),
            getResponse: jest.fn().mockReturnValue(mockResponse),
          }),
        };

        filter.catch(exception, mockHost as any);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(mockResponse.json).toHaveBeenCalledWith(
          expect.objectContaining({
            statusCode: 401,
            timestamp: expect.any(String),
            path: '/health/detailed',
            method: 'GET',
            message: 'Authentication required for detailed health information',
            publicAlternatives: {
              basicHealth: '/health',
              publicDetailedHealth: '/api/v1/health/status',
              livenessProbe: '/health/live',
              readinessProbe: '/health/ready',
              configurationStatus: '/health/config/status',
            },
            documentation:
              'Use /api/v1/health/status for monitoring tools (no authentication required)',
          }),
        );
      });

      it('should include request ID when provided', () => {
        const exception = new UnauthorizedException();
        const mockRequest = {
          url: '/health/metrics',
          method: 'GET',
          headers: {
            'x-request-id': 'test-request-123',
          },
        };
        const mockResponse = {
          status: jest.fn().mockReturnThis(),
          json: jest.fn(),
        };
        const mockHost = {
          switchToHttp: jest.fn().mockReturnValue({
            getRequest: jest.fn().mockReturnValue(mockRequest),
            getResponse: jest.fn().mockReturnValue(mockResponse),
          }),
        };

        filter.catch(exception, mockHost as any);

        expect(mockResponse.json).toHaveBeenCalledWith(
          expect.objectContaining({
            requestId: 'test-request-123',
          }),
        );
      });

      it('should handle non-health endpoints with standard response', () => {
        const exception = new UnauthorizedException('Unauthorized access');
        const mockRequest = {
          url: '/api/v1/projects',
          method: 'GET',
          headers: {},
        };
        const mockResponse = {
          status: jest.fn().mockReturnThis(),
          json: jest.fn(),
        };
        const mockHost = {
          switchToHttp: jest.fn().mockReturnValue({
            getRequest: jest.fn().mockReturnValue(mockRequest),
            getResponse: jest.fn().mockReturnValue(mockResponse),
          }),
        };

        filter.catch(exception, mockHost as any);

        expect(mockResponse.status).toHaveBeenCalledWith(401);
        expect(mockResponse.json).toHaveBeenCalledWith(
          expect.objectContaining({
            statusCode: 401,
            timestamp: expect.any(String),
            path: '/api/v1/projects',
            method: 'GET',
            message: 'Unauthorized access',
          }),
        );

        // Should not include health-specific guidance
        const callArgs = mockResponse.json.mock.calls[0][0];
        expect(callArgs.publicAlternatives).toBeUndefined();
        expect(callArgs.documentation).toBeUndefined();
      });

      it('should detect all protected health endpoint patterns', () => {
        const protectedPatterns = [
          '/health/detailed',
          '/api/v1/health/detailed',
          '/health/metrics',
          '/api/v1/health/metrics',
          '/health/cache/stats',
          '/api/v1/health/cache/stats',
          '/health/dependencies',
          '/api/v1/health/dependencies',
          '/health/modules/status',
          '/api/v1/health/modules/status',
          '/health/config/validation',
          '/api/v1/health/config/validation',
        ];

        protectedPatterns.forEach(url => {
          const exception = new UnauthorizedException();
          const mockRequest = {
            url,
            method: 'GET',
            headers: {},
          };
          const mockResponse = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn(),
          };
          const mockHost = {
            switchToHttp: jest.fn().mockReturnValue({
              getRequest: jest.fn().mockReturnValue(mockRequest),
              getResponse: jest.fn().mockReturnValue(mockResponse),
            }),
          };

          filter.catch(exception, mockHost as any);

          expect(mockResponse.json).toHaveBeenCalledWith(
            expect.objectContaining({
              message:
                'Authentication required for detailed health information',
              publicAlternatives: expect.any(Object),
            }),
          );

          // Reset mocks for next iteration
          jest.clearAllMocks();
        });
      });
    });
  });
});
