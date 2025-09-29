// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '../../src/test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

/**
 * Authentication E2E Tests for Seeded Users
 *
 * Tests authentication functionality with database-seeded users
 * to ensure consistent behaviour across development and testing environments.
 */

import request from 'supertest';
import {
  createE2ETestSetup,
  type E2ETestSetup,
} from './helpers/e2e-test-setup';
import { DatabaseSeedService } from '../../src/common/services/database-seed.service';

describe('Authentication with Seeded Users (E2E)', () => {
  let testSetup: E2ETestSetup;
  let seedService: DatabaseSeedService;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
    seedService = testSetup.app.get<DatabaseSeedService>(DatabaseSeedService);

    // Ensure database is seeded with test data
    const status = await seedService.checkSeedingStatus();
    if (status.isNeeded) {
      await seedService.seedIfNeeded();
    }
  });

  afterAll(async () => {
    await testSetup.cleanup();
  });

  describe('Login with Seeded Users', () => {
    it('should successfully login with admin user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'admin@taskmanager.com',
          password: 'SecurePassword123!',
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user.email).toBe('admin@taskmanager.com');
      expect(response.body.user.isVerified).toBe(true);
    });

    it('should successfully login with john.doe user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'john.doe@example.com',
          password: 'SecurePassword123!',
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body.user.email).toBe('john.doe@example.com');
      expect(response.body.user.firstName).toBe('John');
      expect(response.body.user.lastName).toBe('Doe');
    });

    it('should successfully login with test.user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'test.user@example.com',
          password: 'TestPassword123!', // Different password for test user
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body.user.email).toBe('test.user@example.com');
      expect(response.body.user.firstName).toBe('Test');
      expect(response.body.user.lastName).toBe('User');
      expect(response.body.user.isVerified).toBe(true);
    });

    it('should fail login with wrong password for test.user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'test.user@example.com',
          password: 'TestPass123!', // Common mistake - wrong password
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
      expect(response.body).not.toHaveProperty('accessToken');
    });

    it('should fail login with wrong password for seeded user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'john.doe@example.com',
          password: 'WrongPassword123!',
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should fail login with non-existent user', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'AnyPassword123!',
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid credentials');
    });
  });

  describe('Protected Endpoints with Seeded Users', () => {
    let johnToken: string;
    let testUserToken: string;

    beforeEach(async () => {
      // Get tokens for different users
      const johnResponse = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'john.doe@example.com',
          password: 'SecurePassword123!',
        });
      johnToken = johnResponse.body.accessToken;

      const testUserResponse = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'test.user@example.com',
          password: 'TestPassword123!',
        });
      testUserToken = testUserResponse.body.accessToken;
    });

    it('should access user profile with john.doe token', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${johnToken}`)
        .expect(200);

      expect(response.body.email).toBe('john.doe@example.com');
      expect(response.body.firstName).toBe('John');
      expect(response.body.lastName).toBe('Doe');
    });

    it('should access user profile with test.user token', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${testUserToken}`)
        .expect(200);

      expect(response.body.email).toBe('test.user@example.com');
      expect(response.body.firstName).toBe('Test');
      expect(response.body.lastName).toBe('User');
    });

    it('should fail to access profile without token', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/users/me')
        .expect(401);
    });

    it('should fail to access profile with invalid token', async () => {
      await request(testSetup.app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });

  describe('Registration Conflicts with Seeded Users', () => {
    it('should fail to register with existing email (john.doe)', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'john.doe@example.com',
          password: 'NewPassword123!',
          name: 'New John Doe',
        })
        .expect(409);

      expect(response.body.message).toBe('User with this email already exists');
    });

    it('should fail to register with existing email (test.user)', async () => {
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test.user@example.com',
          password: 'AnotherPassword123!',
          name: 'Another Test User',
        })
        .expect(409);

      expect(response.body.message).toBe('User with this email already exists');
    });

    it('should successfully register with new email', async () => {
      const uniqueEmail = `new.user.${Date.now()}@example.com`;
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: uniqueEmail,
          password: 'NewUserPassword123!',
          name: 'Brand New User',
        })
        .expect(201);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body.user.email).toBe(uniqueEmail);
      expect(response.body.user.isVerified).toBe(true); // Auto-verified when EMAIL_ENABLED=false
    });
  });

  describe('Common Authentication Mistakes', () => {
    it('should provide clear error for TestPass123! vs TestPassword123! confusion', async () => {
      const wrongPasswordResponse = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'test.user@example.com',
          password: 'TestPass123!', // Common typo
        })
        .expect(401);

      expect(wrongPasswordResponse.body.message).toBe('Invalid credentials');

      const correctPasswordResponse = await request(
        testSetup.app.getHttpServer(),
      )
        .post('/api/v1/auth/login')
        .send({
          email: 'test.user@example.com',
          password: 'TestPassword123!', // Correct password
        })
        .expect(200);

      expect(correctPasswordResponse.body).toHaveProperty('accessToken');
    });

    it('should handle case sensitivity in email', async () => {
      // Email should be case-insensitive
      const response = await request(testSetup.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'JOHN.DOE@EXAMPLE.COM', // Upper case
          password: 'SecurePassword123!',
        })
        .expect(200);

      expect(response.body.user.email).toBe('john.doe@example.com'); // Stored as lowercase
    });
  });
});
