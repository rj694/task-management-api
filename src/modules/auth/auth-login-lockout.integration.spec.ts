import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { ConfigService } from '@nestjs/config';

import { DatabaseModule, PrismaService } from '@database';
import { CommonModule } from '../../common';
import { AuthModule } from './auth.module';
import { QueuesModule } from '../queues';

describe('Auth Login Lockout (Integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let configService: ConfigService;

  const testUser = {
    email: 'lockout-test@example.com',
    password: 'ValidPassword123!',
    first_name: 'Test',
    last_name: 'User',
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [DatabaseModule, CommonModule, QueuesModule, AuthModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = moduleFixture.get<PrismaService>(PrismaService);
    configService = moduleFixture.get<ConfigService>(ConfigService);

    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Clean up any existing test data
    await prisma.loginAttempt.deleteMany({
      where: {
        identifier: testUser.email,
      },
    });
    await prisma.loginAttempt.deleteMany({
      where: {
        identifier_type: 'IP',
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: testUser.email,
      },
    });

    // Create test user

    await request(app.getHttpServer())
      .post('/auth/register')
      .send(testUser)
      .expect(HttpStatus.CREATED);
  });

  afterEach(async () => {
    // Clean up test data
    await prisma.loginAttempt.deleteMany({
      where: {
        identifier: testUser.email,
      },
    });
    await prisma.loginAttempt.deleteMany({
      where: {
        identifier_type: 'IP',
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: testUser.email,
      },
    });
  });

  describe('Failed Login Attempts', () => {
    it('should allow login with correct credentials', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(HttpStatus.OK);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');

      expect(response.body.user.email).toBe(testUser.email);
    });

    it('should track failed login attempts', async () => {
      // First failed attempt

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword',
        })
        .expect(HttpStatus.UNAUTHORIZED);

      // Check that attempt was recorded
      const attempt = await prisma.loginAttempt.findUnique({
        where: {
          identifier_identifier_type: {
            identifier: testUser.email,
            identifier_type: 'EMAIL',
          },
        },
      });

      expect(attempt).toBeTruthy();
      expect(attempt!.failed_count).toBe(1);
    });

    it('should lock account after max failed attempts', async () => {
      const maxAttempts =
        configService.get('security.loginAttempts.maxAttempts') || 5;

      // Perform max number of failed attempts
      for (let i = 0; i < maxAttempts; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: testUser.email,
            password: 'wrongpassword',
          })
          .expect(HttpStatus.UNAUTHORIZED);
      }

      // Next attempt should result in lockout

      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword',
        })
        .expect(HttpStatus.TOO_MANY_REQUESTS);

      expect(response.body.message).toContain('Account temporarily locked');

      // Verify lockout is recorded in database
      const attempt = await prisma.loginAttempt.findUnique({
        where: {
          identifier_identifier_type: {
            identifier: testUser.email,
            identifier_type: 'EMAIL',
          },
        },
      });

      expect(attempt).toBeTruthy();
      expect(attempt!.locked_until).toBeTruthy();
      expect(attempt!.locked_until!.getTime()).toBeGreaterThan(Date.now());
    });

    it('should prevent login even with correct password when locked', async () => {
      const maxAttempts =
        configService.get('security.loginAttempts.maxAttempts') || 5;

      // Lock the account
      for (let i = 0; i < maxAttempts; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: testUser.email,
            password: 'wrongpassword',
          })
          .expect(HttpStatus.UNAUTHORIZED);
      }

      // Try to login with correct password

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(HttpStatus.TOO_MANY_REQUESTS);
    });

    it('should clear attempts on successful login', async () => {
      // Make a few failed attempts
      for (let i = 0; i < 3; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: testUser.email,
            password: 'wrongpassword',
          })
          .expect(HttpStatus.UNAUTHORIZED);
      }

      // Successful login should clear attempts

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(HttpStatus.OK);

      // Check that attempts were cleared
      const attempt = await prisma.loginAttempt.findUnique({
        where: {
          identifier_identifier_type: {
            identifier: testUser.email,
            identifier_type: 'EMAIL',
          },
        },
      });

      expect(attempt).toBeNull();
    });

    it('should track IP-based attempts separately', async () => {
      const wrongCredentials = {
        email: 'nonexistent@example.com',
        password: 'wrongpassword',
      };

      // Make failed attempts that should trigger IP tracking
      for (let i = 0; i < 3; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .set('X-Forwarded-For', '192.168.1.100')
          .send(wrongCredentials)
          .expect(HttpStatus.UNAUTHORIZED);
      }

      // Check that IP attempt was recorded
      const ipAttempt = await prisma.loginAttempt.findFirst({
        where: {
          identifier_type: 'IP',
        },
      });

      expect(ipAttempt).toBeTruthy();
      expect(ipAttempt!.failed_count).toBe(3);
    });

    it('should not reveal if user exists through lockout messages', async () => {
      const nonExistentEmail = 'nonexistent@example.com';

      // Failed attempts with non-existent email

      const response1 = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: nonExistentEmail,
          password: 'anypassword',
        })
        .expect(HttpStatus.UNAUTHORIZED);

      // Failed attempts with existing email

      const response2 = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword',
        })
        .expect(HttpStatus.UNAUTHORIZED);

      // Both should return generic "Invalid credentials" message

      expect(response1.body.message).toBe('Invalid credentials');

      expect(response2.body.message).toBe('Invalid credentials');
    });

    it('should apply progressive delays', async () => {
      // Make some failed attempts to build up delay
      for (let i = 0; i < 2; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: testUser.email,
            password: 'wrongpassword',
          })
          .expect(HttpStatus.UNAUTHORIZED);
      }

      // Next attempt should have a delay
      const startTime = Date.now();

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword',
        })
        .expect(HttpStatus.UNAUTHORIZED);

      const elapsedTime = Date.now() - startTime;

      // Should have applied at least some delay (allowing for test timing variations)
      // Progressive delay for 3rd attempt should be around 4000ms
      expect(elapsedTime).toBeGreaterThan(3000);
    }, 10000); // Increase timeout for this test
  });

  describe('Lockout Configuration', () => {
    it('should respect lockout duration configuration', async () => {
      const maxAttempts =
        configService.get('security.loginAttempts.maxAttempts') || 5;

      const lockoutDuration =
        configService.get('security.loginAttempts.lockoutDurationMinutes') ||
        15;

      // Lock the account
      for (let i = 0; i < maxAttempts; i++) {
        await request(app.getHttpServer()).post('/auth/login').send({
          email: testUser.email,
          password: 'wrongpassword',
        });
      }

      const attempt = await prisma.loginAttempt.findUnique({
        where: {
          identifier_identifier_type: {
            identifier: testUser.email,
            identifier_type: 'EMAIL',
          },
        },
      });

      expect(attempt!.locked_until).toBeTruthy();

      const expectedUnlockTime = new Date(
        attempt!.last_attempt.getTime() + lockoutDuration * 60 * 1000,
      );

      // Allow for small timing variations
      const timeDifference = Math.abs(
        attempt!.locked_until!.getTime() - expectedUnlockTime.getTime(),
      );
      expect(timeDifference).toBeLessThan(5000); // Within 5 seconds
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      // Simulate database connection issue by closing it
      await prisma.$disconnect();

      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(HttpStatus.INTERNAL_SERVER_ERROR);

      expect(response.body.message).toBe('Login failed');

      // Reconnect for cleanup
      await prisma.$connect();
    });
  });
});
