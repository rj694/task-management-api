import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import type { Server } from 'socket.io';

import { PrismaService } from '@database/prisma.service';
import { WebSocketEventService } from '../services';
import { NotificationsGateway } from './notifications.gateway';
import type { AuthenticatedSocket } from '../guards';
import type { ClientEvents } from '../interfaces';
import { createUUID } from '../interfaces';
import { PresenceService } from '../services/presence.service';

describe('NotificationsGateway', () => {
  let gateway: NotificationsGateway;
  let prismaService: jest.Mocked<PrismaService>;
  let webSocketEventService: jest.Mocked<WebSocketEventService>;
  let jwtService: jest.Mocked<JwtService>;
  let mockServer: Server;
  let mockSocket: AuthenticatedSocket;

  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
    first_name: 'John',
    last_name: 'Doe',
    is_active: true,
    username: null,
    password: null,
    avatar_url: null,
    is_verified: false,
    created_at: new Date(),
    updated_at: new Date(),
    // Notification preferences
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockJwtPayload = {
    sub: 'user-123',
    email: 'test@example.com',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
  };

  const mockProjects = [
    {
      id: 'project-1',
      name: 'Project 1',
      description: null,
      color: null,
      start_date: null,
      end_date: null,
      priority: 'MEDIUM' as const,
      status: 'PLANNING' as const,
      is_archived: false,
      created_at: new Date(),
      updated_at: new Date(),
      owner_id: 'user-123',
    },
    {
      id: 'project-2',
      name: 'Project 2',
      description: null,
      color: null,
      start_date: null,
      end_date: null,
      priority: 'MEDIUM' as const,
      status: 'PLANNING' as const,
      is_archived: false,
      created_at: new Date(),
      updated_at: new Date(),
      owner_id: 'user-123',
    },
  ];

  beforeEach(async () => {
    // Mock services
    const mockPrismaService = {
      user: {
        findUnique: jest.fn(),
      },
      project: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
    };

    const mockWebSocketEventService = {
      setServer: jest.fn(),
      getUserRoomName: jest.fn().mockImplementation(userId => `user:${userId}`),
      getProjectRoomName: jest
        .fn()
        .mockImplementation(projectId => `project:${projectId}`),
      getConnectionStats: jest.fn().mockReturnValue({
        totalConnections: 5,
        roomCount: 10,
      }),
      broadcastPresenceStatusChange: jest.fn(),
    };

    const mockJwtService = {
      verifyAsync: jest.fn(),
    };

    // Mock Socket.IO server
    mockServer = {
      emit: jest.fn(),
      to: jest.fn().mockReturnThis(),
    } as unknown as Server;

    // Mock Socket.IO client
    mockSocket = {
      id: 'socket-123',
      handshake: {
        headers: {},
        query: {},
        auth: {},
        address: '127.0.0.1',
      },
      rooms: new Set(['socket-123']),
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
      to: jest.fn().mockReturnThis(),
      disconnect: jest.fn(),
      user: undefined,
    } as unknown as AuthenticatedSocket;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsGateway,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: WebSocketEventService,
          useValue: mockWebSocketEventService,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: PresenceService,
          useValue: {
            updateHeartbeat: jest.fn().mockResolvedValue(undefined),
            updateUserPresence: jest.fn().mockResolvedValue(undefined),
            startTyping: jest.fn().mockResolvedValue(undefined),
            stopTyping: jest.fn().mockResolvedValue(undefined),
            startViewingTask: jest.fn().mockResolvedValue(undefined),
            stopViewingTask: jest.fn().mockResolvedValue(undefined),
            handleUserDisconnection: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    gateway = module.get<NotificationsGateway>(NotificationsGateway);
    prismaService = module.get(PrismaService);
    webSocketEventService = module.get(WebSocketEventService);
    jwtService = module.get(JwtService);

    // Spy on logger methods
    jest.spyOn(gateway['logger'], 'log').mockImplementation();
    jest.spyOn(gateway['logger'], 'debug').mockImplementation();
    jest.spyOn(gateway['logger'], 'warn').mockImplementation();
    jest.spyOn(gateway['logger'], 'error').mockImplementation();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Gateway Lifecycle', () => {
    describe('afterInit', () => {
      it('should set server on WebSocketEventService and log initialization', () => {
        gateway.afterInit(mockServer);

        expect(
          webSocketEventService.setServer as jest.Mock,
        ).toHaveBeenCalledWith(mockServer);
        expect(gateway['logger'].log as jest.Mock).toHaveBeenCalledWith(
          'WebSocket gateway initialised successfully',
        );
        expect(gateway['logger'].log as jest.Mock).toHaveBeenCalledWith(
          'WebSocket server listening on namespace: /',
        );
      });

      it('should set server property on gateway', () => {
        // The server property is private and managed by @WebSocketServer() decorator
        // We can't directly test it, but we can verify the initialisation logic
        expect(
          webSocketEventService.setServer as jest.Mock,
        ).not.toHaveBeenCalled();

        gateway.afterInit(mockServer);

        expect(
          webSocketEventService.setServer as jest.Mock,
        ).toHaveBeenCalledWith(mockServer);
      });
    });

    describe('handleConnection', () => {
      beforeEach(() => {
        jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
        (
          prismaService.user.findUnique as jest.MockedFunction<
            typeof prismaService.user.findUnique
          >
        ).mockResolvedValue(mockUser);
        (
          prismaService.project.findMany as jest.MockedFunction<
            typeof prismaService.project.findMany
          >
        ).mockResolvedValue(mockProjects);
      });

      it('should successfully connect authenticated user and join rooms', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';

        await gateway.handleConnection(mockSocket);

        expect(mockSocket.user).toEqual({
          id: 'user-123',
          email: 'test@example.com',
          first_name: 'John',
          last_name: 'Doe',
        });

        // Should join user room
        expect(mockSocket.join as jest.Mock).toHaveBeenCalledWith(
          'user:user-123',
        );

        // Should join all project rooms
        expect(mockSocket.join as jest.Mock).toHaveBeenCalledWith(
          'project:project-1',
        );
        expect(mockSocket.join as jest.Mock).toHaveBeenCalledWith(
          'project:project-2',
        );

        // Should emit connection established
        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith(
          'connection.established',
          {
            userId: 'user-123',
            timestamp: expect.any(String) as string,
          },
        );

        // Should query projects correctly
        expect(
          prismaService.project.findMany as jest.Mock,
        ).toHaveBeenCalledWith({
          where: {
            OR: [
              { owner_id: 'user-123' },
              {
                members: {
                  some: { user_id: 'user-123' },
                },
              },
            ],
          },
          select: { id: true, name: true },
        });
      });

      it('should disconnect client when authentication fails', async () => {
        // No token provided
        await gateway.handleConnection(mockSocket);

        expect(mockSocket.disconnect as jest.Mock).toHaveBeenCalledWith(true);
        expect(mockSocket.user).toBeUndefined();
        expect(gateway['logger'].warn as jest.Mock).toHaveBeenCalledWith(
          'Client authentication failed, disconnecting',
          {
            socketId: 'socket-123',
            remoteAddress: '127.0.0.1',
          },
        );
      });

      it('should disconnect client when user is not found after authentication', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        // Mock authentication succeeds but no user set
        jest
          .spyOn(
            gateway as unknown as {
              authenticateClient: () => Promise<boolean>;
            },
            'authenticateClient',
          )
          .mockResolvedValue(true);

        await gateway.handleConnection(mockSocket);

        expect(mockSocket.disconnect as jest.Mock).toHaveBeenCalledWith(true);
        expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
          'Authentication succeeded but no user attached',
          {
            socketId: 'socket-123',
          },
        );
      });

      it('should handle connection errors gracefully', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        (
          prismaService.project.findMany as jest.MockedFunction<
            typeof prismaService.project.findMany
          >
        ).mockRejectedValue(new Error('Database error'));

        await gateway.handleConnection(mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Connection error occurred',
          code: 'CONNECTION_ERROR',
          timestamp: expect.any(String) as string,
        });
        expect(mockSocket.disconnect as jest.Mock).toHaveBeenCalledWith(true);
        expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
          'Error handling client connection',
          expect.objectContaining({
            error: 'Database error',
            socketId: 'socket-123',
          }),
        );
      });

      it('should log connection details', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        mockSocket.handshake.headers['user-agent'] = 'test-browser';
        // mockSocket.rooms is read-only, so we use Object.defineProperty to mock it
        Object.defineProperty(mockSocket, 'rooms', {
          value: new Set(['socket-123', 'user:user-123']),
          configurable: true,
        });

        await gateway.handleConnection(mockSocket);

        expect(gateway['logger'].log as jest.Mock).toHaveBeenCalledWith(
          'Client connection attempt',
          expect.objectContaining({
            socketId: 'socket-123',
            remoteAddress: '127.0.0.1',
            headers: expect.objectContaining({
              authorization: 'Bearer valid-token',
              'user-agent': 'test-browser',
            }),
          }),
        );

        expect(gateway['logger'].log as jest.Mock).toHaveBeenCalledWith(
          'Client connected successfully',
          expect.objectContaining({
            userId: 'user-123',
            userEmail: 'test@example.com',
            socketId: 'socket-123',
            projectCount: 2,
          }),
        );
      });
    });

    describe('handleDisconnect', () => {
      it('should log disconnection for authenticated user', async () => {
        mockSocket.user = {
          id: 'user-123',
          email: 'test@example.com',
          firstName: 'John',
          lastName: 'Doe',
        };

        await gateway.handleDisconnect(mockSocket);

        expect(gateway['logger'].log as jest.Mock).toHaveBeenCalledWith(
          'Client disconnected',
          {
            userId: 'user-123',
            userEmail: 'test@example.com',
            socketId: 'socket-123',
          },
        );

        expect(
          webSocketEventService.getConnectionStats as jest.Mock,
        ).toHaveBeenCalled();
        expect(gateway['logger'].debug as jest.Mock).toHaveBeenCalledWith(
          'Updated connection statistics after disconnect',
          {
            totalConnections: 5,
            roomCount: 10,
          },
        );
      });

      it('should log disconnection for anonymous client', async () => {
        // No user attached
        await gateway.handleDisconnect(mockSocket);

        expect(gateway['logger'].debug as jest.Mock).toHaveBeenCalledWith(
          'Anonymous client disconnected',
          {
            socketId: 'socket-123',
          },
        );
      });
    });
  });

  describe('Message Handlers', () => {
    beforeEach(() => {
      mockSocket.user = {
        id: 'user-123',
        email: 'test@example.com',
        firstName: 'John',
        lastName: 'Doe',
      };
    });

    describe('handleJoinProject', () => {
      const joinData: ClientEvents['join.project'] = {
        projectId: createUUID('project-1'),
      };

      it('should allow user to join project they have access to', async () => {
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockResolvedValue({
          id: 'project-1',
          name: 'Test Project',
          description: null,
          color: null,
          start_date: null,
          end_date: null,
          priority: 'MEDIUM' as const,
          status: 'PLANNING' as const,
          is_archived: false,
          created_at: new Date(),
          updated_at: new Date(),
          owner_id: 'user-123',
        });

        await gateway.handleJoinProject(joinData, mockSocket);

        expect(
          prismaService.project.findFirst as jest.Mock,
        ).toHaveBeenCalledWith({
          where: {
            id: 'project-1',
            OR: [
              { owner_id: 'user-123' },
              {
                members: {
                  some: { user_id: 'user-123' },
                },
              },
            ],
          },
          select: { id: true, name: true },
        });

        expect(mockSocket.join as jest.Mock).toHaveBeenCalledWith(
          'project:project-1',
        );
        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith(
          'project.joined',
          {
            projectId: createUUID('project-1'),
            timestamp: expect.any(String) as string,
          },
        );
      });

      it('should deny access to project user does not have access to', async () => {
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockResolvedValue(null);

        await gateway.handleJoinProject(joinData, mockSocket);

        expect(mockSocket.join as jest.Mock).not.toHaveBeenCalled();
        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Access denied to project',
          code: 'PROJECT_ACCESS_DENIED',
          timestamp: expect.any(String) as string,
        });

        expect(gateway['logger'].warn as jest.Mock).toHaveBeenCalledWith(
          'User attempted to join unauthorised project',
          {
            userId: 'user-123',
            projectId: createUUID('project-1'),
            socketId: 'socket-123',
          },
        );
      });

      it('should require authentication', async () => {
        mockSocket.user = undefined;

        await gateway.handleJoinProject(joinData, mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Failed to join project',
          code: 'JOIN_PROJECT_ERROR',
          timestamp: expect.any(String) as string,
        });
      });

      it('should handle database errors when checking project access', async () => {
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockRejectedValue(new Error('Database error'));

        await gateway.handleJoinProject(joinData, mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Failed to join project',
          code: 'JOIN_PROJECT_ERROR',
          timestamp: expect.any(String) as string,
        });

        expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
          'Error joining project room',
          expect.objectContaining({
            error: 'Database error',
            projectId: createUUID('project-1'),
            userId: 'user-123',
            socketId: 'socket-123',
          }),
        );
      });
    });

    describe('handleLeaveProject', () => {
      const leaveData: ClientEvents['leave.project'] = {
        projectId: createUUID('project-1'),
      };

      it('should allow user to leave project room', async () => {
        await gateway.handleLeaveProject(leaveData, mockSocket);

        expect(mockSocket.leave as jest.Mock).toHaveBeenCalledWith(
          'project:project-1',
        );
        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith(
          'project.left',
          {
            projectId: createUUID('project-1'),
            timestamp: expect.any(String) as string,
          },
        );

        expect(gateway['logger'].debug as jest.Mock).toHaveBeenCalledWith(
          'User left project room',
          {
            userId: 'user-123',
            projectId: createUUID('project-1'),
            roomName: 'project:project-1',
            socketId: 'socket-123',
          },
        );
      });

      it('should require authentication', async () => {
        mockSocket.user = undefined;

        await gateway.handleLeaveProject(leaveData, mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Failed to leave project',
          code: 'LEAVE_PROJECT_ERROR',
          timestamp: expect.any(String) as string,
        });
      });

      it('should handle socket leave errors', async () => {
        (mockSocket.leave as jest.Mock).mockRejectedValue(
          new Error('Socket error'),
        );

        await gateway.handleLeaveProject(leaveData, mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Failed to leave project',
          code: 'LEAVE_PROJECT_ERROR',
          timestamp: expect.any(String) as string,
        });

        expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
          'Error leaving project room',
          expect.objectContaining({
            error: 'Socket error',
            projectId: createUUID('project-1'),
            userId: 'user-123',
            socketId: 'socket-123',
          }),
        );
      });
    });

    describe('handleUserActivity', () => {
      const activityData: ClientEvents['user.activity'] = {
        projectId: createUUID('project-1'),
        activityType: 'viewing_task',
        taskId: createUUID('task-456'),
        metadata: { section: 'details' },
      };

      it('should broadcast user activity to project members', async () => {
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockResolvedValue({
          id: 'project-1',
          name: 'Test Project',
          description: null,
          color: null,
          start_date: null,
          end_date: null,
          priority: 'MEDIUM' as const,
          status: 'PLANNING' as const,
          is_archived: false,
          created_at: new Date(),
          updated_at: new Date(),
          owner_id: 'user-123',
        });

        await gateway.handleUserActivity(activityData, mockSocket);

        expect(
          prismaService.project.findFirst as jest.Mock,
        ).toHaveBeenCalledWith({
          where: {
            id: 'project-1',
            OR: [
              { owner_id: 'user-123' },
              {
                members: {
                  some: { user_id: 'user-123' },
                },
              },
            ],
          },
          select: { id: true },
        });

        expect(mockSocket.to as jest.Mock).toHaveBeenCalledWith(
          'project:project-1',
        );
        expect(
          mockSocket.to('project:project-1').emit as jest.Mock,
        ).toHaveBeenCalledWith('user.activity', {
          timestamp: expect.any(String) as string,
          userId: 'user-123',
          projectId: createUUID('project-1'),
          activityType: 'viewing_task',
          taskId: createUUID('task-456'),
          metadata: { section: 'details' },
        });
      });

      it('should deny activity broadcast for unauthorised project', async () => {
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockResolvedValue(null);

        await gateway.handleUserActivity(activityData, mockSocket);

        expect(mockSocket.to as jest.Mock).not.toHaveBeenCalled();
        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Access denied to project',
          code: 'PROJECT_ACCESS_DENIED',
          timestamp: expect.any(String) as string,
        });
      });

      it('should require authentication', async () => {
        mockSocket.user = undefined;

        await gateway.handleUserActivity(activityData, mockSocket);

        expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith('error', {
          message: 'Failed to process activity',
          code: 'ACTIVITY_ERROR',
          timestamp: expect.any(String) as string,
        });
      });

      it('should handle different activity types', async () => {
        const activityTypes = [
          'viewing_task',
          'editing_task',
          'typing',
          'idle',
        ] as const;
        (
          prismaService.project.findFirst as jest.MockedFunction<
            typeof prismaService.project.findFirst
          >
        ).mockResolvedValue({
          id: 'project-1',
          name: 'Test Project',
          description: null,
          color: null,
          start_date: null,
          end_date: null,
          priority: 'MEDIUM' as const,
          status: 'PLANNING' as const,
          is_archived: false,
          created_at: new Date(),
          updated_at: new Date(),
          owner_id: 'user-123',
        });

        for (const activityType of activityTypes) {
          jest.clearAllMocks();
          const data = { ...activityData, activityType };

          await gateway.handleUserActivity(data, mockSocket);

          expect(
            mockSocket.to('project:project-1').emit as jest.Mock,
          ).toHaveBeenCalledWith(
            'user.activity',
            expect.objectContaining({
              activityType,
            }),
          );
        }
      });
    });
  });

  describe('Authentication Methods', () => {
    describe('authenticateClient', () => {
      it('should authenticate client with valid token and active user', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
        (
          prismaService.user.findUnique as jest.MockedFunction<
            typeof prismaService.user.findUnique
          >
        ).mockResolvedValue(mockUser);

        const result = await gateway['authenticateClient'](mockSocket);

        expect(result).toBe(true);
        expect(mockSocket.user).toEqual({
          id: 'user-123',
          email: 'test@example.com',
          first_name: 'John',
          last_name: 'Doe',
        });
      });

      it('should fail authentication with no token', async () => {
        const result = await gateway['authenticateClient'](mockSocket);

        expect(result).toBe(false);
        expect(gateway['logger'].warn as jest.Mock).toHaveBeenCalledWith(
          'No token found in WebSocket handshake',
          {
            socketId: 'socket-123',
            remoteAddress: '127.0.0.1',
          },
        );
      });

      it('should fail authentication with invalid token', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer invalid-token';
        jwtService.verifyAsync.mockRejectedValue(new Error('Invalid token'));

        const result = await gateway['authenticateClient'](mockSocket);

        expect(result).toBe(false);
        expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
          'WebSocket authentication failed',
          expect.objectContaining({
            error: 'Invalid token',
            socketId: 'socket-123',
          }),
        );
      });

      it('should fail authentication when user not found', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
        (
          prismaService.user.findUnique as jest.MockedFunction<
            typeof prismaService.user.findUnique
          >
        ).mockResolvedValue(null);

        const result = await gateway['authenticateClient'](mockSocket);

        expect(result).toBe(false);
        expect(gateway['logger'].warn as jest.Mock).toHaveBeenCalledWith(
          'WebSocket authentication failed - user not found or inactive',
          {
            userId: 'user-123',
            socketId: 'socket-123',
          },
        );
      });

      it('should fail authentication when user is inactive', async () => {
        mockSocket.handshake.headers.authorization = 'Bearer valid-token';
        jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);
        (
          prismaService.user.findUnique as jest.MockedFunction<
            typeof prismaService.user.findUnique
          >
        ).mockResolvedValue({
          ...mockUser,
          is_active: false,
        });

        const result = await gateway['authenticateClient'](mockSocket);

        expect(result).toBe(false);
      });
    });

    describe('extractToken', () => {
      it('should extract token from Authorization header', () => {
        mockSocket.handshake.headers.authorization = 'Bearer test-token';

        const token = gateway['extractToken'](mockSocket);

        expect(token).toBe('test-token');
      });

      it('should extract token from query parameter', () => {
        mockSocket.handshake.query.token = 'query-token';

        const token = gateway['extractToken'](mockSocket);

        expect(token).toBe('query-token');
      });

      it('should extract token from auth object', () => {
        mockSocket.handshake.auth = { token: 'auth-token' };

        const token = gateway['extractToken'](mockSocket);

        expect(token).toBe('auth-token');
      });

      it('should return null when no token found', () => {
        const token = gateway['extractToken'](mockSocket);

        expect(token).toBe(null);
      });

      it('should prioritise Authorization header', () => {
        mockSocket.handshake.headers.authorization = 'Bearer header-token';
        mockSocket.handshake.query.token = 'query-token';
        mockSocket.handshake.auth = { token: 'auth-token' };

        const token = gateway['extractToken'](mockSocket);

        expect(token).toBe('header-token');
      });
    });

    describe('verifyToken', () => {
      it('should verify valid JWT token', async () => {
        jwtService.verifyAsync.mockResolvedValue(mockJwtPayload);

        const payload = await gateway['verifyToken']('valid-token');

        expect(jwtService.verifyAsync as jest.Mock).toHaveBeenCalledWith(
          'valid-token',
        );
        expect(payload).toEqual(mockJwtPayload);
      });

      it('should throw error for invalid token', async () => {
        jwtService.verifyAsync.mockRejectedValue(new Error('Invalid token'));

        await expect(gateway['verifyToken']('invalid-token')).rejects.toThrow(
          'Invalid token',
        );

        expect(gateway['logger'].warn as jest.Mock).toHaveBeenCalledWith(
          'Invalid JWT token in WebSocket connection',
          {
            error: 'Invalid token',
          },
        );
      });
    });
  });

  describe('Error Scenarios', () => {
    it('should handle UnauthorizedException in message handlers', async () => {
      mockSocket.user = undefined;
      const joinData: ClientEvents['join.project'] = {
        projectId: createUUID('project-1'),
      };

      await gateway.handleJoinProject(joinData, mockSocket);

      expect(mockSocket.emit as jest.Mock).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({
          code: 'JOIN_PROJECT_ERROR',
        }),
      );
    });

    it('should handle non-Error exceptions gracefully', async () => {
      mockSocket.handshake.headers.authorization = 'Bearer valid-token';
      jwtService.verifyAsync.mockRejectedValue('String error');

      const result = await gateway['authenticateClient'](mockSocket);

      expect(result).toBe(false);
      expect(gateway['logger'].error as jest.Mock).toHaveBeenCalledWith(
        'WebSocket authentication failed',
        expect.objectContaining({
          error: 'Invalid token',
          socketId: 'socket-123',
        }),
      );
    });
  });
});
