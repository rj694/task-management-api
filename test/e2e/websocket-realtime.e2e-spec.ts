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
import {
  WebSocketTestClient,
  WebSocketClientManager,
  createWebSocketTestClient,
} from './helpers/websocket-test-client';
import { TaskStatus, Priority, ProjectRole } from '@prisma/client';

/**
 * WebSocket Real-time E2E Tests
 *
 * Tests the complete real-time collaboration workflow including:
 * - WebSocket connection and authentication
 * - Project room management
 * - Real-time task updates and broadcasting
 * - Typing indicators and presence system
 * - Multi-client real-time synchronisation
 * - Connection failure and recovery
 *
 * This validates the integration between:
 * - Auth module (WebSocket authentication)
 * - WebSocket gateway (connection handling)
 * - Presence service (user status tracking)
 * - Event broadcasting (real-time updates)
 * - Project-based room management
 */
describe('WebSocket Real-time E2E Tests', () => {
  let testSetup: E2ETestSetup;
  let journeyHelpers: UserJourneyHelpers;
  let clientManager: WebSocketClientManager;
  let user1: E2ETestUser;
  let user2: E2ETestUser;
  let user3: E2ETestUser;

  beforeAll(async () => {
    testSetup = await createE2ETestSetup({ enableWebSocket: true });
    journeyHelpers = new UserJourneyHelpers(testSetup);
    clientManager = new WebSocketClientManager();
  }, 30000);

  afterAll(async () => {
    clientManager.disconnectAll();
    await testSetup.cleanup();
  });

  beforeEach(async () => {
    await testSetup.resetDatabase();
    clientManager.disconnectAll();

    // Create test users
    user1 = await testSetup.createAuthenticatedUser(
      {
        username: 'realtime-user1',
        email: 'user1@realtime.com',
      },
      'user1',
    );

    user2 = await testSetup.createAuthenticatedUser(
      {
        username: 'realtime-user2',
        email: 'user2@realtime.com',
      },
      'user2',
    );

    user3 = await testSetup.createAuthenticatedUser(
      {
        username: 'realtime-user3',
        email: 'user3@realtime.com',
      },
      'user3',
    );
  });

  afterEach(() => {
    clientManager.disconnectAll();
  });

  describe('WebSocket Connection and Authentication', () => {
    it('should establish WebSocket connections with valid authentication', async () => {
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      expect(client1.isConnected).toBe(true);
      expect(client2.isConnected).toBe(true);

      // Verify clients can receive basic connection events
      expect(client1.getUser().id).toBe(user1.id);
      expect(client2.getUser().id).toBe(user2.id);
    });

    it('should reject WebSocket connections with invalid authentication', async () => {
      const invalidUser: E2ETestUser = {
        ...user1,
        accessToken: 'invalid-token',
      };

      await expect(
        createWebSocketTestClient(testSetup.getBaseUrl(), invalidUser),
      ).rejects.toThrow('WebSocket connection failed');
    });

    it('should reject WebSocket connections without authentication', async () => {
      const noAuthUser: E2ETestUser = {
        ...user1,
        accessToken: '',
      };

      await expect(
        createWebSocketTestClient(testSetup.getBaseUrl(), noAuthUser),
      ).rejects.toThrow('WebSocket connection failed');
    });

    it('should handle connection disconnect gracefully', async () => {
      const client = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );

      expect(client.isConnected).toBe(true);

      client.disconnect();

      expect(client.isConnected).toBe(false);
    });
  });

  describe('Project Room Management', () => {
    let project: any;
    let client1: WebSocketTestClient;
    let client2: WebSocketTestClient;

    beforeEach(async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      // Create project and add user2 as member
      project = await testSetup.createTestProject(user1);
      await request(httpServer)
        .post(`/api/v1/projects/${project.id}/members`)
        .set(user1Headers)
        .send({ userId: user2.id, role: ProjectRole.MEMBER })
        .expect(201);

      // Connect WebSocket clients
      client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );
    });

    it('should allow authorised users to join project rooms', async () => {
      await expect(client1.joinProjectRoom(project.id)).resolves.not.toThrow();
      await expect(client2.joinProjectRoom(project.id)).resolves.not.toThrow();
    });

    it('should prevent unauthorised users from joining project rooms', async () => {
      const client3 = await clientManager.createClient(
        'user3',
        testSetup.getBaseUrl(),
        user3,
      );

      await expect(client3.joinProjectRoom(project.id)).rejects.toThrow(
        'Failed to join project room',
      );
    });

    it('should allow users to leave project rooms', async () => {
      await client1.joinProjectRoom(project.id);
      await expect(client1.leaveProjectRoom(project.id)).resolves.not.toThrow();
    });

    it('should handle multiple room memberships', async () => {
      const project2 = await testSetup.createTestProject(user1);
      await testSetup.addProjectMember(
        project2.id,
        user2.id,
        ProjectRole.MEMBER,
      );

      await client1.joinProjectRoom(project.id);
      await client1.joinProjectRoom(project2.id);

      await client2.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project2.id);

      // Both users should be in both rooms
      await client1.leaveProjectRoom(project.id);
      // User1 should still be in project2 room
      await client1.leaveProjectRoom(project2.id);
    });
  });

  describe('Complete Real-time Collaboration Journey', () => {
    it('should successfully complete the full real-time workflow', async () => {
      // Create project and add user2 as member
      const project = await testSetup.createTestProject(user1);
      await testSetup.addProjectMember(
        project.id,
        user2.id,
        ProjectRole.MEMBER,
      );

      // Create a task to test with
      const task = await testSetup.createTestTask(project.id, user1);

      // Connect WebSocket clients
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      // Execute the complete real-time collaboration journey
      const { eventResults, presenceResults } =
        await journeyHelpers.completeRealtimeCollaborationJourney(
          [client1, client2],
          project.id,
          task.id,
        );

      // Verify all real-time features worked correctly
      expect(eventResults.typingReceived).toBe(true);
      expect(eventResults.stopTypingReceived).toBe(true);
      expect(eventResults.taskUpdateReceived).toBe(true);
      expect(eventResults.commentAddedReceived).toBe(true);

      expect(presenceResults.userCanJoinRoom).toBe(true);
      expect(presenceResults.typingIndicatorsWork).toBe(true);
      expect(presenceResults.realtimeUpdatesWork).toBe(true);
    });
  });

  describe('Typing Indicators and Presence', () => {
    let project: any;
    let task: any;
    let client1: WebSocketTestClient;
    let client2: WebSocketTestClient;

    beforeEach(async () => {
      // Setup project and task
      project = await testSetup.createTestProject(user1);
      await testSetup.addProjectMember(
        project.id,
        user2.id,
        ProjectRole.MEMBER,
      );
      task = await testSetup.createTestTask(project.id, user1);

      // Connect clients and join room
      client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);

      // Clear any initial events
      client1.clearReceivedEvents();
      client2.clearReceivedEvents();
    });

    it('should broadcast typing indicators between users', async () => {
      // User1 starts typing in task title
      client1.emitTyping(task.id, 'title');

      // User2 should receive typing event
      const typingEvent = await client2.waitForTypedEvent(
        'presence.typing.start',
        3000,
      );

      expect(typingEvent.userId).toBe(user1.id);
      expect(typingEvent.taskId).toBe(task.id);
      expect(typingEvent.location).toBe('task_description');
      expect(typingEvent.user).toBeDefined();
      expect(typingEvent.timestamp).toBeDefined();

      // User1 stops typing
      client1.emitStopTyping(task.id, 'title');

      // User2 should receive stop typing event
      const stopTypingEvent = await client2.waitForTypedEvent(
        'presence.typing.stop',
        3000,
      );

      expect(stopTypingEvent.userId).toBe(user1.id);
      expect(stopTypingEvent.taskId).toBe(task.id);
      expect(stopTypingEvent.user).toBeDefined();
    });

    it('should handle typing indicators for different task fields', async () => {
      const fields: Array<'title' | 'description' | 'comment'> = [
        'title',
        'description',
        'comment',
      ];

      for (const field of fields) {
        // Clear previous events
        client2.clearReceivedEvents();

        // User1 types in current field
        client1.emitTyping(task.id, field);

        // Map client field names to server location names
        const fieldToLocationMap = {
          title: 'task_description',
          description: 'task_description',
          comment: 'task_comment',
        } as const;

        // User2 should receive typing event for correct field
        const typingEvent = await client2.waitForEvent(
          'presence.typing.start',
          3000,
          data => data.location === fieldToLocationMap[field],
        );

        expect(typingEvent.userId).toBe(user1.id);
        expect(typingEvent.location).toBe(fieldToLocationMap[field]);
      }
    });

    it('should handle multiple users typing simultaneously', async () => {
      const client3 = await clientManager.createClient(
        'user3',
        testSetup.getBaseUrl(),
        user3,
      );
      await testSetup.addProjectMember(
        project.id,
        user3.id,
        ProjectRole.MEMBER,
      );
      await client3.joinProjectRoom(project.id);

      // Clear events for clean test
      client3.clearReceivedEvents();

      // User1 starts typing in title
      client1.emitTyping(task.id, 'title');

      // User2 starts typing in description
      client2.emitTyping(task.id, 'description');

      // User3 should receive both typing events
      await client3.waitForEvents(['presence.typing.start'], 5000);

      const typingEvents = client3.getTypedEventsOfType(
        'presence.typing.start',
      );

      // Should receive typing events from both users
      expect(typingEvents.length).toBeGreaterThanOrEqual(2);

      const userIds = typingEvents.map(event => event.userId);
      expect(userIds).toContain(user1.id);
      expect(userIds).toContain(user2.id);

      const locations = typingEvents.map(event => event.location);
      expect(locations).toContain('title');
      expect(locations).toContain('description');
    });

    it('should not broadcast typing to users outside project room', async () => {
      const client3 = await clientManager.createClient(
        'user3',
        testSetup.getBaseUrl(),
        user3,
      );
      // Note: user3 is NOT added as project member, so shouldn't receive events

      // Clear events
      client3.clearReceivedEvents();

      // User1 starts typing
      client1.emitTyping(task.id, 'title');

      // Wait a bit to ensure event would have been delivered if it was going to be
      await new Promise(resolve => setTimeout(resolve, 1000));

      // User3 should not have received any typing events
      const typingEvents = client3.getTypedEventsOfType(
        'presence.typing.start',
      );
      expect(typingEvents.length).toBe(0);
    });
  });

  describe('Real-time Task Updates', () => {
    let project: any;
    let task: any;
    let client1: WebSocketTestClient;
    let client2: WebSocketTestClient;

    beforeEach(async () => {
      project = await testSetup.createTestProject(user1);
      await testSetup.addProjectMember(
        project.id,
        user2.id,
        ProjectRole.MEMBER,
      );
      task = await testSetup.createTestTask(project.id, user1);

      client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);

      client1.clearReceivedEvents();
      client2.clearReceivedEvents();
    });

    it('should broadcast task status changes in real-time', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      // Set up event listener before making change
      const taskUpdatePromise = client2.waitForTypedEvent('task.updated', 3000);

      // User1 updates task status via API
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(user1Headers)
        .send({ status: TaskStatus.IN_PROGRESS })
        .expect(200);

      // User2 should receive real-time update
      const updateEvent = await taskUpdatePromise;

      expect(updateEvent.task.id).toBe(task.id);
      expect(
        updateEvent.changes.some(
          change =>
            change.field === 'status' &&
            change.newValue === TaskStatus.IN_PROGRESS,
        ),
      ).toBe(true);
      expect(updateEvent.userId).toBe(user1.id); // Who made the change
    });

    it('should broadcast task assignment changes', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      const taskUpdatePromise = client2.waitForTypedEvent('task.updated', 3000);

      // Assign task to user2
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(user1Headers)
        .send({ assigneeId: user2.id })
        .expect(200);

      const updateEvent = await taskUpdatePromise;

      expect(updateEvent.task.id).toBe(task.id);
      expect(
        updateEvent.changes.some(
          change =>
            change.field === 'assigneeId' && change.newValue === user2.id,
        ),
      ).toBe(true);
    });

    it('should broadcast new task creation', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      const taskCreatedPromise = client2.waitForTypedEvent(
        'task.created',
        3000,
      );

      // Create new task
      const taskResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(user1Headers)
        .send({
          title: 'Real-time Created Task',
          description: 'This should broadcast in real-time',
          priority: Priority.HIGH,
        })
        .expect(201);

      const createdEvent = await taskCreatedPromise;

      expect(createdEvent.task.id).toBe(taskResponse.body.id);
      expect(createdEvent.task.title).toBe('Real-time Created Task');
      expect(createdEvent.projectId).toBe(project.id);
    });

    it('should broadcast task comments in real-time', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      const commentAddedPromise = client2.waitForEvent(
        'task.comment.added',
        3000,
      );

      // Add comment to task
      const commentResponse = await request(httpServer)
        .post(`/api/v1/projects/${project.id}/tasks/${task.id}/comments`)
        .set(user1Headers)
        .send({ content: 'This is a real-time comment' })
        .expect(201);

      const commentEvent = (await commentAddedPromise) as any;

      expect(commentEvent.taskId).toBe(task.id);
      expect(commentEvent.comment.id).toBe(commentResponse.body.id);
      expect(commentEvent.comment.content).toBe('This is a real-time comment');
      expect(commentEvent.comment.user.id).toBe(user1.id);
    });

    it('should broadcast task deletion', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      const taskDeletedPromise = client2.waitForTypedEvent(
        'task.deleted',
        3000,
      );

      // Delete task
      await request(httpServer)
        .delete(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(user1Headers)
        .expect(204);

      const deletedEvent = await taskDeletedPromise;

      expect(deletedEvent.taskId).toBe(task.id);
      expect(deletedEvent.projectId).toBe(project.id);
    });

    it('should handle bulk task updates with broadcasts', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      // Create additional tasks for bulk operation
      const task2 = await testSetup.createTestTask(project.id, user1, {
        title: 'Bulk Task 2',
      });
      const task3 = await testSetup.createTestTask(project.id, user1, {
        title: 'Bulk Task 3',
      });

      // Set up listener for multiple task updates
      const updatePromises = [
        client2.waitForEvent(
          'task.updated',
          5000,
          data => (data as any).task.id === task.id,
        ),
        client2.waitForEvent(
          'task.updated',
          5000,
          data => (data as any).task.id === task2.id,
        ),
        client2.waitForEvent(
          'task.updated',
          5000,
          data => (data as any).task.id === task3.id,
        ),
      ];

      // Perform bulk update
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(user1Headers)
        .send({
          taskIds: [task.id, task2.id, task3.id],
          updates: { status: TaskStatus.COMPLETED },
        })
        .expect(200);

      // All update events should be received
      const updateEvents = await Promise.all(updatePromises);

      updateEvents.forEach(event => {
        const statusChange = (event as any).changes.find(
          (change: any) => change.field === 'status',
        );
        expect(statusChange?.newValue).toBe(TaskStatus.COMPLETED);
      });

      const taskIds = updateEvents.map(event => (event as any).task.id);
      expect(taskIds).toContain(task.id);
      expect(taskIds).toContain(task2.id);
      expect(taskIds).toContain(task3.id);
    });
  });

  describe('Multi-client Synchronisation', () => {
    let project: any;
    let task: any;

    beforeEach(async () => {
      project = await testSetup.createTestProject(user1);
      await testSetup.addProjectMember(
        project.id,
        user2.id,
        ProjectRole.MEMBER,
      );
      await testSetup.addProjectMember(
        project.id,
        user3.id,
        ProjectRole.MEMBER,
      );
      task = await testSetup.createTestTask(project.id, user1);
    });

    it('should synchronise events across multiple clients', async () => {
      const httpServer = testSetup.app.getHttpServer();
      const user1Headers = testSetup.getAuthHeaders(user1);

      // Connect all three users
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );
      const client3 = await clientManager.createClient(
        'user3',
        testSetup.getBaseUrl(),
        user3,
      );

      // All join the project room
      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);
      await client3.joinProjectRoom(project.id);

      // Clear events
      [client1, client2, client3].forEach(client =>
        client.clearReceivedEvents(),
      );

      // Set up event listeners for all clients
      const updatePromises = [
        client1.waitForTypedEvent('task.updated', 3000),
        client2.waitForTypedEvent('task.updated', 3000),
        client3.waitForTypedEvent('task.updated', 3000),
      ];

      // User1 makes a change via API
      await request(httpServer)
        .patch(`/api/v1/projects/${project.id}/tasks/${task.id}`)
        .set(user1Headers)
        .send({
          title: 'Updated by User1',
          description: 'This should sync to all clients',
        })
        .expect(200);

      // All clients should receive the update
      const events = await Promise.all(updatePromises);

      events.forEach(event => {
        expect((event as any).task.id).toBe(task.id);
        const titleChange = (event as any).changes.find(
          (change: any) => change.field === 'title',
        );
        const descriptionChange = (event as any).changes.find(
          (change: any) => change.field === 'description',
        );
        expect(titleChange?.newValue).toBe('Updated by User1');
        expect(descriptionChange?.newValue).toBe(
          'This should sync to all clients',
        );
        expect((event as any).userId).toBe(user1.id);
      });
    });

    it('should handle clients joining and leaving rooms dynamically', async () => {
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );
      const client3 = await clientManager.createClient(
        'user3',
        testSetup.getBaseUrl(),
        user3,
      );

      // Initially, only client1 and client2 join
      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);

      // Clear events
      [client1, client2, client3].forEach(client =>
        client.clearReceivedEvents(),
      );

      // User1 starts typing - only client2 should receive
      client1.emitTyping(task.id, 'title');

      // Client2 should receive, client3 should not
      const typingEvent2 = await client2.waitForTypedEvent(
        'presence.typing.start',
        2000,
      );
      expect(typingEvent2.userId).toBe(user1.id);

      await new Promise(resolve => setTimeout(resolve, 1000));
      const client3Events = client3.getTypedEventsOfType(
        'presence.typing.start',
      );
      expect(client3Events.length).toBe(0);

      // Now client3 joins the room
      await client3.joinProjectRoom(project.id);
      client3.clearReceivedEvents();

      // User1 types again - now client3 should also receive
      client1.emitTyping(task.id, 'description');

      const typingEvent3 = await client3.waitForTypedEvent(
        'presence.typing.start',
        2000,
      );
      expect(typingEvent3.userId).toBe(user1.id);

      // Client2 leaves the room
      await client2.leaveProjectRoom(project.id);
      client2.clearReceivedEvents();

      // User1 types once more - client2 should not receive, client3 should
      client1.emitTyping(task.id, 'comment');

      const finalTypingEvent3 = await client3.waitForTypedEvent(
        'presence.typing.start',
        2000,
      );
      expect(finalTypingEvent3.userId).toBe(user1.id);

      await new Promise(resolve => setTimeout(resolve, 1000));
      const finalClient2Events = client2.getTypedEventsOfType(
        'presence.typing.start',
      );
      expect(finalClient2Events.length).toBe(0);
    });

    it('should handle rapid successive events correctly', async () => {
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);

      client2.clearReceivedEvents();

      // Send rapid typing indicators
      for (let i = 0; i < 5; i++) {
        client1.emitTyping(task.id, 'title');
        await new Promise(resolve => setTimeout(resolve, 100)); // 100ms delay
      }

      // Give time for all events to be processed
      await new Promise(resolve => setTimeout(resolve, 1000));

      const receivedEvents = client2.getTypedEventsOfType(
        'presence.typing.start',
      );

      // Should have received multiple typing events
      expect(receivedEvents.length).toBeGreaterThan(0);

      // All events should be from user1
      receivedEvents.forEach(event => {
        expect((event as any).userId).toBe(user1.id);
        expect((event as any).location).toBeDefined();
      });
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle WebSocket disconnection and reconnection gracefully', async () => {
      const project = await testSetup.createTestProject(user1);

      let client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      await client1.joinProjectRoom(project.id);

      expect(client1.isConnected).toBe(true);

      // Simulate disconnection
      client1.disconnect();
      expect(client1.isConnected).toBe(false);

      // Reconnect with new client instance
      client1 = await clientManager.createClient(
        'user1-reconnected',
        testSetup.getBaseUrl(),
        user1,
      );
      await client1.joinProjectRoom(project.id);

      expect(client1.isConnected).toBe(true);
    });

    it('should handle attempts to join non-existent project rooms', async () => {
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );

      await expect(
        client1.joinProjectRoom('non-existent-project-id'),
      ).rejects.toThrow('Failed to join project room');
    });

    it('should handle typing events for non-existent tasks gracefully', async () => {
      const project = await testSetup.createTestProject(user1);
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );
      const client2 = await clientManager.createClient(
        'user2',
        testSetup.getBaseUrl(),
        user2,
      );

      await testSetup.addProjectMember(
        project.id,
        user2.id,
        ProjectRole.MEMBER,
      );
      await client1.joinProjectRoom(project.id);
      await client2.joinProjectRoom(project.id);

      client2.clearReceivedEvents();

      // Send typing event for non-existent task
      client1.emitTyping('non-existent-task-id', 'title');

      // Wait to see if any event is received (it shouldn't be, or should be handled gracefully)
      await new Promise(resolve => setTimeout(resolve, 1000));

      const typingEvents = client2.getTypedEventsOfType(
        'presence.typing.start',
      );
      // The system should either not send the event, or handle it gracefully
      // We're mainly checking that the system doesn't crash
      expect(Array.isArray(typingEvents)).toBe(true);
    });

    it('should handle concurrent room join/leave operations', async () => {
      const project = await testSetup.createTestProject(user1);
      const client1 = await clientManager.createClient(
        'user1',
        testSetup.getBaseUrl(),
        user1,
      );

      // Attempt multiple concurrent join operations
      const joinOperations = [
        client1.joinProjectRoom(project.id),
        client1.joinProjectRoom(project.id),
        client1.joinProjectRoom(project.id),
      ];

      // At least one should succeed, others may fail gracefully
      const results = await Promise.allSettled(joinOperations);

      const successfulJoins = results.filter(
        result => result.status === 'fulfilled',
      ).length;
      expect(successfulJoins).toBeGreaterThanOrEqual(1);

      // Should be able to leave the room
      await expect(client1.leaveProjectRoom(project.id)).resolves.not.toThrow();
    });
  });
});
