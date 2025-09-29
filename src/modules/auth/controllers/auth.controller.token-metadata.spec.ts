import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from '../services/auth.service';
import { SlidingSessionService } from '../services/sliding-session.service';
import { TokenUtils } from '@common/utils';
import type { Configuration } from '@config/configuration.interface';
import type { JwtPayload } from '../services/auth.service';

describe('AuthController - Token Metadata', () => {
  let controller: AuthController;
  let slidingSessionService: SlidingSessionService;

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

  const mockPayload: JwtPayload = {
    sub: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
  };

  beforeEach(async () => {
    // Set JWT_SECRET environment variable for testing
    process.env.JWT_SECRET = mockJwtConfig.secret;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            // Mock AuthService methods if needed
          },
        },
        {
          provide: SlidingSessionService,
          useValue: {
            getConfig: jest.fn().mockReturnValue({
              enabled: mockJwtConfig.slidingSession.enabled,
              windowSeconds: mockJwtConfig.slidingSession.windowSeconds,
              onActivity: mockJwtConfig.slidingSession.onActivity,
              accessTokenExpiry: mockJwtConfig.accessTokenExpiry,
            }),
            checkAndApplySliding: jest.fn().mockReturnValue({
              applied: false,
              reason: 'Token not within sliding window',
            }),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockJwtConfig),
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    slidingSessionService = module.get<SlidingSessionService>(
      SlidingSessionService,
    );
  });

  afterEach(() => {
    delete process.env.JWT_SECRET;
  });

  describe('getTokenMetadata', () => {
    it('should return token metadata for valid token', async () => {
      // Arrange
      const validToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '10m',
      );
      const mockRequest = {
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      } as any;

      // Act
      const result = await controller.getTokenMetadata(mockRequest);

      // Assert
      expect(result).toBeDefined();
      expect(result.isValid).toBe(true);
      expect(result.isExpired).toBe(false);
      expect(result.user.id).toBe(mockPayload.sub);
      expect(result.user.email).toBe(mockPayload.email);
      expect(result.user.username).toBe(mockPayload.username);
      expect(result.tokenType).toBe('Bearer');
      expect(result.slidingSession.enabled).toBe(true);
      expect(result.recommendations).toContain('Token is healthy');
    });

    it('should throw UnauthorizedException for missing authorization header', async () => {
      // Arrange
      const mockRequest = {
        headers: {},
      } as any;

      // Act & Assert
      await expect(controller.getTokenMetadata(mockRequest)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for invalid token format', async () => {
      // Arrange
      const mockRequest = {
        headers: {
          authorization: 'Invalid token format',
        },
      } as any;

      // Act & Assert
      await expect(controller.getTokenMetadata(mockRequest)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for invalid token', async () => {
      // Arrange
      const mockRequest = {
        headers: {
          authorization: 'Bearer invalid.token.here',
        },
      } as any;

      // Act & Assert
      await expect(controller.getTokenMetadata(mockRequest)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should indicate when token will expire soon', async () => {
      // Arrange - Create token expiring in 2 minutes (within 5-minute sliding window)
      const soonToExpireToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '2m',
      );
      const mockRequest = {
        headers: {
          authorization: `Bearer ${soonToExpireToken}`,
        },
      } as any;

      jest
        .spyOn(slidingSessionService, 'checkAndApplySliding')
        .mockReturnValue({
          applied: false,
          reason: 'Token within sliding window but sliding not applied',
        });

      // Act
      const result = await controller.getTokenMetadata(mockRequest);

      // Assert
      expect(result.willExpireSoon).toBe(true);
      expect(result.slidingSession.eligibleForSliding).toBe(true);
      expect(result.recommendations).toContain(
        'Token will expire soon - consider refreshing',
      );
    });

    it('should show sliding was applied when appropriate', async () => {
      // Arrange
      const soonToExpireToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '2m',
      );
      const mockRequest = {
        headers: {
          authorization: `Bearer ${soonToExpireToken}`,
        },
      } as any;

      jest
        .spyOn(slidingSessionService, 'checkAndApplySliding')
        .mockReturnValue({
          applied: true,
          reason: 'Token refreshed due to sliding session',
          newToken: 'new-refreshed-token',
        });

      // Act
      const result = await controller.getTokenMetadata(mockRequest);

      // Assert
      expect(result.willExpireSoon).toBe(true);
      expect(result.recommendations).toContain(
        'Token was automatically refreshed due to sliding session',
      );
    });

    it('should provide time until expiry in human-readable format', async () => {
      // Arrange
      const validToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '1h',
      );
      const mockRequest = {
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      } as any;

      // Act
      const result = await controller.getTokenMetadata(mockRequest);

      // Assert
      expect(result.timeUntilExpiry).toBeTruthy();
      expect(result.timeUntilExpiry).toMatch(/\d+m \d+s/); // Should be in format like "60m 0s"
      expect(result.expiresAt).toBeTruthy();
      expect(result.expiresIn).toBeGreaterThan(0);
    });
  });
});
