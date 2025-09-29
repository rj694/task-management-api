import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@database';
import { CacheService } from '@common/services/cache.service';
import { SecurityLoggingService } from '@common/services/security-logging.service';
import { LoginAttemptsService, IdentifierType } from './login-attempts.service';

describe('LoginAttemptsService', () => {
  let service: LoginAttemptsService;
  let prismaService: {
    loginAttempt: {
      findUnique: jest.MockedFunction<any>;
      upsert: jest.MockedFunction<any>;
      update: jest.MockedFunction<any>;
      deleteMany: jest.MockedFunction<any>;
      count: jest.MockedFunction<any>;
    };
  };
  let cacheService: jest.Mocked<CacheService>;
  let configService: jest.Mocked<ConfigService>;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let securityLoggingService: jest.Mocked<SecurityLoggingService>;

  const mockConfig = {
    maxAttempts: 5,
    lockoutDurationMinutes: 15,
    resetWindowMinutes: 15,
    progressiveDelayMs: 2000,
    trackByEmail: true,
    trackByIp: true,
  };

  beforeEach(async () => {
    const mockPrismaService = {
      loginAttempt: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    const mockCacheService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
    };

    const mockConfigService = {
      get: jest.fn().mockImplementation((path: string) => {
        if (path === 'security.loginAttempts') {
          return mockConfig;
        }
        return null;
      }),
    };

    const mockSecurityLoggingService = {
      logAuthenticationFailure: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoginAttemptsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: CacheService, useValue: mockCacheService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: SecurityLoggingService,
          useValue: mockSecurityLoggingService,
        },
      ],
    }).compile();

    service = module.get<LoginAttemptsService>(LoginAttemptsService);
    prismaService = module.get(PrismaService);
    cacheService = module.get(CacheService);
    configService = module.get(ConfigService);
    securityLoggingService = module.get(SecurityLoggingService);

    jest.clearAllMocks();
  });

  describe('checkLockoutStatus', () => {
    it('should return unlocked status when no attempts recorded', async () => {
      cacheService.get.mockResolvedValue(null);

      prismaService.loginAttempt.findUnique.mockResolvedValue(null);

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result).toEqual({
        isLocked: false,
        remainingAttempts: 5,
      });
    });

    it('should return locked status when lockout is active', async () => {
      const lockoutUntil = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now
      const mockAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 5,
        last_attempt: new Date(),
        locked_until: lockoutUntil,
        created_at: new Date(),
        updated_at: new Date(),
      };

      cacheService.get.mockResolvedValue(mockAttempt);

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result.isLocked).toBe(true);
      expect(result.remainingAttempts).toBe(0);
      expect(result.lockoutUntil).toEqual(lockoutUntil);
    });

    it('should reset attempts when outside reset window', async () => {
      const oldAttemptTime = new Date(Date.now() - 20 * 60 * 1000); // 20 minutes ago
      const mockAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 3,
        last_attempt: oldAttemptTime,
        locked_until: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      cacheService.get.mockResolvedValue(mockAttempt);

      prismaService.loginAttempt.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result).toEqual({
        isLocked: false,
        remainingAttempts: 5,
      });

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalled();

      expect(cacheService.del).toHaveBeenCalled();
    });

    it('should calculate progressive delay for existing attempts', async () => {
      const mockAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 2,
        last_attempt: new Date(),
        locked_until: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      cacheService.get.mockResolvedValue(mockAttempt);

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result.isLocked).toBe(false);
      expect(result.remainingAttempts).toBe(3);
      expect(result.progressiveDelayMs).toBe(4000); // 2000 * 2^(2-1) = 4000
    });

    it('should return unlocked when tracking is disabled', async () => {
      const modifiedConfig = { ...mockConfig, trackByEmail: false };
      configService.get.mockReturnValue(modifiedConfig);

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result).toEqual({
        isLocked: false,
        remainingAttempts: 5,
      });

      expect(cacheService.get).not.toHaveBeenCalled();

      expect(prismaService.loginAttempt.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('recordFailedAttempt', () => {
    it('should record first failed attempt', async () => {
      const newAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 1,
        last_attempt: new Date(),
        locked_until: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      prismaService.loginAttempt.upsert.mockResolvedValue(newAttempt);

      const result = await service.recordFailedAttempt(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result.isLocked).toBe(false);
      expect(result.remainingAttempts).toBe(4);
      expect(result.progressiveDelayMs).toBe(2000);

      expect(prismaService.loginAttempt.upsert).toHaveBeenCalledWith({
        where: {
          identifier_identifier_type: {
            identifier: 'test@example.com',
            identifier_type: 'EMAIL',
          },
        },
        update: {
          failed_count: { increment: 1 },

          last_attempt: expect.any(Date),
        },
        create: {
          identifier: 'test@example.com',
          identifier_type: 'EMAIL',
          failed_count: 1,

          last_attempt: expect.any(Date),
        },
      });
    });

    it('should apply lockout after max attempts reached', async () => {
      const lockedAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 5,
        last_attempt: new Date(),
        locked_until: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const updatedAttempt = {
        ...lockedAttempt,
        locked_until: new Date(Date.now() + 15 * 60 * 1000),
      };

      prismaService.loginAttempt.upsert.mockResolvedValue(lockedAttempt);

      prismaService.loginAttempt.update.mockResolvedValue(updatedAttempt);

      const result = await service.recordFailedAttempt(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result.isLocked).toBe(true);
      expect(result.remainingAttempts).toBe(0);
      expect(result.lockoutUntil).toEqual(updatedAttempt.locked_until);

      expect(prismaService.loginAttempt.update).toHaveBeenCalledWith({
        where: { id: '1' },

        data: { locked_until: expect.any(Date) },
      });
    });

    it('should not record when tracking is disabled', async () => {
      const modifiedConfig = { ...mockConfig, trackByEmail: false };
      configService.get.mockReturnValue(modifiedConfig);

      const result = await service.recordFailedAttempt(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      expect(result).toEqual({
        isLocked: false,
        remainingAttempts: 5,
      });

      expect(prismaService.loginAttempt.upsert).not.toHaveBeenCalled();
    });
  });

  describe('clearAttemptsOnSuccess', () => {
    it('should clear both email and IP attempts', async () => {
      prismaService.loginAttempt.deleteMany.mockResolvedValue({ count: 2 });

      await service.clearAttemptsOnSuccess('test@example.com', '192.168.1.1');

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalledTimes(2);

      expect(cacheService.del).toHaveBeenCalledTimes(2);
    });

    it('should only clear email attempts when IP not provided', async () => {
      prismaService.loginAttempt.deleteMany.mockResolvedValue({ count: 1 });

      await service.clearAttemptsOnSuccess('test@example.com');

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalledTimes(1);

      expect(cacheService.del).toHaveBeenCalledTimes(1);
    });

    it('should respect tracking configuration', async () => {
      const modifiedConfig = { ...mockConfig, trackByIp: false };
      configService.get.mockReturnValue(modifiedConfig);

      prismaService.loginAttempt.deleteMany.mockResolvedValue({ count: 1 });

      await service.clearAttemptsOnSuccess('test@example.com', '192.168.1.1');

      // Only email attempts should be cleared

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalledTimes(1);

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalledWith({
        where: {
          identifier: 'test@example.com',
          identifier_type: 'EMAIL',
        },
      });
    });
  });

  describe('cleanupExpiredLockouts', () => {
    it('should remove expired lockouts and old attempts', async () => {
      prismaService.loginAttempt.deleteMany.mockResolvedValue({ count: 5 });

      const result = await service.cleanupExpiredLockouts();

      expect(result).toBe(5);

      expect(prismaService.loginAttempt.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [
            {
              locked_until: {
                lt: expect.any(Date),
              },
            },
            {
              locked_until: null,
              updated_at: {
                lt: expect.any(Date),
              },
            },
          ],
        },
      });
    });
  });

  describe('getAttemptStatistics', () => {
    it('should return comprehensive statistics', async () => {
      prismaService.loginAttempt.count

        .mockResolvedValueOnce(10) // totalLocked

        .mockResolvedValueOnce(7) // lockedEmails

        .mockResolvedValueOnce(3) // lockedIps

        .mockResolvedValueOnce(25); // recentFailures

      const result = await service.getAttemptStatistics();

      expect(result).toEqual({
        totalLocked: 10,
        lockedEmails: 7,
        lockedIps: 3,
        recentFailures: 25,
      });
    });
  });

  describe('progressive delay', () => {
    it('should apply progressive delay through lockout status', async () => {
      const mockAttempt = {
        id: '1',
        identifier: 'test@example.com',
        identifier_type: 'EMAIL',
        failed_count: 2,
        last_attempt: new Date(),
        locked_until: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      cacheService.get.mockResolvedValue(mockAttempt);

      const result = await service.checkLockoutStatus(
        'test@example.com',
        IdentifierType.EMAIL,
      );

      // Should have progressive delay for 2 attempts: 2000 * 2^(2-1) = 4000ms
      expect(result.progressiveDelayMs).toBe(4000);
    });
  });
});
