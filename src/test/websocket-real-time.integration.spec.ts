/**
 * WebSocket Real-time Functionality Integration Tests
 *
 * Comprehensive testing of WebSocket real-time features including
 * room management, event broadcasting, and multi-user collaboration.
 */

import { INestApplication } from '@nestjs/common';
import { createApiTestContext, ApiTestContext } from './api-testing.helper';
import {
  createWebSocketIntegrationHelper,
  WebSocketIntegrationHelper,
  WebSocketTestContext,
} from './websocket-integration.helper';

describe('WebSocket Real-time Integration', () => {
  let app: INestApplication;
  let apiTest: ApiTestContext;
  let wsHelper: WebSocketIntegrationHelper;

  // Create test users for WebSocket testing
  const testUsers = {
    projectOwner: {
      email: 'project.owner@example.com',
      password: 'SecurePassword123!',
    },
    projectMember: {
      email: 'project.member@example.com',
      password: 'SecurePassword123!',
    },
    adminUser: {
      email: 'admin.user@example.com',
      password: 'SecurePassword123!',
    },
    unverifiedUser: {
      email: 'unverified.user@example.com',
      password: 'SecurePassword123!',
    },
  };

  beforeAll(async () => {
    apiTest = await createApiTestContext();
    app = apiTest.app;

    wsHelper = createWebSocketIntegrationHelper(
      app,
      apiTest.testSetup,
      apiTest.authManager,
      {
        debug: process.env.WS_DEBUG === 'true',
        timeout: 15000,
      },
    );
  });

  afterAll(async () => {
    await apiTest.testSetup.cleanup();
  });

  beforeEach(async () => {
    await apiTest.resetTestState();
  });

  describe('WebSocket Connection Management', () => {
    let wsContext: WebSocketTestContext;

    afterEach(async () => {
      if (wsContext) {
        await wsContext.disconnect();
      }
    });

    it('should establish authenticated WebSocket connection', async () => {
      wsContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectOwner.email,
        testUsers.projectOwner.password,
      );

      expect(wsContext.socket.connected).toBe(true);
      expect(wsContext.userId).toBeDefined();
      expect(wsContext.authToken).toBeDefined();
    });

    it('should receive connection established event', async () => {
      wsContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectOwner.email,
        testUsers.projectOwner.password,
      );

      const connectionData = await wsContext.expectEvent(
        'connection.established',
        5000,
      );

      expect(connectionData).toMatchObject({
        userId: expect.any(String),
        timestamp: expect.any(String),
      });
      expect(connectionData.userId).toBe(wsContext.userId);
    });

    it('should reject connection with invalid token', async () => {
      await expect(
        wsHelper.createSocketWithToken('invalid-token', 'user-id'),
      ).rejects.toThrow(/connection error|authentication/i);
    });
  });

  describe('Project Room Management', () => {
    let ownerContext: WebSocketTestContext;
    let memberContext: WebSocketTestContext;
    let projectId: string;

    beforeEach(async () => {
      // Create authenticated users
      ownerContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectOwner.email,
        testUsers.projectOwner.password,
      );

      memberContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectMember.email,
        testUsers.projectMember.password,
      );

      // Create a test project via API
      const project = await apiTest.apiClient.projects.create({
        name: 'WebSocket Test Project',
        description: 'Testing real-time functionality',
      });
      projectId = project.id;

      // Add member to project
      await apiTest.apiClient.projects.addMember(projectId, {
        userId: memberContext.userId,
        role: 'MEMBER',
      });
    });

    afterEach(async () => {
      await Promise.all([
        ownerContext?.disconnect(),
        memberContext?.disconnect(),
      ]);
    });

    it('should allow joining project room', async () => {
      const joinResponse = await ownerContext.emitAndExpect(
        'join.project',
        { projectId },
        'project.joined',
        5000,
        (data: any) => data.projectId === projectId,
      );

      expect(joinResponse).toMatchObject({
        projectId,
        timestamp: expect.any(String),
      });
    });

    it('should reject joining unauthorized project', async () => {
      // Create another user not in the project
      const unauthorizedUser = await wsHelper.createAuthenticatedSocket(
        testUsers.unverifiedUser.email,
        testUsers.unverifiedUser.password,
      );

      await expect(
        unauthorizedUser.emitAndExpect(
          'join.project',
          { projectId },
          'project.joined',
          3000,
        ),
      ).rejects.toThrow(/timeout/i);

      // Should receive error instead
      const errorData = await unauthorizedUser.expectEvent('error', 3000);
      expect(errorData).toMatchObject({
        code: 'PROJECT_ACCESS_DENIED',
        message: expect.any(String),
      });

      await unauthorizedUser.disconnect();
    });

    it('should allow leaving project room', async () => {
      // First join the room
      await ownerContext.emitAndExpect(
        'join.project',
        { projectId },
        'project.joined',
      );

      // Then leave the room
      const leaveResponse = await ownerContext.emitAndExpect(
        'leave.project',
        { projectId },
        'project.left',
        5000,
        (data: any) => data.projectId === projectId,
      );

      expect(leaveResponse).toMatchObject({
        projectId,
        timestamp: expect.any(String),
      });
    });
  });

  describe('Real-time Event Broadcasting', () => {
    let ownerContext: WebSocketTestContext;
    let memberContext: WebSocketTestContext;
    let projectId: string;

    beforeEach(async () => {
      // Set up authenticated users and project
      ownerContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectOwner.email,
        testUsers.projectOwner.password,
      );

      memberContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectMember.email,
        testUsers.projectMember.password,
      );

      const project = await apiTest.apiClient.projects.create({
        name: 'Broadcasting Test Project',
        description: 'Testing event broadcasting',
      });
      projectId = project.id;

      await apiTest.apiClient.projects.addMember(projectId, {
        userId: memberContext.userId,
        role: 'MEMBER',
      });

      // Both users join the project room
      await Promise.all([
        ownerContext.emitAndExpect(
          'join.project',
          { projectId },
          'project.joined',
        ),
        memberContext.emitAndExpect(
          'join.project',
          { projectId },
          'project.joined',
        ),
      ]);
    });

    afterEach(async () => {
      await Promise.all([
        ownerContext?.disconnect(),
        memberContext?.disconnect(),
      ]);
    });

    it('should broadcast task created events to project members', async () => {
      // Create task via API (should trigger WebSocket event)
      const taskPromise = memberContext.expectEvent(
        'task.created',
        10000,
        (data: any) => data.task.title === 'Real-time Test Task',
      );

      const task = await apiTest.apiClient.tasks.create(projectId, {
        title: 'Real-time Test Task',
        description: 'Testing real-time task creation',
        status: 'TODO',
        priority: 'MEDIUM',
      });

      const broadcastedEvent = await taskPromise;

      expect(broadcastedEvent).toMatchObject({
        task: {
          id: task.id,
          title: 'Real-time Test Task',
          status: 'TODO',
          priority: 'MEDIUM',
        },
        creator: {
          id: ownerContext.userId,
          email: expect.any(String),
        },
      });
    });

    it('should broadcast task updated events', async () => {
      // Create a task first
      const task = await apiTest.apiClient.tasks.create(projectId, {
        title: 'Update Test Task',
        status: 'TODO',
        priority: 'LOW',
      });

      // Listen for update event
      const updatePromise = memberContext.expectEvent(
        'task.updated',
        10000,
        (data: any) =>
          data.task.id === task.id && data.task.status === 'IN_PROGRESS',
      );

      // Update task
      await apiTest.apiClient.tasks.update(task.id, {
        status: 'IN_PROGRESS',
      });

      const broadcastedEvent = await updatePromise;

      expect(broadcastedEvent).toMatchObject({
        task: {
          id: task.id,
          status: 'IN_PROGRESS',
        },
        changes: expect.arrayContaining([
          expect.objectContaining({
            field: 'status',
            oldValue: 'TODO',
            newValue: 'IN_PROGRESS',
          }),
        ]),
      });
    });

    it('should broadcast user activity events', async () => {
      const activityPromise = memberContext.expectEvent(
        'user.activity',
        5000,
        (data: any) =>
          data.userId === ownerContext.userId &&
          data.activityType === 'viewing_task',
      );

      ownerContext.socket.emit('user.activity', {
        projectId,
        activityType: 'viewing_task',
        taskId: 'some-task-id',
        metadata: { location: 'task_detail' },
      });

      const activityEvent = await activityPromise;

      expect(activityEvent).toMatchObject({
        userId: ownerContext.userId,
        projectId,
        activityType: 'viewing_task',
        taskId: 'some-task-id',
        metadata: { location: 'task_detail' },
        timestamp: expect.any(String),
      });
    });
  });

  describe('Multi-user Collaboration', () => {
    let contexts: WebSocketTestContext[] = [];
    let projectId: string;

    beforeEach(async () => {
      // Create multiple authenticated users
      const users = [
        testUsers.projectOwner,
        testUsers.projectMember,
        testUsers.adminUser,
      ];

      contexts = await wsHelper.createMultipleAuthenticatedSockets(users);

      // Create project and add all users
      const project = await apiTest.apiClient.projects.create({
        name: 'Multi-user Test Project',
        description: 'Testing multi-user collaboration',
      });
      projectId = project.id;

      // Add all users to project
      await Promise.all([
        apiTest.apiClient.projects.addMember(projectId, {
          userId: contexts[1]!.userId,
          role: 'MEMBER',
        }),
        apiTest.apiClient.projects.addMember(projectId, {
          userId: contexts[2]!.userId,
          role: 'ADMIN',
        }),
      ]);

      // All users join project room
      await Promise.all(
        contexts.map(context =>
          context.emitAndExpect(
            'join.project',
            { projectId },
            'project.joined',
          ),
        ),
      );
    });

    afterEach(async () => {
      if (contexts && contexts.length > 0) {
        await Promise.all(contexts.map(context => context?.disconnect()));
      }
    });

    it('should broadcast events to all project members', async () => {
      const sender = contexts[0]!;
      const receivers = contexts.slice(1);

      const broadcasts = await wsHelper.testEventBroadcasting(
        sender,
        receivers,
        'user.activity',
        {
          projectId,
          activityType: 'typing',
          taskId: 'test-task-id',
        },
        'user.activity',
        (data: any) => data.activityType === 'typing',
        5000,
      );

      expect(broadcasts).toHaveLength(2);
      broadcasts.forEach(broadcast => {
        expect(broadcast).toMatchObject({
          userId: sender.userId,
          projectId,
          activityType: 'typing',
          taskId: 'test-task-id',
        });
      });
    });

    it('should handle presence status updates', async () => {
      const sender = contexts[0]!;
      const receivers = contexts.slice(1);

      const presenceUpdates = await wsHelper.testEventBroadcasting(
        sender,
        receivers,
        'presence.status.update',
        {
          projectId,
          status: 'away',
        },
        'presence.status.changed',
        (data: any) => data.status === 'away',
        5000,
      );

      expect(presenceUpdates).toHaveLength(2);
      presenceUpdates.forEach(update => {
        expect(update).toMatchObject({
          userId: sender.userId,
          status: 'away',
          timestamp: expect.any(String),
          user: {
            id: sender.userId,
            email: expect.any(String),
          },
        });
      });
    });

    it('should handle typing indicators', async () => {
      const sender = contexts[0]!;
      const receivers = contexts.slice(1);

      // Test typing start
      const typingStarts = await wsHelper.testEventBroadcasting(
        sender,
        receivers,
        'presence.typing.start',
        {
          projectId,
          taskId: 'test-task-id',
          location: 'task_description',
        },
        'presence.typing.start',
        (data: any) => data.location === 'task_description',
        5000,
      );

      expect(typingStarts).toHaveLength(2);

      // Test typing stop
      const typingStops = await wsHelper.testEventBroadcasting(
        sender,
        receivers,
        'presence.typing.stop',
        {
          projectId,
          taskId: 'test-task-id',
          location: 'task_description',
        },
        'presence.typing.stop',
        (data: any) => data.location === 'task_description',
        5000,
      );

      expect(typingStops).toHaveLength(2);
    });
  });

  describe('Error Handling', () => {
    let wsContext: WebSocketTestContext;

    beforeEach(async () => {
      wsContext = await wsHelper.createAuthenticatedSocket(
        testUsers.projectOwner.email,
        testUsers.projectOwner.password,
      );
    });

    afterEach(async () => {
      if (wsContext) {
        await wsContext.disconnect();
      }
    });

    it('should handle invalid project ID gracefully', async () => {
      const errorPromise = wsContext.expectEvent('error', 5000);

      wsContext.socket.emit('join.project', {
        projectId: 'invalid-project-id',
      });

      const error = await errorPromise;
      expect(error).toMatchObject({
        code: expect.any(String),
        message: expect.any(String),
        timestamp: expect.any(String),
      });
    });

    it('should handle unauthenticated requests', async () => {
      // Remove user from socket context to simulate unauthenticated state
      (wsContext.socket as any).user = undefined;

      const errorPromise = wsContext.expectEvent('error', 5000);

      wsContext.socket.emit('join.project', {
        projectId: 'some-project-id',
      });

      const error = await errorPromise;
      expect(error.code).toBe('JOIN_PROJECT_ERROR');
    });
  });
});
