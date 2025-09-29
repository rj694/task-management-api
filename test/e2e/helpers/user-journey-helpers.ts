import request from 'supertest';
import type { E2ETestSetup, E2ETestUser } from './e2e-test-setup';
import type { WebSocketTestClient } from './websocket-test-client';
import { TaskStatus, Priority, ProjectRole } from '@prisma/client';

/**
 * Interface for user registration response
 */
interface RegisterResponse {
  user: {
    id: string;
    email: string;
    username: string;
    isVerified: boolean;
    firstName?: string;
    lastName?: string;
  };
  accessToken: string;
  refreshToken: string;
}

/**
 * User journey helpers for E2E testing
 *
 * Provides high-level methods for testing complete user workflows
 * that span multiple modules and simulate real user interactions.
 */
export class UserJourneyHelpers {
  constructor(private readonly testSetup: E2ETestSetup) {}

  /**
   * Complete user registration and email verification journey
   *
   * Tests the full flow from registration to verified user status
   */
  async completeUserRegistrationJourney(userData?: {
    email?: string;
    password?: string;
    username?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{
    user: E2ETestUser;
    verificationToken: string;
  }> {
    // Step 1: Register the user (but don't auto-verify like createAuthenticatedUser does)
    const timestamp = Date.now().toString().slice(-8);
    const randomSuffix = Math.random().toString(36).substr(2, 6);
    const uniqueId = `${timestamp}_${randomSuffix}`;

    const registerData = {
      email: `test_${uniqueId}@example.com`,
      password: 'SecurePass123!',
      username: `user_${uniqueId}`,
      firstName: 'Test',
      lastName: 'User',
      ...userData,
    };

    // Register through the API
    const registerResponse = await request(this.testSetup.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(registerData)
      .expect(201);

    const { user: registeredUser, accessToken } =
      registerResponse.body as RegisterResponse;

    // Step 2: Verify user is not verified initially
    expect(registeredUser.isVerified).toBe(false);

    // Step 3: Get the verification token from the database
    const verificationToken =
      await this.testSetup.prisma.emailVerificationToken.findFirst({
        where: { user_id: registeredUser.id },
        orderBy: { created_at: 'desc' },
      });

    if (!verificationToken) {
      throw new Error('Email verification token not created');
    }

    // Step 4: Attempt to access protected resource (should fail)
    await request(this.testSetup.app.getHttpServer())
      .get('/api/v1/users/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403); // Should be forbidden due to unverified email

    // Step 5: Verify the email
    await request(this.testSetup.app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: verificationToken.token })
      .expect(200);

    // Step 6: Verify user can now access protected resources
    const profileResponse = await request(this.testSetup.app.getHttpServer())
      .get('/api/v1/users/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(profileResponse.body.isVerified).toBe(true);

    const testUser: E2ETestUser = {
      id: registeredUser.id,
      email: registeredUser.email,
      username: registeredUser.username || registerData.username,
      accessToken,
      userData: registerData,
    };

    return {
      user: testUser,
      verificationToken: verificationToken.token,
    };
  }

  /**
   * Complete project creation and task management journey
   *
   * Tests creating a project, adding tasks, and managing them
   */
  async completeProjectTaskManagementJourney(
    owner: E2ETestUser,
    projectData?: { name?: string; description?: string },
  ): Promise<{
    project: any;
    tasks: any[];
  }> {
    const httpServer = this.testSetup.app.getHttpServer();
    const authHeaders = this.testSetup.getAuthHeaders(owner);

    // Step 1: Create a project
    const projectPayload = {
      name: `E2E Test Project ${Date.now()}`,
      description: 'A project created during E2E testing',
      color: '#3b82f6',
      ...projectData,
    };

    const projectResponse = await request(httpServer)
      .post('/api/v1/projects')
      .set(authHeaders)
      .send(projectPayload)
      .expect(201);

    const project = projectResponse.body;

    // Step 2: Verify project was created correctly
    expect(project.id).toBeDefined();
    expect(project.name).toBe(projectPayload.name);
    expect(project.owner.id).toBe(owner.id);

    // Step 3: Create multiple tasks in the project
    const taskData = [
      {
        title: 'First Task',
        description: 'Description for first task',
        priority: Priority.HIGH,
      },
      {
        title: 'Second Task',
        description: 'Description for second task',
        priority: Priority.MEDIUM,
      },
      {
        title: 'Third Task',
        description: 'Description for third task',
        priority: Priority.LOW,
      },
    ];

    const tasks = [];
    for (const task of taskData) {
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(authHeaders)
        .send(task)
        .expect(201);

      tasks.push(taskResponse.body);
    }

    // Step 4: Update task statuses through the workflow
    const firstTask = tasks[0];

    // Move to IN_PROGRESS
    const updateResponse1 = await request(httpServer)
      .patch(`/api/v1/projects/${project.id}/tasks/${firstTask.id}`)
      .set(authHeaders)
      .send({ status: TaskStatus.IN_PROGRESS })
      .expect(200);

    expect(updateResponse1.body.status).toBe(TaskStatus.IN_PROGRESS);

    // Move to COMPLETED
    const updateResponse2 = await request(httpServer)
      .patch(`/api/v1/projects/${project.id}/tasks/${firstTask.id}`)
      .set(authHeaders)
      .send({ status: TaskStatus.COMPLETED })
      .expect(200);

    expect(updateResponse2.body.status).toBe(TaskStatus.COMPLETED);
    expect(updateResponse2.body.completedAt).toBeDefined();

    // Step 5: Test task filtering
    const filterResponse = await request(httpServer)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .query({ status: [TaskStatus.COMPLETED] })
      .set(authHeaders)
      .expect(200);

    expect(filterResponse.body.tasks).toHaveLength(1);
    expect(filterResponse.body.tasks[0].id).toBe(firstTask.id);

    // Step 6: Test search functionality
    const searchResponse = await request(httpServer)
      .get(`/api/v1/projects/${project.id}/tasks`)
      .query({ search: 'Second' })
      .set(authHeaders)
      .expect(200);

    expect(searchResponse.body.tasks).toHaveLength(1);
    expect(searchResponse.body.tasks[0].title).toContain('Second');

    return { project, tasks };
  }

  /**
   * Complete project collaboration journey
   *
   * Tests inviting members and role-based permissions
   */
  async completeProjectCollaborationJourney(
    owner: E2ETestUser,
    member: E2ETestUser,
    projectId: string,
  ): Promise<{
    membership: any;
    permissionTestResults: Record<string, boolean>;
  }> {
    const httpServer = this.testSetup.app.getHttpServer();
    const ownerHeaders = this.testSetup.getAuthHeaders(owner);
    const memberHeaders = this.testSetup.getAuthHeaders(member);

    // Step 1: Owner adds member to project
    const membershipResponse = await request(httpServer)
      .post(`/api/v1/projects/${projectId}/members`)
      .set(ownerHeaders)
      .send({
        userId: member.id,
        role: ProjectRole.MEMBER,
      })
      .expect(201);

    const membership = membershipResponse.body;

    // Step 2: Test member can now access project
    const projectAccessResponse = await request(httpServer)
      .get(`/api/v1/projects/${projectId}`)
      .set(memberHeaders)
      .expect(200);

    expect(projectAccessResponse.body.id).toBe(projectId);

    // Step 3: Test member permissions - can create tasks
    const taskResponse = await request(httpServer)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(memberHeaders)
      .send({
        title: 'Member Created Task',
        description: 'Task created by project member',
        priority: Priority.MEDIUM,
      })
      .expect(201);

    const memberTask = taskResponse.body;

    // Step 4: Test member permissions - can update own tasks
    await request(httpServer)
      .patch(`/api/v1/projects/${projectId}/tasks/${memberTask.id}`)
      .set(memberHeaders)
      .send({ status: TaskStatus.IN_PROGRESS })
      .expect(200);

    // Step 5: Test member permissions - cannot delete project (owner only)
    await request(httpServer)
      .delete(`/api/v1/projects/${projectId}`)
      .set(memberHeaders)
      .expect(403); // Should be forbidden

    // Step 6: Test member permissions - cannot manage other members
    const anotherUser = await this.testSetup.createAuthenticatedUser(
      undefined,
      'another_user',
    );

    await request(httpServer)
      .post(`/api/v1/projects/${projectId}/members`)
      .set(memberHeaders)
      .send({
        userId: anotherUser.id,
        role: ProjectRole.VIEWER,
      })
      .expect(403); // Should be forbidden

    // Step 7: Change member role to ADMIN and test elevated permissions
    await request(httpServer)
      .patch(`/api/v1/projects/${projectId}/members/${membership.id}`)
      .set(ownerHeaders)
      .send({ role: ProjectRole.ADMIN })
      .expect(200);

    // Step 8: Test admin can now manage members
    await request(httpServer)
      .post(`/api/v1/projects/${projectId}/members`)
      .set(memberHeaders)
      .send({
        userId: anotherUser.id,
        role: ProjectRole.VIEWER,
      })
      .expect(201); // Should now succeed

    const permissionTestResults = {
      memberCanAccessProject: true,
      memberCanCreateTasks: true,
      memberCanUpdateOwnTasks: true,
      memberCannotDeleteProject: true,
      memberCannotManageMembersAsRegularMember: true,
      adminCanManageMembers: true,
    };

    return { membership, permissionTestResults };
  }

  /**
   * Complete real-time collaboration journey
   *
   * Tests WebSocket connections and real-time updates
   */
  async completeRealtimeCollaborationJourney(
    clients: WebSocketTestClient[],
    projectId: string,
    taskId: string,
  ): Promise<{
    eventResults: Record<string, any>;
    presenceResults: Record<string, any>;
  }> {
    if (clients.length < 2) {
      throw new Error(
        'At least 2 WebSocket clients required for real-time testing',
      );
    }

    const [client1, client2] = clients;
    const user1 = client1!.getUser();
    const httpServer = this.testSetup.app.getHttpServer();

    // Step 1: Both clients join the project room
    await client1!.joinProjectRoom(projectId);
    await client2!.joinProjectRoom(projectId);

    // Step 2: Clear any existing events
    client1!.clearReceivedEvents();
    client2!.clearReceivedEvents();

    // Step 3: Client 1 starts typing
    client1!.emitTyping(taskId, 'description');

    // Step 4: Client 2 should receive typing start event
    const typingEvent = await client2!.waitForTypedEvent(
      'presence.typing.start',
      3000,
      data => data.userId === user1.id && data.taskId === taskId,
    );

    expect(typingEvent.userId).toBe(user1.id);
    expect(typingEvent.taskId).toBe(taskId);

    // Step 5: Client 1 stops typing
    client1!.emitStopTyping(taskId, 'description');

    // Step 6: Client 2 should receive stop typing event
    const stopTypingEvent = await client2!.waitForTypedEvent(
      'presence.typing.stop',
      3000,
      data => data.userId === user1.id && data.taskId === taskId,
    );

    expect(stopTypingEvent.userId).toBe(user1.id);
    expect(stopTypingEvent.taskId).toBe(taskId);

    // Step 7: Update task via API and verify real-time broadcast
    const taskUpdatePromise = client2!.waitForTypedEvent('task.updated', 3000);

    await request(httpServer)
      .patch(`/api/v1/projects/${projectId}/tasks/${taskId}`)
      .set(this.testSetup.getAuthHeaders(user1))
      .send({ status: TaskStatus.IN_PROGRESS })
      .expect(200);

    const taskUpdateEvent = await taskUpdatePromise;

    expect(taskUpdateEvent.task.id).toBe(taskId);
    expect(
      taskUpdateEvent.changes.some(
        change =>
          change.field === 'status' &&
          change.newValue === TaskStatus.IN_PROGRESS,
      ),
    ).toBe(true);

    // Step 8: Test task comment real-time updates (commented out - not implemented yet)
    // const commentPromise = client2!.waitForTypedEvent('task.comment.added', 3000);
    //
    // const commentResponse = await request(httpServer)
    //   .post(`/api/v1/projects/${projectId}/tasks/${taskId}/comments`)
    //   .set(this.testSetup.getAuthHeaders(user1))
    //   .send({ content: 'This is a test comment' })
    //   .expect(201);
    //
    // const commentEvent = await commentPromise;
    //
    // expect(commentEvent.taskId).toBe(taskId);
    // expect(commentEvent.comment.content).toBe('This is a test comment');

    const eventResults = {
      typingReceived: true,
      stopTypingReceived: true,
      taskUpdateReceived: true,
      // commentAddedReceived: true, // Commented out - not implemented yet
    };

    const presenceResults = {
      userCanJoinRoom: true,
      typingIndicatorsWork: true,
      realtimeUpdatesWork: true,
    };

    return { eventResults, presenceResults };
  }

  /**
   * Complete security and authorization journey
   *
   * Tests various security scenarios and permission boundaries
   */
  async completeSecurityAuthorizationJourney(
    authorizedUser: E2ETestUser,
    unauthorizedUser: E2ETestUser,
    projectId: string,
    taskId: string,
  ): Promise<{
    authorizationResults: Record<string, boolean>;
    securityResults: Record<string, boolean>;
  }> {
    const httpServer = this.testSetup.app.getHttpServer();
    const authorizedHeaders = this.testSetup.getAuthHeaders(authorizedUser);
    const unauthorizedHeaders = this.testSetup.getAuthHeaders(unauthorizedUser);

    // Step 1: Test unauthorized user cannot access project
    await request(httpServer)
      .get(`/api/v1/projects/${projectId}`)
      .set(unauthorizedHeaders)
      .expect(403);

    // Step 2: Test unauthorized user cannot access project tasks
    await request(httpServer)
      .get(`/api/v1/projects/${projectId}/tasks`)
      .set(unauthorizedHeaders)
      .expect(403);

    // Step 3: Test unauthorized user cannot create tasks
    await request(httpServer)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(unauthorizedHeaders)
      .send({
        title: 'Unauthorized Task',
        description: 'This should fail',
      })
      .expect(403);

    // Step 4: Test unauthorized user cannot update tasks
    await request(httpServer)
      .patch(`/api/v1/projects/${projectId}/tasks/${taskId}`)
      .set(unauthorizedHeaders)
      .send({ status: TaskStatus.COMPLETED })
      .expect(403);

    // Step 5: Test invalid JWT tokens are rejected
    await request(httpServer)
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', 'Bearer invalid-jwt-token')
      .expect(401);

    // Step 6: Test missing authorisation header is rejected
    await request(httpServer).get(`/api/v1/projects/${projectId}`).expect(401);

    // Step 7: Test authorized user can access their resources
    const projectResponse = await request(httpServer)
      .get(`/api/v1/projects/${projectId}`)
      .set(authorizedHeaders)
      .expect(200);

    expect(projectResponse.body.id).toBe(projectId);

    // Step 8: Test authorized user can perform allowed operations
    await request(httpServer)
      .patch(`/api/v1/projects/${projectId}/tasks/${taskId}`)
      .set(authorizedHeaders)
      .send({ description: 'Updated by authorized user' })
      .expect(200);

    // Step 9: Test input validation (should reject invalid data)
    await request(httpServer)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set(authorizedHeaders)
      .send({
        // Missing required title field
        description: 'Task without title',
      })
      .expect(400);

    // Step 10: Test SQL injection prevention (should not break)
    await request(httpServer)
      .get(`/api/v1/projects/${projectId}/tasks`)
      .query({ search: "'; DROP TABLE tasks; --" })
      .set(authorizedHeaders)
      .expect(200); // Should return normally, not break

    const authorizationResults = {
      unauthorizedCannotAccessProject: true,
      unauthorizedCannotAccessTasks: true,
      unauthorizedCannotCreateTasks: true,
      unauthorizedCannotUpdateTasks: true,
      authorizedCanAccessProject: true,
      authorizedCanPerformOperations: true,
    };

    const securityResults = {
      invalidJwtRejected: true,
      missingAuthHeaderRejected: true,
      inputValidationWorks: true,
      sqlInjectionPrevented: true,
    };

    return { authorizationResults, securityResults };
  }
}
