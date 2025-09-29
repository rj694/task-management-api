import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SlidingSessionService } from './sliding-session.service';
import { TokenUtils } from '@common/utils';
import type { Configuration } from '@config/configuration.interface';
import type { JwtPayload } from './auth.service';

describe('SlidingSessionService', () => {
  let service: SlidingSessionService;
  let jwtService: JwtService;
  let configService: ConfigService<Configuration>;

  const mockJwtConfig = {
    secret: 'test-secret-key-that-is-at-least-32-characters-long',
    refreshSecret:
      'test-refresh-secret-key-that-is-at-least-32-characters-long',
    accessTokenExpiry: '15m',
    refreshTokenExpiry: '7d',
    slidingSession: {
      enabled: true,
      windowSeconds: 300, // 5 minutes
      onActivity: true,
    },
  };

  const mockPayload: JwtPayload = {
    sub: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SlidingSessionService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(mockJwtConfig),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<SlidingSessionService>(SlidingSessionService);
    jwtService = module.get<JwtService>(JwtService);
    configService = module.get<ConfigService<Configuration>>(ConfigService);
  });

  describe('checkAndApplySliding', () => {
    it('should return false when sliding sessions are disabled', async () => {
      // Arrange
      const validToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '5m',
      );
      const disabledConfig = {
        ...mockJwtConfig,
        slidingSession: { ...mockJwtConfig.slidingSession, enabled: false },
      };

      // Create new service instance with disabled config
      const moduleWithDisabledConfig = await Test.createTestingModule({
        providers: [
          SlidingSessionService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn().mockReturnValue(disabledConfig),
            },
          },
          {
            provide: JwtService,
            useValue: {
              sign: jest.fn(),
            },
          },
        ],
      }).compile();

      const disabledService =
        moduleWithDisabledConfig.get<SlidingSessionService>(
          SlidingSessionService,
        );

      // Act
      const result = disabledService.checkAndApplySliding(validToken);

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('disabled');
    });

    it('should return false for invalid token', () => {
      // Arrange
      const invalidToken = 'invalid.token.here';

      // Act
      const result = service.checkAndApplySliding(invalidToken);

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('invalid');
    });

    it('should return false when activity is required but not provided', () => {
      // Arrange
      const validToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '10m',
      );

      // Act
      const result = service.checkAndApplySliding(validToken, false);

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('activity');
    });

    it('should return false for expired token', () => {
      // Arrange
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        mockJwtConfig.secret,
      );

      // Act
      const result = service.checkAndApplySliding(expiredToken);

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('expired');
    });

    it('should return false when token is not within sliding window', () => {
      // Arrange - Create token with 10 minutes left (outside 5-minute window)
      const longLivedToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '10m',
      );

      // Act
      const result = service.checkAndApplySliding(longLivedToken);

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('outside sliding window');
    });

    it('should apply sliding when token is within window', () => {
      // Arrange - Create token with 2 minutes left (within 5-minute window)
      const soonToExpireToken = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '2m',
      );
      const newToken = 'new-refreshed-token';

      jest.spyOn(jwtService, 'sign').mockReturnValue(newToken);

      // Act
      const result = service.checkAndApplySliding(soonToExpireToken);

      // Assert
      expect(result.applied).toBe(true);
      expect(result.newToken).toBe(newToken);
      expect(result.reason).toContain('refreshed');
      expect(jwtService.sign).toHaveBeenCalledWith(
        {
          sub: mockPayload.sub,
          email: mockPayload.email,
          username: mockPayload.username,
          iss: 'task-management-api',
          aud: 'task-management-app',
        },
        { expiresIn: mockJwtConfig.accessTokenExpiry },
      );
    });
  });

  describe('getConfig', () => {
    it('should return current sliding session configuration', () => {
      // Act
      const config = service.getConfig();

      // Assert
      expect(config).toEqual({
        enabled: mockJwtConfig.slidingSession.enabled,
        windowSeconds: mockJwtConfig.slidingSession.windowSeconds,
        onActivity: mockJwtConfig.slidingSession.onActivity,
        accessTokenExpiry: mockJwtConfig.accessTokenExpiry,
      });
    });
  });

  describe('isUserActivity', () => {
    it('should return false for passive endpoints', () => {
      expect(service.isUserActivity('GET', '/health')).toBe(false);
      expect(service.isUserActivity('GET', '/docs')).toBe(false);
      expect(service.isUserActivity('GET', '/metrics')).toBe(false);
      expect(service.isUserActivity('GET', '/status')).toBe(false);
    });

    it('should return true for active endpoints', () => {
      expect(service.isUserActivity('GET', '/api/v1/users')).toBe(true);
      expect(service.isUserActivity('POST', '/api/v1/tasks')).toBe(true);
      expect(service.isUserActivity('PUT', '/api/v1/projects/123')).toBe(true);
      expect(service.isUserActivity('DELETE', '/api/v1/tasks/456')).toBe(true);
    });

    it('should return true for non-GET methods on any endpoint', () => {
      expect(service.isUserActivity('POST', '/health')).toBe(true);
      expect(service.isUserActivity('PUT', '/metrics')).toBe(true);
      expect(service.isUserActivity('DELETE', '/status')).toBe(true);
    });
  });
});
