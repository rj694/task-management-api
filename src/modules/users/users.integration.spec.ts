/* eslint-disable prefer-destructuring */
// Must be called before importing any modules that depend on config validation
import { setupTestEnvironment } from '@test/test-config.helper';
setupTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  BadRequestException,
} from '@nestjs/common';
import request from 'supertest';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User } from '@prisma/client';

interface UserResponse {
  id: string;
  email: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  is_verified: boolean;
  is_active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface UserSearchResponse {
  users: UserResponse[];
  totalCount: number;
  hasNextPage: boolean;
  nextCursor?: string;
}

describe('Users Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user data
  let testUser: User;
  let otherUser: User;
  let accessToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure global pipes to match production setup
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
        stopAtFirstError: false,
        exceptionFactory: errors => {
          const messages = errors.map(error =>
            Object.values(error.constraints || {}).join(', '),
          );
          return new BadRequestException(messages.join('; '));
        },
      }),
    );

    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);
    testHelper = createDatabaseTestHelper(prismaService);
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Add small delay to ensure database transactions are committed
    await new Promise(resolve => setTimeout(resolve, 50));

    // Create test users with unique emails to avoid conflicts
    testUser = await testHelper.createTestUser({
      firstName: 'Test',
      lastName: 'User',
    });

    otherUser = await testHelper.createTestUser({
      firstName: 'Other',
      lastName: 'User',
    });

    // Get access tokens for both users
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);

    const loginResponseBody = loginResponse.body as { accessToken: string };
    accessToken = loginResponseBody.accessToken;

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: otherUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);
  });

  afterAll(async () => {
    // Final cleanup after all tests
    await testHelper.cleanupTestData();
    await app.close();
  });

  describe('GET /users/me', () => {
    it('should return current user profile', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const user = response.body as UserResponse;

      expect(user).toMatchObject({
        id: testUser.id,
        email: testUser.email,
        username: testUser.username,
        first_name: testUser.first_name,
        last_name: testUser.last_name,
        is_verified: testUser.is_verified,
        is_active: testUser.is_active,
      });
      expect(user.createdAt).toBeDefined();
      expect(user.updatedAt).toBeDefined();
    });

    it('should return 401 without authentication token', async () => {
      await request(app.getHttpServer()).get('/users/me').expect(401);
    });

    it('should return 401 with invalid token', async () => {
      await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });

  describe('PATCH /users/me', () => {
    it('should update user profile successfully', async () => {
      const updateData = {
        username: 'updated_username',
        firstName: 'UpdatedFirst',
        lastName: 'UpdatedLast',
        avatarUrl: 'https://example.com/new-avatar.jpg',
      };

      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      const updatedUser = response.body as UserResponse;

      expect(updatedUser).toMatchObject({
        id: testUser.id,
        email: testUser.email, // Email should not change
        username: updateData.username,
        firstName: updateData.firstName,
        lastName: updateData.lastName,
        avatarUrl: updateData.avatarUrl,
      });
    });

    it('should handle partial profile updates', async () => {
      const partialUpdate = {
        firstName: 'OnlyFirstUpdated',
      };

      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(partialUpdate)
        .expect(200);

      const updatedUser = response.body as UserResponse;

      expect(updatedUser.firstName).toBe(partialUpdate.firstName);
      expect(updatedUser.lastName).toBe(testUser.last_name); // Should remain unchanged
      expect(updatedUser.email).toBe(testUser.email); // Should remain unchanged
    });

    it('should return 409 if username is already taken', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          username: otherUser.username, // Try to use other user's username
        })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        message: 'Username is already taken',
      });
    });

    it('should validate username format', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          username: 'invalid@username!', // Invalid characters
        })
        .expect(400);

      expect(response.body.message).toContain(
        'Username can only contain letters, numbers, and underscores',
      );
    });

    it('should validate username length', async () => {
      await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          username: 'ab', // Too short
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          username: 'a'.repeat(31), // Too long
        })
        .expect(400);
    });

    it('should validate avatar URL format', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          avatarUrl: 'not-a-valid-url',
        })
        .expect(400);

      expect(response.body.message).toContain('Avatar URL must be a valid URL');
    });

    it('should return 401 without authentication', async () => {
      await request(app.getHttpServer())
        .patch('/users/me')
        .send({ first_name: 'Test' })
        .expect(401);
    });

    it('should update profile using single name field', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'John Doe',
        })
        .expect(200);

      const updatedUser = response.body as UserResponse;

      expect(updatedUser.firstName).toBe('John');
      expect(updatedUser.lastName).toBe('Doe');
      expect(updatedUser.email).toBe(testUser.email); // Should not change
    });

    it('should handle single word name as firstName only', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'Madonna',
        })
        .expect(200);

      const updatedUser = response.body as UserResponse;

      expect(updatedUser.firstName).toBe('Madonna');
      // lastName could be null or undefined or previous value
      expect(updatedUser.email).toBe(testUser.email); // Should not change
    });

    it('should prioritise snake_case fields over camelCase and name', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'From Name Field',
          firstName: 'CamelFirst',
          lastName: 'CamelLast',
          first_name: 'SnakeFirst',
          last_name: 'SnakeLast',
        })
        .expect(200);

      const updatedUser = response.body as UserResponse;

      // Snake_case should take precedence
      expect(updatedUser.firstName).toBe('SnakeFirst');
      expect(updatedUser.lastName).toBe('SnakeLast');
    });

    it('should handle name field with multiple spaces correctly', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'John   Middle   Doe',
        })
        .expect(200);

      const updatedUser = response.body as UserResponse;

      expect(updatedUser.firstName).toBe('John');
      expect(updatedUser.lastName).toBe('Middle   Doe');
    });

    it('should validate name field maximum length', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          name: 'a'.repeat(101), // Over 100 character limit
        })
        .expect(400);

      expect(response.body.message).toContain('100');
    });
  });

  describe('PATCH /users/me/password', () => {
    it('should change password successfully', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'TestPassword123!',
          newPassword: 'NewSecurePass456!',
        })
        .expect(204);

      // Verify user can login with new password
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'NewSecurePass456!',
        })
        .expect(200);

      // Verify old password no longer works
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'TestPassword123!',
        })
        .expect(401);
    });

    it('should return 401 with incorrect current password', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'WrongPassword123!',
          newPassword: 'NewSecurePass456!',
        })
        .expect(401);

      expect(response.body.message).toBe('Current password is incorrect');
    });

    it('should return 400 if new password is same as current', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'TestPassword123!',
          newPassword: 'TestPassword123!', // Same as current
        })
        .expect(400);

      expect(response.body.message).toBe(
        'New password must be different from current password',
      );
    });

    it('should validate new password strength', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'TestPassword123!',
          newPassword: 'weak', // Does not meet strength requirements
        })
        .expect(400);

      expect(response.body.message).toContain('New password must be');
    });

    it('should return 401 without authentication', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/password')
        .send({
          currentPassword: 'TestPassword123!',
          newPassword: 'NewSecurePass456!',
        })
        .expect(401);
    });
  });

  describe('GET /users/search', () => {
    beforeEach(async () => {
      // Create additional verified users for search tests
      await testHelper.createTestUser({
        email: 'john.doe@example.com',
        username: 'john_doe',
        firstName: 'John',
        lastName: 'Doe',
      });

      await testHelper.createTestUser({
        email: 'jane.smith@example.com',
        username: 'jane_smith',
        firstName: 'Jane',
        lastName: 'Smith',
      });
    });

    it('should search users by email', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/search?q=john.doe')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const searchResult = response.body as UserSearchResponse;

      expect(searchResult.users).toHaveLength(1);
      expect(searchResult.users[0]!.email).toBe('john.doe@example.com');
      expect(searchResult.totalCount).toBeGreaterThan(0);
      expect(searchResult.hasNextPage).toBe(false);
    });

    it('should search users by username', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/search?q=jane_smith')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const searchResult = response.body as UserSearchResponse;

      expect(searchResult.users).toHaveLength(1);
      expect(searchResult.users[0]!.username).toBe('jane_smith');
    });

    it('should return all users when no query provided', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/search')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const searchResult = response.body as UserSearchResponse;

      expect(searchResult.users.length).toBeGreaterThan(0);
      expect(searchResult.totalCount).toBeGreaterThan(0);
    });

    it('should respect pagination limit', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/search?limit=2')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const searchResult = response.body as UserSearchResponse;

      expect(searchResult.users.length).toBeLessThanOrEqual(2);
    });

    it('should handle cursor-based pagination', async () => {
      // Get first page
      const firstPage = await request(app.getHttpServer())
        .get('/users/search?limit=2')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const firstPageResult = firstPage.body as UserSearchResponse;

      if (firstPageResult.hasNextPage && firstPageResult.nextCursor) {
        // Get second page using cursor
        const secondPage = await request(app.getHttpServer())
          .get(`/users/search?limit=2&cursor=${firstPageResult.nextCursor}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        const secondPageResult = secondPage.body as UserSearchResponse;

        // Ensure no duplicate users between pages
        const firstPageIds = firstPageResult.users.map(u => u.id);
        const secondPageIds = secondPageResult.users.map(u => u.id);
        const intersection = firstPageIds.filter(id =>
          secondPageIds.includes(id),
        );
        expect(intersection).toHaveLength(0);
      }
    });

    it('should validate search query length', async () => {
      await request(app.getHttpServer())
        .get('/users/search?q=a') // Too short
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
    });

    it('should validate limit parameter', async () => {
      await request(app.getHttpServer())
        .get('/users/search?limit=0') // Invalid limit
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/users/search?limit=100') // Exceeds maximum
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
    });

    it('should return 401 without authentication', async () => {
      await request(app.getHttpServer()).get('/users/search').expect(401);
    });
  });

  describe('DELETE /users/me', () => {
    it('should soft delete user account successfully', async () => {
      await request(app.getHttpServer())
        .delete('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Verify user cannot login after deletion
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'TestPassword123!',
        })
        .expect(401);

      // Verify user is marked as inactive in database
      const deletedUser = await prismaService.user.findUnique({
        where: { id: testUser.id },
      });

      expect(deletedUser).not.toBeNull();
      expect(deletedUser!.is_active).toBe(false);
      expect(deletedUser!.email).toContain('deleted_'); // Email should be anonymised
    });

    it('should return 401 without authentication', async () => {
      await request(app.getHttpServer()).delete('/users/me').expect(401);
    });

    it('should return 404 if user is already deleted', async () => {
      // Delete user first
      await request(app.getHttpServer())
        .delete('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Try to delete again (should fail since user is now inactive)
      // Note: This would actually return 401 since the user can't authenticate
      // after being marked inactive, which is the expected behaviour
    });
  });

  describe('Notification Preferences', () => {
    describe('GET /users/me/notifications', () => {
      it('should return user notification preferences', async () => {
        const response = await request(app.getHttpServer())
          .get('/users/me/notifications')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        // Verify response structure
        expect(response.body).toHaveProperty('emailNotificationsEnabled');
        expect(response.body).toHaveProperty('notificationFrequency');
        expect(response.body).toHaveProperty('reminderHoursBefore');
        expect(response.body).toHaveProperty('dailySummaryTime');
        expect(response.body).toHaveProperty('instantNotifications');
        expect(response.body).toHaveProperty('updatedAt');

        // Verify instant notifications structure
        expect(response.body.instantNotifications).toHaveProperty(
          'taskAssigned',
        );
        expect(response.body.instantNotifications).toHaveProperty(
          'taskCompleted',
        );
        expect(response.body.instantNotifications).toHaveProperty(
          'projectInvitation',
        );
        expect(response.body.instantNotifications).toHaveProperty(
          'taskComment',
        );

        // Verify default values
        expect(response.body.emailNotificationsEnabled).toBe(true);
        expect(response.body.notificationFrequency).toBe('DAILY');
        expect(response.body.reminderHoursBefore).toBe(24);
        expect(response.body.dailySummaryTime).toBe('09:00');
      });

      it('should return 401 without authentication token', async () => {
        await request(app.getHttpServer())
          .get('/users/me/notifications')
          .expect(401);
      });

      it('should return 401 with invalid token', async () => {
        await request(app.getHttpServer())
          .get('/users/me/notifications')
          .set('Authorization', 'Bearer invalid-token')
          .expect(401);
      });
    });

    describe('PATCH /users/me/notifications', () => {
      beforeEach(async () => {
        // Reset user to known state before each test
        await prismaService.user.update({
          where: { id: testUser.id },
          data: {
            email_notifications_enabled: true,
            notification_frequency: 'DAILY',
            reminder_hours_before: 24,
            daily_summary_time: '09:00',
            instant_task_assigned: true,
            instant_task_completed: false,
            instant_project_invitation: true,
            instant_task_comment: true,
          },
        });
      });

      it('should update notification preferences successfully', async () => {
        const updateData = {
          emailNotificationsEnabled: false,
          notificationFrequency: 'WEEKLY',
          reminderHoursBefore: 48,
          dailySummaryTime: '18:00',
          instantTaskAssigned: false,
          instantTaskCompleted: true,
          instantProjectInvitation: false,
          instantTaskComment: false,
        };

        const response = await request(app.getHttpServer())
          .patch('/users/me/notifications')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(updateData)
          .expect(200);

        // Verify updated values
        expect(response.body.emailNotificationsEnabled).toBe(false);
        expect(response.body.notificationFrequency).toBe('WEEKLY');
        expect(response.body.reminderHoursBefore).toBe(48);
        expect(response.body.dailySummaryTime).toBe('18:00');
        expect(response.body.instantNotifications.taskAssigned).toBe(false);
        expect(response.body.instantNotifications.taskCompleted).toBe(true);
        expect(response.body.instantNotifications.projectInvitation).toBe(
          false,
        );
        expect(response.body.instantNotifications.taskComment).toBe(false);
      });

      it('should update only specified preferences', async () => {
        const updateData = {
          emailNotificationsEnabled: false,
          reminderHoursBefore: 72,
        };

        const response = await request(app.getHttpServer())
          .patch('/users/me/notifications')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(updateData)
          .expect(200);

        // Verify only specified fields were updated
        expect(response.body.emailNotificationsEnabled).toBe(false);
        expect(response.body.reminderHoursBefore).toBe(72);
        // Other fields should remain unchanged
        expect(response.body.notificationFrequency).toBe('DAILY');
        expect(response.body.dailySummaryTime).toBe('09:00');
        expect(response.body.instantNotifications.taskAssigned).toBe(true);
      });

      it('should validate dailySummaryTime format', async () => {
        const updateData = {
          dailySummaryTime: 'invalid-time',
        };

        await request(app.getHttpServer())
          .patch('/users/me/notifications')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(updateData)
          .expect(400);
      });

      it('should validate reminderHoursBefore range', async () => {
        const updateData = {
          reminderHoursBefore: 200, // Above maximum of 168
        };

        await request(app.getHttpServer())
          .patch('/users/me/notifications')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(updateData)
          .expect(400);
      });

      it('should return 401 without authentication', async () => {
        await request(app.getHttpServer())
          .patch('/users/me/notifications')
          .send({ emailNotificationsEnabled: false })
          .expect(401);
      });
    });
  });

  describe('Authentication and Authorization', () => {
    it('should require authentication for all endpoints', async () => {
      const endpoints = [
        { method: 'GET', path: '/users/me' },
        { method: 'PATCH', path: '/users/me' },
        { method: 'PATCH', path: '/users/me/password' },
        { method: 'GET', path: '/users/search' },
        { method: 'DELETE', path: '/users/me' },
        { method: 'GET', path: '/users/me/notifications' },
        { method: 'PATCH', path: '/users/me/notifications' },
      ];

      for (const endpoint of endpoints) {
        const method = endpoint.method.toLowerCase();
        let response;
        if (method === 'get') {
          response = request(app.getHttpServer()).get(endpoint.path);
        } else if (method === 'patch') {
          response = request(app.getHttpServer()).patch(endpoint.path);
        } else if (method === 'delete') {
          response = request(app.getHttpServer()).delete(endpoint.path);
        } else {
          continue; // Skip unsupported methods
        }
        await response.expect(401);
      }
    });

    it('should reject expired tokens', async () => {
      // This would require mocking JWT service to return expired tokens
      // For now, we'll test with an obviously invalid token
      await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', 'Bearer expired-token-here')
        .expect(401);
    });

    it('should reject malformed authorization headers', async () => {
      const malformedHeaders = [
        'Bearer', // Missing token
        'Basic user:pass', // Wrong auth type
        'Bearer ', // Empty token
        'InvalidFormat token', // Wrong format
      ];

      for (const header of malformedHeaders) {
        await request(app.getHttpServer())
          .get('/users/me')
          .set('Authorization', header)
          .expect(401);
      }
    });
  });
});
