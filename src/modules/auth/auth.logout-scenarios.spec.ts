/**
 * Comprehensive Logout Scenarios Test Suite
 *
 * Tests all logout functionality including:
 * - Access token only logout (preferred method)
 * - Legacy refresh token logout with graceful fallback
 * - Token rotation edge cases
 * - Error handling and idempotency
 * - DTO validation scenarios
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthModule } from './auth.module';
import { AuthService } from './services/auth.service';
import { PrismaService } from '@database/prisma.service';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@database/database.module';
import { SharedModule } from '@common/shared/shared.module';
import { AuthController } from './controllers/auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ExecutionContext } from '@nestjs/common';
import { User } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { AuthUserDto } from './dto/auth-response.dto';

describe('Auth Logout Scenarios', () => {
  let app: INestApplication;
  let authService: AuthService;
  let authController: AuthController;
  let prismaService: PrismaService;
  let testUser: User;
  let refreshToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: '.env.test',
        }),
        DatabaseModule,
        SharedModule,
        AuthModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const request = context.switchToHttp().getRequest();
          request.user = testUser;
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();

    // Add validation pipe to test DTO validation
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    authService = moduleFixture.get<AuthService>(AuthService);
    authController = moduleFixture.get<AuthController>(AuthController);
    prismaService = moduleFixture.get<PrismaService>(PrismaService);
  });

  beforeEach(async () => {
    // Clean up any existing test data
    await prismaService.refreshToken.deleteMany({
      where: { user: { email: { startsWith: 'logout-test-' } } },
    });
    await prismaService.user.deleteMany({
      where: { email: { startsWith: 'logout-test-' } },
    });

    // Create a test user and get tokens
    const email = `logout-test-${Date.now()}@example.com`;
    const registrationResult = await authService.register({
      email,
      username: `logouttest${Date.now()}`,
      password: 'TestPassword123@',
      firstName: 'Logout',
      lastName: 'Test',
    });

    const { user, refreshToken: newRefreshToken } = registrationResult;

    // Get the full User record from database (registrationResult.user is just AuthUserDto)
    testUser = (await prismaService.user.findUnique({
      where: { id: user.id },
    })) as User;

    refreshToken = newRefreshToken;
  });

  afterEach(async () => {
    // Clean up test data
    await prismaService.refreshToken.deleteMany({
      where: { user_id: testUser?.id },
    });
    if (testUser?.id) {
      await prismaService.user.delete({
        where: { id: testUser.id },
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Access Token Only Logout (Preferred Method)', () => {
    it('should successfully logout using access token only', async () => {
      // Verify user has refresh tokens before logout
      const tokensBefore = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensBefore).toHaveLength(1);

      // Logout without providing refresh token
      await authController.logout(testUser, {});

      // Verify all refresh tokens are invalidated
      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should logout successfully even with multiple refresh tokens', async () => {
      // Create additional refresh tokens (simulate multiple sessions)
      await authService.login({
        email: testUser.email,
        password: 'TestPassword123@',
      });
      await authService.login({
        email: testUser.email,
        password: 'TestPassword123@',
      });

      const tokensBefore = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensBefore.length).toBeGreaterThan(1);

      // Logout should invalidate ALL tokens
      await authController.logout(testUser, {});

      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should be idempotent - multiple logouts should not fail', async () => {
      // First logout
      await authController.logout(testUser, {});

      // Second logout should not throw error
      await expect(
        authController.logout(testUser, {}),
      ).resolves.toBeUndefined();

      // Third logout should also not throw error
      await expect(
        authController.logout(testUser, {}),
      ).resolves.toBeUndefined();
    });
  });

  describe('Legacy Refresh Token Logout with Graceful Fallback', () => {
    it('should logout successfully with valid refresh token', async () => {
      const tokensBefore = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensBefore).toHaveLength(1);

      // Logout with valid refresh token
      await authController.logout(testUser, { refreshToken });

      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should fallback gracefully when refresh token is rotated', async () => {
      // Rotate the token by using refresh endpoint
      const refreshResult = await authService.refreshToken(refreshToken);
      const newRefreshToken = refreshResult.refreshToken;

      // Verify old token is invalidated
      const tokensAfterRefresh = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfterRefresh).toHaveLength(1);
      expect(tokensAfterRefresh[0]!.token).toBe(newRefreshToken);
      expect(tokensAfterRefresh[0]!.token).not.toBe(refreshToken);

      // Try to logout with OLD refresh token - should fallback gracefully
      await authController.logout(testUser, { refreshToken });

      // Should still successfully logout all tokens
      const tokensAfterLogout = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfterLogout).toHaveLength(0);
    });

    it('should fallback gracefully with invalid refresh token', async () => {
      const invalidRefreshToken = uuidv4();

      // Logout with invalid refresh token should still succeed via fallback
      await authController.logout(testUser, {
        refreshToken: invalidRefreshToken,
      });

      // Should successfully logout all tokens via fallback mechanism
      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should fallback gracefully with malformed refresh token', async () => {
      const malformedToken = 'not-a-valid-uuid';

      // This should trigger DTO validation first, but if it somehow gets through,
      // the fallback mechanism should handle it
      await expect(
        authController.logout(testUser, { refreshToken: malformedToken }),
      ).rejects.toThrow(); // Should fail at DTO validation level
    });
  });

  describe('DTO Validation Scenarios', () => {
    it('should accept empty body (preferred approach)', async () => {
      await expect(
        authController.logout(testUser, {}),
      ).resolves.toBeUndefined();
    });

    it('should accept undefined refresh token', async () => {
      await expect(
        authController.logout(testUser, { refreshToken: undefined }),
      ).resolves.toBeUndefined();
    });

    it('should handle empty string refresh token by converting to undefined', async () => {
      // The DTO transform should convert empty string to undefined
      await expect(
        authController.logout(testUser, { refreshToken: '' }),
      ).resolves.toBeUndefined();
    });

    it('should handle whitespace-only refresh token by converting to undefined', async () => {
      // The DTO transform should trim and convert to undefined
      await expect(
        authController.logout(testUser, { refreshToken: '   ' }),
      ).resolves.toBeUndefined();
    });

    it('should reject malformed UUID refresh tokens', async () => {
      await expect(
        authController.logout(testUser, { refreshToken: 'invalid-uuid' }),
      ).rejects.toThrow();
    });

    it('should reject non-string refresh tokens', async () => {
      await expect(
        authController.logout(testUser, { refreshToken: 123 as any }),
      ).rejects.toThrow();
    });

    it('should reject too short refresh tokens', async () => {
      await expect(
        authController.logout(testUser, { refreshToken: 'short' }),
      ).rejects.toThrow();
    });
  });

  describe('Token Rotation Edge Cases', () => {
    it('should handle logout after multiple token refreshes', async () => {
      // Perform multiple token refreshes
      let currentRefreshToken = refreshToken;
      for (let i = 0; i < 3; i++) {
        const result = await authService.refreshToken(currentRefreshToken);
        currentRefreshToken = result.refreshToken;
      }

      // Verify we have exactly one token (the latest)
      const tokensBeforeLogout = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensBeforeLogout).toHaveLength(1);

      // Try to logout with the ORIGINAL refresh token - should fallback gracefully
      await authController.logout(testUser, { refreshToken });

      // Should successfully logout
      const tokensAfterLogout = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfterLogout).toHaveLength(0);
    });

    it('should handle concurrent logout attempts', async () => {
      // Simulate concurrent logout attempts
      const logoutPromises = [
        authController.logout(testUser, {}),
        authController.logout(testUser, { refreshToken }),
        authController.logout(testUser, {}),
      ];

      // All should complete without error
      await expect(Promise.all(logoutPromises)).resolves.toBeDefined();

      // Should result in no tokens
      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });
  });

  describe('Service Method Direct Testing', () => {
    it('should test logoutUser method directly', async () => {
      await authService.logoutUser(testUser.id);

      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should test logout method with valid token directly', async () => {
      await authService.logout(refreshToken);

      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });

    it('should test logout method with invalid token directly', async () => {
      const invalidToken = uuidv4();

      await expect(authService.logout(invalidToken)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('should test logoutUser method with non-existent user', async () => {
      const nonExistentUserId = uuidv4();

      // Should not throw error even if user doesn't exist
      await expect(
        authService.logoutUser(nonExistentUserId),
      ).resolves.toBeUndefined();
    });
  });

  describe('Performance and Load Testing', () => {
    it('should handle rapid successive logout calls efficiently', async () => {
      const startTime = Date.now();

      // Perform many rapid logout calls
      const promises = Array.from({ length: 10 }, () =>
        authController.logout(testUser, {}),
      );

      await Promise.all(promises);

      const endTime = Date.now();
      const duration = endTime - startTime;

      // Should complete within reasonable time (adjust threshold as needed)
      expect(duration).toBeLessThan(1000); // 1 second

      // Should result in no tokens
      const tokensAfter = await prismaService.refreshToken.findMany({
        where: { user_id: testUser.id },
      });
      expect(tokensAfter).toHaveLength(0);
    });
  });
});
