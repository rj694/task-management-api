import { JwtService } from '@nestjs/jwt';
import { TokenUtils, type TokenValidationResult } from './token.utils';
import type { JwtPayload } from '../../modules/auth/services/auth.service';

describe('TokenUtils', () => {
  const testSecret = 'test-secret-key-that-is-at-least-32-characters-long';
  const mockPayload: JwtPayload = {
    sub: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
  };

  let jwtService: JwtService;

  beforeEach(() => {
    jwtService = new JwtService({
      secret: testSecret,
      signOptions: {
        issuer: 'task-management-api',
        audience: 'task-management-app',
      },
    });
  });

  describe('validateToken', () => {
    it('should validate a valid token', () => {
      // Arrange
      const token = jwtService.sign(mockPayload, { expiresIn: '1h' });

      // Act
      const result = TokenUtils.validateToken(token, testSecret);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.isExpired).toBe(false);
      expect(result.payload).toMatchObject(mockPayload);
      expect(result.expiresIn).toBeGreaterThan(3500); // Should be close to 1 hour
      expect(result.expiresAt).toBeInstanceOf(Date);
    });

    it('should detect expired token', () => {
      // Arrange
      const expiredPayload = {
        ...mockPayload,
        exp: Math.floor(Date.now() / 1000) - 3600, // 1 hour ago
        iat: Math.floor(Date.now() / 1000) - 3900, // 1 hour 5 minutes ago
      };
      const expiredToken = jwtService.sign(expiredPayload, {
        noTimestamp: true,
      });

      // Act
      const result = TokenUtils.validateToken(expiredToken, testSecret);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.isExpired).toBe(true);
      expect(result.error).toContain('expired');
    });

    it('should handle invalid token signature', () => {
      // Arrange
      const token = jwtService.sign(mockPayload);
      const wrongSecret = 'wrong-secret-key-that-is-32-characters';

      // Act
      const result = TokenUtils.validateToken(token, wrongSecret);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.isExpired).toBe(false);
      expect(result.error).toContain('signature is invalid');
    });

    it('should handle malformed token', () => {
      // Arrange
      const malformedToken = 'invalid.token.format';

      // Act
      const result = TokenUtils.validateToken(malformedToken, testSecret);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.isExpired).toBe(false);
      expect(result.error).toContain('malformed');
    });

    it('should handle empty token', () => {
      // Act
      const result = TokenUtils.validateToken('', testSecret);

      // Assert
      expect(result.isValid).toBe(false);
      expect(result.isExpired).toBe(false);
      expect(result.error).toBe('Token is required');
    });

    it('should handle token without expiry', () => {
      // Arrange
      const tokenWithoutExp = jwtService.sign(mockPayload, {
        noTimestamp: true,
      });

      // Act
      const result = TokenUtils.validateToken(tokenWithoutExp, testSecret);

      // Assert
      expect(result.isValid).toBe(true);
      expect(result.isExpired).toBe(false);
      expect(result.expiresIn).toBeUndefined();
      expect(result.expiresAt).toBeUndefined();
    });
  });

  describe('decodeToken', () => {
    it('should decode valid token without verification', () => {
      // Arrange
      const token = jwtService.sign(mockPayload);

      // Act
      const result = TokenUtils.decodeToken(token);

      // Assert
      expect(result).toMatchObject(mockPayload);
      expect(result?.iss).toBe('task-management-api');
      expect(result?.aud).toBe('task-management-app');
    });

    it('should handle malformed token', () => {
      // Act
      const result = TokenUtils.decodeToken('invalid.token');

      // Assert
      expect(result).toBeNull();
    });

    it('should handle empty token', () => {
      // Act
      const result = TokenUtils.decodeToken('');

      // Assert
      expect(result).toBeNull();
    });

    it('should decode expired token (without validation)', () => {
      // Arrange
      const expiredPayload = {
        ...mockPayload,
        exp: Math.floor(Date.now() / 1000) - 3600,
      };
      const expiredToken = jwtService.sign(expiredPayload, {
        noTimestamp: true,
      });

      // Act
      const result = TokenUtils.decodeToken(expiredToken);

      // Assert
      expect(result).toMatchObject(mockPayload);
      expect(result?.exp).toBeLessThan(Math.floor(Date.now() / 1000));
    });
  });

  describe('willExpireSoon', () => {
    it('should detect token expiring within default window (5 minutes)', () => {
      // Arrange - Create token expiring in 2 minutes
      const token = jwtService.sign(mockPayload, { expiresIn: '2m' });

      // Act
      const result = TokenUtils.willExpireSoon(token, testSecret);

      // Assert
      expect(result).toBe(true);
    });

    it('should detect token NOT expiring within default window', () => {
      // Arrange - Create token expiring in 10 minutes
      const token = jwtService.sign(mockPayload, { expiresIn: '10m' });

      // Act
      const result = TokenUtils.willExpireSoon(token, testSecret);

      // Assert
      expect(result).toBe(false);
    });

    it('should use custom time window', () => {
      // Arrange - Create token expiring in 8 minutes
      const token = jwtService.sign(mockPayload, { expiresIn: '8m' });

      // Act
      const result = TokenUtils.willExpireSoon(token, testSecret, 600); // 10 minutes window

      // Assert
      expect(result).toBe(true);
    });

    it('should return true for expired token', () => {
      // Arrange
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        testSecret,
      );

      // Act
      const result = TokenUtils.willExpireSoon(expiredToken, testSecret);

      // Assert
      expect(result).toBe(true);
    });

    it('should return true for invalid token', () => {
      // Act
      const result = TokenUtils.willExpireSoon('invalid-token', testSecret);

      // Assert
      expect(result).toBe(true);
    });
  });

  describe('getTimeUntilExpiry', () => {
    it('should return human-readable time for valid token', () => {
      // Arrange
      const token = jwtService.sign(mockPayload, { expiresIn: '1h' });

      // Act
      const result = TokenUtils.getTimeUntilExpiry(token, testSecret);

      // Assert
      expect(result).toMatch(/^\d+m \d+s$/); // Should be close to "59m XXs"
    });

    it('should return null for expired token', () => {
      // Arrange
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        testSecret,
      );

      // Act
      const result = TokenUtils.getTimeUntilExpiry(expiredToken, testSecret);

      // Assert
      expect(result).toBeNull();
    });

    it('should return null for invalid token', () => {
      // Act
      const result = TokenUtils.getTimeUntilExpiry('invalid-token', testSecret);

      // Assert
      expect(result).toBeNull();
    });

    it('should format different time units correctly', () => {
      // Test with mock validation results
      const mockValidation = jest.spyOn(TokenUtils, 'validateToken');

      // Test days
      mockValidation.mockReturnValue({
        isValid: true,
        isExpired: false,
        expiresIn: 2 * 24 * 60 * 60 + 3 * 60 * 60 + 30 * 60, // 2d 3h 30m
      });
      expect(TokenUtils.getTimeUntilExpiry('token', testSecret)).toBe(
        '2d 3h 30m',
      );

      // Test hours
      mockValidation.mockReturnValue({
        isValid: true,
        isExpired: false,
        expiresIn: 2 * 60 * 60 + 15 * 60, // 2h 15m
      });
      expect(TokenUtils.getTimeUntilExpiry('token', testSecret)).toBe('2h 15m');

      // Test seconds only
      mockValidation.mockReturnValue({
        isValid: true,
        isExpired: false,
        expiresIn: 45, // 45s
      });
      expect(TokenUtils.getTimeUntilExpiry('token', testSecret)).toBe('45s');

      mockValidation.mockRestore();
    });
  });

  describe('createTestToken', () => {
    beforeEach(() => {
      // Set NODE_ENV to test for these tests
      process.env.NODE_ENV = 'test';
    });

    afterEach(() => {
      // Reset NODE_ENV
      process.env.NODE_ENV = 'test';
    });

    it('should create valid test token', () => {
      // Act
      const token = TokenUtils.createTestToken(mockPayload, testSecret);

      // Assert
      expect(token).toBeTruthy();
      const validation = TokenUtils.validateToken(token, testSecret);
      expect(validation.isValid).toBe(true);
      expect(validation.payload).toMatchObject(mockPayload);
    });

    it('should use default values for missing payload fields', () => {
      // Act
      const token = TokenUtils.createTestToken(
        { email: 'custom@test.com' },
        testSecret,
      );

      // Assert
      const decoded = TokenUtils.decodeToken(token);
      expect(decoded?.email).toBe('custom@test.com');
      expect(decoded?.sub).toBe('test-user-id');
      expect(decoded?.iss).toBe('task-management-api');
      expect(decoded?.aud).toBe('task-management-app');
    });

    it('should respect custom expiry time', () => {
      // Act
      const token = TokenUtils.createTestToken(mockPayload, testSecret, '5m');

      // Assert
      const validation = TokenUtils.validateToken(token, testSecret);
      expect(validation.isValid).toBe(true);
      expect(validation.expiresIn).toBeLessThan(301); // Should be 5 minutes or less
      expect(validation.expiresIn).toBeGreaterThan(250); // Should be close to 5 minutes
    });

    it('should throw error in production environment', () => {
      // Arrange
      process.env.NODE_ENV = 'production';

      // Act & Assert
      expect(() => {
        TokenUtils.createTestToken(mockPayload, testSecret);
      }).toThrow('Test tokens cannot be created in production environment');
    });
  });

  describe('createExpiredTestToken', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'test';
    });

    afterEach(() => {
      process.env.NODE_ENV = 'test';
    });

    it('should create expired test token', () => {
      // Act
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        testSecret,
      );

      // Assert
      const validation = TokenUtils.validateToken(expiredToken, testSecret);
      expect(validation.isValid).toBe(false);
      expect(validation.isExpired).toBe(true);
    });

    it('should respect custom expiry duration', () => {
      // Act
      const expiredToken = TokenUtils.createExpiredTestToken(
        mockPayload,
        testSecret,
        '30m',
      );

      // Assert
      const decoded = TokenUtils.decodeToken(expiredToken);
      const expiredAt = decoded?.exp ? new Date(decoded.exp * 1000) : null;
      const now = new Date();
      const diffMinutes = expiredAt
        ? (now.getTime() - expiredAt.getTime()) / (1000 * 60)
        : 0;

      expect(diffMinutes).toBeCloseTo(30, 0); // Should be approximately 30 minutes ago
    });

    it('should throw error in production environment', () => {
      // Arrange
      process.env.NODE_ENV = 'production';

      // Act & Assert
      expect(() => {
        TokenUtils.createExpiredTestToken(mockPayload, testSecret);
      }).toThrow('Test tokens cannot be created in production environment');
    });
  });

  describe('parseTimeString', () => {
    // Test the private method indirectly through createExpiredTestToken
    it('should parse different time formats correctly', () => {
      const testCases = [
        { input: '30s', expected: 30 * 1000 },
        { input: '5m', expected: 5 * 60 * 1000 },
        { input: '2h', expected: 2 * 60 * 60 * 1000 },
        { input: '1d', expected: 24 * 60 * 60 * 1000 },
      ];

      testCases.forEach(({ input }) => {
        expect(() => {
          TokenUtils.createExpiredTestToken(mockPayload, testSecret, input);
        }).not.toThrow();
      });
    });

    it('should throw error for invalid time format', () => {
      expect(() => {
        TokenUtils.createExpiredTestToken(mockPayload, testSecret, 'invalid');
      }).toThrow('Invalid time format: invalid');
    });
  });
});
