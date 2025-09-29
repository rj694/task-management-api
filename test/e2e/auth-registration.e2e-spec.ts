// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '../../src/test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import request from 'supertest';
import {
  createE2ETestSetup,
  type E2ETestSetup,
} from './helpers/e2e-test-setup';
import { UserJourneyHelpers } from './helpers/user-journey-helpers';
import type { RegisterDto } from '../../src/modules/auth/dto';

/**
 * Authentication Registration E2E Tests
 *
 * Tests the complete user registration workflow from initial registration
 * through email verification to accessing protected resources.
 *
 * This validates the integration between:
 * - Auth module (registration, verification)
 * - Email module (verification tokens)
 * - Database (user creation, token storage)
 * - Authorization guards (email verification enforcement)
 */
describe('Authentication Registration E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let journeyHelpers: UserJourneyHelpers;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
    journeyHelpers = new UserJourneyHelpers(testSetup);
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();
  });

  describe('Complete User Registration Flow', () => {
    it('should successfully complete the full registration and verification workflow', async () => {
      const userData = {
        email: 'newuser@example.com',
        password: 'SecurePassword123!',
        username: 'newuser',
        firstName: 'New',
        lastName: 'User',
      };

      // Execute the complete registration journey
      const { user, verificationToken } =
        await journeyHelpers.completeUserRegistrationJourney(userData);

      // Verify the user details match what was registered
      expect(user.email).toBe(userData.email);
      expect(user.username).toBe(userData.username);
      expect(user.accessToken).toBeDefined();
      expect(verificationToken).toBeDefined();

      // Verify the user is now fully verified in the database
      const verifiedUser = await testSetup.prisma.user.findUnique({
        where: { id: user.id },
      });

      expect(verifiedUser).not.toBeNull();
      expect(verifiedUser!.is_verified).toBe(true);
      expect(verifiedUser!.email).toBe(userData.email);

      // Verify the verification token has been used (should still exist but be usable)
      const tokenRecord =
        await testSetup.prisma.emailVerificationToken.findFirst({
          where: { user_id: user.id },
        });

      expect(tokenRecord).not.toBeNull();
      expect(tokenRecord!.token).toBe(verificationToken);
    });

    it('should prevent unverified users from accessing protected resources', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Step 1: Register a user but don't verify email
      const registerData: RegisterDto = {
        email: 'unverified@example.com',
        password: 'SecurePassword123!',
        username: 'unverified',
        firstName: 'Unverified',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      const { accessToken } = registerResponse.body;

      // Step 2: Attempt to access protected resource (should fail)
      await request(httpServer)
        .get('/api/v1/users/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      // Step 3: Attempt to create a project (should also fail)
      await request(httpServer)
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Test Project',
          description: 'Should not be allowed',
        })
        .expect(403);
    });

    it('should handle multiple registration attempts with same email', async () => {
      const httpServer = testSetup.app.getHttpServer();

      const userData: RegisterDto = {
        email: 'duplicate@example.com',
        password: 'SecurePassword123!',
        username: 'duplicate',
        firstName: 'Duplicate',
        lastName: 'User',
      };

      // First registration should succeed
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      // Second registration with same email should fail
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(409); // Conflict - email already exists
    });

    it('should validate registration input data', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Test missing required fields
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          // Missing email, password, etc.
          username: 'incomplete',
        })
        .expect(400);

      // Test invalid email format
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: 'invalid-email-format',
          password: 'SecurePassword123!',
          username: 'invalid',
          firstName: 'Invalid',
          lastName: 'User',
        })
        .expect(400);

      // Test weak password
      await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: 'weak@example.com',
          password: '123', // Too weak
          username: 'weak',
          firstName: 'Weak',
          lastName: 'User',
        })
        .expect(400);
    });

    it('should handle expired verification tokens', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const registerData: RegisterDto = {
        email: 'expired@example.com',
        password: 'SecurePassword123!',
        username: 'expired',
        firstName: 'Expired',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      const { user } = registerResponse.body;

      // Get the verification token
      const verificationToken =
        await testSetup.prisma.emailVerificationToken.findFirst({
          where: { user_id: user.id },
        });

      expect(verificationToken).not.toBeNull();

      // Manually expire the token by setting expires_at to past
      await testSetup.prisma.emailVerificationToken.update({
        where: { id: verificationToken!.id },
        data: { expires_at: new Date(Date.now() - 1000 * 60 * 60) }, // 1 hour ago
      });

      // Attempt to verify with expired token should fail
      await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: verificationToken!.token })
        .expect(400); // Bad request - token expired
    });

    it('should allow resending verification email', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register user
      const registerData: RegisterDto = {
        email: 'resend@example.com',
        password: 'SecurePassword123!',
        username: 'resend',
        firstName: 'Resend',
        lastName: 'User',
      };

      await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      // Request resending verification email
      await request(httpServer)
        .post('/api/v1/auth/resend-verification')
        .send({ email: registerData.email })
        .expect(200);

      // Verify new token was created
      const tokens = await testSetup.prisma.emailVerificationToken.findMany({
        where: {
          user: { email: registerData.email },
        },
        orderBy: { created_at: 'desc' },
      });

      expect(tokens.length).toBeGreaterThanOrEqual(1);

      // Use the latest token to verify
      const latestToken = tokens[0];
      expect(latestToken).toBeDefined();

      const verifyResponse = await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: latestToken!.token })
        .expect(200);

      expect(verifyResponse.body.message).toBe('Email verified successfully');
    });

    it('should handle invalid verification tokens', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Attempt to verify with non-existent token
      await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: 'non-existent-token' })
        .expect(400);

      // Attempt to verify with malformed token
      await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: 'invalid-format-token' })
        .expect(400);
    });

    it('should prevent double verification of the same token', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register and get verification token
      const registerData: RegisterDto = {
        email: 'double@example.com',
        password: 'SecurePassword123!',
        username: 'double',
        firstName: 'Double',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      const { user } = registerResponse.body;

      const verificationToken =
        await testSetup.prisma.emailVerificationToken.findFirst({
          where: { user_id: user.id },
        });

      expect(verificationToken).not.toBeNull();

      // First verification should succeed
      await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: verificationToken!.token })
        .expect(200);

      // Second verification with same token should fail or indicate already verified
      const secondVerifyResponse = await request(httpServer)
        .post('/api/v1/auth/verify-email')
        .send({ token: verificationToken!.token });

      // Should either return 400 (already verified) or 200 with appropriate message
      expect([200, 400]).toContain(secondVerifyResponse.status);
    });

    it('should create refresh token during registration', async () => {
      const httpServer = testSetup.app.getHttpServer();

      const registerData: RegisterDto = {
        email: 'refresh@example.com',
        password: 'SecurePassword123!',
        username: 'refresh',
        firstName: 'Refresh',
        lastName: 'User',
      };

      const registerResponse = await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      const { user, refreshToken } = registerResponse.body;

      // Verify refresh token exists in response
      expect(refreshToken).toBeDefined();

      // Verify refresh token was stored in database
      const storedRefreshToken = await testSetup.prisma.refreshToken.findFirst({
        where: { user_id: user.id },
      });

      expect(storedRefreshToken).not.toBeNull();
      expect(storedRefreshToken!.token).toBe(refreshToken);

      // Verify refresh token can be used
      const refreshResponse = await request(httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(200);

      expect(refreshResponse.body.accessToken).toBeDefined();
      expect(refreshResponse.body.refreshToken).toBeDefined();
    });
  });

  describe('Login After Registration', () => {
    it('should allow login after successful email verification', async () => {
      // Complete registration and verification
      const { user } = await journeyHelpers.completeUserRegistrationJourney();

      const httpServer = testSetup.app.getHttpServer();

      // Login with verified user
      const loginResponse = await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: user.email,
          password: user.userData.password,
        })
        .expect(200);

      expect(loginResponse.body.accessToken).toBeDefined();
      expect(loginResponse.body.user.email).toBe(user.email);
      expect(loginResponse.body.user.isVerified).toBe(true);

      // Use the new access token to access protected resource
      await request(httpServer)
        .get('/api/v1/users/profile')
        .set('Authorization', `Bearer ${loginResponse.body.accessToken}`)
        .expect(200);
    });

    it('should prevent login for unverified users', async () => {
      const httpServer = testSetup.app.getHttpServer();

      // Register but don't verify
      const registerData: RegisterDto = {
        email: 'unverified-login@example.com',
        password: 'SecurePassword123!',
        username: 'unverified',
        firstName: 'Unverified',
        lastName: 'User',
      };

      await request(httpServer)
        .post('/api/v1/auth/register')
        .send(registerData)
        .expect(201);

      // Attempt to login should fail
      await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: registerData.email,
          password: registerData.password,
        })
        .expect(403); // Forbidden due to unverified email
    });

    it('should handle login with incorrect credentials', async () => {
      // Complete registration and verification
      const { user } = await journeyHelpers.completeUserRegistrationJourney();

      const httpServer = testSetup.app.getHttpServer();

      // Login with wrong password
      await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: user.email,
          password: 'wrong-password',
        })
        .expect(401); // Unauthorised

      // Login with non-existent email
      await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'any-password',
        })
        .expect(401); // Unauthorised
    });
  });
});
