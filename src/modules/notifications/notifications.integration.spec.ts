// Set up test environment before any imports
import {
  setupTestEnvironment,
  validateTestEnvironment,
} from '@test/test-config.helper';

setupTestEnvironment();
validateTestEnvironment();

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { io, type Socket as SocketIOClient } from 'socket.io-client';

import { AppModule } from '../../app.module';
import { PrismaService } from '@database';
import { DatabaseTestHelper } from '@test/database-test.helper';
import { AuthService } from '../auth/services/auth.service';
import { ProjectsService } from '../projects/services/projects.service';
import { TasksService } from '../tasks/services/tasks.service';
import { NotificationsGateway } from './gateways/notifications.gateway';

/* eslint-disable @typescript-eslint/require-await */

// These ESLint rules are disabled for integration tests as socket.io responses
// and supertest responses are inherently typed as 'any'

describe('Notifications WebSocket Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dbHelper: DatabaseTestHelper;
  let authService: AuthService;
  let projectsService: ProjectsService;
  let tasksService: TasksService;

  // Test client and server setup
  let client: SocketIOClient;
  let serverPort: number;
  let baseUrl: string;

  // Test user data
  const generateUniqueTestUser = () => {
    const timestamp = Date.now().toString().slice(-8);
    const randomSuffix = Math.random().toString(36).substr(2, 6);
    const uniqueId = `${timestamp}_${randomSuffix}`;

    return {
      email: `test_${uniqueId}@example.com`,
      password: 'SecurePass123!',
      username: `test_${uniqueId}`,
      first_name: 'Test',
      last_name: 'User',
    };
  };

  let testUser1: ReturnType<typeof generateUniqueTestUser>;
  let testUser2: ReturnType<typeof generateUniqueTestUser>;
  let testUser1Token: string;
  let testUser2Token: string;
  let testProjectId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Configure validation pipe
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    // Get services
    prisma = app.get<PrismaService>(PrismaService);
    dbHelper = new DatabaseTestHelper(prisma);
    authService = app.get<AuthService>(AuthService);
    projectsService = app.get<ProjectsService>(ProjectsService);
    tasksService = app.get<TasksService>(TasksService);

    console.log('Initializing NestJS app...');
    await app.init();
    console.log('App initialized successfully');

    // Start the server and get the port
    console.log('Starting server...');
    await app.listen(0); // Use port 0 to get any available port
    const server = app.getHttpServer();
    const address = server.address();
    serverPort = typeof address === 'object' && address ? address.port : 3001;
    baseUrl = `http://localhost:${serverPort}`;

    console.log(`Test server running on ${baseUrl}`);

    // Check if WebSocket gateway is available
    try {
      const gateway = app.get(NotificationsGateway);
      console.log('WebSocket gateway found:', !!gateway);
    } catch (error) {
      console.log('Error getting WebSocket gateway:', error);
    }

    // Wait a moment for WebSocket server to fully initialise
    await new Promise(resolve => setTimeout(resolve, 100));
    console.log('WebSocket server should be ready');
  });

  beforeEach(async () => {
    // Clean database
    await dbHelper.cleanupTestData();

    // Create test users
    testUser1 = generateUniqueTestUser();
    testUser2 = generateUniqueTestUser();

    // Register users
    await authService.register({
      email: testUser1.email,
      password: testUser1.password,
      username: testUser1.username,
      first_name: testUser1.first_name,
      last_name: testUser1.last_name,
    });

    await authService.register({
      email: testUser2.email,
      password: testUser2.password,
      username: testUser2.username,
      first_name: testUser2.first_name,
      last_name: testUser2.last_name,
    });

    // Login users to get tokens
    const loginResult1 = await authService.login({
      email: testUser1.email,
      password: testUser1.password,
    });

    const loginResult2 = await authService.login({
      email: testUser2.email,
      password: testUser2.password,
    });

    testUser1Token = loginResult1.accessToken;
    testUser2Token = loginResult2.accessToken;

    // Create test project
    const user1 = await prisma.user.findUnique({
      where: { email: testUser1.email },
    });

    const project = await projectsService.create(user1!.id, {
      name: 'Test Project',
      description: 'A project for WebSocket testing',
    });

    testProjectId = project.id;
  });

  afterEach(async () => {
    // Disconnect any existing client connections
    if (client && client.connected) {
      client.disconnect();
    }
  });

  afterAll(async () => {
    // Final cleanup
    if (client && client.connected) {
      client.disconnect();
    }

    await dbHelper.cleanupTestData();
    await app.close();
  });

  // Helper function to create authenticated WebSocket client
  const createAuthenticatedClient = (
    token: string,
  ): Promise<SocketIOClient> => {
    return new Promise((resolve, reject) => {
      const clientOptions = {
        forceNew: true,
        reconnection: false,
        timeout: 5000,
        auth: {
          token,
        },
      };

      console.log(`Creating WebSocket client with options:`, clientOptions);

      const newClient = io(baseUrl, clientOptions);

      newClient.on('connect', () => {
        console.log(`WebSocket client connected! Socket ID: ${newClient.id}`);
        // Don't resolve immediately, wait for connection.established event
      });

      newClient.on('connection.established', data => {
        console.log('Connection established event received:', data);
        resolve(newClient);
      });

      newClient.on('connect_error', error => {
        console.log('WebSocket connection error:', error);
        reject(error);
      });

      newClient.on('disconnect', reason => {
        console.log('WebSocket disconnected:', reason);
      });

      newClient.on('error', error => {
        console.log('WebSocket error event:', error);
      });

      // Listen for any events for debugging
      newClient.onAny((eventName, ...args) => {
        console.log(`WebSocket event received: ${eventName}`, args);
      });

      // Set timeout for connection
      const timeout = setTimeout(() => {
        if (!newClient.connected) {
          console.log('WebSocket connection timed out, force disconnecting');
          newClient.disconnect();
          reject(new Error('WebSocket connection timeout'));
        }
      }, 6000);

      // Clear timeout when connection succeeds
      newClient.on('connection.established', () => {
        clearTimeout(timeout);
      });
    });
  };

  // Helper function to wait for specific event
  const waitForEvent = (
    client: SocketIOClient,
    eventName: string,
    timeout = 3000,
  ): Promise<any> => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for event: ${eventName}`));
      }, timeout);

      client.once(eventName, data => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  };

  describe('WebSocket Connection and Authentication', () => {
    it('should connect successfully with valid JWT token', async () => {
      client = await createAuthenticatedClient(testUser1Token);

      // Connection should be successful if we reach this point
      // (createAuthenticatedClient waits for connection.established event)
      expect(client.connected).toBe(true);
    });

    it('should reject connection with invalid JWT token', async () => {
      await expect(
        createAuthenticatedClient('invalid-token'),
      ).rejects.toThrow();
    });

    it('should reject connection without JWT token', async () => {
      await expect(
        new Promise<void>((resolve, reject) => {
          const clientOptions = {
            forceNew: true,
            reconnection: false,
            timeout: 3000,
          };

          const clientWithoutAuth = io(baseUrl, clientOptions);

          clientWithoutAuth.on('connect', () => {
            console.log('Connected without auth (unexpected)');
            // Wait a moment to see if server disconnects us
            setTimeout(() => {
              if (clientWithoutAuth.connected) {
                clientWithoutAuth.disconnect();
                resolve(); // This should not happen
              }
            }, 1000);
          });

          clientWithoutAuth.on('connect_error', error => {
            console.log('Connection error (expected):', error);
            reject(error); // This is what we expect
          });

          clientWithoutAuth.on('disconnect', reason => {
            console.log('Disconnected without auth (expected):', reason);
            reject(new Error('Authentication required'));
          });

          setTimeout(() => {
            clientWithoutAuth.disconnect();
            reject(new Error('Connection should have been rejected'));
          }, 4000);
        }),
      ).rejects.toThrow();
    });
  });

  describe('Project Room Management', () => {
    it('should join project room successfully', async () => {
      client = await createAuthenticatedClient(testUser1Token);

      // Emit join project room event
      client.emit('join.project', { projectId: testProjectId });

      // Wait for acknowledgment or success event
      const joinEvent = await waitForEvent(client, 'project.joined');
      expect(joinEvent.projectId).toBe(testProjectId);
    });

    it('should leave project room successfully', async () => {
      client = await createAuthenticatedClient(testUser1Token);

      // First join the room
      client.emit('join.project', { projectId: testProjectId });
      await waitForEvent(client, 'project.joined');

      // Then leave the room
      client.emit('leave.project', { projectId: testProjectId });

      // Wait for acknowledgment
      const leaveEvent = await waitForEvent(client, 'project.left');
      expect(leaveEvent.projectId).toBe(testProjectId);
    });

    it('should not join project room without access', async () => {
      client = await createAuthenticatedClient(testUser2Token);

      // Try to join a project where user2 is not a member
      client.emit('join.project', { projectId: testProjectId });

      // Should receive error event
      const errorEvent = await waitForEvent(client, 'error');
      expect(errorEvent).toMatchObject({
        message: expect.stringContaining('Access denied'),
        code: 'PROJECT_ACCESS_DENIED',
      });
    });
  });

  describe('Real-time Task Events', () => {
    it('should broadcast task creation to project members', async () => {
      // Connect user1 to WebSocket (automatically joins project rooms on connection)
      client = await createAuthenticatedClient(testUser1Token);

      // Create task via service (simulating API call)
      const user1 = await prisma.user.findUnique({
        where: { email: testUser1.email },
      });

      const taskPromise = waitForEvent(client, 'task.created');

      await tasksService.create(user1!.id, testProjectId, {
        title: 'New WebSocket Test Task',
        description: 'Testing real-time task creation',
        priority: 'HIGH',
      });

      // Wait for WebSocket event
      const taskEvent = await taskPromise;

      expect(taskEvent).toMatchObject({
        projectId: testProjectId,
        userId: user1!.id,
        task: expect.objectContaining({
          title: 'New WebSocket Test Task',
          description: 'Testing real-time task creation',
          priority: 'HIGH',
        }),
        creator: expect.objectContaining({
          id: user1!.id,
          email: testUser1.email,
        }),
      });
    });

    it('should broadcast task updates to project members', async () => {
      // First create a task
      const user1 = await prisma.user.findUnique({
        where: { email: testUser1.email },
      });

      const task = await tasksService.create(user1!.id, testProjectId, {
        title: 'Task to Update',
        description: 'Original description',
      });

      // Connect to WebSocket (automatically joins project rooms on connection)
      client = await createAuthenticatedClient(testUser1Token);

      // Update task and wait for WebSocket event
      const updatePromise = waitForEvent(client, 'task.updated');

      await tasksService.update(task.id, user1!.id, {
        title: 'Updated Task Title',
        description: 'Updated description',
      });

      const updateEvent = await updatePromise;

      expect(updateEvent).toMatchObject({
        projectId: testProjectId,
        userId: user1!.id,
        task: expect.objectContaining({
          id: task.id,
          title: 'Updated Task Title',
          description: 'Updated description',
        }),
        updatedBy: expect.objectContaining({
          id: user1!.id,
          email: testUser1.email,
        }),
        changes: expect.any(Object),
      });
    });
  });

  describe('Real-time Project Member Events', () => {
    it('should broadcast member addition to project members', async () => {
      // Connect user1 to WebSocket (automatically joins project rooms on connection)
      client = await createAuthenticatedClient(testUser1Token);

      // Add user2 as project member and wait for WebSocket event
      const memberAddPromise = waitForEvent(client, 'project.member.added');

      const user1 = await prisma.user.findUnique({
        where: { email: testUser1.email },
      });

      await projectsService.addMember(
        testProjectId,
        { email: testUser2.email, role: 'MEMBER' },
        user1!.id,
      );

      const memberEvent = await memberAddPromise;

      expect(memberEvent).toMatchObject({
        projectId: testProjectId,
        member: expect.objectContaining({
          email: testUser2.email,
          first_name: testUser2.first_name,
        }),
        role: 'MEMBER',
        addedBy: expect.objectContaining({
          id: user1!.id,
          email: testUser1.email,
        }),
        joinedAt: expect.any(String),
      });
    });

    it('should broadcast member removal to project members', async () => {
      // First add user2 to project
      const user1 = await prisma.user.findUnique({
        where: { email: testUser1.email },
      });

      const user2 = await prisma.user.findUnique({
        where: { email: testUser2.email },
      });

      await projectsService.addMember(
        testProjectId,
        { email: testUser2.email, role: 'MEMBER' },
        user1!.id,
      );

      // Connect to WebSocket (automatically joins project rooms on connection)
      client = await createAuthenticatedClient(testUser1Token);

      // Remove member and wait for WebSocket event
      const memberRemovePromise = waitForEvent(
        client,
        'project.member.removed',
      );

      await projectsService.removeMember(testProjectId, user2!.id, user1!.id);

      const removeEvent = await memberRemovePromise;

      expect(removeEvent).toMatchObject({
        projectId: testProjectId,
        memberId: user2!.id,
        memberEmail: testUser2.email,
        removedBy: expect.objectContaining({
          id: user1!.id,
          email: testUser1.email,
        }),
      });
    });
  });

  describe('Multiple Clients', () => {
    it('should broadcast events to all connected project members', async () => {
      // First add user2 to project so they can connect
      const user1 = await prisma.user.findUnique({
        where: { email: testUser1.email },
      });

      await projectsService.addMember(
        testProjectId,
        { email: testUser2.email, role: 'MEMBER' },
        user1!.id,
      );

      // Connect both users to WebSocket
      const client1 = await createAuthenticatedClient(testUser1Token);
      const client2 = await createAuthenticatedClient(testUser2Token);

      // Both clients automatically join project rooms on connection

      // Set up event listeners for both clients
      const taskEventPromise1 = waitForEvent(client1, 'task.created');
      const taskEventPromise2 = waitForEvent(client2, 'task.created');

      // Create task
      await tasksService.create(user1!.id, testProjectId, {
        title: 'Broadcast Test Task',
        description: 'Should be received by both clients',
      });

      // Both clients should receive the event
      const [event1, event2] = await Promise.all([
        taskEventPromise1,
        taskEventPromise2,
      ]);

      expect(event1).toMatchObject({
        task: expect.objectContaining({
          title: 'Broadcast Test Task',
        }),
      });

      expect(event2).toMatchObject({
        task: expect.objectContaining({
          title: 'Broadcast Test Task',
        }),
      });

      // Clean up
      client1.disconnect();
      client2.disconnect();
    });
  });
});
