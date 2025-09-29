import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';

import { JwtStrategy } from './jwt.strategy';
import { AuthService, type JwtPayload } from '../services/auth.service';
import type { User } from '@prisma/client';
import type { Configuration } from '@config';

// Mock user data
const mockUser: User = {
  id: 'user-123',
  email: 'test@example.com',
  username: 'testuser',
  first_name: 'Test',
  last_name: 'User',
  password: 'hashed-password',
  avatar_url: null,
  is_verified: true,
  is_active: true,
  created_at: new Date('2024-01-01T00:00:00Z'),
  updated_at: new Date('2024-01-01T00:00:00Z'),
  email_notifications_enabled: true,
  notification_frequency: 'DAILY',
  reminder_hours_before: 24,
  daily_summary_time: '09:00',
  instant_task_assigned: true,
  instant_task_completed: false,
  instant_project_invitation: true,
  instant_task_comment: true,
};

// Mock JWT payload
const mockJwtPayload: JwtPayload = {
  sub: 'user-123',
  email: 'test@example.com',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 900, // 15 minutes
};

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let authService: jest.Mocked<AuthService>;
  let configService: jest.Mocked<ConfigService<Configuration>>;

  const defaultJwtConfig = {
    secret: 'test-secret-key',
    accessTokenExpiry: '15m',
    refreshTokenExpiry: '7d',
  };

  beforeEach(async () => {
    const mockAuthService = {
      validateUser: jest.fn(),
    };

    const mockConfigService = {
      get: jest.fn().mockReturnValue(defaultJwtConfig),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
    authService = module.get(AuthService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(strategy).toBeDefined();
    });

    it('should configure JWT strategy with correct options', () => {
      const jwtConfig = {
        secret: 'jwt-secret-key',
        accessTokenExpiry: '15m',
        refreshTokenExpiry: '7d',
      };

      configService.get.mockReturnValue(jwtConfig);

      // Create a new instance to test constructor
      const newStrategy = new JwtStrategy(authService, configService);

      expect(newStrategy).toBeDefined();
      expect(configService.get).toHaveBeenCalledWith('jwt', { infer: true });

      // Verify that super() was called with correct JWT options
      // Note: We can't directly test PassportStrategy super() call,
      // but we can verify the strategy is properly initialised
      expect(newStrategy).toBeInstanceOf(JwtStrategy);
    });

    it('should handle missing JWT config gracefully', () => {
      configService.get.mockReturnValue(undefined);

      expect(() => new JwtStrategy(authService, configService)).toThrow();
    });

    it('should configure JWT strategy with different secret', () => {
      const customJwtConfig = {
        secret: 'different-secret-key',
        accessTokenExpiry: '30m',
        refreshTokenExpiry: '14d',
      };

      configService.get.mockReturnValue(customJwtConfig);

      const customStrategy = new JwtStrategy(authService, configService);
      expect(customStrategy).toBeDefined();
    });
  });

  describe('validate', () => {
    it('should validate user successfully and return user object', async () => {
      authService.validateUser.mockResolvedValue(mockUser);

      const result = await strategy.validate(mockJwtPayload);

      expect(authService.validateUser).toHaveBeenCalledWith(mockJwtPayload);
      expect(authService.validateUser).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockUser);
    });

    it('should validate user with minimal JWT payload', async () => {
      const minimalPayload: JwtPayload = {
        sub: 'user-456',
        email: 'minimal@example.com',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
      };

      const minimalUser: User = {
        ...mockUser,
        id: 'user-456',
        email: 'minimal@example.com',
      };

      authService.validateUser.mockResolvedValue(minimalUser);

      const result = await strategy.validate(minimalPayload);

      expect(authService.validateUser).toHaveBeenCalledWith(minimalPayload);
      expect(result).toEqual(minimalUser);
    });

    it('should throw UnauthorizedException when user validation fails', async () => {
      const unauthorizedException = new UnauthorizedException('Invalid user');
      authService.validateUser.mockRejectedValue(unauthorizedException);

      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(authService.validateUser).toHaveBeenCalledWith(mockJwtPayload);
      expect(authService.validateUser).toHaveBeenCalledTimes(1);
    });

    it('should handle user not found scenarios', async () => {
      const notFoundException = new UnauthorizedException('User not found');
      authService.validateUser.mockRejectedValue(notFoundException);

      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(authService.validateUser).toHaveBeenCalledWith(mockJwtPayload);
    });

    it('should handle inactive user scenarios', async () => {
      const inactiveUserException = new UnauthorizedException(
        'User account is inactive',
      );
      authService.validateUser.mockRejectedValue(inactiveUserException);

      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        'User account is inactive',
      );
    });

    it('should handle malformed JWT payload', async () => {
      const malformedPayload = {
        sub: null,
        email: '',
        iat: 0,
        exp: 0,
      } as unknown as JwtPayload;

      const validationException = new UnauthorizedException('Invalid payload');
      authService.validateUser.mockRejectedValue(validationException);

      await expect(strategy.validate(malformedPayload)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(authService.validateUser).toHaveBeenCalledWith(malformedPayload);
    });

    it('should handle expired token payload', async () => {
      const expiredPayload: JwtPayload = {
        sub: 'user-123',
        email: 'test@example.com',
        iat: Math.floor(Date.now() / 1000) - 1800, // 30 minutes ago
        exp: Math.floor(Date.now() / 1000) - 900, // 15 minutes ago (expired)
      };

      const expiredTokenException = new UnauthorizedException('Token expired');
      authService.validateUser.mockRejectedValue(expiredTokenException);

      await expect(strategy.validate(expiredPayload)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(authService.validateUser).toHaveBeenCalledWith(expiredPayload);
    });

    it('should handle database connection errors gracefully', async () => {
      const databaseError = new Error('Database connection failed');
      authService.validateUser.mockRejectedValue(databaseError);

      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        'Database connection failed',
      );

      expect(authService.validateUser).toHaveBeenCalledWith(mockJwtPayload);
    });

    it('should validate user with different user IDs', async () => {
      const payloadWithDifferentId: JwtPayload = {
        sub: 'user-999',
        email: 'different@example.com',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
      };

      const differentUser: User = {
        ...mockUser,
        id: 'user-999',
        email: 'different@example.com',
      };

      authService.validateUser.mockResolvedValue(differentUser);

      const result = await strategy.validate(payloadWithDifferentId);

      expect(result).toEqual(differentUser);
      expect(result.id).toBe('user-999');
      expect(result.email).toBe('different@example.com');
    });

    it('should preserve all user fields in validated response', async () => {
      authService.validateUser.mockResolvedValue(mockUser);

      const result = await strategy.validate(mockJwtPayload);

      // Verify all user fields are preserved
      expect(result).toHaveProperty('id', mockUser.id);
      expect(result).toHaveProperty('email', mockUser.email);
      expect(result).toHaveProperty('username', mockUser.username);
      expect(result).toHaveProperty('first_name', mockUser.first_name);
      expect(result).toHaveProperty('last_name', mockUser.last_name);
      expect(result).toHaveProperty('is_verified', mockUser.is_verified);
      expect(result).toHaveProperty('is_active', mockUser.is_active);
      expect(result).toHaveProperty('created_at', mockUser.created_at);
      expect(result).toHaveProperty('updated_at', mockUser.updated_at);

      // Verify notification preferences are preserved
      expect(result).toHaveProperty(
        'email_notifications_enabled',
        mockUser.email_notifications_enabled,
      );
      expect(result).toHaveProperty(
        'notification_frequency',
        mockUser.notification_frequency,
      );
      expect(result).toHaveProperty(
        'reminder_hours_before',
        mockUser.reminder_hours_before,
      );
    });
  });

  describe('integration scenarios', () => {
    it('should work with valid JWT token flow', async () => {
      const validPayload: JwtPayload = {
        sub: 'integration-user-123',
        email: 'integration@example.com',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
      };

      const validUser: User = {
        ...mockUser,
        id: 'integration-user-123',
        email: 'integration@example.com',
        is_active: true,

        email_notifications_enabled: true,

        notification_frequency: 'DAILY',

        reminder_hours_before: 24,

        daily_summary_time: '09:00',

        instant_task_assigned: true,

        instant_task_completed: false,

        instant_project_invitation: true,

        instant_task_comment: true,
        is_verified: true,
      };

      authService.validateUser.mockResolvedValue(validUser);

      const result = await strategy.validate(validPayload);

      expect(result).toBeDefined();
      expect(result.id).toBe('integration-user-123');
      expect(result.email).toBe('integration@example.com');
      expect(result.is_active).toBe(true);
      expect(result.is_verified).toBe(true);
    });

    it('should fail for unverified user account', async () => {
      const unverifiedUserException = new UnauthorizedException(
        'User account not verified',
      );
      authService.validateUser.mockRejectedValue(unverifiedUserException);

      await expect(strategy.validate(mockJwtPayload)).rejects.toThrow(
        'User account not verified',
      );
    });
  });
});
