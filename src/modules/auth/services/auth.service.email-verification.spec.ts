import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '@database';
import { QueueService } from '../../queues/services/queue.service';
import { LoginAttemptsService } from './login-attempts.service';
import {
  SecurityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';
import {
  createMockCacheService,
  createMockCacheWarmingService,
} from '@test/mock-factories';
import type { User, EmailVerificationToken } from '@prisma/client';

describe('AuthService - Email Verification', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let queueService: QueueService;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let configService: ConfigService;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let cacheService: jest.Mocked<CacheService>;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let cacheWarmingService: jest.Mocked<CacheWarmingService>;

  const mockUser: User = {
    id: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: false,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
    email_notifications_enabled: true,
    notification_frequency: 'DAILY',
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockVerificationToken: EmailVerificationToken & { user: User } = {
    id: 'token-123',
    token: 'verification-token-uuid',
    user_id: 'user-123',
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours from now
    created_at: new Date(),
    user: mockUser,
  };

  beforeEach(async () => {
    const mockCacheServiceInstance = createMockCacheService();
    const mockCacheWarmingServiceInstance = createMockCacheWarmingService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: {
              findFirst: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
              update: jest.fn(),
            },
            emailVerificationToken: {
              findUnique: jest.fn(),
              create: jest.fn(),
              delete: jest.fn(),
              deleteMany: jest.fn(),
            },
            refreshToken: {
              create: jest.fn(),
            },
            $transaction: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mock-jwt-token'),
            verify: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              const config: Record<string, any> = {
                jwt: {
                  secret: 'test-secret',
                  refreshSecret: 'test-refresh-secret',
                  accessTokenExpiry: '15m',
                  refreshTokenExpiry: '7d',
                },
                app: {
                  frontendUrl: 'http://localhost:3001',
                },
                email: {
                  enabled: true, // Enable email for these verification tests
                },
              };

              return config[key];
            }),
          },
        },
        {
          provide: QueueService,
          useValue: {
            addEmailJob: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: LoginAttemptsService,
          useValue: {
            checkEmailAttempts: jest.fn().mockResolvedValue({
              isLocked: false,
              remainingAttempts: 5,
              lockoutUntil: undefined,
              progressiveDelayMs: undefined,
            }),
            checkIpAttempts: jest.fn().mockResolvedValue({
              isLocked: false,
              remainingAttempts: 10,
              lockoutUntil: undefined,
              progressiveDelayMs: undefined,
            }),
            recordFailedAttemptForEmail: jest.fn().mockResolvedValue(undefined),
            recordFailedAttemptForIp: jest.fn().mockResolvedValue(undefined),
            clearAttemptsOnSuccess: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: SecurityLoggingService,
          useValue: {
            logSecurityEvent: jest.fn(),
            logAuthAttempt: jest.fn(),
            logDataAccess: jest.fn(),
            logSystemEvent: jest.fn(),
          },
        },
        {
          provide: CacheService,
          useValue: mockCacheServiceInstance,
        },
        {
          provide: CacheWarmingService,
          useValue: mockCacheWarmingServiceInstance,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    queueService = module.get<QueueService>(QueueService);
    configService = module.get<ConfigService>(ConfigService);
    cacheService = module.get(CacheService);
    cacheWarmingService = module.get(CacheWarmingService);

    // Mock CacheService static method
    jest
      .spyOn(CacheService, 'generateKey')
      .mockImplementation((entityType: string, id: string, suffix?: string) => {
        const parts = [entityType, id];
        if (suffix) {
          parts.push(suffix);
        }
        return parts.join(':');
      });
  });

  describe('Registration with Email Verification', () => {
    it('should create verification token when registering a new user', async () => {
      const registerDto = {
        email: 'new@example.com',
        password: 'Password123!',
        first_name: 'New',
        last_name: 'User',
      };

      (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
      // eslint-disable-next-line @typescript-eslint/require-await
      (prisma.$transaction as jest.Mock).mockImplementation(async callback => {
        const mockTx = {
          user: {
            create: jest.fn().mockResolvedValue({
              ...mockUser,
              email: registerDto.email,
              firstName: registerDto.first_name,
              lastName: registerDto.last_name,
            }),
          },
          emailVerificationToken: {
            create: jest.fn().mockResolvedValue(mockVerificationToken),
          },
          refreshToken: {
            create: jest.fn(),
          },
        };

        return callback(mockTx);
      });

      const result = await service.register(registerDto);

      expect(result.user.email).toBe(registerDto.email);

      expect(queueService.addEmailJob).toHaveBeenCalledWith(
        expect.objectContaining({
          to: registerDto.email,
          subject: 'Verify your email address',
          template: 'email-verification',

          context: expect.objectContaining({
            first_name: registerDto.first_name,

            verificationUrl: expect.stringContaining(
              '/auth/verify-email?token=',
            ),
            expiresIn: '24 hours',
          }),
        }),
      );
    });
  });

  describe('verifyEmail', () => {
    it('should verify email successfully with valid token', async () => {
      (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValue(
        mockVerificationToken,
      );
      // eslint-disable-next-line @typescript-eslint/require-await
      (prisma.$transaction as jest.Mock).mockImplementation(async callback => {
        const mockTx = {
          user: {
            update: jest.fn().mockResolvedValue({
              ...mockUser,
              isVerified: true,
            }),
          },
          emailVerificationToken: {
            delete: jest.fn(),
          },
        };

        return callback(mockTx);
      });

      const result = await service.verifyEmail({
        token: 'verification-token-uuid',
      });

      expect(result.message).toBe('Email verified successfully');

      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid token', async () => {
      (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValue(
        null,
      );

      await expect(
        service.verifyEmail({ token: 'invalid-token' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for expired token', async () => {
      const expiredToken = {
        ...mockVerificationToken,
        expires_at: new Date(Date.now() - 1000), // Expired
      };
      (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValue(
        expiredToken,
      );

      await expect(
        service.verifyEmail({ token: 'verification-token-uuid' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should return already verified message if email is already verified', async () => {
      const verifiedUser = { ...mockUser, is_verified: true };
      const tokenWithVerifiedUser = {
        ...mockVerificationToken,
        user: verifiedUser,
      };
      (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValue(
        tokenWithVerifiedUser,
      );

      const result = await service.verifyEmail({
        token: 'verification-token-uuid',
      });

      expect(result.message).toBe('Email already verified');

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('resendVerificationEmail', () => {
    it('should resend verification email successfully', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);
      (prisma.$transaction as jest.Mock).mockImplementation(async callback => {
        const mockTx = {
          emailVerificationToken: {
            deleteMany: jest.fn(),
            create: jest.fn().mockResolvedValue(mockVerificationToken),
          },
        };

        await callback(mockTx);
      });

      const result = await service.resendVerificationEmail({
        email: 'test@example.com',
      });

      expect(result.message).toBe('Verification email sent successfully');

      expect(queueService.addEmailJob).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'test@example.com',
          subject: 'Verify your email address',
          template: 'email-verification',
        }),
      );
    });

    it('should throw NotFoundException for non-existent user', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.resendVerificationEmail({ email: 'nonexistent@example.com' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if email is already verified', async () => {
      const verifiedUser = { ...mockUser, is_verified: true };
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(verifiedUser);

      await expect(
        service.resendVerificationEmail({ email: 'test@example.com' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should delete existing tokens before creating new one', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const deleteManySpy = jest.fn();
      const createSpy = jest.fn().mockResolvedValue(mockVerificationToken);

      (prisma.$transaction as jest.Mock).mockImplementation(async callback => {
        const mockTx = {
          emailVerificationToken: {
            deleteMany: deleteManySpy,
            create: createSpy,
          },
        };

        await callback(mockTx);
      });

      await service.resendVerificationEmail({ email: 'test@example.com' });

      expect(deleteManySpy).toHaveBeenCalledWith({
        where: { user_id: mockUser.id },
      });
      expect(createSpy).toHaveBeenCalled();
    });
  });
});
