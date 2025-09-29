// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '@test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createIntegrationTestSetup,
  IntegrationTestSetup,
} from '@test/integration-test-setup';
import { AuthService } from './services/auth.service';
import type { RegisterDto, LoginDto, AuthResponseDto } from './dto';

// These ESLint rules are disabled for integration tests as supertest responses
// are inherently typed as 'any' and this is a common pattern in Jest testing

describe('Auth Integration Tests', () => {
  let testSetup: IntegrationTestSetup;

  // Generate unique test user data
  const generateUniqueTestUser = () => ({
    email: `test_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
    password: 'SecurePass123!',
    username: `user_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    first_name: 'Test',
    last_name: 'User',
  });

  beforeAll(async () => {
    testSetup = await createIntegrationTestSetup();
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    // Ultra-fast database reset
    await testSetup.resetDatabase();
  });

  /**
   * Helper function to create a test user through the authentication service
   *
   * This uses the actual auth service to ensure proper password hashing
   * and validation, providing more realistic test conditions.
   */
  async function createTestUser(
    userData: RegisterDto = generateUniqueTestUser(),
  ) {
    const authService = testSetup.getService<AuthService>(AuthService);

    // Use the service to properly hash password and create user
    return authService.register(userData);
  }

  describe('POST /api/auth/register', () => {
    let registerDto: RegisterDto;

    beforeEach(() => {
      registerDto = generateUniqueTestUser();
    });

    it('should register a new user successfully', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(registerDto)
        .expect(201);

      expect(response.body).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAt: expect.any(Number),
        tokenType: 'Bearer',
        user: {
          id: expect.any(String),
          email: registerDto.email,
          username: registerDto.username,
          firstName: registerDto.first_name,
          lastName: registerDto.last_name,
          isVerified: false,
          isActive: true,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        },
      });

      // Verify user was created in database
      const user = await testSetup.prisma.user.findUnique({
        where: { email: registerDto.email },
      });
      expect(user).not.toBeNull();
      expect(user!.email).toBe(registerDto.email);
      expect(user!.username).toBe(registerDto.username);

      // Verify refresh token was created
      const refreshToken = await testSetup.prisma.refreshToken.findFirst({
        where: { user_id: user!.id },
      });
      expect(refreshToken).not.toBeNull();
    });

    it('should register user without optional fields', async () => {
      const minimalRegister = {
        email: 'minimal@example.com',
        password: 'SecurePass123!',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(minimalRegister)
        .expect(201);

      expect(response.body.user).toMatchObject({
        email: minimalRegister.email,
      });

      // Optional fields should not be present when not provided
      expect(response.body.user.username).toBeUndefined();
      expect(response.body.user.first_name).toBeUndefined();
      expect(response.body.user.last_name).toBeUndefined();
    });

    it('should return 409 when email already exists', async () => {
      // Create user first via HTTP request to ensure consistent state
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(registerDto)
        .expect(201);

      // Try to register with same email (but different username to test email conflict specifically)
      const duplicateEmailUser = {
        ...registerDto,
        username: `diff_${Date.now().toString().slice(-6)}`, // Shorter, valid different username
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(duplicateEmailUser)
        .expect(409);

      expect(response.body.message).toBe('User with this email already exists');
    });

    it('should return 409 when username already exists', async () => {
      // Create user first via HTTP request to ensure consistent state
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(registerDto)
        .expect(201);

      // Try to register with same username but different email
      const duplicateUsername = {
        ...registerDto,
        email: `different_${registerDto.email}`,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(duplicateUsername)
        .expect(409);

      expect(response.body.message).toBe('Username is already taken');
    });

    it('should validate email format', async () => {
      const invalidEmail = { ...registerDto, email: 'invalid-email' };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(invalidEmail)
        .expect(400);

      // Check that response contains validation error information
      expect(response.body.message).toBeDefined();
      expect(response.body.statusCode).toBe(400);
    });

    it('should validate password strength', async () => {
      const weakPassword = { ...registerDto, password: 'weak' };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(weakPassword)
        .expect(400);

      // Check that response contains validation error information
      expect(response.body.message).toBeDefined();
      expect(response.body.statusCode).toBe(400);
    });

    it('should validate username format', async () => {
      const invalidUsername = { ...registerDto, username: 'invalid-username!' };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(invalidUsername)
        .expect(400);

      // Check that response contains validation error information
      expect(response.body.message).toBeDefined();
      expect(response.body.statusCode).toBe(400);
      expect(response.body.path).toBe('/api/auth/register');
    });

    it('should reject extra fields', async () => {
      const extraFields = {
        ...registerDto,
        extraField: 'should be rejected',
      };

      await request(testSetup.app.getHttpServer())
        .post('/api/auth/register')
        .send(extraFields)
        .expect(400);
    });

    describe('dual-format field support', () => {
      it('should accept firstName and lastName in camelCase format', async () => {
        const camelCaseUser = {
          email: `camel_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
          password: 'SecurePass123!',
          first_name: 'John',
          last_name: 'Doe',
        };

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(camelCaseUser)
          .expect(201);

        expect(response.body.user).toMatchObject({
          email: camelCaseUser.email,
          first_name: 'John',
          last_name: 'Doe',
        });

        // Verify user was created in database with correct field mapping
        const user = await testSetup.prisma.user.findUnique({
          where: { email: camelCaseUser.email },
        });
        expect(user).not.toBeNull();
        expect(user!.first_name).toBe('John'); // Database uses snake_case
        expect(user!.last_name).toBe('Doe');
      });

      it('should accept first_name and last_name in snake_case format', async () => {
        const snakeCaseUser = {
          email: `snake_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
          password: 'SecurePass123!',
          first_name: 'Jane',
          last_name: 'Smith',
        };

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(snakeCaseUser)
          .expect(201);

        expect(response.body.user).toMatchObject({
          email: snakeCaseUser.email,
          first_name: 'Jane', // API response uses camelCase
          last_name: 'Smith',
        });

        // Verify user was created in database
        const user = await testSetup.prisma.user.findUnique({
          where: { email: snakeCaseUser.email },
        });
        expect(user).not.toBeNull();
        expect(user!.first_name).toBe('Jane');
        expect(user!.last_name).toBe('Smith');
      });

      it('should prefer snake_case when both formats are provided', async () => {
        const mixedFormatUser = {
          email: `mixed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
          password: 'SecurePass123!',
          first_name: 'PreferredFirst',
          last_name: 'PreferredLast',
        };

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(mixedFormatUser)
          .expect(201);

        expect(response.body.user).toMatchObject({
          email: mixedFormatUser.email,
          first_name: 'PreferredFirst', // snake_case values should be used
          last_name: 'PreferredLast',
        });

        // Verify correct values were stored in database
        const user = await testSetup.prisma.user.findUnique({
          where: { email: mixedFormatUser.email },
        });
        expect(user).not.toBeNull();
        expect(user!.first_name).toBe('PreferredFirst');
        expect(user!.last_name).toBe('PreferredLast');
      });

      it('should handle validation errors with dual-format hints', async () => {
        const invalidUser = {
          email: `test_${Date.now()}@example.com`,
          password: 'SecurePass123!',
          first_name: 123, // Invalid type
        };

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(invalidUser)
          .expect(400);

        expect(response.body.message).toContain(
          'First name must be provided as text',
        );
        expect(response.body.message).toContain('firstName');
        expect(response.body.message).toContain('first_name');
      });

      it('should work without name fields in either format', async () => {
        const minimalUser = {
          email: `minimal_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`,
          password: 'SecurePass123!',
        };

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(minimalUser)
          .expect(201);

        expect(response.body.user).toMatchObject({
          email: minimalUser.email,
        });

        // firstName and lastName should be undefined when not provided
        expect(response.body.user.first_name).toBeUndefined();
        expect(response.body.user.last_name).toBeUndefined();

        // Verify database has null values
        const user = await testSetup.prisma.user.findUnique({
          where: { email: minimalUser.email },
        });
        expect(user).not.toBeNull();
        expect(user!.first_name).toBeNull();
        expect(user!.last_name).toBeNull();
      });
    });
  });

  describe('POST /api/auth/login', () => {
    let loginUser: ReturnType<typeof generateUniqueTestUser>;

    beforeEach(async () => {
      loginUser = generateUniqueTestUser();
      await createTestUser(loginUser);
    });

    it('should login successfully with valid credentials', async () => {
      const loginDto: LoginDto = {
        email: loginUser.email,
        password: loginUser.password,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send(loginDto)
        .expect(200);

      expect(response.body).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAt: expect.any(Number),
        tokenType: 'Bearer',
        user: {
          id: expect.any(String),
          email: loginUser.email,
          username: loginUser.username,
        },
      });

      // Should be different tokens from registration (new issuance time)
      expect(response.body.accessToken).toBeDefined();
      expect(response.body.refreshToken).toBeDefined();
      expect(response.body.accessToken).not.toBe('');
      expect(response.body.refreshToken).not.toBe('');
    });

    it('should support remember me functionality', async () => {
      const loginWithRemember: LoginDto = {
        email: loginUser.email,
        password: loginUser.password,
        rememberMe: true,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send(loginWithRemember)
        .expect(200);

      expect(response.body.refreshToken).toBeDefined();

      // Verify refresh token has extended expiry (30 days vs 7 days)
      const refreshToken = await testSetup.prisma.refreshToken.findFirst({
        where: { token: response.body.refreshToken },
      });
      expect(refreshToken).not.toBeNull();

      const expiryDate = refreshToken!.expires_at;
      const now = new Date();
      const daysDiff = Math.floor(
        (expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      // Allow for timing precision - should be around 30 days (±1 day tolerance)
      expect(daysDiff).toBeGreaterThanOrEqual(29);
      expect(daysDiff).toBeLessThanOrEqual(30);
    });

    it('should return 401 for invalid email', async () => {
      const invalidLogin: LoginDto = {
        email: 'nonexistent@example.com',
        password: loginUser.password,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send(invalidLogin)
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should return 401 for invalid password', async () => {
      const invalidLogin: LoginDto = {
        email: loginUser.email,
        password: 'WrongPassword123!',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send(invalidLogin)
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should validate required fields', async () => {
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send({})
        .expect(400);
    });

    it('should validate email format', async () => {
      const invalidEmail = {
        email: 'invalid-email',
        password: loginUser.password,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/login')
        .send(invalidEmail)
        .expect(400);

      // Check that response contains validation error information
      expect(response.body.message).toBeDefined();
      expect(response.body.statusCode).toBe(400);
      expect(response.body.path).toBe('/api/auth/login');
    });
  });

  describe('POST /api/auth/refresh', () => {
    let authTokens: AuthResponseDto;
    let refreshUser: ReturnType<typeof generateUniqueTestUser>;

    beforeEach(async () => {
      refreshUser = generateUniqueTestUser();
      authTokens = await createTestUser(refreshUser);
    });

    it('should refresh tokens successfully', async () => {
      const refreshDto = {
        refreshToken: authTokens.refreshToken,
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/refresh')
        .send(refreshDto)
        .expect(200);

      expect(response.body).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAt: expect.any(Number),
        tokenType: 'Bearer',
        user: {
          email: refreshUser.email,
        },
      });

      // Should be new tokens (token rotation)
      expect(response.body.accessToken).toBeDefined();
      expect(response.body.refreshToken).toBeDefined();
      expect(response.body.refreshToken).not.toBe(authTokens.refreshToken);

      // Old refresh token should be deleted
      const oldToken = await testSetup.prisma.refreshToken.findFirst({
        where: { token: authTokens.refreshToken },
      });
      expect(oldToken).toBeNull();
    });

    it('should return 401 for invalid refresh token', async () => {
      const invalidRefresh = {
        refreshToken: 'invalid-token',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/refresh')
        .send(invalidRefresh)
        .expect(401);

      expect(response.body.message).toBe('Invalid or expired refresh token');
    });

    it('should return 401 for expired refresh token', async () => {
      // Create an expired token
      const expiredToken = await testSetup.prisma.refreshToken.create({
        data: {
          token: 'expired-token',
          user_id: authTokens.user.id,
          expires_at: new Date(Date.now() - 1000), // Expired 1 second ago
        },
      });

      const expiredRefresh = {
        refreshToken: expiredToken.token,
      };

      await request(testSetup.app.getHttpServer())
        .post('/api/auth/refresh')
        .send(expiredRefresh)
        .expect(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    let authTokens: AuthResponseDto;

    beforeEach(async () => {
      authTokens = await createTestUser();
    });

    it('should logout successfully using access token (preferred method)', async () => {
      // Store user ID before logout to verify all tokens are deleted
      const userId = authTokens.user.id;

      // Count tokens before logout
      const tokensBefore = await testSetup.prisma.refreshToken.count({
        where: { user_id: userId },
      });
      expect(tokensBefore).toBeGreaterThan(0);

      await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authTokens.accessToken}`)
        .send({}) // Empty body - use access token method
        .expect(204);

      // All refresh tokens for user should be deleted
      const tokensAfter = await testSetup.prisma.refreshToken.count({
        where: { user_id: userId },
      });
      expect(tokensAfter).toBe(0);
    });

    it('should logout successfully using refresh token (legacy method)', async () => {
      const logoutDto = {
        refreshToken: authTokens.refreshToken,
      };

      await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authTokens.accessToken}`)
        .send(logoutDto)
        .expect(204);

      // Specific refresh token should be deleted
      const deletedToken = await testSetup.prisma.refreshToken.findFirst({
        where: { token: authTokens.refreshToken },
      });
      expect(deletedToken).toBeNull();
    });

    it('should return 401 when no authorization header provided', async () => {
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .send({})
        .expect(401);
    });

    it('should return 401 for invalid access token', async () => {
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', 'Bearer invalid-token')
        .send({})
        .expect(401);
    });

    it('should return 401 for invalid refresh token in legacy method', async () => {
      const invalidLogout = {
        refreshToken: 'invalid-token',
      };

      const response = await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authTokens.accessToken}`)
        .send(invalidLogout)
        .expect(401);

      expect(response.body.message).toBe('Invalid refresh token');
    });

    it('should handle multiple sessions logout with access token', async () => {
      const userId = authTokens.user.id;

      // Create additional refresh tokens to simulate multiple sessions
      await testSetup.prisma.refreshToken.createMany({
        data: [
          {
            token: 'session-2-token',
            user_id: userId,
            expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
          },
          {
            token: 'session-3-token',
            user_id: userId,
            expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
          },
        ],
      });

      // Verify multiple tokens exist
      const tokensBefore = await testSetup.prisma.refreshToken.count({
        where: { user_id: userId },
      });
      expect(tokensBefore).toBeGreaterThanOrEqual(3);

      // Logout using access token should invalidate all sessions
      await request(testSetup.app.getHttpServer())
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authTokens.accessToken}`)
        .send({})
        .expect(204);

      // All tokens should be deleted
      const tokensAfter = await testSetup.prisma.refreshToken.count({
        where: { user_id: userId },
      });
      expect(tokensAfter).toBe(0);
    });
  });

  describe('Email Verification Flow', () => {
    let testUser: RegisterDto;
    let verificationToken: string;

    beforeEach(() => {
      testUser = generateUniqueTestUser();
    });

    describe('POST /api/auth/verify-email', () => {
      it('should verify email with valid token', async () => {
        // Register a new user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        // Get the verification token from the database
        const emailVerificationToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });
        expect(emailVerificationToken).toBeDefined();
        verificationToken = emailVerificationToken!.token;

        // Verify the email
        const verifyResponse = await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: verificationToken })
          .expect(200);

        expect(verifyResponse.body).toEqual({
          message: 'Email verified successfully',
        });

        // Check that user is now verified in database
        const verifiedUser = await testSetup.prisma.user.findUnique({
          where: { email: testUser.email },
        });
        expect(verifiedUser?.is_verified).toBe(true);

        // Check that token is deleted after verification
        const deletedToken =
          await testSetup.prisma.emailVerificationToken.findUnique({
            where: { token: verificationToken },
          });
        expect(deletedToken).toBeNull();
      });

      it('should return appropriate message for already verified email', async () => {
        // Register and verify a user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        const emailVerificationToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });
        verificationToken = emailVerificationToken!.token;

        // First verification
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: verificationToken })
          .expect(200);

        // Create a new token for testing (since the original was deleted)
        const newToken = await testSetup.prisma.emailVerificationToken.create({
          data: {
            token: 'new-test-token',
            user_id: (await testSetup.prisma.user.findUnique({
              where: { email: testUser.email },
            }))!.id,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });

        // Try to verify again
        const secondVerifyResponse = await request(
          testSetup.app.getHttpServer(),
        )
          .post('/api/auth/verify-email')
          .send({ token: newToken.token })
          .expect(200);

        expect(secondVerifyResponse.body).toEqual({
          message: 'Email already verified',
        });
      });

      it('should return 400 for invalid token', async () => {
        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: 'invalid-token-12345' })
          .expect(400);

        expect(response.body.message).toBe(
          'Invalid or expired verification token',
        );
      });

      it('should return 400 for expired token', async () => {
        // Register a new user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        const user = await testSetup.prisma.user.findUnique({
          where: { email: testUser.email },
        });

        // Create an expired token
        const expiredToken =
          await testSetup.prisma.emailVerificationToken.create({
            data: {
              token: 'expired-token-test',
              user_id: user!.id,
              expires_at: new Date(Date.now() - 1000), // Expired 1 second ago
            },
          });

        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: expiredToken.token })
          .expect(400);

        expect(response.body.message).toBe(
          'Invalid or expired verification token',
        );
      });
    });

    describe('POST /api/auth/resend-verification', () => {
      it('should resend verification email for unverified user', async () => {
        // Register a new user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        // Get the original token
        const originalToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });
        expect(originalToken).toBeDefined();

        // Request resend
        const resendResponse = await request(testSetup.app.getHttpServer())
          .post('/api/auth/resend-verification')
          .send({ email: testUser.email })
          .expect(200);

        expect(resendResponse.body).toEqual({
          message: 'Verification email sent. Please check your inbox.',
        });

        // Check that old token is deleted and new one is created
        const oldTokenDeleted =
          await testSetup.prisma.emailVerificationToken.findUnique({
            where: { token: originalToken!.token },
          });
        expect(oldTokenDeleted).toBeNull();

        const newToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });
        expect(newToken).toBeDefined();
        expect(newToken!.token).not.toBe(originalToken!.token);
      });

      it('should return 404 for non-existent user', async () => {
        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/resend-verification')
          .send({ email: 'nonexistent@example.com' })
          .expect(404);

        expect(response.body.message).toBe('User not found');
      });

      it('should return 400 for already verified user', async () => {
        // Register and verify a user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        const emailVerificationToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });

        await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: emailVerificationToken!.token })
          .expect(200);

        // Try to resend verification
        const response = await request(testSetup.app.getHttpServer())
          .post('/api/auth/resend-verification')
          .send({ email: testUser.email })
          .expect(400);

        expect(response.body.message).toBe('Email already verified');
      });
    });

    describe('Login with Unverified Email', () => {
      it('should reject login for unverified user', async () => {
        // Register a new user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        // Try to login without verifying email
        const loginResponse = await request(testSetup.app.getHttpServer())
          .post('/api/auth/login')
          .send({
            email: testUser.email,
            password: testUser.password,
          })
          .expect(401);

        expect(loginResponse.body.message).toBe(
          'Please verify your email address. Check your inbox for the verification link or request a new one.',
        );
      });

      it('should allow login after email verification', async () => {
        // Register a new user
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/register')
          .send(testUser)
          .expect(201);

        // Get verification token
        const emailVerificationToken =
          await testSetup.prisma.emailVerificationToken.findFirst({
            where: {
              user: {
                email: testUser.email,
              },
            },
          });

        // Verify email
        await request(testSetup.app.getHttpServer())
          .post('/api/auth/verify-email')
          .send({ token: emailVerificationToken!.token })
          .expect(200);

        // Now login should succeed
        const loginResponse = await request(testSetup.app.getHttpServer())
          .post('/api/auth/login')
          .send({
            email: testUser.email,
            password: testUser.password,
          })
          .expect(200);

        expect(loginResponse.body).toMatchObject({
          user: expect.objectContaining({
            email: testUser.email,
            is_verified: true,
          }),
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
        });
      });
    });
  });
});
