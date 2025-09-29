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
  type E2ETestUser,
} from './helpers/e2e-test-setup';
import { UserJourneyHelpers } from './helpers/user-journey-helpers';
import { ProjectRole, Priority, TaskStatus } from '@prisma/client';

/**
 * Project Collaboration E2E Tests
 *
 * Tests the complete workflow of project collaboration including:
 * - Member invitation and management
 * - Role-based access control (VIEWER, MEMBER, ADMIN)
 * - Permission boundaries and enforcement
 * - Cross-user collaboration scenarios
 * - Member activity tracking
 *
 * This validates the integration between:
 * - Auth module (user authentication)
 * - Projects module (membership management)
 * - Users module (user lookup)
 * - Authorization guards (role-based permissions)
 * - Activity logging (collaboration audit trail)
 */
describe('Project Collaboration E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let journeyHelpers: UserJourneyHelpers;
  let owner: E2ETestUser;
  let member: E2ETestUser;
  let viewer: E2ETestUser;
  let outsider: E2ETestUser;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup();
    journeyHelpers = new UserJourneyHelpers(testSetup);
  }, 30000);

  afterAll(async () => {
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();

    // Create multiple users for collaboration testing
    owner = await testSetup.createAuthenticatedUser(
      {
        username: 'project-owner',
        email: 'owner@example.com',
      },
      'owner',
    );

    member = await testSetup.createAuthenticatedUser(
      {
        username: 'project-member',
        email: 'member@example.com',
      },
      'member',
    );

    viewer = await testSetup.createAuthenticatedUser(
      {
        username: 'project-viewer',
        email: 'viewer@example.com',
      },
      'viewer',
    );

    outsider = await testSetup.createAuthenticatedUser(
      {
        username: 'project-outsider',
        email: 'outsider@example.com',
      },
      'outsider',
    );
  });

  describe('Complete Project Collaboration Journey', () => {
    it('should successfully complete the full collaboration workflow', async () => {
      // Create a project as owner
      const project = await testSetup.createTestProject(owner, {
        name: 'Collaboration Test Project',
        description: 'Testing project collaboration features',
      });

      // Execute the complete collaboration journey
      const { membership, permissionTestResults } =
        await journeyHelpers.completeProjectCollaborationJourney(
          owner,
          member,
          project.id,
        );

      // Verify membership creation
      expect(membership.userId).toBe(member.id);
      expect(membership.projectId).toBe(project.id);
      expect(membership.role).toBe(ProjectRole.ADMIN); // Should be ADMIN after role elevation

      // Verify permission test results
      expect(permissionTestResults.memberCanAccessProject).toBe(true);
      expect(permissionTestResults.memberCanCreateTasks).toBe(true);
      expect(permissionTestResults.memberCanUpdateOwnTasks).toBe(true);
      expect(permissionTestResults.memberCannotDeleteProject).toBe(true);
      expect(
        permissionTestResults.memberCannotManageMembersAsRegularMember,
      ).toBe(true);
      expect(permissionTestResults.adminCanManageMembers).toBe(true);

      // Verify membership exists in database
      const dbMembership = await testSetup.prisma.projectMember.findFirst({
        where: {
          project_id: project.id,
          user_id: member.id,
        },
      });

      expect(dbMembership).not.toBeNull();
      expect(dbMembership!.role).toBe(ProjectRole.ADMIN);
    });
  });

  describe('Member Management Operations', () => {
    let project: any;

    beforeEach(async () => {
      project = await testSetup.createTestProject(owner, {
        name: 'Member Management Project',
      });
    });

    it('should add members with different roles', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Add member as VIEWER
      const viewerMembershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: viewer.id,
          role: ProjectRole.VIEWER,
        })
        .expect(201);

      expect(viewerMembershipResponse.body.role).toBe(ProjectRole.VIEWER);
      expect(viewerMembershipResponse.body.user.id).toBe(viewer.id);

      // Add member as MEMBER
      const regularMembershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: member.id,
          role: ProjectRole.MEMBER,
        })
        .expect(201);

      expect(regularMembershipResponse.body.role).toBe(ProjectRole.MEMBER);
      expect(regularMembershipResponse.body.user.id).toBe(member.id);

      // List project members
      const membersResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .expect(200);

      expect(membersResponse.body.members.length).toBe(2);

      const memberRoles = membersResponse.body.members.map((m: any) => ({
        userId: m.user.id,
        role: m.role,
      }));

      expect(memberRoles).toContainEqual({
        userId: viewer.id,
        role: ProjectRole.VIEWER,
      });
      expect(memberRoles).toContainEqual({
        userId: member.id,
        role: ProjectRole.MEMBER,
      });
    });

    it('should prevent duplicate memberships', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Add member first time
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: member.id,
          role: ProjectRole.MEMBER,
        })
        .expect(201);

      // Attempt to add same member again
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: member.id,
          role: ProjectRole.VIEWER,
        })
        .expect(409); // Conflict - already a member
    });

    it('should update member roles', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Add member as VIEWER
      const membershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: member.id,
          role: ProjectRole.VIEWER,
        })
        .expect(201);

      const membershipId = membershipResponse.body.id;

      // Promote to MEMBER
      const promotionResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/members/${membershipId}`)
        .set(ownerHeaders)
        .send({ role: ProjectRole.MEMBER })
        .expect(200);

      expect(promotionResponse.body.role).toBe(ProjectRole.MEMBER);

      // Promote to ADMIN
      const adminPromotionResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/members/${membershipId}`)
        .set(ownerHeaders)
        .send({ role: ProjectRole.ADMIN })
        .expect(200);

      expect(adminPromotionResponse.body.role).toBe(ProjectRole.ADMIN);

      // Demote back to VIEWER
      const demotionResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/members/${membershipId}`)
        .set(ownerHeaders)
        .send({ role: ProjectRole.VIEWER })
        .expect(200);

      expect(demotionResponse.body.role).toBe(ProjectRole.VIEWER);
    });

    it('should remove members from project', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Add member
      const membershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: member.id,
          role: ProjectRole.MEMBER,
        })
        .expect(201);

      const membershipId = membershipResponse.body.id;

      // Verify member can access project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(testSetup.getAuthHeaders(member))
        .expect(200);

      // Remove member
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}/members/${membershipId}`)
        .set(ownerHeaders)
        .expect(204);

      // Verify member can no longer access project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(testSetup.getAuthHeaders(member))
        .expect(403); // Should be forbidden

      // Verify membership is removed from database
      const dbMembership = await testSetup.prisma.projectMember.findUnique({
        where: { id: membershipId },
      });

      expect(dbMembership).toBeNull();
    });

    it('should prevent owner from being removed or demoted', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Owner should not appear in regular members list (they're the owner, not a member)
      const membersResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .expect(200);

      const ownerInMembers = membersResponse.body.members.find(
        (m: any) => m.user.id === owner.id,
      );
      expect(ownerInMembers).toBeUndefined();

      // Attempting to add owner as member should fail
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({
          userId: owner.id,
          role: ProjectRole.MEMBER,
        })
        .expect(400); // Bad request - cannot add owner as member
    });
  });

  describe('Role-based Access Control', () => {
    let project: any;
    let task: any;
    let memberMembership: any;

    beforeEach(async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Create project and task
      project = await testSetup.createTestProject(owner);
      task = await testSetup.createTestTask(project.id, owner);

      // Add viewer and member
      const viewerResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: viewer.id, role: ProjectRole.VIEWER })
        .expect(201);

      const memberResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: member.id, role: ProjectRole.MEMBER })
        .expect(201);

      // Store viewer membership response (not used in current tests)
      void viewerResponse.body;
      memberMembership = memberResponse.body;
    });

    it('should enforce VIEWER permissions correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const viewerHeaders = testSetup.getAuthHeaders(viewer);

      // Viewer CAN: read project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(viewerHeaders)
        .expect(200);

      // Viewer CAN: read tasks
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set(viewerHeaders)
        .expect(200);

      // Viewer CAN: read specific task
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(viewerHeaders)
        .expect(200);

      // Viewer CANNOT: create tasks
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(viewerHeaders)
        .send({ title: 'Viewer Task', description: 'Should not be allowed' })
        .expect(403);

      // Viewer CANNOT: update tasks
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(viewerHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(403);

      // Viewer CANNOT: delete tasks
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(viewerHeaders)
        .expect(403);

      // Viewer CANNOT: update project
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(viewerHeaders)
        .send({ name: 'Updated by viewer' })
        .expect(403);

      // Viewer CANNOT: manage members
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(viewerHeaders)
        .send({ userId: outsider.id, role: ProjectRole.VIEWER })
        .expect(403);
    });

    it('should enforce MEMBER permissions correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const memberHeaders = testSetup.getAuthHeaders(member);

      // Member CAN: read project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(memberHeaders)
        .expect(200);

      // Member CAN: read tasks
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set(memberHeaders)
        .expect(200);

      // Member CAN: create tasks
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(memberHeaders)
        .send({
          title: 'Member Created Task',
          description: 'Created by member',
          priority: Priority.MEDIUM,
        })
        .expect(201);

      const memberTask = taskResponse.body;

      // Member CAN: update own tasks
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${memberTask.id}`)
        .set(memberHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      // Member CAN: update assigned tasks
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(memberHeaders)
        .send({ assigneeId: member.id })
        .expect(200);

      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(memberHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      // Member CAN: add comments
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(memberHeaders)
        .send({ content: 'Member comment' })
        .expect(201);

      // Member CANNOT: delete project
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}`)
        .set(memberHeaders)
        .expect(403);

      // Member CANNOT: manage members (unless they're an admin)
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(memberHeaders)
        .send({ userId: outsider.id, role: ProjectRole.VIEWER })
        .expect(403);

      // Member CANNOT: change project settings
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(memberHeaders)
        .send({ name: 'Updated by member' })
        .expect(403);
    });

    it('should enforce ADMIN permissions correctly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Promote member to admin
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/members/${memberMembership.id}`)
        .set(ownerHeaders)
        .send({ role: ProjectRole.ADMIN })
        .expect(200);

      const adminHeaders = testSetup.getAuthHeaders(member);

      // Admin CAN: do everything a member can do (create, update tasks, etc.)
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(adminHeaders)
        .send({
          title: 'Admin Task',
          description: 'Created by admin',
        })
        .expect(201);

      // Admin CAN: manage members
      const newMemberResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(adminHeaders)
        .send({ userId: outsider.id, role: ProjectRole.VIEWER })
        .expect(201);

      // Admin CAN: update member roles
      await request(httpServer)
        .patch(
          `/api/v1/projects/${project.id}/members/${newMemberResponse.body.id}`,
        )
        .set(adminHeaders)
        .send({ role: ProjectRole.MEMBER })
        .expect(200);

      // Admin CAN: remove members
      await request(httpServer)
        .delete(
          `/api/v1/projects/${project.id}/members/${newMemberResponse.body.id}`,
        )
        .set(adminHeaders)
        .expect(204);

      // Admin CAN: update project settings
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}`)
        .set(adminHeaders)
        .send({ name: 'Updated by admin', description: 'Admin updated this' })
        .expect(200);

      // Admin CANNOT: delete project (only owner can)
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}`)
        .set(adminHeaders)
        .expect(403);

      // Admin CANNOT: change project ownership
      // (This would be a future feature, but for now ownership is fixed)
    });

    it('should prevent unauthorised users from accessing project', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const outsiderHeaders = testSetup.getAuthHeaders(outsider);

      // Outsider CANNOT: read project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(outsiderHeaders)
        .expect(403);

      // Outsider CANNOT: read tasks
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set(outsiderHeaders)
        .expect(403);

      // Outsider CANNOT: create tasks
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(outsiderHeaders)
        .send({ title: 'Outsider Task' })
        .expect(403);

      // Outsider CANNOT: update tasks
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(outsiderHeaders)
        .send({ status: TaskStatus.COMPLETED })
        .expect(403);

      // Outsider CANNOT: manage members
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(outsiderHeaders)
        .send({ userId: outsider.id, role: ProjectRole.VIEWER })
        .expect(403);
    });
  });

  describe('Cross-user Collaboration Scenarios', () => {
    let project: any;

    beforeEach(async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      project = await testSetup.createTestProject(owner);

      // Add both member and viewer
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: member.id, role: ProjectRole.MEMBER })
        .expect(201);

      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: viewer.id, role: ProjectRole.VIEWER })
        .expect(201);
    });

    it('should handle task assignment between team members', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);
      const memberHeaders = testSetup.getAuthHeaders(member);

      // Owner creates task and assigns to member
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(ownerHeaders)
        .send({
          title: 'Collaborative Task',
          description: 'Task for team collaboration',
          assigneeId: member.id,
          priority: Priority.HIGH,
        })
        .expect(201);

      const task = taskResponse.body;

      // Verify task is assigned to member
      expect(task.assignee.id).toBe(member.id);

      // Member can work on assigned task
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(memberHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      // Member adds progress comment
      const commentResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(memberHeaders)
        .send({ content: 'Started working on this task' })
        .expect(201);

      expect(commentResponse.body.content).toBe('Started working on this task');

      // Member marks task as completed
      const completionResponse = await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(memberHeaders)
        .send({ status: TaskStatus.COMPLETED })
        .expect(200);

      expect(completionResponse.body.status).toBe(TaskStatus.COMPLETED);
      expect(completionResponse.body.completedAt).toBeDefined();

      // Owner can see the completed task
      const updatedTaskResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(ownerHeaders)
        .expect(200);

      expect(updatedTaskResponse.body.status).toBe(TaskStatus.COMPLETED);
    });

    it('should handle collaborative task discussions', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);
      const memberHeaders = testSetup.getAuthHeaders(member);
      const viewerHeaders = testSetup.getAuthHeaders(viewer);

      // Create a task for discussion
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(ownerHeaders)
        .send({
          title: 'Discussion Task',
          description: 'Task requiring team discussion',
        })
        .expect(201);

      const task = taskResponse.body;

      // Owner starts discussion
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(ownerHeaders)
        .send({ content: 'What do you think about this approach?' })
        .expect(201);

      // Member responds with their perspective
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(memberHeaders)
        .send({
          content: 'I think we should consider the performance implications',
        })
        .expect(201);

      // Viewer adds their input (viewers can comment)
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(viewerHeaders)
        .send({
          content: 'From a user experience perspective, this looks good',
        })
        .expect(201);

      // Get all comments to verify the discussion
      const commentsResponse = await request(httpServer)
        .get(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(ownerHeaders)
        .expect(200);

      expect(commentsResponse.body.comments.length).toBe(3);

      const commentContents = commentsResponse.body.comments.map(
        (c: any) => c.content,
      );
      expect(commentContents).toContain(
        'What do you think about this approach?',
      );
      expect(commentContents).toContain(
        'I think we should consider the performance implications',
      );
      expect(commentContents).toContain(
        'From a user experience perspective, this looks good',
      );

      const commentAuthors = commentsResponse.body.comments.map(
        (c: any) => c.user.id,
      );
      expect(commentAuthors).toContain(owner.id);
      expect(commentAuthors).toContain(member.id);
      expect(commentAuthors).toContain(viewer.id);
    });

    it('should track member activities properly', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const memberHeaders = testSetup.getAuthHeaders(member);

      // Member creates a task
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(memberHeaders)
        .send({
          title: 'Member Activity Task',
          description: 'Testing activity tracking',
        })
        .expect(201);

      const task = taskResponse.body;

      // Member updates the task
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(memberHeaders)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      // Member adds a comment
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(memberHeaders)
        .send({ content: 'Working on this now' })
        .expect(201);

      // Check that activities were properly logged
      const activities = await testSetup.prisma.activity.findMany({
        where: {
          OR: [
            { project_id: project.id, user_id: member.id },
            { task_id: task.id, user_id: member.id },
          ],
        },
        orderBy: { created_at: 'asc' },
      });

      expect(activities.length).toBeGreaterThanOrEqual(3);

      const activityTypes = activities.map(activity => activity.type);
      expect(activityTypes).toContain('TASK_CREATED');
      expect(activityTypes).toContain('TASK_UPDATED');
      expect(activityTypes).toContain('TASK_COMMENT_ADDED');

      // All activities should be attributed to the member
      activities.forEach(activity => {
        expect(activity.user_id).toBe(member.id);
      });
    });
  });

  describe('Member Management Edge Cases', () => {
    let project: any;

    beforeEach(async () => {
      project = await testSetup.createTestProject(owner);
    });

    it('should handle member leaving project scenario', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);
      const memberHeaders = testSetup.getAuthHeaders(member);

      // Add member
      const membershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: member.id, role: ProjectRole.MEMBER })
        .expect(201);

      // Member creates tasks and comments
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(memberHeaders)
        .send({ title: 'Member Task', description: 'Before leaving' })
        .expect(201);

      await request(httpServer)
        .post(
          `/api/v1/projects/${project.id}/tasks/${taskResponse.body.id}/comments`,
        )
        .set(memberHeaders)
        .send({ content: 'My contribution before leaving' })
        .expect(201);

      // Remove member
      await request(httpServer)
        .delete(
          `/api/v1/projects/${project.id}/members/${membershipResponse.body.id}`,
        )
        .set(ownerHeaders)
        .expect(204);

      // Verify member can no longer access project
      await request(httpServer)
        .get(`/api/v1/projects/${project.id}`)
        .set(memberHeaders)
        .expect(403);

      // But their contributions should remain visible to remaining members
      const taskCommentsResponse = await request(httpServer)
        .get(
          `/api/v1/projects/${project.id}/tasks/${taskResponse.body.id}/comments`,
        )
        .set(ownerHeaders)
        .expect(200);

      expect(taskCommentsResponse.body.comments.length).toBe(1);
      expect(taskCommentsResponse.body.comments[0].user.id).toBe(member.id);
    });

    it('should prevent invalid role assignments', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Attempt to assign invalid role
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: member.id, role: 'INVALID_ROLE' })
        .expect(400);

      // Attempt to add non-existent user
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: 'non-existent-user-id', role: ProjectRole.MEMBER })
        .expect(400);
    });

    it('should handle concurrent membership operations gracefully', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const ownerHeaders = testSetup.getAuthHeaders(owner);

      // Add member
      const membershipResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(ownerHeaders)
        .send({ userId: member.id, role: ProjectRole.MEMBER })
        .expect(201);

      const membershipId = membershipResponse.body.id;

      // Simulate concurrent operations (these should handle race conditions gracefully)
      const operations = [
        request(httpServer)
          .patch(`/api/v1/projects/${project.id}/members/${membershipId}`)
          .set(ownerHeaders)
          .send({ role: ProjectRole.ADMIN }),
        request(httpServer)
          .patch(`/api/v1/projects/${project.id}/members/${membershipId}`)
          .set(ownerHeaders)
          .send({ role: ProjectRole.VIEWER }),
      ];

      // Both operations should complete, but only one should "win"
      const results = await Promise.allSettled(operations);

      // At least one should succeed
      const successes = results.filter(
        r => r.status === 'fulfilled' && (r.value as any).status === 200,
      );
      expect(successes.length).toBeGreaterThanOrEqual(1);

      // Check final state
      const finalMembership = await testSetup.prisma.projectMember.findUnique({
        where: { id: membershipId },
      });

      expect(finalMembership).not.toBeNull();
      expect([ProjectRole.ADMIN, ProjectRole.VIEWER]).toContain(
        finalMembership!.role,
      );
    });
  });
});
