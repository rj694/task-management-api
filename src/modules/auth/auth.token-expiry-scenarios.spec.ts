import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TokenUtils } from '../../common/utils/token.utils';
import { SlidingSessionService } from './services/sliding-session.service';
import type { User, RefreshToken } from '@prisma/client';
import type { JwtPayload } from './services/auth.service';

describe('Token Expiry Scenarios', () => {
  let slidingSessionService: SlidingSessionService;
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
      windowSeconds: 300, // 5 minutes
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
    is_verified: true,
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

  const mockPayload: JwtPayload = {
    sub: mockUser.id,
    email: mockUser.email,
    username: mockUser.username ?? undefined,
    iss: 'task-management-api',
    aud: 'task-management-app',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SlidingSessionService,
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
            get: jest.fn((key: string) => {
              if (key === 'jwt') return mockJwtConfig;
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    slidingSessionService = module.get<SlidingSessionService>(
      SlidingSessionService,
    );
    jwtService = module.get<JwtService>(JwtService);
    configService = module.get<ConfigService>(ConfigService);
  });

  describe('Access Token Expiry Scenarios', () => {
    it('should detect tokens within sliding session window', () => {
      // Arrange - Create token that expires in 3 minutes (within 5-minute sliding window)
      const tokenExpiringInWindow = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '3m',
      );

      // Act
      const validation = TokenUtils.validateToken(
        tokenExpiringInWindow,
        mockJwtConfig.secret,
      );
      const willExpireSoon = TokenUtils.willExpireSoon(
        tokenExpiringInWindow,
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(true);
      expect(validation.isExpired).toBe(false);
      expect(willExpireSoon).toBe(true);
    });

    it('should detect tokens outside sliding session window', () => {
      // Arrange - Create token that expires in 10 minutes (outside 5-minute sliding window)
      const tokenExpiringLater = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '10m',
      );

      // Act
      const validation = TokenUtils.validateToken(
        tokenExpiringLater,
        mockJwtConfig.secret,
      );
      const willExpireSoon = TokenUtils.willExpireSoon(
        tokenExpiringLater,
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(true);
      expect(validation.isExpired).toBe(false);
      expect(willExpireSoon).toBe(false);
    });

    it('should detect recently expired tokens', () => {
      // Arrange - Create token that expired 30 seconds ago
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '30s',
      );

      // Act
      const validation = TokenUtils.validateToken(
        expiredToken,
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(false);
      expect(validation.isExpired).toBe(true);
      expect(validation.error).toContain('expired');
    });

    it('should detect tokens expired well in the past', () => {
      // Arrange - Create token that expired 2 hours ago
      const longExpiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '2h',
      );

      // Act
      const validation = TokenUtils.validateToken(
        longExpiredToken,
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(false);
      expect(validation.isExpired).toBe(true);
      expect(validation.error).toContain('expired');
    });

    it('should calculate correct time until expiry', () => {
      // Arrange - Create token that expires in exactly 5 minutes
      const tokenExpiring = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '5m',
      );

      // Act
      const payload = TokenUtils.decodeToken(tokenExpiring);
      const timeUntilExpiry = payload
        ? payload.exp! - Math.floor(Date.now() / 1000)
        : 0;

      // Assert
      expect(timeUntilExpiry).toBeGreaterThan(280); // Should be close to 300 seconds (5 minutes)
      expect(timeUntilExpiry).toBeLessThanOrEqual(300);
    });

    it('should return negative time for expired tokens', () => {
      // Arrange - Create token that expired 1 minute ago
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '1m',
      );

      // Act
      const payload = TokenUtils.decodeToken(expiredToken);
      const timeUntilExpiry = payload
        ? payload.exp! - Math.floor(Date.now() / 1000)
        : 0;

      // Assert
      expect(timeUntilExpiry).toBeLessThan(0);
    });
  });

  describe('Sliding Session Expiry Interactions', () => {
    it('should apply sliding session to token within window', () => {
      // Arrange - Token expires in 3 minutes (within 5-minute window)
      const tokenInWindow = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '3m',
      );

      // Act
      const result = slidingSessionService.checkAndApplySliding(
        tokenInWindow,
        true,
      );

      // Assert
      expect(result.applied).toBe(true);
      expect(result.newToken).toBeDefined();
      expect(result.reason).toContain('applied');
    });

    it('should not apply sliding session to token outside window', () => {
      // Arrange - Token expires in 10 minutes (outside 5-minute window)
      const tokenOutsideWindow = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '10m',
      );

      // Act
      const result = slidingSessionService.checkAndApplySliding(
        tokenOutsideWindow,
        true,
      );

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('outside sliding window');
    });

    it('should not apply sliding session to expired token', () => {
      // Arrange - Expired token
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '1m',
      );

      // Act
      const result = slidingSessionService.checkAndApplySliding(
        expiredToken,
        true,
      );

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toContain('expired');
    });

    it('should handle sliding session with disabled configuration', () => {
      // Arrange - Mock disabled sliding session
      const disabledConfig = {
        ...mockJwtConfig,
        slidingSession: {
          enabled: false,
          windowSeconds: 300,
          onActivity: true,
        },
      };
      jest.spyOn(configService, 'get').mockReturnValue(disabledConfig);

      const tokenInWindow = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '3m',
      );

      // Act
      const result = slidingSessionService.checkAndApplySliding(
        tokenInWindow,
        true,
      );

      // Assert
      expect(result.applied).toBe(false);
      expect(result.reason).toBe('Sliding sessions are disabled');
    });
  });

  describe('Token Expiry Edge Cases', () => {
    it('should handle token with malformed expiry claim', () => {
      // Arrange - Create token payload with invalid exp claim
      const malformedPayload = {
        ...mockPayload,
        exp: NaN,
      };

      // Mock jwtService.verify to return malformed payload
      jest.spyOn(jwtService, 'verify').mockReturnValue(malformedPayload);

      // Act
      const validation = TokenUtils.validateToken(
        'mock-token',
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(false);
      expect(validation.error).toContain('Invalid expiry');
    });

    it('should handle token with no expiry claim', () => {
      // Arrange - Create token payload without exp claim
      const payloadWithoutExp = {
        sub: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        // No exp claim
      };

      // Mock jwtService.verify to return payload without exp
      jest.spyOn(jwtService, 'verify').mockReturnValue(payloadWithoutExp);

      // Act
      const validation = TokenUtils.validateToken(
        'mock-token',
        mockJwtConfig.secret,
      );

      // Assert
      expect(validation.isValid).toBe(false);
      expect(validation.error).toContain('No expiry');
    });

    it('should handle token expiry during sliding session application', () => {
      // Arrange - Token that expires during processing
      let tokenHasExpired = false;
      const tokenExpiringDuringProcess = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '100ms', // Very short expiry
      );

      // Act - Wait for token to expire, then try to apply sliding
      setTimeout(() => {
        tokenHasExpired = true;
      }, 150);

      return new Promise<void>(resolve => {
        setTimeout(() => {
          const result = slidingSessionService.checkAndApplySliding(
            tokenExpiringDuringProcess,
            true,
          );

          // Assert
          expect(tokenHasExpired).toBe(true);
          expect(result.applied).toBe(false);
          expect(result.reason).toContain('expired');
          resolve();
        }, 200);
      });
    });

    it('should calculate accurate expiry times across timezone boundaries', () => {
      // Arrange - Create tokens at different times
      const now = new Date();
      const utcToken = TokenUtils.createTestToken(
        { ...mockPayload, iat: Math.floor(now.getTime() / 1000) },
        mockJwtConfig.secret,
        '15m',
      );

      // Act
      const payload = TokenUtils.decodeToken(utcToken);
      const timeUntilExpiry = payload
        ? payload.exp! - Math.floor(Date.now() / 1000)
        : 0;

      // Assert - Should be close to 15 minutes regardless of timezone
      expect(timeUntilExpiry).toBeGreaterThan(880); // 14 minutes 40 seconds
      expect(timeUntilExpiry).toBeLessThanOrEqual(900); // 15 minutes
    });

    it('should handle concurrent expiry checks correctly', async () => {
      // Arrange - Token that expires soon
      const tokenExpiringSoon = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '2s', // 2 seconds
      );

      // Act - Make multiple concurrent expiry checks
      const promises = Array.from({ length: 5 }, () =>
        Promise.resolve(
          TokenUtils.willExpireSoon(tokenExpiringSoon, mockJwtConfig.secret),
        ),
      );

      const results = await Promise.all(promises);

      // Assert - All should return consistent results
      expect(results.every(result => result === true)).toBe(true);
    });

    it('should handle system clock adjustments gracefully', () => {
      // This test verifies robustness against system time changes
      // In practice, this would be more complex to test, but we can verify
      // that our expiry logic doesn't break with edge case timestamps

      // Arrange - Token with far future expiry
      const farFuturePayload = {
        ...mockPayload,
        exp: Math.floor(Date.now() / 1000) + 315360000, // 10 years
      };

      // Mock jwtService.verify to return far future payload
      jest.spyOn(jwtService, 'verify').mockReturnValue(farFuturePayload);

      const farFutureToken = 'mock-far-future-token';

      // Act
      const validation = TokenUtils.validateToken(
        farFutureToken,
        mockJwtConfig.secret,
      );
      const payload = TokenUtils.decodeToken(farFutureToken);
      const timeUntilExpiry = payload
        ? payload.exp! - Math.floor(Date.now() / 1000)
        : 0;

      // Assert
      expect(validation.isValid).toBe(true);
      expect(validation.isExpired).toBe(false);
      expect(timeUntilExpiry).toBeGreaterThan(0);
    });
  });

  describe('Token Expiry Performance', () => {
    it('should validate expiry efficiently for large numbers of tokens', () => {
      // Arrange - Create multiple tokens
      const tokens = Array.from({ length: 1000 }, (_, i) =>
        TokenUtils.createTestToken(
          { ...mockPayload, sub: `user-${i}` },
          mockJwtConfig.secret,
          '15m',
        ),
      );

      // Act - Time the validation
      const startTime = performance.now();
      const results = tokens.map(token =>
        TokenUtils.validateToken(token, mockJwtConfig.secret),
      );
      const endTime = performance.now();

      // Assert - Should complete quickly (less than 1 second for 1000 tokens)
      expect(endTime - startTime).toBeLessThan(1000);
      expect(results.every(result => result.isValid)).toBe(true);
    });

    it('should handle expiry calculation efficiently', () => {
      // Arrange - Create token
      const token = TokenUtils.createTestToken(
        mockPayload,
        mockJwtConfig.secret,
        '15m',
      );

      // Act - Time multiple expiry calculations
      const startTime = performance.now();
      for (let i = 0; i < 10000; i++) {
        const payload = TokenUtils.decodeToken(token);
        if (payload) {
          const timeUntilExpiry = payload.exp! - Math.floor(Date.now() / 1000);
        }
      }
      const endTime = performance.now();

      // Assert - Should be very fast (less than 100ms for 10000 calculations)
      expect(endTime - startTime).toBeLessThan(100);
    });
  });
});
