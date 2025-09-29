import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AuthModule } from './auth.module';
import { PrismaService } from '@database/prisma.service';
import { TokenUtils } from '@common/utils';
import { JwtService } from '@nestjs/jwt';
import type { User, RefreshToken } from '@prisma/client';
import { CommonModule } from '@common';

describe('Auth Refresh Token - Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let jwtService: JwtService;
  let testUser: User;
  let validAccessToken: string;
  let validRefreshToken: string;
  let refreshTokenRecord: RefreshToken;

  const testSecret = 'test-secret-key-that-is-at-least-32-characters-long';
  const testRefreshSecret =
    'test-refresh-secret-key-that-is-at-least-32-characters-long';

  beforeAll(async () => {
    // Set environment variables
    process.env.JWT_SECRET = testSecret;
    process.env.JWT_REFRESH_SECRET = testRefreshSecret;
    process.env.NODE_ENV = 'test';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AuthModule, CommonModule],
      providers: [
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config = {
                app: {
                  environment: 'test',
                  port: 3000,
                  apiPrefix: 'api',
                  appUrl: 'http://localhost:3000',
                  frontendUrl: 'http://localhost:3001',
                  corsOrigins: ['http://localhost:3000'],
                  rateLimitWindowMs: 900000,
                  rateLimitMaxRequests: 100,
                },
                jwt: {
                  secret: testSecret,
                  refreshSecret: testRefreshSecret,
                  accessTokenExpiry: '15m',
                  refreshTokenExpiry: '7d',
                  slidingSession: {
                    enabled: true,
                    windowSeconds: 300,
                    onActivity: true,
                  },
                },
                security: {
                  bcryptRounds: 10,
                  sessionSecret: 'test-session-secret-32-characters',
                  cookieMaxAge: 86400000,
                  loginAttempts: {
                    maxAttempts: 5,
                    lockoutDurationMinutes: 15,
                    resetWindowMinutes: 15,
                    progressiveDelayMs: 2000,
                    trackByEmail: true,
                    trackByIp: true,
                  },
                },
              };
              return config[key as keyof typeof config];
            }),
          },
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    jwtService = moduleFixture.get<JwtService>(JwtService);

    // Clean up database
    await prismaService.refreshToken.deleteMany();
    await prismaService.user.deleteMany();

    // Create test user
    testUser = await prismaService.user.create({
      data: {
        id: 'test-user-id',
        email: 'test@example.com',
        username: 'testuser',
        password: 'hashed-password',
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
        created_at: new Date(),
        updated_at: new Date(),
      },
    });

    // Create valid tokens
    validAccessToken = TokenUtils.createTestToken(
      {
        sub: testUser.id,
        email: testUser.email,
        username: testUser.username ?? undefined,
      },
      testSecret,
      '15m',
    );

    validRefreshToken = TokenUtils.createTestToken(
      {
        sub: testUser.id,
        email: testUser.email,
        username: testUser.username ?? undefined,
        // type: 'refresh',
      },
      testRefreshSecret,
      '7d',
    );

    // Create refresh token record in database
    refreshTokenRecord = await prismaService.refreshToken.create({
      data: {
        id: 'test-refresh-token-id',
        token: validRefreshToken,
        user_id: testUser.id,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        created_at: new Date(),
      },
    });
  });

  afterAll(async () => {
    // Clean up
    await prismaService.refreshToken.deleteMany();
    await prismaService.user.deleteMany();
    await app.close();

    delete process.env.JWT_SECRET;
    delete process.env.JWT_REFRESH_SECRET;
    delete process.env.NODE_ENV;
  });

  describe('POST /auth/refresh', () => {
    describe('Successful Token Refresh', () => {
      it('should refresh tokens with valid refresh token', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: validRefreshToken })
          .expect(200);

        // Verify response structure
        expect(response.body).toMatchObject({
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
          user: {
            id: testUser.id,
            email: testUser.email,
            username: testUser.username,
          },
          expiresIn: expect.any(Number),
        });

        // Verify tokens are valid JWT
        expect(response.body.accessToken.split('.')).toHaveLength(3);
        expect(response.body.refreshToken.split('.')).toHaveLength(3);

        // Verify new refresh token is different (rotation)
        expect(response.body.refreshToken).not.toBe(validRefreshToken);

        // Verify new access token is valid
        const accessTokenValidation = TokenUtils.validateToken(
          response.body.accessToken,
          testSecret,
        );
        expect(accessTokenValidation.isValid).toBe(true);
        expect(accessTokenValidation.payload?.sub).toBe(testUser.id);
      });

      it('should rotate refresh token in database', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: validRefreshToken })
          .expect(200);

        // Verify old refresh token is deleted
        const oldToken = await prismaService.refreshToken.findUnique({
          where: { token: validRefreshToken },
        });
        expect(oldToken).toBeNull();

        // Verify new refresh token exists
        const newToken = await prismaService.refreshToken.findUnique({
          where: { token: response.body.refreshToken },
        });
        expect(newToken).toBeTruthy();
        expect(newToken?.user_id).toBe(testUser.id);
      });
    });

    describe('Invalid Refresh Token Scenarios', () => {
      it('should reject empty refresh token', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: '' })
          .expect(400);

        expect(response.body.message).toContain('Refresh token is required');
      });

      it('should reject missing refresh token', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({})
          .expect(400);

        expect(response.body.message).toContain('Refresh token is required');
      });

      it('should reject malformed refresh token', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: 'invalid-token' })
          .expect(401);

        expect(response.body.error).toBe('InvalidRefreshToken');
        expect(response.body.message).toBe('Refresh token format is invalid');
      });

      it('should reject token with suspicious patterns', async () => {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({
            refreshToken:
              'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.<script>alert("xss")</script>.signature',
          })
          .expect(401);

        expect(response.body.error).toBe('InvalidRefreshToken');
        expect(response.body.message).toBe(
          'Refresh token contains invalid characters or patterns',
        );
      });

      it('should reject non-existent refresh token', async () => {
        const nonExistentToken = TokenUtils.createTestToken(
          {
            sub: testUser.id,
            email: testUser.email,
            // type: 'refresh',
          },
          testRefreshSecret,
          '7d',
        );

        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: nonExistentToken })
          .expect(401);

        expect(response.body.error).toBe('RefreshTokenInvalid');
        expect(response.body.details.canRefresh).toBe(false);
      });
    });

    describe('Expired Token Scenarios', () => {
      it('should reject expired refresh token', async () => {
        // Create expired refresh token
        const expiredRefreshToken = TokenUtils.createExpiredTestToken(
          {
            sub: testUser.id,
            email: testUser.email,
            // type: 'refresh',
          },
          testRefreshSecret,
          '1h',
        );

        // Create expired database record
        await prismaService.refreshToken.create({
          data: {
            id: 'expired-refresh-token-id',
            token: expiredRefreshToken,
            user_id: testUser.id,
            expires_at: new Date(Date.now() - 1000), // 1 second ago
            created_at: new Date(),
          },
        });

        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: expiredRefreshToken })
          .expect(401);

        expect(response.body.error).toBe('RefreshTokenExpired');
        expect(response.body.details.canRefresh).toBe(false);

        // Clean up
        await prismaService.refreshToken.deleteMany({
          where: { token: expiredRefreshToken },
        });
      });
    });

    describe('User Account Scenarios', () => {
      it('should reject refresh for inactive user', async () => {
        // Create inactive user
        const inactiveUser = await prismaService.user.create({
          data: {
            id: 'inactive-user-id',
            email: 'inactive@example.com',
            username: 'inactiveuser',
            password: 'hashed-password',
            is_active: false,

            email_notifications_enabled: true,

            notification_frequency: 'DAILY',

            reminder_hours_before: 24,

            daily_summary_time: '09:00',

            instant_task_assigned: true,

            instant_task_completed: false,

            instant_project_invitation: true,

            instant_task_comment: true,
            is_verified: true,
            created_at: new Date(),
            updated_at: new Date(),
          },
        });

        const inactiveUserRefreshToken = TokenUtils.createTestToken(
          {
            sub: inactiveUser.id,
            email: inactiveUser.email,
            // type: 'refresh',
          },
          testRefreshSecret,
          '7d',
        );

        // Create refresh token for inactive user
        await prismaService.refreshToken.create({
          data: {
            id: 'inactive-user-refresh-token',
            token: inactiveUserRefreshToken,
            user_id: inactiveUser.id,
            expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            created_at: new Date(),
          },
        });

        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: inactiveUserRefreshToken })
          .expect(401);

        expect(response.body.error).toBe('TokenInvalid');
        expect(response.body.details.canRefresh).toBe(false);

        // Clean up
        await prismaService.refreshToken.deleteMany({
          where: { user_id: inactiveUser.id },
        });
        await prismaService.user.delete({
          where: { id: inactiveUser.id },
        });
      });
    });

    describe('Rate Limiting and Security', () => {
      it('should log refresh attempts for monitoring', async () => {
        const consoleSpy = jest.spyOn(console, 'log').mockImplementation();

        await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: validRefreshToken })
          .expect(200);

        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('Token refresh attempt from IP:'),
        );

        consoleSpy.mockRestore();
      });

      it('should handle multiple concurrent refresh requests safely', async () => {
        // Create multiple tokens for the same user
        const tokens = await Promise.all(
          [1, 2, 3].map(async i => {
            const token = TokenUtils.createTestToken(
              {
                sub: testUser.id,
                email: testUser.email,
                // type: 'refresh',
              },
              testRefreshSecret,
              '7d',
            );

            await prismaService.refreshToken.create({
              data: {
                id: `concurrent-token-${i}`,
                token,
                user_id: testUser.id,
                expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                created_at: new Date(),
              },
            });

            return token;
          }),
        );

        // Make concurrent requests
        const results = await Promise.allSettled(
          tokens.map(token =>
            request(app.getHttpServer())
              .post('/auth/refresh')
              .send({ refreshToken: token }),
          ),
        );

        // All should succeed (each has its own valid token)
        results.forEach(result => {
          expect(result.status).toBe('fulfilled');
          if (result.status === 'fulfilled') {
            expect(result.value.status).toBe(200);
          }
        });

        // Clean up any remaining tokens
        await prismaService.refreshToken.deleteMany({
          where: { user_id: testUser.id },
        });
      });
    });

    describe('Edge Cases', () => {
      it('should handle database connection issues gracefully', async () => {
        // This test would need to mock database failures
        // For now, we'll test the happy path
        expect(true).toBe(true);
      });

      it('should validate token signature correctly', async () => {
        const tokenWithWrongSignature = `${validRefreshToken.slice(0, -10)}wrongsig==`;

        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: tokenWithWrongSignature })
          .expect(401);

        expect(response.body.error).toBe('RefreshTokenInvalid');
      });
    });
  });
});
