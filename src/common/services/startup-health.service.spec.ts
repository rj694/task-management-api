import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import { PrismaService } from '@database';
import { StartupHealthService } from './startup-health.service';
import {
  HealthStatus,
  StartupPhase,
  type StartupCorrelationId,
} from '@modules/health/interfaces';

// Mock ioredis
jest.mock('ioredis');

describe('StartupHealthService', () => {
  let service: StartupHealthService;
  let prismaService: jest.Mocked<PrismaService>;
  let configService: jest.Mocked<ConfigService>;

  const mockCorrelationId = 'startup-test123-abc' as StartupCorrelationId;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StartupHealthService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<StartupHealthService>(StartupHealthService);
    prismaService = module.get(PrismaService);
    configService = module.get(ConfigService);

    // Set up environment variables for tests
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Clean up environment variables
    delete process.env.NODE_ENV;
    delete process.env.DATABASE_URL;
    delete process.env.REDIS_URL;
    delete process.env.JWT_SECRET;
    delete process.env.JWT_REFRESH_SECRET;
  });

  describe('generateCorrelationId', () => {
    it('should generate a unique correlation ID with correct format', () => {
      const correlationId = service.generateCorrelationId();

      expect(correlationId).toMatch(/^startup-[a-f0-9]{8}-[a-z0-9]+$/);
      expect(typeof correlationId).toBe('string');
    });

    it('should generate different IDs on subsequent calls', () => {
      const id1 = service.generateCorrelationId();
      const id2 = service.generateCorrelationId();

      expect(id1).not.toBe(id2);
    });
  });

  describe('validateDependencies', () => {
    beforeEach(() => {
      configService.get
        .mockReturnValueOnce({
          url: 'postgresql://user:pass@localhost:5432/testdb',
        }) // database config
        .mockReturnValueOnce({ url: 'redis://localhost:6379' }) // redis config
        .mockReturnValueOnce({
          // email config
          from: 'test@example.com',
          smtp: { host: 'smtp.example.com', port: 587 },
        });
    });

    it('should validate all dependencies successfully', async () => {
      // Mock successful database query
      prismaService.$queryRaw.mockResolvedValue([{ health_check: 1 }]);

      // Mock successful Redis connection
      const mockRedisInstance = {
        ping: jest.fn().mockResolvedValue('PONG'),
        quit: jest.fn().mockResolvedValue('OK'),
      };
      (Redis as any).mockImplementation(() => mockRedisInstance as any);

      const dependencies = await service.validateDependencies(
        5000,
        mockCorrelationId,
      );

      expect(dependencies).toHaveLength(3);
      expect(dependencies[0]).toMatchObject({
        name: 'PostgreSQL Database',
        type: 'database',
        status: HealthStatus.UP,
      });
      expect(dependencies[1]).toMatchObject({
        name: 'Redis Cache',
        type: 'redis',
        status: HealthStatus.UP,
      });
      expect(dependencies[2]).toMatchObject({
        name: 'Email Configuration',
        type: 'email',
        status: HealthStatus.UP,
      });
    });

    it('should handle database connection failure', async () => {
      // Mock database connection failure
      prismaService.$queryRaw.mockRejectedValue(
        new Error('Connection refused'),
      );

      // Mock successful Redis and Email
      const mockRedisInstance = {
        ping: jest.fn().mockResolvedValue('PONG'),
        quit: jest.fn().mockResolvedValue('OK'),
      };
      (Redis as any).mockImplementation(() => mockRedisInstance as any);

      const dependencies = await service.validateDependencies(
        5000,
        mockCorrelationId,
      );

      expect(dependencies).toHaveLength(3);
      expect(dependencies[0]).toMatchObject({
        name: 'PostgreSQL Database',
        type: 'database',
        status: HealthStatus.DOWN,
        error: {
          code: 'DB_CONNECTION_REFUSED',
          message: 'Connection refused',
          retryable: true,
        },
      });
    });

    it('should handle Redis connection failure', async () => {
      // Mock successful database
      prismaService.$queryRaw.mockResolvedValue([{ health_check: 1 }]);

      // Mock Redis connection failure
      const mockRedisInstance = {
        ping: jest.fn().mockRejectedValue(new Error('Redis connection failed')),
        quit: jest.fn().mockResolvedValue('OK'),
      };
      (Redis as any).mockImplementation(() => mockRedisInstance as any);

      const dependencies = await service.validateDependencies(
        5000,
        mockCorrelationId,
      );

      expect(dependencies).toHaveLength(3);
      expect(dependencies[1]).toMatchObject({
        name: 'Redis Cache',
        type: 'redis',
        status: HealthStatus.DOWN,
        error: {
          message: 'Redis connection failed',
          retryable: false,
        },
      });
    });

    it('should handle timeout scenarios', async () => {
      // Mock database timeout
      prismaService.$queryRaw.mockImplementation(
        () =>
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Database timeout')), 100),
          ) as any,
      );

      const dependencies = await service.validateDependencies(
        50,
        mockCorrelationId,
      );

      expect(dependencies[0]).toMatchObject({
        name: 'PostgreSQL Database',
        type: 'database',
        status: HealthStatus.DOWN,
        error: {
          code: 'DB_TIMEOUT',
          retryable: true,
        },
      });
    });
  });

  describe('validateConfiguration', () => {
    it('should validate complete configuration successfully', async () => {
      const result = await service.validateConfiguration(mockCorrelationId);

      expect(result.isValid).toBe(true);
      expect(result.validationErrors).toHaveLength(0);
      expect(result.requiredVariables).toContain(
        expect.objectContaining({
          name: 'NODE_ENV',
          isSet: true,
          isRequired: true,
        }),
      );
    });

    it('should detect missing required environment variables', async () => {
      delete process.env.DATABASE_URL;
      delete process.env.JWT_SECRET;

      const result = await service.validateConfiguration(mockCorrelationId);

      expect(result.isValid).toBe(false);
      expect(result.validationErrors).toHaveLength(2);
      expect(result.validationErrors).toContain(
        expect.objectContaining({
          field: 'DATABASE_URL',
          message: 'Required environment variable DATABASE_URL is not set',
        }),
      );
    });

    it('should validate NODE_ENV values', async () => {
      process.env.NODE_ENV = 'invalid_env';

      const result = await service.validateConfiguration(mockCorrelationId);

      expect(result.isValid).toBe(false);
      expect(result.validationErrors).toContain(
        expect.objectContaining({
          field: 'NODE_ENV',
          message: 'NODE_ENV must be one of: development, production, test',
          value: 'invalid_env',
        }),
      );
    });

    it('should validate PORT number format', async () => {
      process.env.PORT = 'invalid_port';

      const result = await service.validateConfiguration(mockCorrelationId);

      expect(result.isValid).toBe(false);
      expect(result.validationErrors).toContain(
        expect.objectContaining({
          field: 'PORT',
          message: 'PORT must be a valid number between 1 and 65535',
          value: 'invalid_port',
        }),
      );
    });
  });

  describe('createStartupError', () => {
    it('should create startup error with recovery suggestions', () => {
      const testError = new Error('Database connection timeout');
      const startupError = service.createStartupError(
        mockCorrelationId,
        StartupPhase.DEPENDENCY_VALIDATION,
        testError,
        'DatabaseModule',
      );

      expect(startupError).toMatchObject({
        correlationId: mockCorrelationId,
        phase: StartupPhase.DEPENDENCY_VALIDATION,
        moduleName: 'DatabaseModule',
        errorCode: 'STARTUP_TIMEOUT',
        message: 'Database connection timeout',
        retryable: true,
      });

      expect(startupError.recoverySuggestions).toContain(
        'Check that all external services (PostgreSQL, Redis) are running',
      );
      expect(startupError.recoverySuggestions).toContain(
        'Increase timeout values in configuration',
      );
    });

    it('should classify port in use errors correctly', () => {
      const testError = new Error('EADDRINUSE: port 3000 already in use');
      const startupError = service.createStartupError(
        mockCorrelationId,
        StartupPhase.SERVER_STARTUP,
        testError,
      );

      expect(startupError.errorCode).toBe('PORT_IN_USE');
      expect(startupError.retryable).toBe(false);
      expect(startupError.recoverySuggestions).toContain(
        'Check if the port is already in use by another process',
      );
    });

    it('should include context information', () => {
      const testError = new Error('Test error');
      const startupError = service.createStartupError(
        mockCorrelationId,
        StartupPhase.MODULE_CREATION,
        testError,
      );

      expect(startupError.context).toMatchObject({
        timestamp: expect.any(String),
        nodeVersion: expect.any(String),
        platform: expect.any(String),
        memoryUsage: expect.any(Object),
      });
    });
  });

  describe('error classification', () => {
    it('should classify database errors correctly', () => {
      const timeoutError = new Error('Database connection timeout');
      const startupError = service.createStartupError(
        mockCorrelationId,
        StartupPhase.DEPENDENCY_VALIDATION,
        timeoutError,
      );

      expect(startupError.errorCode).toBe('STARTUP_TIMEOUT');
      expect(startupError.retryable).toBe(true);
    });

    it('should classify connection refused errors correctly', () => {
      const connectionError = new Error('ECONNREFUSED: Connection refused');
      const startupError = service.createStartupError(
        mockCorrelationId,
        StartupPhase.DEPENDENCY_VALIDATION,
        connectionError,
      );

      expect(startupError.errorCode).toBe('CONNECTION_REFUSED');
      expect(startupError.retryable).toBe(true);
    });
  });

  describe('connection string sanitisation', () => {
    it('should sanitise database connection strings in dependency checks', async () => {
      configService.get
        .mockReturnValueOnce({
          url: 'postgresql://user:password@localhost:5432/testdb',
        })
        .mockReturnValueOnce({ url: 'redis://localhost:6379' })
        .mockReturnValueOnce({
          from: 'test@example.com',
          smtp: { host: 'smtp.example.com', port: 587 },
        });

      prismaService.$queryRaw.mockResolvedValue([{ health_check: 1 }]);

      const mockRedisInstance = {
        ping: jest.fn().mockResolvedValue('PONG'),
        quit: jest.fn().mockResolvedValue('OK'),
      };
      (Redis as any).mockImplementation(() => mockRedisInstance as any);

      const dependencies = await service.validateDependencies(
        5000,
        mockCorrelationId,
      );

      expect(dependencies[0]!.connectionString).toBe(
        'postgresql://use***:***@localhost:5432/testdb',
      );
      expect(dependencies[1]!.connectionString).toBe('redis://localhost:6379/');
    });

    it('should handle invalid connection strings gracefully', async () => {
      configService.get
        .mockReturnValueOnce({ url: 'invalid-url' })
        .mockReturnValueOnce({ url: 'redis://localhost:6379' })
        .mockReturnValueOnce({
          from: 'test@example.com',
          smtp: { host: 'smtp.example.com', port: 587 },
        });

      prismaService.$queryRaw.mockRejectedValue(
        new Error('Invalid connection'),
      );

      const dependencies = await service.validateDependencies(
        5000,
        mockCorrelationId,
      );

      expect(dependencies[0]!.connectionString).toBe('[invalid_url]');
    });
  });
});
