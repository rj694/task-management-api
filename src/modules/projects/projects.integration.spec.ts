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
import { CacheService } from '@common/services/cache.service';
import { createDatabaseTestHelper } from '@test/database-test.helper';
import type { User } from '@prisma/client';

interface ProjectResponse {
  id: string;
  name: string;
  description: string | null;
  color: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  owner: {
    id: string;
    email: string;
    username: string | null;
  };
  taskCount?: number;
  memberCount?: number;
}

describe('Projects Integration Tests', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let cacheService: CacheService;
  let testHelper: ReturnType<typeof createDatabaseTestHelper>;

  // Test user data
  let testUser: User;
  let otherUser: User;
  let accessToken: string;
  let otherAccessToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure global pipes to match production setup exactly
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: {
          target: false,
          value: false,
        },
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
    cacheService = moduleFixture.get<CacheService>(CacheService);
    testHelper = createDatabaseTestHelper(prismaService);
  });

  beforeEach(async () => {
    // Clean up existing test data
    await testHelper.cleanupTestData();

    // Clear cache to prevent cross-test pollution
    await cacheService.reset();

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

    const otherLoginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: otherUser.email,
        password: 'TestPassword123!',
      })
      .expect(200);

    const otherLoginResponseBody = otherLoginResponse.body as {
      accessToken: string;
    };
    otherAccessToken = otherLoginResponseBody.accessToken;
  });

  afterEach(async () => {
    await testHelper.cleanupTestData();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /projects', () => {
    it('should create a new project successfully', async () => {
      const createProjectDto = {
        name: 'Test Project',
        description: 'A test project for integration testing',
        color: '#3b82f6',
      };

      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createProjectDto)
        .expect(201);

      expect(response.body).toMatchObject({
        name: createProjectDto.name,
        description: createProjectDto.description,
        color: createProjectDto.color,
        is_archived: false,
        owner: {
          id: testUser.id,
          email: testUser.email,
          username: testUser.username,
        },
        taskCount: 0,
        memberCount: 0,
      });

      const responseBody = response.body as ProjectResponse;
      expect(responseBody.id).toBeDefined();
      expect(responseBody.created_at).toBeDefined();
      expect(responseBody.updated_at).toBeDefined();
    });

    it('should create a project with default color when not provided', async () => {
      const createProjectDto = {
        name: 'Test Project',
        description: 'A test project without color',
      };

      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(createProjectDto)
        .expect(201);

      const responseBody = response.body as ProjectResponse;
      expect(responseBody.color).toBe('#3b82f6');
    });

    it('should fail with validation errors for invalid data', async () => {
      const invalidData = {
        name: '', // Empty name should fail
        color: 'invalid-color', // Invalid hex color
      };

      await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidData)
        .expect(400);
    });

    it('should accept "colour" field (British spelling)', async () => {
      const dataWithBritishSpelling = {
        name: 'Test Project British',
        description: 'Testing British spelling validation',
        colour: '#3b82f6', // UK spelling should now be accepted
      };

      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dataWithBritishSpelling)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.name).toBe(dataWithBritishSpelling.name);
      expect(response.body.description).toBe(
        dataWithBritishSpelling.description,
      );
      expect(response.body.color).toBe('#3b82f6'); // Should be normalised to 'color' in response
      expect(response.body).not.toHaveProperty('colour'); // Should not have colour in response
    });

    it('should reject providing both "color" and "colour" fields', async () => {
      const dataWithBothSpellings = {
        name: 'Test Project Both',
        description: 'Testing mutual exclusivity validation',
        color: '#3b82f6',
        colour: '#10b981', // Both provided - should be rejected
      };

      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dataWithBothSpellings)
        .expect(400);

      expect(response.body.message).toContain(
        'Only one of "color" or "colour" can be provided, not both',
      );
    });

    it('should accept "color" field with valid hex color', async () => {
      const dataWithAmericanSpelling = {
        name: 'Test Project',
        description: 'Testing field validation',
        color: '#3b82f6', // US spelling should be accepted
      };

      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dataWithAmericanSpelling)
        .expect(201);

      expect(response.body.color).toBe('#3b82f6');
      expect(response.body.name).toBe('Test Project');
    });

    it('should fail without authentication', async () => {
      const createProjectDto = {
        name: 'Test Project',
      };

      await request(app.getHttpServer())
        .post('/projects')
        .send(createProjectDto)
        .expect(401);
    });
  });

  describe('GET /projects', () => {
    beforeEach(async () => {
      // Create test projects
      await testHelper.createTestProject(testUser.id, {
        name: 'User 1 Project 1',
        description: 'First project owned by user 1',
      });

      await testHelper.createTestProject(testUser.id, {
        name: 'User 1 Project 2',
        description: 'Second project owned by user 1',
      });

      await testHelper.createTestProject(otherUser.id, {
        name: 'Other User Project',
        description: 'Project owned by other user',
      });

      // Create an archived project
      const archivedProject = await testHelper.createTestProject(testUser.id, {
        name: 'Archived Project',
        description: 'This project is archived',
      });

      await prismaService.project.update({
        where: { id: archivedProject.id },
        data: { is_archived: true },
      });
    });

    it('should return all projects for authenticated user (excluding archived)', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const responseBody = response.body as ProjectResponse[];
      expect(responseBody).toHaveLength(2);
      expect(responseBody.every(project => !project.is_archived)).toBe(true);
      expect(
        responseBody.every(project => project.owner.id === testUser.id),
      ).toBe(true);
    });

    it('should include archived projects when requested', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects?includeArchived=true')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const responseBody = response.body as ProjectResponse[];
      expect(responseBody).toHaveLength(3);
      expect(responseBody.some(project => project.is_archived)).toBe(true);
    });

    it('should return empty array when user has no projects', async () => {
      // Create a new user with no projects
      await testHelper.createTestUser({
        email: 'new@example.com',
        username: 'newuser',
      });

      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'new@example.com',
          password: 'TestPassword123!',
        })
        .expect(200);

      const loginResponseBody = loginResponse.body as { accessToken: string };
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${loginResponseBody.accessToken}`)
        .expect(200);

      expect(response.body).toHaveLength(0);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer()).get('/projects').expect(401);
    });
  });

  describe('GET /projects/:id', () => {
    let testProject: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Test Project',
        description: 'A test project',
      });
    });

    it('should return project details for owner', async () => {
      const response = await request(app.getHttpServer())
        .get(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: testProject.name,
        description: testProject.description,
        owner: {
          id: testUser.id,
          email: testUser.email,
        },
      });
    });

    it('should return 404 for non-existent project', async () => {
      const fakeId = '550e8400-e29b-41d4-a716-446655440000';

      await request(app.getHttpServer())
        .get(`/projects/${fakeId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should return 403 when user lacks access to project', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should fail with invalid UUID format', async () => {
      await request(app.getHttpServer())
        .get('/projects/invalid-uuid')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${testProject.id}`)
        .expect(401);
    });
  });

  describe('PATCH /projects/:id', () => {
    let testProject: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Original Project',
        description: 'Original description',
      });
    });

    it('should update project successfully for owner', async () => {
      const updateData = {
        name: 'Updated Project',
        description: 'Updated description',
        color: '#10b981',
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: updateData.name,
        description: updateData.description,
        color: updateData.color,
      });
    });

    it('should support partial updates', async () => {
      const updateData = {
        name: 'Partially Updated Project',
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.name).toBe(updateData.name);
      expect(response.body.description).toBe(testProject.description);
    });

    it('should update project colour using British spelling', async () => {
      const updateData = {
        name: 'British Colour Update',
        colour: '#e11d48', // British spelling for update
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        id: testProject.id,
        name: updateData.name,
        color: '#e11d48', // Should be normalised to American spelling in response
      });
      expect(response.body).not.toHaveProperty('colour'); // Should not have colour in response
    });

    it('should reject update with both colour spellings', async () => {
      const updateData = {
        name: 'Invalid Update',
        color: '#10b981',
        colour: '#e11d48', // Both spellings provided - should fail
      };

      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updateData)
        .expect(400);

      expect(response.body.message).toContain(
        'Only one of "color" or "colour" can be provided, not both',
      );
    });

    it('should fail when user is not owner', async () => {
      const updateData = {
        name: 'Unauthorized Update',
      };

      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .send(updateData)
        .expect(403);
    });

    it('should fail with validation errors', async () => {
      const invalidData = {
        name: '', // Empty name
        color: 'invalid-color',
      };

      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send(invalidData)
        .expect(400);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}`)
        .send({ name: 'Updated' })
        .expect(401);
    });
  });

  describe('PATCH /projects/:id/archive', () => {
    let testProject: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Project to Archive',
      });
    });

    it('should archive project successfully for owner', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/archive`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.is_archived).toBe(true);
    });

    it('should fail when user is not owner', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/archive`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/archive`)
        .expect(401);
    });
  });

  describe('PATCH /projects/:id/unarchive', () => {
    let testProject: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Archived Project',
      });

      // Archive the project first
      await prismaService.project.update({
        where: { id: testProject.id },
        data: { is_archived: true },
      });
    });

    it('should unarchive project successfully for owner', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/unarchive`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.is_archived).toBe(false);
    });

    it('should fail when user is not owner', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/unarchive`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${testProject.id}/unarchive`)
        .expect(401);
    });
  });

  describe('DELETE /projects/:id', () => {
    let testProject: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Project to Delete',
      });
    });

    it('should delete project successfully for owner', async () => {
      await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Verify project is actually deleted
      const deletedProject = await prismaService.project.findUnique({
        where: { id: testProject.id },
      });

      expect(deletedProject).toBeNull();
    });

    it('should fail when user is not owner', async () => {
      await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}`)
        .set('Authorization', `Bearer ${otherAccessToken}`)
        .expect(403);
    });

    it('should fail for non-existent project', async () => {
      const fakeId = '550e8400-e29b-41d4-a716-446655440000';

      await request(app.getHttpServer())
        .delete(`/projects/${fakeId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('should fail without authentication', async () => {
      await request(app.getHttpServer())
        .delete(`/projects/${testProject.id}`)
        .expect(401);
    });
  });

  describe('Project Membership Endpoints', () => {
    let testProject: any;
    let memberUser: any;

    beforeEach(async () => {
      testProject = await testHelper.createTestProject(testUser.id, {
        name: 'Project with Members',
      });

      // Create a third user to use as a member
      memberUser = await testHelper.createTestUser({
        firstName: 'Member',
        lastName: 'User',
      });
    });

    describe('GET /projects/:id/members', () => {
      beforeEach(async () => {
        // Add a member to the project
        await prismaService.projectMember.create({
          data: {
            user_id: memberUser.id,
            project_id: testProject.id,
            role: 'MEMBER',
          },
        });
      });

      it('should get project members for project owner', async () => {
        const response = await request(app.getHttpServer())
          .get(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body).toHaveLength(2); // Owner + 1 member

        // Check owner is first
        expect(response.body[0].isOwner).toBe(true);
        expect(response.body[0].userId).toBe(testUser.id);

        // Check member
        expect(response.body[1].isOwner).toBe(false);
        expect(response.body[1].userId).toBe(memberUser.id);
        expect(response.body[1].role).toBe('MEMBER');
      });

      it('should fail for non-members', async () => {
        await request(app.getHttpServer())
          .get(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${otherAccessToken}`)
          .expect(403);
      });

      it('should fail without authentication', async () => {
        await request(app.getHttpServer())
          .get(`/projects/${testProject.id}/members`)
          .expect(401);
      });
    });

    describe('POST /projects/:id/members', () => {
      it('should add member by email successfully', async () => {
        const response = await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            email: memberUser.email,
            role: 'MEMBER',
          })
          .expect(201);

        expect(response.body.userId).toBe(memberUser.id);
        expect(response.body.role).toBe('MEMBER');
        expect(response.body.isOwner).toBe(false);

        // Verify member was actually added to database
        const member = await prismaService.projectMember.findUnique({
          where: {
            user_id_project_id: {
              user_id: memberUser.id,
              project_id: testProject.id,
            },
          },
        });
        expect(member).toBeTruthy();
        expect(member?.role).toBe('MEMBER');
      });

      it('should add member by userId successfully', async () => {
        const response = await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            userId: memberUser.id,
            role: 'VIEWER',
          })
          .expect(201);

        expect(response.body.userId).toBe(memberUser.id);
        expect(response.body.role).toBe('VIEWER');
      });

      it('should fail when user is already a member', async () => {
        // Add member first
        await prismaService.projectMember.create({
          data: {
            user_id: memberUser.id,
            project_id: testProject.id,
            role: 'MEMBER',
          },
        });

        await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            email: memberUser.email,
            role: 'ADMIN',
          })
          .expect(409);
      });

      it('should fail when trying to add non-existent user', async () => {
        await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            email: 'nonexistent@example.com',
            role: 'MEMBER',
          })
          .expect(404);
      });

      it('should fail for non-owner/non-admin', async () => {
        await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${otherAccessToken}`)
          .send({
            email: memberUser.email,
            role: 'MEMBER',
          })
          .expect(403);
      });

      it('should validate required fields', async () => {
        await request(app.getHttpServer())
          .post(`/projects/${testProject.id}/members`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            role: 'MEMBER',
            // No email or userId
          })
          .expect(400);
      });
    });

    describe('PATCH /projects/:id/members/:userId', () => {
      beforeEach(async () => {
        // Add a member first
        await prismaService.projectMember.create({
          data: {
            user_id: memberUser.id,
            project_id: testProject.id,
            role: 'MEMBER',
          },
        });
      });

      it('should update member role successfully', async () => {
        const response = await request(app.getHttpServer())
          .patch(`/projects/${testProject.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            role: 'ADMIN',
          })
          .expect(200);

        expect(response.body.userId).toBe(memberUser.id);
        expect(response.body.role).toBe('ADMIN');

        // Verify in database
        const updatedMember = await prismaService.projectMember.findUnique({
          where: {
            user_id_project_id: {
              user_id: memberUser.id,
              project_id: testProject.id,
            },
          },
        });
        expect(updatedMember?.role).toBe('ADMIN');
      });

      it('should fail when trying to update non-existent member', async () => {
        await request(app.getHttpServer())
          .patch(`/projects/${testProject.id}/members/${otherUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            role: 'ADMIN',
          })
          .expect(404);
      });

      it('should fail when trying to update owner role', async () => {
        await request(app.getHttpServer())
          .patch(`/projects/${testProject.id}/members/${testUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            role: 'MEMBER',
          })
          .expect(403);
      });

      it('should fail for non-owner when granting admin role', async () => {
        // Make the other user an admin first
        await prismaService.projectMember.create({
          data: {
            user_id: otherUser.id,
            project_id: testProject.id,
            role: 'ADMIN',
          },
        });

        // Admin tries to grant admin role to member (should fail)
        await request(app.getHttpServer())
          .patch(`/projects/${testProject.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${otherAccessToken}`)
          .send({
            role: 'ADMIN',
          })
          .expect(403);
      });
    });

    describe('DELETE /projects/:id/members/:userId', () => {
      beforeEach(async () => {
        // Add a member first
        await prismaService.projectMember.create({
          data: {
            user_id: memberUser.id,
            project_id: testProject.id,
            role: 'MEMBER',
          },
        });
      });

      it('should remove member successfully by owner', async () => {
        await request(app.getHttpServer())
          .delete(`/projects/${testProject.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(204);

        // Verify member was removed
        const member = await prismaService.projectMember.findUnique({
          where: {
            user_id_project_id: {
              user_id: memberUser.id,
              project_id: testProject.id,
            },
          },
        });
        expect(member).toBeNull();
      });

      it('should allow self-removal', async () => {
        // Get token for the member user
        const loginResponse = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: memberUser.email,
            password: 'TestPassword123!',
          })
          .expect(200);

        const memberAccessToken = loginResponse.body.accessToken;

        await request(app.getHttpServer())
          .delete(`/projects/${testProject.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${memberAccessToken}`)
          .expect(204);

        // Verify member was removed
        const member = await prismaService.projectMember.findUnique({
          where: {
            user_id_project_id: {
              user_id: memberUser.id,
              project_id: testProject.id,
            },
          },
        });
        expect(member).toBeNull();
      });

      it('should fail when trying to remove owner', async () => {
        await request(app.getHttpServer())
          .delete(`/projects/${testProject.id}/members/${testUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(403);
      });

      it('should fail when trying to remove non-existent member', async () => {
        await request(app.getHttpServer())
          .delete(`/projects/${testProject.id}/members/${otherUser.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(404);
      });

      it('should fail for non-privileged users', async () => {
        await request(app.getHttpServer())
          .delete(`/projects/${testProject.id}/members/${memberUser.id}`)
          .set('Authorization', `Bearer ${otherAccessToken}`)
          .expect(403);
      });
    });
  });
});
