/**
 * Auth Testing Helper
 *
 * Provides specialised utilities and mock factories for authentication-related tests.
 * Follows industry best practices for test isolation and type safety.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { AuthService } from '@modules/auth/services/auth.service';
import type { User, RefreshToken } from '@prisma/client';
import {
  createMockPrismaService,
  createMockQueueService,
  createMockLoginAttemptsService,
  createMockSecurityLoggingService,
} from './mock-factories';

/**
 * Interface for auth test context
 */
export interface AuthTestContext {
  module: TestingModule;
  authService: AuthService;
  jwtService: jest.Mocked<JwtService>;
  configService: jest.Mocked<ConfigService>;
  mockUser: User;
  mockRefreshToken: RefreshToken;
}

/**
 * Creates a properly configured testing module for auth services
 */
export async function createAuthTestingModule(
  providers: any[] = [],
): Promise<TestingModule> {
  return Test.createTestingModule({
    providers: [
      ...providers,
      {
        provide: 'PrismaService',
        useValue: createMockPrismaService(),
      },
      {
        provide: JwtService,
        useValue: {
          sign: jest.fn().mockReturnValue('mock-jwt-token'),
          verify: jest.fn(),
          decode: jest.fn(),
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
                frontendUrl: 'http://localhost:3000',
                environment: 'test',
              },
              security: {
                loginAttempts: {
                  maxAttempts: 5,
                  lockoutDurationMinutes: 15,
                  resetWindowMinutes: 15,
                  trackByEmail: true,
                  trackByIp: true,
                  progressiveDelayMs: 1000,
                },
              },
            };
            return config[key];
          }),
        },
      },
      {
        provide: 'QueueService',
        useValue: createMockQueueService(),
      },
      {
        provide: 'LoginAttemptsService',
        useValue: createMockLoginAttemptsService(),
      },
      {
        provide: 'SecurityLoggingService',
        useValue: createMockSecurityLoggingService(),
      },
    ],
  }).compile();
}

/**
 * Creates mock auth tokens for testing
 */
export function createMockAuthTokens() {
  return {
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
    expiresIn: 900, // 15 minutes
  };
}

/**
 * Creates a mock JWT payload
 */
export function createMockJwtPayload(overrides: Partial<any> = {}) {
  return {
    sub: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
    ...overrides,
  };
}

/**
 * Creates a mock OAuth profile
 */
export function createMockOAuthProfile(provider: string, overrides: any = {}) {
  const profiles: Record<string, any> = {
    google: {
      id: 'google-id-123',
      displayName: 'Test User',
      emails: [{ value: 'test@gmail.com', verified: true }],
      photos: [{ value: 'https://example.com/photo.jpg' }],
      provider: 'google',
      ...overrides,
    },
    github: {
      id: 'github-id-123',
      username: 'testuser',
      displayName: 'Test User',
      emails: [{ value: 'test@github.com', primary: true, verified: true }],
      photos: [{ value: 'https://github.com/avatar.jpg' }],
      provider: 'github',
      ...overrides,
    },
  };

  return profiles[provider] || profiles.google;
}

/**
 * Helper to mock successful authentication flow
 */
export function mockSuccessfulAuth(
  prismaService: any,
  user: User,
  refreshToken: RefreshToken,
) {
  // Mock user lookup
  prismaService.user.findUnique.mockResolvedValue(user);
  prismaService.user.findFirst.mockResolvedValue(user);

  // Mock refresh token operations
  prismaService.refreshToken.create.mockResolvedValue(refreshToken);
  prismaService.refreshToken.findUnique.mockResolvedValue(refreshToken);
  prismaService.refreshToken.deleteMany.mockResolvedValue({ count: 1 });

  // Mock transaction for registration
  prismaService.$transaction.mockImplementation(async (callback: any) => {
    if (typeof callback === 'function') {
      const tx = {
        user: {
          create: jest.fn().mockResolvedValue(user),
          findUnique: jest.fn().mockResolvedValue(user),
          findFirst: jest.fn().mockResolvedValue(user),
          update: jest.fn().mockResolvedValue(user),
        },
        refreshToken: {
          create: jest.fn().mockResolvedValue(refreshToken),
          deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        emailVerificationToken: {
          create: jest.fn().mockResolvedValue({
            id: 'token-id',
            token: 'verification-token',
            user_id: user.id,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
          }),
          findUnique: jest.fn().mockResolvedValue({
            id: 'token-id',
            token: 'verification-token',
            user_id: user.id,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
          }),
          delete: jest.fn().mockResolvedValue({ id: 'token-id' }),
        },
        oauthAccount: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'oauth-id',
            provider: 'google',
            provider_id: 'google-id-123',
            user_id: user.id,
          }),
        },
      };
      return callback(tx);
    }
    // For array transactions
    return Promise.all(callback);
  });
}

/**
 * Helper to mock failed authentication attempts
 */
export function mockFailedAuth(
  prismaService: any,
  loginAttemptsService: any,
  reason: 'user_not_found' | 'invalid_password' | 'account_locked' | 'inactive',
) {
  switch (reason) {
    case 'user_not_found':
      prismaService.user.findUnique.mockResolvedValue(null);
      prismaService.user.findFirst.mockResolvedValue(null);
      break;
    case 'invalid_password':
      // User exists but password doesn't match
      prismaService.user.findFirst.mockResolvedValue({
        id: 'user-id',
        email: 'test@example.com',
        password: 'different-hash',
        is_active: true,
      });
      break;
    case 'account_locked':
      loginAttemptsService.checkLockoutStatus.mockResolvedValue({
        isLocked: true,
        remainingAttempts: 0,
        lockoutUntil: new Date(Date.now() + 15 * 60 * 1000),
      });
      break;
    case 'inactive':
      prismaService.user.findFirst.mockResolvedValue({
        id: 'user-id',
        email: 'test@example.com',
        password: 'hash',
        is_active: false,
      });
      break;
  }
}

/**
 * Helper to create a complete auth test setup
 */
export async function setupAuthTest(): Promise<AuthTestContext> {
  const module = await createAuthTestingModule();

  const mockUser: User = {
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01'),
    updated_at: new Date('2023-01-01'),
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as any,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockRefreshToken: RefreshToken = {
    id: 'refresh-id-123',
    token: 'mock-refresh-token',
    user_id: mockUser.id,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    created_at: new Date(),
  };

  return {
    module,
    authService: module.get('AuthService'),
    jwtService: module.get(JwtService),
    configService: module.get(ConfigService),
    mockUser,
    mockRefreshToken,
  };
}
