/**
 * JWT Authentication Consistency Integration Tests
 *
 * Validates that JWT tokens work consistently across all API endpoints,
 * including REST endpoints, WebSocket connections, and utility functions.
 *
 * This test suite specifically addresses the issue where some endpoints
 * would accept tokens while others rejected the same token.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';

import { AppModule } from '../app.module';
import { TokenUtils } from '../common/utils/token.utils';
import { JwtConfigFactory } from '../common/config/jwt-config.factory';
import type { Configuration } from '@config';

describe('JWT Authentication Consistency (Integration)', () => {
  let app: INestApplication;
  let configService: ConfigService<Configuration>;
  let jwtService: JwtService;
  let moduleRef: TestingModule;
  let testToken: string;
  let testUser: any;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    // Initialise services
    configService = app.get(ConfigService);
    jwtService = app.get(JwtService);

    await app.init();
    await app.listen(0); // Use random port for testing
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Create a test user and get authentication token
    const registrationResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `testuser_${Date.now()}@example.com`,
        password: 'TestPassword123@',
        first_name: 'JWT',
        last_name: 'Test',
      })
      .expect(201);

    testUser = registrationResponse.body.user;
    testToken = registrationResponse.body.accessToken;

    // Verify token has correct structure
    expect(testToken).toBeTruthy();
    expect(testUser).toBeTruthy();
  });

  describe('JWT Token Structure Validation', () => {
    it('should create tokens with standardised issuer and audience claims', () => {
      const decodedPayload = TokenUtils.decodeToken(testToken);

      expect(decodedPayload).toBeTruthy();
      expect(decodedPayload!.iss).toBe('task-management-api');
      expect(decodedPayload!.aud).toBe('task-management-app');
      expect(decodedPayload!.sub).toBe(testUser.id);
      expect(decodedPayload!.email).toBe(testUser.email);
    });

    it('should validate tokens consistently with TokenUtils', () => {
      const secret = JwtConfigFactory.getSecret(configService);
      const validationResult = TokenUtils.validateToken(testToken, secret);

      expect(validationResult.isValid).toBe(true);
      expect(validationResult.isExpired).toBe(false);
      expect(validationResult.payload?.sub).toBe(testUser.id);
      expect(validationResult.payload?.email).toBe(testUser.email);
    });
  });

  describe('REST API Endpoint Consistency', () => {
    it('should accept same token on users/me endpoint', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200)
        .expect(res => {
          expect(res.body.id).toBe(testUser.id);
          expect(res.body.email).toBe(testUser.email);
        });
    });

    it('should accept same token on projects endpoint', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200);
    });

    it('should accept same token on project creation', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${testToken}`)
        .send({
          name: 'JWT Test Project',
          description: 'Testing JWT consistency',
        })
        .expect(201)
        .expect(res => {
          expect(res.body.name).toBe('JWT Test Project');
          expect(res.body.owner.id).toBe(testUser.id);
        });
    });

    it('should accept same token on protected health endpoints', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/health/status')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200);
    });
  });

  describe('Token Refresh Consistency', () => {
    it('should maintain token consistency through refresh cycle', async () => {
      // Login to get refresh token
      const loginResponse = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'TestPassword123@',
        })
        .expect(200);

      const { refreshToken, accessToken } = loginResponse.body;

      // Use access token on protected endpoint
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      // Refresh the token
      const refreshResponse = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(200);

      const newAccessToken = refreshResponse.body.accessToken;

      // Verify new token works on all endpoints
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);
    });
  });

  describe('WebSocket Authentication Consistency', () => {
    let socket: Socket;

    afterEach(done => {
      if (socket) {
        socket.disconnect();
        socket.on('disconnect', done);
      } else {
        done();
      }
    });

    it('should accept same token for WebSocket authentication', done => {
      const baseUrl = `http://localhost:${app.getHttpServer().address().port}`;

      socket = io(baseUrl, {
        auth: {
          token: testToken,
        },
        transports: ['websocket'],
        forceNew: true,
      });

      socket.on('connect', () => {
        expect(socket.connected).toBe(true);
        done();
      });

      socket.on('connect_error', error => {
        done(new Error(`WebSocket connection failed: ${error.message}`));
      });

      // Set timeout for connection
      setTimeout(() => {
        if (!socket.connected) {
          done(new Error('WebSocket connection timed out'));
        }
      }, 5000);
    });

    it('should reject invalid tokens for WebSocket authentication', done => {
      const baseUrl = `http://localhost:${app.getHttpServer().address().port}`;
      const invalidToken = 'invalid.jwt.token';

      socket = io(baseUrl, {
        auth: {
          token: invalidToken,
        },
        transports: ['websocket'],
        forceNew: true,
      });

      socket.on('connect', () => {
        done(
          new Error('WebSocket should not have connected with invalid token'),
        );
      });

      socket.on('connect_error', error => {
        expect(error.message).toContain('Authentication');
        done();
      });

      // Set timeout for connection failure
      setTimeout(() => {
        if (socket.connected) {
          done(
            new Error('WebSocket unexpectedly connected with invalid token'),
          );
        } else {
          done();
        }
      }, 3000);
    });
  });

  describe('Token Expiry Consistency', () => {
    it('should consistently reject expired tokens across all endpoints', async () => {
      const secret = JwtConfigFactory.getSecret(configService);

      // Create an expired token for testing
      const expiredToken = TokenUtils.createExpiredTestToken(
        {
          sub: testUser.id,
          email: testUser.email,
        },
        secret,
        '1h', // Expired 1 hour ago
      );

      // Verify TokenUtils correctly identifies it as expired
      const validationResult = TokenUtils.validateToken(expiredToken, secret);
      expect(validationResult.isValid).toBe(false);
      expect(validationResult.isExpired).toBe(true);

      // Verify REST endpoints reject expired token
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });
  });

  describe('Token Metadata Endpoint', () => {
    it('should provide token metadata for valid tokens', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/token-metadata')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200)
        .expect(res => {
          expect(res.body.valid).toBe(true);
          expect(res.body.user.id).toBe(testUser.id);
          expect(res.body.user.email).toBe(testUser.email);
          expect(res.body.expiresAt).toBeTruthy();
          expect(res.body.timeUntilExpiry).toBeTruthy();
        });
    });
  });

  describe('Error Message Consistency', () => {
    it('should provide consistent error messages for token validation failures', async () => {
      const invalidToken = 'invalid.jwt.token';

      const userMeResponse = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${invalidToken}`)
        .expect(401);

      const projectsResponse = await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${invalidToken}`)
        .expect(401);

      // Both endpoints should return consistent error structure
      expect(userMeResponse.body.statusCode).toBe(401);
      expect(projectsResponse.body.statusCode).toBe(401);
    });
  });

  describe('Performance Consistency', () => {
    it('should have consistent validation performance across endpoints', async () => {
      const iterations = 10;
      const timings: number[] = [];

      // Measure token validation performance
      for (let i = 0; i < iterations; i++) {
        const start = Date.now();

        await request(app.getHttpServer())
          .get('/api/v1/users/me')
          .set('Authorization', `Bearer ${testToken}`)
          .expect(200);

        timings.push(Date.now() - start);
      }

      const avgTiming =
        timings.reduce((sum, time) => sum + time, 0) / iterations;
      const maxTiming = Math.max(...timings);

      // JWT validation should be fast (under 100ms per request)
      expect(avgTiming).toBeLessThan(100);
      expect(maxTiming).toBeLessThan(200);
    });
  });
});
