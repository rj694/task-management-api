import { Test, TestingModule } from '@nestjs/testing';
import { ModuleRef } from '@nestjs/core';
import { ShutdownService } from './shutdown.service';
import { PrismaService } from '@database';
import { SentryService } from './sentry.service';

describe('ShutdownService', () => {
  let service: ShutdownService;
  let originalProcessExit: typeof process.exit;

  beforeAll(() => {
    // Mock process.exit to prevent test termination

    originalProcessExit = process.exit;
    process.exit = jest.fn() as never;
  });

  afterAll(() => {
    // Restore original process.exit
    process.exit = originalProcessExit;
  });

  beforeEach(async () => {
    // Clear all mocks between tests
    jest.clearAllMocks();

    const mockModuleRef = {
      get: jest.fn().mockImplementation((token: string) => {
        // Mock WebSocket server
        if (token === 'IO_SERVER') {
          return {
            emit: jest.fn(),
            close: jest.fn((callback: () => void) => callback()),
          };
        }

        // Mock Bull queues
        if (token.includes('QUEUE')) {
          return {
            close: jest.fn().mockResolvedValue(undefined),
          };
        }

        // Mock cache manager
        if (token === 'CACHE_MANAGER') {
          return {
            store: {
              getClient: jest.fn(() => ({
                quit: jest.fn().mockResolvedValue(undefined),
              })),
            },
          };
        }

        throw new Error('Not found');
      }),
    };

    const mockPrismaService = {
      $disconnect: jest.fn().mockResolvedValue(undefined),
    };

    const mockSentryService = {
      captureException: jest.fn(),
      flush: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShutdownService,
        {
          provide: ModuleRef,
          useValue: mockModuleRef,
        },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: SentryService,
          useValue: mockSentryService,
        },
      ],
    }).compile();

    service = module.get<ShutdownService>(ShutdownService);
  });

  describe('basic functionality', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should return initial shutdown state as false', () => {
      expect(service.getIsShuttingDown()).toBe(false);
    });

    it('should set http server without throwing', () => {
      const mockServer = { close: jest.fn() };
      expect(() => service.setHttpServer(mockServer as never)).not.toThrow();
    });

    it('should register shutdown callback without throwing', () => {
      const callback = async (): Promise<void> => {
        // noop
      };
      expect(() => service.registerShutdownCallback(callback)).not.toThrow();
    });
  });

  describe('shutdown methods', () => {
    it('should handle onModuleDestroy', async () => {
      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
      expect(service.getIsShuttingDown()).toBe(true);
    }, 15000); // Increase timeout to 15 seconds

    it('should handle beforeApplicationShutdown', async () => {
      await expect(
        service.beforeApplicationShutdown('test'),
      ).resolves.toBeUndefined();
      expect(service.getIsShuttingDown()).toBe(true);
    }, 15000); // Increase timeout to 15 seconds

    it('should prevent multiple shutdowns', async () => {
      await service.onModuleDestroy();
      const initialState = service.getIsShuttingDown();
      await service.onModuleDestroy();
      expect(service.getIsShuttingDown()).toBe(initialState);
    }, 15000); // Increase timeout to 15 seconds

    it('should handle HTTP server shutdown', async () => {
      const mockServer = {
        close: jest.fn((callback: (error?: Error) => void) => {
          // Simulate successful server close immediately
          callback();
        }),
      };

      service.setHttpServer(mockServer as never);
      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
      expect(mockServer.close).toHaveBeenCalled();
      expect(service.getIsShuttingDown()).toBe(true);
    }, 15000);

    it('should handle server close errors gracefully', async () => {
      const mockServer = {
        close: jest.fn((callback: (error?: Error) => void) => {
          // Simulate server close error immediately
          callback(new Error('Server close error'));
        }),
      };

      service.setHttpServer(mockServer as never);
      // Should not throw even if server close fails
      await expect(service.onModuleDestroy()).resolves.toBeUndefined();
      expect(service.getIsShuttingDown()).toBe(true);
    }, 15000);
  });
});
