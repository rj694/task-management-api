import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';

import { PrismaService } from '@database';
import { QueueService } from '../../queues/services/queue.service';
import { AuthService, type JwtPayload } from './auth.service';
import { LoginAttemptsService } from './login-attempts.service';
import {
  SecurityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';
import type { User } from '@prisma/client';
import {
  createMockPrismaService,
  createMockUser,
  type MockPrismaService,
} from '@test/prisma-mock.factory';
import {
  createMockLoginAttemptsService,
  createMockSecurityLoggingService,
  createMockQueueService,
} from '@test/mock-factories';

// Mock uuid
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-token'),
}));

describe('AuthService - Cache Functionality', () => {
  let service: AuthService;
  let prismaService: MockPrismaService;
  let loginAttemptsService: jest.Mocked<LoginAttemptsService>;

  // Test data
  const mockUser: User = createMockUser({
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    password: 'hashed-password',
    is_active: true,

    email_notifications_enabled: true,

    notification_frequency: 'DAILY',

    reminder_hours_before: 24,

    daily_summary_time: '09:00',

    instant_task_assigned: true,

    instant_task_completed: false,

    instant_project_invitation: true,

    instant_task_comment: true,
  });

  const mockJwtPayload: JwtPayload = {
    sub: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
  };

  const mockCacheService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getOrSet: jest.fn(),
    delByPattern: jest.fn(),
    reset: jest.fn(),
    generateKey: jest.fn(),
    generateListKey: jest.fn(),
  };

  const mockCacheWarmingService = {
    registerStrategy: jest.fn(),
    registerStrategies: jest.fn(),
    unregisterStrategy: jest.fn(),
    warmCache: jest.fn(),
    warmKeys: jest.fn(),
    warmAfterInvalidation: jest.fn(),
    isCurrentlyWarming: jest.fn(),
    getRegisteredStrategies: jest.fn(),
    onApplicationBootstrap: jest.fn(),
  };

  beforeEach(async () => {
    const mockPrismaServiceInstance = createMockPrismaService();
    const mockQueueServiceInstance = createMockQueueService();
    const mockLoginAttemptsServiceInstance = createMockLoginAttemptsService();
    const mockSecurityLoggingServiceInstance =
      createMockSecurityLoggingService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: mockPrismaServiceInstance,
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mock-jwt-token'),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue({
              secret: 'test-jwt-secret',
              refreshSecret: 'test-refresh-secret',
              accessTokenExpiry: '15m',
              refreshTokenExpiry: '7d',
            }),
          },
        },
        {
          provide: QueueService,
          useValue: mockQueueServiceInstance,
        },
        {
          provide: LoginAttemptsService,
          useValue: mockLoginAttemptsServiceInstance,
        },
        {
          provide: SecurityLoggingService,
          useValue: mockSecurityLoggingServiceInstance,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: CacheWarmingService,
          useValue: mockCacheWarmingService,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prismaService = module.get(PrismaService);
    loginAttemptsService = module.get(LoginAttemptsService);

    // Reset all mocks
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('validateUser (cached)', () => {
    it('should use cache for user validation', async () => {
      // Mock cache service to return cached user
      mockCacheService.getOrSet.mockResolvedValue(mockUser);

      const result = await service.validateUser(mockJwtPayload);

      expect(result).toEqual(mockUser);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        expect.any(String), // cache key
        expect.any(Function), // factory function
        300, // TTL
      );

      // Verify cache key generation was called with correct parameters
      expect(mockCacheService.getOrSet.mock.calls[0][0]).toContain(mockUser.id);
    });

    it('should cache user on first validation (cache miss)', async () => {
      // Mock database query inside getOrSet factory
      prismaService.user.findUnique.mockResolvedValue(mockUser);

      // Mock getOrSet to call the factory function (cache miss scenario)
      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.validateUser(mockJwtPayload);

      expect(result).toEqual(mockUser);
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: mockJwtPayload.sub },
      });
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Function),
        300,
      );
    });

    it('should throw UnauthorizedException for non-existent user', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      await expect(service.validateUser(mockJwtPayload)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.validateUser(mockJwtPayload)).rejects.toThrow(
        'Invalid token',
      );
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      const inactiveUser = { ...mockUser, is_active: false };
      prismaService.user.findUnique.mockResolvedValue(inactiveUser);

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      await expect(service.validateUser(mockJwtPayload)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(service.validateUser(mockJwtPayload)).rejects.toThrow(
        'Invalid token',
      );
    });

    it('should use correct cache key format', async () => {
      mockCacheService.getOrSet.mockResolvedValue(mockUser);

      await service.validateUser(mockJwtPayload);

      // Verify the cache key includes the user ID
      const cacheKey = mockCacheService.getOrSet.mock.calls[0][0];
      expect(typeof cacheKey).toBe('string');
      expect(cacheKey).toBeTruthy();
    });

    it('should use correct TTL for user validation cache', async () => {
      mockCacheService.getOrSet.mockResolvedValue(mockUser);

      await service.validateUser(mockJwtPayload);

      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Function),
        300, // 5 minutes
      );
    });
  });

  describe('Cache warming on authentication', () => {
    beforeEach(async () => {
      // Mock required services for authentication flow
      prismaService.user.findUnique.mockResolvedValue(mockUser);
      prismaService.refreshToken.create.mockResolvedValue({
        id: 'refresh-token-id',
        token: 'mock-refresh-token',
        user_id: mockUser.id,
        expires_at: new Date(),
        created_at: new Date(),
        updated_at: new Date(),
        user: mockUser,
      });

      loginAttemptsService.checkLockoutStatus.mockResolvedValue({
        isLocked: false,
        remainingAttempts: 5,
        lockoutUntil: undefined,
        progressiveDelayMs: undefined,
      });

      loginAttemptsService.clearAttemptsOnSuccess.mockResolvedValue(undefined);

      // Mock password verification
      const argon2 = await import('argon2');
      jest.spyOn(argon2, 'verify').mockResolvedValue(true);
    });

    it('should trigger cache warming on successful login', async () => {
      const loginDto = {
        email: mockUser.email,
        password: 'correct-password',
      };

      mockCacheWarmingService.registerStrategies.mockResolvedValue(undefined);
      mockCacheWarmingService.warmKeys.mockResolvedValue({
        totalStrategies: 1,
        successful: 1,
        failed: 0,
        totalExecutionTime: 100,
        results: [],
      });

      const result = await service.login(loginDto);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('user');

      // Verify cache warming was triggered
      expect(mockCacheWarmingService.registerStrategies).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            key: expect.any(String),
            factory: expect.any(Function),
            ttl: 300,
            priority: 'high',
          }),
        ]),
      );

      expect(mockCacheWarmingService.warmKeys).toHaveBeenCalledWith([
        expect.any(String), // user cache key
      ]);
    });

    it('should register user cache warming strategy correctly', async () => {
      const loginDto = {
        email: mockUser.email,
        password: 'correct-password',
      };

      // Capture the strategies registered for cache warming
      let registeredStrategies: any[] = [];
      mockCacheWarmingService.registerStrategies.mockImplementation(
        strategies => {
          registeredStrategies = strategies;
        },
      );

      await service.login(loginDto);

      expect(registeredStrategies).toHaveLength(1);
      expect(registeredStrategies[0]).toMatchObject({
        key: expect.any(String),
        ttl: 300,
        priority: 'high',
      });

      // Test the factory function returns the user
      const factoryResult = await registeredStrategies[0].factory();
      expect(factoryResult).toEqual(mockUser);
    });

    it('should handle cache warming errors gracefully without breaking login', async () => {
      const loginDto = {
        email: mockUser.email,
        password: 'correct-password',
      };

      // Mock cache warming to fail
      mockCacheWarmingService.registerStrategies.mockRejectedValue(
        new Error('Cache warming failed'),
      );

      // Login should still succeed despite cache warming failure
      const result = await service.login(loginDto);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('user');
    });

    it('should not await cache warming to avoid blocking login response', async () => {
      const loginDto = {
        email: mockUser.email,
        password: 'correct-password',
      };

      // Mock slow cache warming
      mockCacheWarmingService.warmKeys.mockImplementation(
        () =>
          new Promise(resolve =>
            setTimeout(
              () =>
                resolve({
                  totalStrategies: 1,
                  successful: 1,
                  failed: 0,
                  totalExecutionTime: 1000,
                  results: [],
                }),
              1000,
            ),
          ),
      );

      const startTime = Date.now();
      const result = await service.login(loginDto);
      const endTime = Date.now();

      // Login should complete quickly even with slow cache warming
      expect(endTime - startTime).toBeLessThan(500);
      expect(result).toHaveProperty('accessToken');
    });
  });

  describe('Cache key generation', () => {
    it('should generate consistent cache keys for user validation', async () => {
      mockCacheService.getOrSet.mockResolvedValue(mockUser);

      // Call validateUser multiple times with same payload
      await service.validateUser(mockJwtPayload);
      await service.validateUser(mockJwtPayload);

      // Should use the same cache key both times
      expect(mockCacheService.getOrSet).toHaveBeenCalledTimes(2);
      const firstCallKey = mockCacheService.getOrSet.mock.calls[0][0];
      const secondCallKey = mockCacheService.getOrSet.mock.calls[1][0];
      expect(firstCallKey).toBe(secondCallKey);
    });

    it('should generate different cache keys for different users', async () => {
      const anotherPayload = { ...mockJwtPayload, sub: 'different-user-id' };
      const anotherUser = { ...mockUser, id: 'different-user-id' };

      mockCacheService.getOrSet
        .mockResolvedValueOnce(mockUser)
        .mockResolvedValueOnce(anotherUser);

      await service.validateUser(mockJwtPayload);
      await service.validateUser(anotherPayload);

      expect(mockCacheService.getOrSet).toHaveBeenCalledTimes(2);
      const firstCallKey = mockCacheService.getOrSet.mock.calls[0][0];
      const secondCallKey = mockCacheService.getOrSet.mock.calls[1][0];
      expect(firstCallKey).not.toBe(secondCallKey);
    });
  });

  describe('Performance benefits', () => {
    it('should skip database query on cache hit', async () => {
      // Mock cache hit
      mockCacheService.getOrSet.mockResolvedValue(mockUser);

      await service.validateUser(mockJwtPayload);

      // Database should not be queried when cache hits
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    });

    it('should query database only on cache miss', async () => {
      prismaService.user.findUnique.mockResolvedValue(mockUser);

      // Mock cache miss
      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      await service.validateUser(mockJwtPayload);

      // Database should be queried on cache miss
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: mockJwtPayload.sub },
      });
    });
  });
});
