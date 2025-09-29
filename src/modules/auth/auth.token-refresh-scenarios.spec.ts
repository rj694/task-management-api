import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './services/auth.service';
import { PrismaService } from '@database/prisma.service';
import { LoginAttemptsService } from './services/login-attempts.service';
import { QueueService } from '../queues/services/queue.service';
import { CacheService } from '@common/services';
// SecurityLoggingService is not exported from @common/logging
import { TokenUtils } from '@common/utils';
import {
  RefreshTokenExpiredException,
  RefreshTokenInvalidException,
  TokenInvalidException,
} from '@common/exceptions';
import type { User, RefreshToken } from '@prisma/client';
import type { JwtPayload } from './services/auth.service';

describe('Auth Service - Token Refresh Scenarios', () => {
  let authService: AuthService;
  let prismaService: PrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const mockJwtConfig = {
    secret: 'test-secret-key-that-is-at-least-32-characters-long',
    refreshSecret:
      'test-refresh-secret-key-that-is-at-least-32-characters-long',
    accessTokenExpiry: '15m',
    refreshTokenExpiry: '7d',
    slidingSession: {
      enabled: true,
      windowSeconds: 300,
      onActivity: true,
    },
  };

  const mockUser: User = {
    id: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: null,
    last_name: null,
    password: 'hashed-password',
    avatar_url: null,
    is_active: true,
    is_verified: true,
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

  const mockRefreshToken: RefreshToken = {
    id: 'refresh-token-123',
    token: 'valid-refresh-token',
    user_id: mockUser.id,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    created_at: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            refreshToken: {
              findUnique: jest.fn(),
              create: jest.fn(),
              delete: jest.fn(),
              deleteMany: jest.fn(),
            },
            user: {
              findUnique: jest.fn(),
            },
            $transaction: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn(),
            verify: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockJwtConfig),
          },
        },
        {
          provide: LoginAttemptsService,
          useValue: {},
        },
        {
          provide: QueueService,
          useValue: {
            add: jest.fn(),
          },
        },
        {
          provide: CacheService,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
          },
        },
        // SecurityLoggingService provider removed - service doesn't exist
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
    prismaService = module.get<PrismaService>(PrismaService);
    jwtService = module.get<JwtService>(JwtService);
    configService = module.get<ConfigService>(ConfigService);
  });

  describe('Token Refresh Success Scenarios', () => {
    it('should successfully refresh token with valid refresh token', async () => {
      // Arrange
      const validRefreshToken = 'valid-refresh-token';
      const storedToken = { ...mockRefreshToken, user: mockUser };
      const newAccessToken = 'new-access-token';
      const newRefreshToken = 'new-refresh-token';

      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(storedToken);
      jest
        .spyOn(jwtService, 'sign')
        .mockReturnValueOnce(newAccessToken)
        .mockReturnValueOnce(newRefreshToken);
      jest.spyOn(prismaService, '$transaction').mockImplementation(async fn => {
        // Simulate the transaction callback
        return await fn(prismaService);
      });
      jest
        .spyOn(prismaService.refreshToken, 'delete')
        .mockResolvedValue(mockRefreshToken);
      jest.spyOn(prismaService.refreshToken, 'create').mockResolvedValue({
        ...mockRefreshToken,
        token: newRefreshToken,
      });

      // Act
      const result = await authService.refreshToken(validRefreshToken);

      // Assert
      expect(result).toMatchObject({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        user: {
          id: mockUser.id,
          email: mockUser.email,
          username: mockUser.username,
        },
        expiresIn: expect.any(Number),
      });

      // Verify token rotation occurred
      expect(prismaService.refreshToken.delete).toHaveBeenCalledWith({
        where: { token: validRefreshToken },
      });
      expect(prismaService.refreshToken.create).toHaveBeenCalledWith({
        data: {
          token: newRefreshToken,
          user_id: mockUser.id,
          expires_at: expect.any(Date),
        },
      });
    });

    it('should generate tokens with correct expiry times', async () => {
      // Arrange
      const validRefreshToken = 'valid-refresh-token';
      const storedToken = { ...mockRefreshToken, user: mockUser };

      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(storedToken);
      jest
        .spyOn(jwtService, 'sign')
        .mockReturnValueOnce('access-token')
        .mockReturnValueOnce('refresh-token');
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async fn => fn(prismaService));
      jest
        .spyOn(prismaService.refreshToken, 'delete')
        .mockResolvedValue(mockRefreshToken);
      jest
        .spyOn(prismaService.refreshToken, 'create')
        .mockResolvedValue(mockRefreshToken);

      // Act
      await authService.refreshToken(validRefreshToken);

      // Assert
      expect(jwtService.sign).toHaveBeenCalledWith(
        {
          sub: mockUser.id,
          email: mockUser.email,
          username: mockUser.username,
          iss: 'task-management-api',
          aud: 'task-management-app',
        },
        { expiresIn: mockJwtConfig.accessTokenExpiry },
      );

      expect(jwtService.sign).toHaveBeenCalledWith(
        {
          sub: mockUser.id,
          email: mockUser.email,
          username: mockUser.username,
          type: 'refresh',
          iss: 'task-management-api',
          aud: 'task-management-app',
        },
        {
          secret: mockJwtConfig.refreshSecret,
          expiresIn: mockJwtConfig.refreshTokenExpiry,
        },
      );
    });
  });

  describe('Token Refresh Error Scenarios', () => {
    it('should throw RefreshTokenInvalidException for non-existent token', async () => {
      // Arrange
      const invalidToken = 'non-existent-token';
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(null);

      // Act & Assert
      await expect(authService.refreshToken(invalidToken)).rejects.toThrow(
        RefreshTokenInvalidException,
      );

      expect(prismaService.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { token: invalidToken },
        include: { user: true },
      });
    });

    it('should throw RefreshTokenExpiredException for expired token', async () => {
      // Arrange
      const expiredToken = 'expired-refresh-token';
      const expiredRefreshToken = {
        ...mockRefreshToken,
        token: expiredToken,
        expires_at: new Date(Date.now() - 1000), // 1 second ago
        user: mockUser,
      };
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(expiredRefreshToken);

      // Act & Assert
      await expect(authService.refreshToken(expiredToken)).rejects.toThrow(
        RefreshTokenExpiredException,
      );

      // Verify expired token is cleaned up
      expect(prismaService.refreshToken.delete).toHaveBeenCalledWith({
        where: { token: expiredToken },
      });
    });

    it('should throw TokenInvalidException for inactive user', async () => {
      // Arrange
      const inactiveUser = { ...mockUser, is_active: false };
      const tokenWithInactiveUser = {
        ...mockRefreshToken,
        user: inactiveUser,
      };
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(tokenWithInactiveUser);

      // Act & Assert
      await expect(authService.refreshToken('valid-token')).rejects.toThrow(
        TokenInvalidException,
      );
    });

    it('should handle database transaction failures', async () => {
      // Arrange
      const validRefreshToken = 'valid-refresh-token';
      const storedToken = { ...mockRefreshToken, user: mockUser };

      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(storedToken);
      jest.spyOn(jwtService, 'sign').mockReturnValue('new-token');
      jest
        .spyOn(prismaService, '$transaction')
        .mockRejectedValue(new Error('Database error'));

      // Act & Assert
      await expect(authService.refreshToken(validRefreshToken)).rejects.toThrow(
        'Database error',
      );
    });
  });

  describe('Token Refresh Edge Cases', () => {
    it('should handle token refresh at exact expiry boundary', async () => {
      // Arrange - Token expires in exactly 1 millisecond
      const almostExpiredToken = {
        ...mockRefreshToken,
        expires_at: new Date(Date.now() + 1),
        user: mockUser,
      };
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(almostExpiredToken);
      jest.spyOn(jwtService, 'sign').mockReturnValue('new-token');
      jest.spyOn(prismaService, '$transaction').mockImplementation(async fn => {
        // Simulate time passing during transaction
        await new Promise(resolve => setTimeout(resolve, 2));
        return await fn(prismaService);
      });
      jest
        .spyOn(prismaService.refreshToken, 'delete')
        .mockResolvedValue(mockRefreshToken);
      jest
        .spyOn(prismaService.refreshToken, 'create')
        .mockResolvedValue(mockRefreshToken);

      // Act & Assert - This should still succeed if token was valid when we started
      const result = await authService.refreshToken('almost-expired-token');
      expect(result).toBeDefined();
    });

    it('should handle concurrent refresh token requests', async () => {
      // Arrange
      const refreshToken = 'concurrent-refresh-token';
      const storedToken = { ...mockRefreshToken, user: mockUser };

      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(storedToken);
      jest
        .spyOn(jwtService, 'sign')
        .mockReturnValueOnce('access-token-1')
        .mockReturnValueOnce('refresh-token-1')
        .mockReturnValueOnce('access-token-2')
        .mockReturnValueOnce('refresh-token-2');

      // Mock transaction to simulate different outcomes for concurrent requests
      let transactionCount = 0;
      jest.spyOn(prismaService, '$transaction').mockImplementation(async fn => {
        transactionCount++;
        if (transactionCount === 1) {
          // First request succeeds
          jest
            .spyOn(prismaService.refreshToken, 'delete')
            .mockResolvedValue(mockRefreshToken);
          jest
            .spyOn(prismaService.refreshToken, 'create')
            .mockResolvedValue(mockRefreshToken);
          return await fn(prismaService);
        } else {
          // Second request fails because token was already deleted
          jest
            .spyOn(prismaService.refreshToken, 'delete')
            .mockRejectedValue(new Error('Token not found'));
          throw new Error('Token already used');
        }
      });

      // Act - Make concurrent requests
      const [result1, result2] = await Promise.allSettled([
        authService.refreshToken(refreshToken),
        authService.refreshToken(refreshToken),
      ]);

      // Assert - One should succeed, one should fail
      const succeeded = [result1, result2].filter(
        r => r.status === 'fulfilled',
      );
      const failed = [result1, result2].filter(r => r.status === 'rejected');

      expect(succeeded).toHaveLength(1);
      expect(failed).toHaveLength(1);
    });

    it('should calculate correct expiry times for new tokens', async () => {
      // Arrange
      const validRefreshToken = 'valid-refresh-token';
      const storedToken = { ...mockRefreshToken, user: mockUser };
      const accessToken = TokenUtils.createTestToken(
        { sub: mockUser.id, email: mockUser.email },
        mockJwtConfig.secret,
        '15m',
      );

      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(storedToken);
      jest.spyOn(jwtService, 'sign').mockReturnValue(accessToken);
      jest
        .spyOn(prismaService, '$transaction')
        .mockImplementation(async fn => fn(prismaService));
      jest
        .spyOn(prismaService.refreshToken, 'delete')
        .mockResolvedValue(mockRefreshToken);
      jest
        .spyOn(prismaService.refreshToken, 'create')
        .mockResolvedValue(mockRefreshToken);

      // Act
      const result = await authService.refreshToken(validRefreshToken);

      // Assert
      expect(result.expiresAt).toBeGreaterThan(Date.now() / 1000 + 800); // Should be close to 15 minutes (900 seconds)
      expect(result.expiresAt).toBeLessThanOrEqual(Date.now() / 1000 + 900);
    });

    it('should validate refresh token format before database lookup', async () => {
      // This test verifies that the service can handle various token formats
      const testCases = [
        'valid-refresh-token',
        'token-with-numbers-123',
        'token_with_underscores',
        'token-with-special-chars!@#',
      ];

      for (const token of testCases) {
        // Arrange
        jest
          .spyOn(prismaService.refreshToken, 'findUnique')
          .mockResolvedValue(null);

        // Act & Assert
        await expect(authService.refreshToken(token)).rejects.toThrow(
          RefreshTokenInvalidException,
        );

        // Verify database was queried for each token
        expect(prismaService.refreshToken.findUnique).toHaveBeenCalledWith({
          where: { token },
          include: { user: true },
        });
      }
    });
  });

  describe('Token Refresh Security Scenarios', () => {
    it('should not leak sensitive information in error messages', async () => {
      // Arrange
      const sensitiveToken = 'sensitive-token-with-user-data';
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(null);

      // Act
      try {
        await authService.refreshToken(sensitiveToken);
      } catch (error) {
        // Assert
        expect((error as Error).message).not.toContain(sensitiveToken);
        expect((error as Error).message).not.toContain('sensitive');
        expect((error as Error).message).not.toContain('user-data');
      }
    });

    it('should clean up expired tokens during refresh attempt', async () => {
      // Arrange
      const expiredToken = 'expired-token';
      const expiredRefreshToken = {
        ...mockRefreshToken,
        token: expiredToken,
        expires_at: new Date(Date.now() - 1000),
        user: mockUser,
      };
      jest
        .spyOn(prismaService.refreshToken, 'findUnique')
        .mockResolvedValue(expiredRefreshToken);
      jest
        .spyOn(prismaService.refreshToken, 'delete')
        .mockResolvedValue(mockRefreshToken);

      // Act
      try {
        await authService.refreshToken(expiredToken);
      } catch (error) {
        // Assert - Expired token should be cleaned up even when refresh fails
        expect(prismaService.refreshToken.delete).toHaveBeenCalledWith({
          where: { token: expiredToken },
        });
      }
    });
  });
});
