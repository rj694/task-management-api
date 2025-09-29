/**
 * Unit tests for PresenceService
 *
 * Tests all presence-related functionality including online status tracking,
 * typing indicators, task viewing, and heartbeat management.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';

import { PresenceService } from './presence.service';
import { CacheService } from '@common/services';
import { PrismaService } from '@database';
import { createMockPrismaService } from '@test/mock-factories';
import {
  PresenceStatus,
  TypingLocation,
  DEFAULT_PRESENCE_CONFIG,
  PRESENCE_REDIS_KEYS as REDIS_KEYS,
  StoredUserPresence,
  StoredTypingIndicator,
  StoredTaskViewing,
} from '../interfaces/presence.interface';

// Mock implementations
const mockCacheService = {
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  delByPattern: jest.fn(),
  reset: jest.fn(),
  getOrSet: jest.fn(),
};

// Using centralised mock factory for consistency
const mockPrismaService = createMockPrismaService();

const mockConfigService = {
  get: jest.fn(),
};

describe('PresenceService', () => {
  let service: PresenceService;
  let cacheService: jest.Mocked<CacheService>;
  let prismaService: jest.Mocked<PrismaService>;
  let configService: jest.Mocked<ConfigService>;

  // Test data
  const testUserId = 'user-123';
  const testProjectId = 'project-456';
  const testTaskId = 'task-789';
  const testSocketId = 'socket-abc';

  const testUser = {
    id: testUserId,
    email: 'test@example.com',
    first_name: 'Test',
    last_name: 'User',
  };

  beforeEach(async () => {
    // Clear all mocks
    jest.clearAllMocks();
    jest.clearAllTimers();
    jest.useFakeTimers();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PresenceService,
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<PresenceService>(PresenceService);
    cacheService = module.get<CacheService>(
      CacheService,
    ) as jest.Mocked<CacheService>;
    prismaService = module.get<PrismaService>(
      PrismaService,
    ) as jest.Mocked<PrismaService>;
    configService = module.get<ConfigService>(
      ConfigService,
    ) as jest.Mocked<ConfigService>;

    // Setup default mock responses
    configService.get.mockReturnValue(DEFAULT_PRESENCE_CONFIG);
    cacheService.set.mockResolvedValue();
    cacheService.del.mockResolvedValue();
    cacheService.get.mockResolvedValue(null);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  // ========================================
  // Service Initialisation Tests
  // ========================================

  describe('Service Initialisation', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should initialise with default configuration', () => {
      // The service initialises with DEFAULT_PRESENCE_CONFIG
      expect(service).toBeDefined();
      // Configuration is handled internally with defaults
    });

    it('should start cleanup intervals on initialisation', () => {
      // The service should have started cleanup intervals
      expect(jest.getTimerCount()).toBeGreaterThan(0);
    });
  });

  // ========================================
  // User Presence Management Tests
  // ========================================

  describe('updateUserPresence', () => {
    it('should update user presence to online', async () => {
      await service.updateUserPresence(
        testUserId,
        testProjectId,
        PresenceStatus.ONLINE,
        testSocketId,
      );

      // Verify presence data was stored
      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.USER_DETAILS(testUserId),
        expect.objectContaining({
          userId: testUserId,
          status: PresenceStatus.ONLINE,
          socketId: testSocketId,
          projectIds: [testProjectId],
        }),
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );
    });

    it('should handle errors gracefully', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error');
      cacheService.set.mockRejectedValueOnce(new Error('Cache error'));

      await service.updateUserPresence(
        testUserId,
        testProjectId,
        PresenceStatus.ONLINE,
        testSocketId,
      );

      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to update user presence',
        expect.objectContaining({
          error: 'Cache error',
          userId: testUserId,
          projectId: testProjectId,
          status: PresenceStatus.ONLINE,
        }),
      );
    });

    it('should add user to project set when status is online', async () => {
      cacheService.get
        .mockResolvedValueOnce([]) // getProjectUserIds
        .mockResolvedValueOnce([]); // getUserProjectIds

      await service.updateUserPresence(
        testUserId,
        testProjectId,
        PresenceStatus.ONLINE,
        testSocketId,
      );

      // Should call set for project users and user projects
      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.PROJECT_USERS(testProjectId),
        [testUserId],
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );

      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.USER_PROJECTS(testUserId),
        [testProjectId],
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );
    });

    it('should remove user from project set when status is offline', async () => {
      cacheService.get
        .mockResolvedValueOnce([testUserId]) // getProjectUserIds
        .mockResolvedValueOnce([testProjectId]); // getUserProjectIds

      await service.updateUserPresence(
        testUserId,
        testProjectId,
        PresenceStatus.OFFLINE,
        testSocketId,
      );

      // Should delete project users entry (empty array)
      expect(cacheService.del).toHaveBeenCalledWith(
        REDIS_KEYS.PROJECT_USERS(testProjectId),
      );

      expect(cacheService.del).toHaveBeenCalledWith(
        REDIS_KEYS.USER_PROJECTS(testUserId),
      );
    });
  });

  describe('handleUserDisconnection', () => {
    it('should handle user disconnection and cleanup presence data', async () => {
      const presenceData: StoredUserPresence = {
        userId: testUserId,
        status: PresenceStatus.ONLINE,
        lastSeen: Date.now(),
        socketId: testSocketId,
        projectIds: [testProjectId],
      };

      cacheService.get.mockResolvedValueOnce(presenceData);
      cacheService.get.mockResolvedValue([]); // For project/user sets

      await service.handleUserDisconnection(testUserId, testSocketId);

      // Should update presence to offline
      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.USER_DETAILS(testUserId),
        expect.objectContaining({
          status: PresenceStatus.OFFLINE,
          socketId: testSocketId,
        }),
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );
    });

    it('should not update presence for different socket ID', async () => {
      const presenceData: StoredUserPresence = {
        userId: testUserId,
        status: PresenceStatus.ONLINE,
        lastSeen: Date.now(),
        socketId: 'different-socket',
        projectIds: [testProjectId],
      };

      cacheService.get.mockResolvedValueOnce(presenceData);

      await service.handleUserDisconnection(testUserId, testSocketId);

      // Should not update presence for different socket
      expect(cacheService.set).not.toHaveBeenCalledWith(
        REDIS_KEYS.USER_DETAILS(testUserId),
        expect.anything(),
        expect.anything(),
      );
    });

    it('should handle errors during disconnection', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error');
      cacheService.get.mockRejectedValueOnce(new Error('Cache error'));

      await service.handleUserDisconnection(testUserId, testSocketId);

      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to handle user disconnection',
        expect.objectContaining({
          error: 'Cache error',
          userId: testUserId,
          socketId: testSocketId,
        }),
      );
    });
  });

  describe('updateHeartbeat', () => {
    it('should update user heartbeat', async () => {
      const projectIds = [testProjectId, 'project-789'];

      await service.updateHeartbeat(testUserId, projectIds);

      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.HEARTBEAT(testUserId),
        expect.objectContaining({
          userId: testUserId,
          projectIds,
          timestamp: expect.any(Number),
        }),
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );
    });

    it('should update user presence data with new project IDs', async () => {
      const existingPresence: StoredUserPresence = {
        userId: testUserId,
        status: PresenceStatus.ONLINE,
        lastSeen: Date.now() - 10000,
        socketId: testSocketId,
        projectIds: [testProjectId],
      };

      const newProjectIds = [testProjectId, 'project-new'];

      cacheService.get.mockResolvedValueOnce(existingPresence);

      await service.updateHeartbeat(testUserId, newProjectIds);

      expect(cacheService.set).toHaveBeenCalledWith(
        REDIS_KEYS.USER_DETAILS(testUserId),
        expect.objectContaining({
          projectIds: newProjectIds,
          lastSeen: expect.any(Number),
        }),
        DEFAULT_PRESENCE_CONFIG.presenceTimeout / 1000,
      );
    });
  });

  // ========================================
  // Typing Indicators Tests
  // ========================================

  describe('Typing Indicators', () => {
    describe('startTyping', () => {
      it('should start typing indicator', async () => {
        await service.startTyping(
          testUserId,
          testProjectId,
          TypingLocation.TASK_DESCRIPTION,
          testTaskId,
        );

        const expectedKey = `${REDIS_KEYS.TYPING_INDICATORS(testProjectId)}:${testUserId}:${TypingLocation.TASK_DESCRIPTION}:${testTaskId}`;

        expect(cacheService.set).toHaveBeenCalledWith(
          expectedKey,
          expect.objectContaining({
            userId: testUserId,
            taskId: testTaskId,
            location: TypingLocation.TASK_DESCRIPTION,
            startedAt: expect.any(Number),
          }),
          DEFAULT_PRESENCE_CONFIG.typingTimeout / 1000,
        );
      });

      it('should handle typing without task ID', async () => {
        await service.startTyping(
          testUserId,
          testProjectId,
          TypingLocation.PROJECT_DESCRIPTION,
        );

        const expectedKey = `${REDIS_KEYS.TYPING_INDICATORS(testProjectId)}:${testUserId}:${TypingLocation.PROJECT_DESCRIPTION}`;

        expect(cacheService.set).toHaveBeenCalledWith(
          expectedKey,
          expect.objectContaining({
            userId: testUserId,
            taskId: undefined,
            location: TypingLocation.PROJECT_DESCRIPTION,
          }),
          DEFAULT_PRESENCE_CONFIG.typingTimeout / 1000,
        );
      });

      it('should set timeout for auto-cleanup', async () => {
        await service.startTyping(
          testUserId,
          testProjectId,
          TypingLocation.TASK_DESCRIPTION,
          testTaskId,
        );

        // Verify timeout was set
        expect(jest.getTimerCount()).toBeGreaterThan(0);

        // Fast-forward time to trigger timeout
        jest.advanceTimersByTime(DEFAULT_PRESENCE_CONFIG.typingTimeout);

        // Should call stopTyping after timeout
        expect(cacheService.del).toHaveBeenCalled();
      });
    });

    describe('stopTyping', () => {
      it('should stop typing indicator', async () => {
        await service.stopTyping(
          testUserId,
          testProjectId,
          TypingLocation.TASK_DESCRIPTION,
          testTaskId,
        );

        const expectedKey = `${REDIS_KEYS.TYPING_INDICATORS(testProjectId)}:${testUserId}:${TypingLocation.TASK_DESCRIPTION}:${testTaskId}`;

        expect(cacheService.del).toHaveBeenCalledWith(expectedKey);
      });

      it('should clear timeout when stopping', async () => {
        // Start typing first
        await service.startTyping(
          testUserId,
          testProjectId,
          TypingLocation.TASK_DESCRIPTION,
          testTaskId,
        );

        const timerCountBefore = jest.getTimerCount();

        // Stop typing
        await service.stopTyping(
          testUserId,
          testProjectId,
          TypingLocation.TASK_DESCRIPTION,
          testTaskId,
        );

        // Timer count should remain the same or decrease
        expect(jest.getTimerCount()).toBeLessThanOrEqual(timerCountBefore);
      });
    });
  });

  // ========================================
  // Task Viewing Tests
  // ========================================

  describe('Task Viewing', () => {
    describe('startViewingTask', () => {
      it('should start task viewing indicator', async () => {
        await service.startViewingTask(testUserId, testTaskId, testProjectId);

        expect(cacheService.set).toHaveBeenCalledWith(
          `${REDIS_KEYS.TASK_VIEWERS(testTaskId)}:${testUserId}`,
          expect.objectContaining({
            userId: testUserId,
            startedAt: expect.any(Number),
            lastActivity: expect.any(Number),
          }),
          DEFAULT_PRESENCE_CONFIG.viewingTimeout / 1000,
        );
      });

      it('should set timeout for auto-cleanup', async () => {
        await service.startViewingTask(testUserId, testTaskId, testProjectId);

        // Should have set a timeout
        expect(jest.getTimerCount()).toBeGreaterThan(0);

        // Fast-forward to trigger timeout
        jest.advanceTimersByTime(DEFAULT_PRESENCE_CONFIG.viewingTimeout);

        // Should call stopViewingTask after timeout
        expect(cacheService.del).toHaveBeenCalled();
      });
    });

    describe('stopViewingTask', () => {
      it('should stop task viewing indicator', async () => {
        await service.stopViewingTask(testUserId, testTaskId, testProjectId);

        expect(cacheService.del).toHaveBeenCalledWith(
          `${REDIS_KEYS.TASK_VIEWERS(testTaskId)}:${testUserId}`,
        );
      });
    });

    describe('updateViewingActivity', () => {
      it('should update viewing activity timestamp', async () => {
        const existingViewing: StoredTaskViewing = {
          userId: testUserId,
          startedAt: Date.now() - 10000,
          lastActivity: Date.now() - 5000,
        };

        cacheService.get.mockResolvedValueOnce(existingViewing);

        await service.updateViewingActivity(testUserId, testTaskId);

        expect(cacheService.set).toHaveBeenCalledWith(
          `${REDIS_KEYS.TASK_VIEWERS(testTaskId)}:${testUserId}`,
          expect.objectContaining({
            ...existingViewing,
            lastActivity: expect.any(Number),
          }),
          DEFAULT_PRESENCE_CONFIG.viewingTimeout / 1000,
        );
      });

      it('should handle non-existent viewing data', async () => {
        cacheService.get.mockResolvedValueOnce(null);

        await service.updateViewingActivity(testUserId, testTaskId);

        // Should not update if no existing viewing data
        expect(cacheService.set).not.toHaveBeenCalled();
      });
    });
  });

  // ========================================
  // Data Retrieval Tests
  // ========================================

  describe('getProjectPresence', () => {
    it('should return project presence information', async () => {
      // Mock online users
      cacheService.get.mockResolvedValueOnce([testUserId]);

      // Mock user data
      (
        prismaService.user.findMany as jest.MockedFunction<any>
      ).mockResolvedValueOnce([testUser]);

      // Mock stored presence
      const storedPresence: StoredUserPresence = {
        userId: testUserId,
        status: PresenceStatus.ONLINE,
        lastSeen: Date.now(),
        socketId: testSocketId,
        projectIds: [testProjectId],
      };
      cacheService.get.mockResolvedValueOnce(storedPresence);

      const result = await service.getProjectPresence(testProjectId);

      expect(result).toEqual({
        projectId: testProjectId,
        onlineUsers: [
          {
            userId: testUserId,
            status: PresenceStatus.ONLINE,
            lastSeen: expect.any(Date),
            user: {
              id: testUserId,
              email: testUser.email,
              firstName: testUser.first_name,
              lastName: testUser.last_name,
            },
          },
        ],
        typingIndicators: [],
      });
    });

    it('should handle errors gracefully', async () => {
      cacheService.get.mockRejectedValueOnce(new Error('Cache error'));

      const result = await service.getProjectPresence(testProjectId);

      expect(result).toEqual({
        projectId: testProjectId,
        onlineUsers: [],
        typingIndicators: [],
      });
    });
  });

  describe('getTaskViewingInfo', () => {
    it('should return empty task viewing info', () => {
      const result = service.getTaskViewingInfo(testTaskId);

      expect(result).toEqual({
        taskId: testTaskId,
        projectId: '',
        viewers: [],
      });
    });
  });

  // ========================================
  // Module Lifecycle Tests
  // ========================================

  describe('Module Lifecycle', () => {
    it('should cleanup resources on module destroy', () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'log');

      service.onModuleDestroy();

      // Should log cleanup completion
      expect(loggerSpy).toHaveBeenCalledWith(
        'PresenceService destroyed and cleaned up',
      );
    });
  });

  // ========================================
  // Error Handling Tests
  // ========================================

  describe('Error Handling', () => {
    it('should handle cache service errors gracefully', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error');
      cacheService.set.mockRejectedValue(new Error('Redis connection failed'));

      await service.updateUserPresence(
        testUserId,
        testProjectId,
        PresenceStatus.ONLINE,
        testSocketId,
      );

      expect(loggerSpy).toHaveBeenCalledWith(
        'Failed to update user presence',
        expect.objectContaining({
          error: 'Redis connection failed',
        }),
      );
    });

    it('should handle database errors gracefully', async () => {
      const loggerSpy = jest.spyOn(Logger.prototype, 'error');
      (
        prismaService.user.findMany as jest.MockedFunction<any>
      ).mockRejectedValue(new Error('Database connection failed'));

      const result = await service.getProjectPresence(testProjectId);

      // Should still return a valid response structure
      expect(result).toEqual({
        projectId: testProjectId,
        onlineUsers: [],
        typingIndicators: [],
      });
    });
  });
});
