import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SentryService } from './sentry.service';

// Mock Sentry module
jest.mock('@sentry/node', () => ({
  init: jest.fn(),
  captureException: jest.fn().mockReturnValue('exception-id'),
  captureMessage: jest.fn().mockReturnValue('message-id'),
  setUser: jest.fn(),
  setContext: jest.fn(),
  addBreadcrumb: jest.fn(),
  setTags: jest.fn(),
  flush: jest.fn().mockResolvedValue(true),
  httpIntegration: jest.fn().mockReturnValue('httpIntegration'),
  consoleIntegration: jest.fn().mockReturnValue('consoleIntegration'),
  linkedErrorsIntegration: jest.fn().mockReturnValue('linkedErrorsIntegration'),
}));

import * as Sentry from '@sentry/node';

describe('SentryService', () => {
  let service: SentryService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(async () => {
    const mockConfigService = {
      get: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SentryService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<SentryService>(SentryService);
    configService = module.get(ConfigService);

    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should handle enabled sentry config', () => {
      configService.get.mockReturnValue({ enabled: true });
      const sentryService = new SentryService(configService);
      expect(sentryService).toBeDefined();
    });

    it('should handle disabled sentry config', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      expect(sentryService).toBeDefined();
    });

    it('should handle missing sentry config', () => {
      configService.get.mockReturnValue(undefined);
      const sentryService = new SentryService(configService);
      expect(sentryService).toBeDefined();
    });
  });

  describe('captureException', () => {
    it('should return undefined when disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      const result = sentryService.captureException(new Error('test'));
      expect(result).toBeUndefined();
    });
  });

  describe('captureMessage', () => {
    it('should return undefined when disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      const result = sentryService.captureMessage('test message');
      expect(result).toBeUndefined();
    });
  });

  describe('setUser', () => {
    it('should not throw when disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      expect(() =>
        sentryService.setUser({ id: 'test-id', email: 'test@test.com' }),
      ).not.toThrow();
    });
  });

  describe('addBreadcrumb', () => {
    it('should not throw when disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      expect(() =>
        sentryService.addBreadcrumb({ message: 'test breadcrumb' }),
      ).not.toThrow();
    });
  });

  describe('setTags', () => {
    it('should not throw when disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      expect(() => sentryService.setTags({ test: 'tag' })).not.toThrow();
    });
  });

  describe('flush', () => {
    it('should return true when disabled', async () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      const result = await sentryService.flush();
      expect(result).toBe(true);
    });

    it('should accept custom timeout', async () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      const result = await sentryService.flush(5000);
      expect(result).toBe(true);
    });
  });

  describe('onModuleInit', () => {
    it('should not throw when sentry is disabled', () => {
      configService.get.mockReturnValue({ enabled: false });
      const sentryService = new SentryService(configService);
      expect(() => sentryService.onModuleInit()).not.toThrow();
    });

    it('should not throw when dsn is missing', () => {
      configService.get.mockReturnValue({ enabled: true, dsn: undefined });
      const sentryService = new SentryService(configService);
      expect(() => sentryService.onModuleInit()).not.toThrow();
    });

    it('should initialise Sentry when enabled with valid config', () => {
      const sentryConfig = {
        enabled: true,
        dsn: 'https://test@sentry.io/123',
        environment: 'test',
        tracesSampleRate: 0.1,
        profilesSampleRate: 0.1,
        debug: false,
        attachStacktrace: true,
        integrations: {
          http: true,
          console: true,
          linkedErrors: true,
        },
      };

      configService.get.mockReturnValue(sentryConfig);
      const sentryService = new SentryService(configService);
      sentryService.onModuleInit();

      expect(Sentry.init).toHaveBeenCalledWith({
        dsn: sentryConfig.dsn,
        environment: sentryConfig.environment,
        tracesSampleRate: sentryConfig.tracesSampleRate,
        profilesSampleRate: sentryConfig.profilesSampleRate,
        debug: sentryConfig.debug,
        attachStacktrace: sentryConfig.attachStacktrace,
        integrations: [
          'httpIntegration',
          'consoleIntegration',
          'linkedErrorsIntegration',
        ],
        beforeSend: expect.any(Function) as unknown,
      });
    });

    it('should initialise Sentry with minimal config', () => {
      const sentryConfig = {
        enabled: true,
        dsn: 'https://test@sentry.io/123',
        environment: 'production',
        tracesSampleRate: 1.0,
        profilesSampleRate: 0.0,
        debug: false,
        attachStacktrace: false,
        integrations: {
          http: false,
          console: false,
          linkedErrors: false,
        },
      };

      configService.get.mockReturnValue(sentryConfig);
      const sentryService = new SentryService(configService);
      sentryService.onModuleInit();

      expect(Sentry.init).toHaveBeenCalledWith({
        dsn: sentryConfig.dsn,
        environment: sentryConfig.environment,
        tracesSampleRate: sentryConfig.tracesSampleRate,
        profilesSampleRate: sentryConfig.profilesSampleRate,
        debug: sentryConfig.debug,
        attachStacktrace: sentryConfig.attachStacktrace,
        integrations: [],
        beforeSend: expect.any(Function) as unknown,
      });
    });

    it('should handle Sentry initialisation errors', () => {
      const initError = new Error('Sentry init failed');
      (Sentry.init as jest.Mock).mockImplementation(() => {
        throw initError;
      });

      const sentryConfig = {
        enabled: true,
        dsn: 'https://test@sentry.io/123',
        environment: 'test',
      };

      configService.get.mockReturnValue(sentryConfig);
      const sentryService = new SentryService(configService);

      expect(() => sentryService.onModuleInit()).not.toThrow();
      expect(Sentry.init).toHaveBeenCalled();
    });

    describe('beforeSend filter', () => {
      it('should filter out sensitive headers and cookies', () => {
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development'; // Temporarily set to development to test filtering

        const sentryConfig = {
          enabled: true,
          dsn: 'https://test@sentry.io/123',
          environment: 'development',
        };

        configService.get.mockReturnValue(sentryConfig);
        const sentryService = new SentryService(configService);
        sentryService.onModuleInit();

        const initCall = (Sentry.init as jest.Mock).mock.calls[0] as unknown[];
        const { beforeSend } = initCall[0] as {
          beforeSend: (event: unknown) => unknown;
        };

        const event = {
          request: {
            cookies: { session: 'secret' },
            headers: {
              authorization: 'Bearer token',
              cookie: 'session=secret',
              'content-type': 'application/json',
            },
          },
        };

        const filteredEvent = beforeSend(event) as typeof event;

        expect(filteredEvent).toBeTruthy();
        expect(filteredEvent.request.cookies).toBeUndefined();
        expect(filteredEvent.request.headers.authorization).toBeUndefined();
        expect(filteredEvent.request.headers.cookie).toBeUndefined();
        expect(filteredEvent.request.headers['content-type']).toBe(
          'application/json',
        );

        // Restore original NODE_ENV
        process.env.NODE_ENV = originalNodeEnv;
      });

      it('should return null in test environment', () => {
        const originalEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'test';

        const sentryConfig = {
          enabled: true,
          dsn: 'https://test@sentry.io/123',
          environment: 'test',
        };

        configService.get.mockReturnValue(sentryConfig);
        const sentryService = new SentryService(configService);
        sentryService.onModuleInit();

        const initCall = (Sentry.init as jest.Mock).mock.calls[0] as unknown[];
        const { beforeSend } = initCall[0] as {
          beforeSend: (event: unknown) => unknown;
        };

        const event = { message: 'test' };
        const result = beforeSend(event);

        expect(result).toBeNull();

        // Restore environment
        process.env.NODE_ENV = originalEnv;
      });
    });
  });

  describe('enabled state methods', () => {
    describe('captureException', () => {
      it('should capture exception with Sentry when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const error = new Error('Test error');
        const context = { userId: '123', action: 'test' };

        const result = enabledService.captureException(error, context);

        expect(Sentry.setContext).toHaveBeenCalledWith('additional', context);
        expect(Sentry.captureException).toHaveBeenCalledWith(error);
        expect(result).toBe('exception-id');
      });

      it('should capture exception without context when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const error = new Error('Test error');

        const result = enabledService.captureException(error);

        expect(Sentry.setContext).not.toHaveBeenCalled();
        expect(Sentry.captureException).toHaveBeenCalledWith(error);
        expect(result).toBe('exception-id');
      });
    });

    describe('captureMessage', () => {
      it('should capture message with default level when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const message = 'Test message';

        const result = enabledService.captureMessage(message);

        expect(Sentry.captureMessage).toHaveBeenCalledWith(message, 'info');
        expect(result).toBe('message-id');
      });

      it('should capture message with custom level when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const message = 'Test error message';

        const result = enabledService.captureMessage(message, 'error');

        expect(Sentry.captureMessage).toHaveBeenCalledWith(message, 'error');
        expect(result).toBe('message-id');
      });
    });

    describe('setUser', () => {
      it('should set user with complete info when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const user = {
          id: '123',
          email: 'test@example.com',
          username: 'testuser',
        };

        enabledService.setUser(user);

        expect(Sentry.setUser).toHaveBeenCalledWith(user);
      });

      it('should set null user when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);

        enabledService.setUser(null);

        expect(Sentry.setUser).toHaveBeenCalledWith(null);
      });
    });

    describe('addBreadcrumb', () => {
      it('should add breadcrumb with all properties when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const breadcrumb = {
          message: 'User logged in',
          category: 'auth',
          level: 'info' as const,
          data: { userId: '123' },
        };

        enabledService.addBreadcrumb(breadcrumb);

        expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
          ...breadcrumb,
          timestamp: expect.any(Number) as unknown,
        });
      });

      it('should add breadcrumb with minimal properties when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const breadcrumb = { message: 'Simple action' };

        enabledService.addBreadcrumb(breadcrumb);

        expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
          message: 'Simple action',
          timestamp: expect.any(Number) as unknown,
        });
      });
    });

    describe('setTags', () => {
      it('should set tags when enabled', () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);
        const tags = { environment: 'test', version: '1.0.0', feature: true };

        enabledService.setTags(tags);

        expect(Sentry.setTags).toHaveBeenCalledWith(tags);
      });
    });

    describe('flush', () => {
      it('should flush with default timeout when enabled', async () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);

        const result = await enabledService.flush();

        expect(Sentry.flush).toHaveBeenCalledWith(2000);
        expect(result).toBe(true);
      });

      it('should flush with custom timeout when enabled', async () => {
        configService.get.mockReturnValue({ enabled: true });
        const enabledService = new SentryService(configService);

        const result = await enabledService.flush(5000);

        expect(Sentry.flush).toHaveBeenCalledWith(5000);
        expect(result).toBe(true);
      });
    });
  });
});
