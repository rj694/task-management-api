import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server } from 'socket.io';

import { PrismaService } from '@database/prisma.service';
import { type AuthenticatedSocket, WebSocketJwtGuard } from '../guards';
import { WebSocketEventService } from '../services';
import { PresenceService } from '../services/presence.service';
import type { ClientEvents } from '../interfaces';
import {
  PresenceStatus,
  type TypingLocation,
} from '../interfaces/presence.interface';
import { createUUID, createTimestamp } from '../interfaces/events.interface';

/**
 * WebSocket Gateway for Real-time Notifications
 *
 * Handles WebSocket connections, authentication, and room management.
 * Provides real-time communication for task management collaboration.
 */
@WebSocketGateway({
  namespace: '/',
  cors: {
    origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class NotificationsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webSocketEventService: WebSocketEventService,
    private readonly presenceService: PresenceService,
    private readonly jwtService: JwtService,
  ) {}

  // ========================================
  // Gateway Lifecycle
  // ========================================

  /**
   * Called when the gateway is initialised
   */
  afterInit(server: Server): void {
    this.webSocketEventService.setServer(server);
    this.logger.log('WebSocket gateway initialised successfully');
    this.logger.log(`WebSocket server listening on namespace: /`);
  }

  /**
   * Handles new client connections
   */
  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      this.logger.log('Client connection attempt', {
        socketId: client.id,
        remoteAddress: client.handshake.address,
        headers: client.handshake.headers,
        auth: client.handshake.auth,
      });

      // Manually authenticate the client
      const authenticated = await this.authenticateClient(client);
      if (!authenticated) {
        this.logger.warn('Client authentication failed, disconnecting', {
          socketId: client.id,
          remoteAddress: client.handshake.address,
        });
        client.disconnect(true);
        return;
      }

      if (!client.user) {
        this.logger.error('Authentication succeeded but no user attached', {
          socketId: client.id,
        });
        client.disconnect(true);
        return;
      }

      // Join user's personal room for direct messages
      const userRoom = this.webSocketEventService.getUserRoomName(
        client.user.id,
      );
      await client.join(userRoom);

      // Fetch user's projects and join their rooms
      const userProjects = await this.prisma.project.findMany({
        where: {
          OR: [
            { owner_id: client.user.id },
            {
              members: {
                some: { user_id: client.user.id },
              },
            },
          ],
        },
        select: { id: true, name: true },
      });

      // Join all project rooms and update presence
      for (const project of userProjects) {
        const projectRoom = this.webSocketEventService.getProjectRoomName(
          project.id,
        );
        await client.join(projectRoom);

        // Update user presence to online for this project
        await this.presenceService.updateUserPresence(
          client.user.id,
          project.id,
          PresenceStatus.ONLINE,
          client.id,
        );

        // Broadcast presence status change to other project members
        this.webSocketEventService.broadcastPresenceStatusChange(
          project.id,
          client.user.id,
          {
            userId: client.user.id,
            status: 'online',
            timestamp: new Date().toISOString(),
            user: {
              id: createUUID(client.user.id),
              email: client.user.email,
              firstName: client.user.firstName,
              lastName: client.user.lastName,
            },
          },
        );
      }

      this.logger.log('Client connected successfully', {
        userId: client.user.id,
        userEmail: client.user.email,
        socketId: client.id,
        projectCount: userProjects.length,
        rooms: Array.from(client.rooms),
      });

      // Send connection confirmation
      client.emit('connection.established', {
        userId: createUUID(client.user.id),
        timestamp: createTimestamp(),
      });

      // Log connection statistics
      const stats = this.webSocketEventService.getConnectionStats();
      this.logger.debug('Connection statistics', stats);
    } catch (error) {
      this.logger.error('Error handling client connection', {
        error: error instanceof Error ? error.message : 'Unknown error',
        socketId: client.id,
        stack: error instanceof Error ? error.stack : undefined,
      });

      this.emitError(client, 'Connection error occurred', 'CONNECTION_ERROR');

      client.disconnect(true);
    }
  }

  /**
   * Handles client disconnections
   */
  async handleDisconnect(client: AuthenticatedSocket): Promise<void> {
    if (client.user) {
      try {
        // Handle presence cleanup
        await this.presenceService.handleUserDisconnection(
          client.user.id,
          client.id,
        );

        this.logger.log('Client disconnected', {
          userId: client.user.id,
          userEmail: client.user.email,
          socketId: client.id,
        });
      } catch (error) {
        this.logger.error('Error handling user disconnection', {
          error: error instanceof Error ? error.message : 'Unknown error',
          userId: client.user.id,
          socketId: client.id,
        });
      }
    } else {
      this.logger.debug('Anonymous client disconnected', {
        socketId: client.id,
      });
    }

    // Log updated connection statistics
    const stats = this.webSocketEventService.getConnectionStats();
    this.logger.debug('Updated connection statistics after disconnect', stats);
  }

  // ========================================
  // Message Handlers
  // ========================================

  /**
   * Handles client requests to join a project room
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('join.project')
  async handleJoinProject(
    @MessageBody() data: ClientEvents['join.project'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId } = data;

      // Verify user has access to this project
      const projectMembership = await this.prisma.project.findFirst({
        where: {
          id: projectId,
          OR: [
            { owner_id: client.user.id },
            {
              members: {
                some: { user_id: client.user.id },
              },
            },
          ],
        },
        select: { id: true, name: true },
      });

      if (!projectMembership) {
        this.logger.warn('User attempted to join unauthorised project', {
          userId: client.user.id,
          projectId,
          socketId: client.id,
        });

        this.emitError(
          client,
          'Access denied to project',
          'PROJECT_ACCESS_DENIED',
        );
        return;
      }

      const projectRoom =
        this.webSocketEventService.getProjectRoomName(projectId);
      await client.join(projectRoom);

      this.logger.debug('User joined project room', {
        userId: client.user.id,
        projectId,
        projectName: projectMembership.name,
        roomName: projectRoom,
        socketId: client.id,
      });

      // Confirm successful join
      client.emit('project.joined', {
        projectId,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error('Error joining project room', {
        error: error instanceof Error ? error.message : 'Unknown error',
        projectId: data.projectId,
        userId: client.user?.id,
        socketId: client.id,
      });

      this.emitError(client, 'Failed to join project', 'JOIN_PROJECT_ERROR');
    }
  }

  /**
   * Handles client requests to leave a project room
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('leave.project')
  async handleLeaveProject(
    @MessageBody() data: ClientEvents['leave.project'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId } = data;
      const projectRoom =
        this.webSocketEventService.getProjectRoomName(projectId);

      await client.leave(projectRoom);

      this.logger.debug('User left project room', {
        userId: client.user.id,
        projectId,
        roomName: projectRoom,
        socketId: client.id,
      });

      // Confirm successful leave
      client.emit('project.left', {
        projectId,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error('Error leaving project room', {
        error: error instanceof Error ? error.message : 'Unknown error',
        projectId: data.projectId,
        userId: client.user?.id,
        socketId: client.id,
      });

      this.emitError(client, 'Failed to leave project', 'LEAVE_PROJECT_ERROR');
    }
  }

  /**
   * Handles user activity updates (typing, viewing tasks, etc.)
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('user.activity')
  async handleUserActivity(
    @MessageBody() data: ClientEvents['user.activity'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId, activityType, taskId, metadata } = data;

      // Verify user has access to the project
      const hasAccess = await this.prisma.project.findFirst({
        where: {
          id: projectId,
          OR: [
            { owner_id: client.user.id },
            {
              members: {
                some: { user_id: client.user.id },
              },
            },
          ],
        },
        select: { id: true },
      });

      if (!hasAccess) {
        this.emitError(
          client,
          'Access denied to project',
          'PROJECT_ACCESS_DENIED',
        );
        return;
      }

      // Broadcast activity to other project members (exclude sender)
      const projectRoom =
        this.webSocketEventService.getProjectRoomName(projectId);
      client.to(projectRoom).emit('user.activity', {
        timestamp: new Date().toISOString(),
        userId: client.user.id,
        projectId,
        activityType,
        taskId,
        metadata,
      });

      this.logger.debug('User activity broadcasted', {
        userId: client.user.id,
        projectId,
        activityType,
        taskId,
        socketId: client.id,
      });
    } catch (error) {
      this.logger.error('Error handling user activity', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(client, 'Failed to process activity', 'ACTIVITY_ERROR');
    }
  }

  // ========================================
  // Presence Message Handlers
  // ========================================

  /**
   * Handle heartbeat to keep user presence alive
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.heartbeat')
  async handleHeartbeat(
    @MessageBody() data: ClientEvents['presence.heartbeat'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectIds } = data;

      // Update heartbeat for all projects
      await this.presenceService.updateHeartbeat(client.user.id, [
        ...projectIds,
      ]);

      this.logger.debug('Heartbeat processed', {
        userId: client.user.id,
        projectIds,
        socketId: client.id,
      });
    } catch (error) {
      this.logger.error('Error processing heartbeat', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(client, 'Failed to process heartbeat', 'HEARTBEAT_ERROR');
    }
  }

  /**
   * Handle typing start indicator
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.typing.start')
  async handleTypingStart(
    @MessageBody() data: ClientEvents['presence.typing.start'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId, taskId, location } = data;

      // Verify user has access to this project
      const hasAccess = await this.verifyProjectAccess(
        client.user.id,
        projectId,
      );

      if (!hasAccess) {
        this.emitError(
          client,
          'Access denied to project',
          'PROJECT_ACCESS_DENIED',
        );
        return;
      }

      // Start typing indicator
      await this.presenceService.startTyping(
        client.user.id,
        projectId,
        location as TypingLocation,
        taskId,
      );

      // Broadcast to other project members
      this.webSocketEventService.broadcastTypingStart(
        projectId,
        client.user.id,
        {
          userId: client.user.id,
          taskId,
          location,
          timestamp: new Date().toISOString(),
          user: {
            id: createUUID(client.user.id),
            email: client.user.email,
            firstName: client.user.firstName,
            lastName: client.user.lastName,
          },
        },
      );

      this.logger.debug('Typing start processed', {
        userId: client.user.id,
        projectId,
        taskId,
        location,
      });
    } catch (error) {
      this.logger.error('Error processing typing start', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(
        client,
        'Failed to start typing indicator',
        'TYPING_START_ERROR',
      );
    }
  }

  /**
   * Handle typing stop indicator
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.typing.stop')
  async handleTypingStop(
    @MessageBody() data: ClientEvents['presence.typing.stop'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId, taskId, location } = data;

      // Stop typing indicator
      await this.presenceService.stopTyping(
        client.user.id,
        projectId,
        location as TypingLocation,
        taskId,
      );

      // Broadcast to other project members
      this.webSocketEventService.broadcastTypingStop(
        projectId,
        client.user.id,
        {
          userId: client.user.id,
          taskId,
          location,
          timestamp: new Date().toISOString(),
          user: {
            id: createUUID(client.user.id),
            email: client.user.email,
            firstName: client.user.firstName,
            lastName: client.user.lastName,
          },
        },
      );

      this.logger.debug('Typing stop processed', {
        userId: client.user.id,
        projectId,
        taskId,
        location,
      });
    } catch (error) {
      this.logger.error('Error processing typing stop', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(
        client,
        'Failed to stop typing indicator',
        'TYPING_STOP_ERROR',
      );
    }
  }

  /**
   * Handle task viewing start
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.viewing.task.start')
  async handleTaskViewingStart(
    @MessageBody() data: ClientEvents['presence.viewing.task.start'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { taskId, projectId } = data;

      // Verify user has access to this task/project
      const hasAccess = await this.verifyTaskAccess(
        client.user.id,
        taskId,
        projectId,
      );

      if (!hasAccess) {
        this.emitError(client, 'Access denied to task', 'TASK_ACCESS_DENIED');
        return;
      }

      // Start task viewing
      await this.presenceService.startViewingTask(
        client.user.id,
        taskId,
        projectId,
      );

      // Broadcast to other project members
      this.webSocketEventService.broadcastTaskViewingStart(
        taskId,
        projectId,
        client.user.id,
        {
          userId: client.user.id,
          timestamp: new Date().toISOString(),
          user: {
            id: createUUID(client.user.id),
            email: client.user.email,
            firstName: client.user.firstName,
            lastName: client.user.lastName,
          },
        },
      );

      this.logger.debug('Task viewing start processed', {
        userId: client.user.id,
        taskId,
        projectId,
      });
    } catch (error) {
      this.logger.error('Error processing task viewing start', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(
        client,
        'Failed to start task viewing',
        'TASK_VIEWING_START_ERROR',
      );
    }
  }

  /**
   * Handle task viewing stop
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.viewing.task.stop')
  async handleTaskViewingStop(
    @MessageBody() data: ClientEvents['presence.viewing.task.stop'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { taskId, projectId } = data;

      // Stop task viewing
      await this.presenceService.stopViewingTask(
        client.user.id,
        taskId,
        projectId,
      );

      // Broadcast to other project members
      this.webSocketEventService.broadcastTaskViewingStop(
        taskId,
        projectId,
        client.user.id,
        {
          userId: client.user.id,
          timestamp: new Date().toISOString(),
          user: {
            id: createUUID(client.user.id),
            email: client.user.email,
            firstName: client.user.firstName,
            lastName: client.user.lastName,
          },
        },
      );

      this.logger.debug('Task viewing stop processed', {
        userId: client.user.id,
        taskId,
        projectId,
      });
    } catch (error) {
      this.logger.error('Error processing task viewing stop', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(
        client,
        'Failed to stop task viewing',
        'TASK_VIEWING_STOP_ERROR',
      );
    }
  }

  /**
   * Handle presence status update
   */
  @UseGuards(WebSocketJwtGuard)
  @SubscribeMessage('presence.status.update')
  async handlePresenceStatusUpdate(
    @MessageBody() data: ClientEvents['presence.status.update'],
    @ConnectedSocket() client: AuthenticatedSocket,
  ): Promise<void> {
    try {
      if (!client.user) {
        throw new UnauthorizedException('User not authenticated');
      }

      const { projectId, status } = data;

      // Verify user has access to this project
      const hasAccess = await this.verifyProjectAccess(
        client.user.id,
        projectId,
      );

      if (!hasAccess) {
        this.emitError(
          client,
          'Access denied to project',
          'PROJECT_ACCESS_DENIED',
        );
        return;
      }

      // Update presence status
      await this.presenceService.updateUserPresence(
        client.user.id,
        projectId,
        status as any, // Type cast to handle interface mismatch
        client.id,
      );

      // Broadcast to other project members
      this.webSocketEventService.broadcastPresenceStatusChange(
        projectId,
        client.user.id,
        {
          userId: client.user.id,
          status,
          timestamp: new Date().toISOString(),
          user: {
            id: createUUID(client.user.id),
            email: client.user.email,
            firstName: client.user.firstName,
            lastName: client.user.lastName,
          },
        },
      );

      this.logger.debug('Presence status update processed', {
        userId: client.user.id,
        projectId,
        status,
      });
    } catch (error) {
      this.logger.error('Error processing presence status update', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: client.user?.id,
        socketId: client.id,
        data,
      });

      this.emitError(
        client,
        'Failed to update presence status',
        'PRESENCE_STATUS_UPDATE_ERROR',
      );
    }
  }

  // ========================================
  // Private Helper Methods
  // ========================================

  /**
   * Emit a standardised error event to the client
   */
  private emitError(
    client: AuthenticatedSocket,
    message: string,
    code: string,
  ): void {
    client.emit('error', {
      message,
      code,
      timestamp: createTimestamp(),
    });
  }

  /**
   * Manually authenticate a WebSocket client
   */
  private async authenticateClient(
    client: AuthenticatedSocket,
  ): Promise<boolean> {
    try {
      this.logger.log('Starting client authentication', {
        socketId: client.id,
      });

      // Extract token from various sources
      const token = this.extractToken(client);

      if (!token) {
        this.logger.warn('No token found in WebSocket handshake', {
          socketId: client.id,
          remoteAddress: client.handshake.address,
        });
        return false;
      }

      this.logger.log('Token extracted successfully', {
        tokenLength: token.length,
        socketId: client.id,
      });

      // Verify JWT token
      const payload = await this.verifyToken(token);
      this.logger.log('Token verified successfully', {
        userId: payload.sub,
        email: payload.email,
        socketId: client.id,
      });

      // Fetch user from database to ensure they still exist and are active
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          is_active: true,
        },
      });

      if (!user || !user.is_active) {
        this.logger.warn(
          'WebSocket authentication failed - user not found or inactive',
          {
            userId: payload.sub,
            socketId: client.id,
          },
        );
        return false;
      }

      // Attach user information to socket for use in handlers
      client.user = {
        id: user.id,
        email: user.email,
        firstName: user.first_name || undefined,
        lastName: user.last_name || undefined,
      };

      this.logger.log('WebSocket client authenticated successfully', {
        userId: user.id,
        userEmail: user.email,
        socketId: client.id,
      });

      return true;
    } catch (error) {
      this.logger.error('WebSocket authentication failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        socketId: client.id,
        stack: error instanceof Error ? error.stack : undefined,
      });

      return false;
    }
  }

  /**
   * Extracts JWT token from various sources in the WebSocket handshake
   */
  private extractToken(client: AuthenticatedSocket): string | null {
    // 1. Try Authorisation header
    const authHeader = client.handshake.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // 2. Try query parameter
    const tokenFromQuery = client.handshake.query.token;
    if (typeof tokenFromQuery === 'string') {
      return tokenFromQuery;
    }

    // 3. Try auth object in handshake
    const tokenFromAuth = (client.handshake.auth as { token?: string })?.token;
    if (typeof tokenFromAuth === 'string') {
      return tokenFromAuth;
    }

    return null;
  }

  /**
   * Verify user has access to a project
   */
  private async verifyProjectAccess(
    userId: string,
    projectId: string,
  ): Promise<boolean> {
    try {
      const project = await this.prisma.project.findFirst({
        where: {
          id: projectId,
          OR: [
            { owner_id: userId },
            {
              members: {
                some: { user_id: userId },
              },
            },
          ],
        },
        select: { id: true },
      });

      return project !== null;
    } catch (error) {
      this.logger.error('Error verifying project access', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        projectId,
      });
      return false;
    }
  }

  /**
   * Verify user has access to a task
   */
  private async verifyTaskAccess(
    userId: string,
    taskId: string,
    projectId: string,
  ): Promise<boolean> {
    try {
      // First verify project access
      const hasProjectAccess = await this.verifyProjectAccess(
        userId,
        projectId,
      );
      if (!hasProjectAccess) {
        return false;
      }

      // Then verify task exists in the project
      const task = await this.prisma.task.findFirst({
        where: {
          id: taskId,
          project_id: projectId,
        },
        select: { id: true },
      });

      return task !== null;
    } catch (error) {
      this.logger.error('Error verifying task access', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        taskId,
        projectId,
      });
      return false;
    }
  }

  /**
   * Verifies JWT token and returns payload
   */
  private async verifyToken(
    token: string,
  ): Promise<{ sub: string; email: string }> {
    try {
      return await this.jwtService.verifyAsync(token);
    } catch (error) {
      this.logger.warn('Invalid JWT token in WebSocket connection', {
        error: error instanceof Error ? error.message : 'Unknown JWT error',
      });
      throw new Error('Invalid token');
    }
  }
}
