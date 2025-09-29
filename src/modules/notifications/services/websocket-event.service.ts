import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

import type {
  WebSocketEventType,
  WebSocketEventMap,
  UUID,
  RoomName,
} from '../interfaces';
import { createUUID, createRoomName, isWebSocketEvent } from '../interfaces';

/**
 * Enhanced WebSocket Event Service
 *
 * Centralized service for emitting WebSocket events to connected clients.
 * Provides comprehensive type-safe event emission with validation, room-based
 * broadcasting, and enhanced error handling using branded types.
 */
@Injectable()
export class WebSocketEventService {
  private readonly logger = new Logger(WebSocketEventService.name);
  private server: Server | null = null;

  // Event emission statistics for monitoring
  private readonly eventStats = new Map<WebSocketEventType, number>();
  private readonly validationErrors = new Map<WebSocketEventType, number>();

  /**
   * Sets the Socket.IO server instance
   * Called by the WebSocket gateway during initialization
   */
  setServer(server: Server): void {
    this.server = server;
    this.logger.log('WebSocket server instance configured');
  }

  /**
   * Enhanced event emission to a specific room with validation
   */
  emitToRoom<T extends WebSocketEventType>(
    roomName: string | RoomName,
    eventType: T,
    data: WebSocketEventMap[T],
  ): void {
    if (!this.server) {
      this.logger.warn('WebSocket server not initialised, event not emitted', {
        eventType,
        roomName,
      });
      return;
    }

    try {
      // Validate the event data structure
      this.validateEventData(eventType, data);

      // Emit the validated event
      this.server.to(roomName).emit(eventType, data);

      // Update statistics
      this.updateEventStats(eventType);

      this.logger.debug('Event emitted to room', {
        eventType,
        roomName,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.handleValidationError(eventType, error, { roomName });
    }
  }

  /**
   * Validate event data structure at runtime
   */
  private validateEventData<T extends WebSocketEventType>(
    eventType: T,
    data: WebSocketEventMap[T],
  ): void {
    if (!data || typeof data !== 'object') {
      throw new Error(`Invalid event data: must be an object`);
    }

    // Validate that the event has the correct type discriminator
    if (!isWebSocketEvent(eventType, data)) {
      throw new Error(
        `Event data does not match expected structure for ${eventType}`,
      );
    }

    // Additional validation for critical fields
    interface EventDataBase {
      __type?: unknown;
      timestamp?: unknown;
      userId?: unknown;
      projectId?: unknown;
    }

    const eventData = data as EventDataBase;

    if (!eventData.__type || eventData.__type !== eventType) {
      throw new Error(
        `Event type mismatch: expected ${eventType}, got ${String(eventData.__type)}`,
      );
    }

    if (!eventData.timestamp) {
      throw new Error(`Missing required timestamp field`);
    }

    if (!eventData.userId) {
      throw new Error(`Missing required userId field`);
    }

    if (!eventData.projectId) {
      throw new Error(`Missing required projectId field`);
    }
  }

  /**
   * Handle validation errors with logging and statistics
   */
  private handleValidationError<T extends WebSocketEventType>(
    eventType: T,
    error: unknown,
    context: Record<string, unknown>,
  ): void {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown validation error';

    // Update validation error statistics
    const currentErrors = this.validationErrors.get(eventType) || 0;
    this.validationErrors.set(eventType, currentErrors + 1);

    this.logger.error('WebSocket event validation failed', {
      eventType,
      error: errorMessage,
      context,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Update event emission statistics
   */
  private updateEventStats<T extends WebSocketEventType>(eventType: T): void {
    const currentCount = this.eventStats.get(eventType) || 0;
    this.eventStats.set(eventType, currentCount + 1);
  }

  /**
   * Enhanced event emission to a specific project room with validation
   */
  emitToProject<T extends WebSocketEventType>(
    projectId: string | UUID,
    eventType: T,
    data: WebSocketEventMap[T],
  ): void {
    const projectUUID =
      typeof projectId === 'string' ? createUUID(projectId) : projectId;
    const roomName = this.getProjectRoomName(projectUUID);
    this.emitToRoom(roomName, eventType, data);
  }

  /**
   * Enhanced event emission to a specific user with validation
   */
  emitToUser<T extends WebSocketEventType>(
    userId: string | UUID,
    eventType: T,
    data: WebSocketEventMap[T],
  ): void {
    const userUUID = typeof userId === 'string' ? createUUID(userId) : userId;
    const roomName = this.getUserRoomName(userUUID);
    this.emitToRoom(roomName, eventType, data);
  }

  /**
   * Enhanced global event emission with validation
   */
  emitToAll<T extends WebSocketEventType>(
    eventType: T,
    data: WebSocketEventMap[T],
  ): void {
    if (!this.server) {
      this.logger.warn(
        'WebSocket server not initialised, global event not emitted',
        {
          eventType,
        },
      );
      return;
    }

    try {
      // Validate the event data structure
      this.validateEventData(eventType, data);

      this.server.emit(eventType, data);

      // Update statistics
      this.updateEventStats(eventType);

      this.logger.debug('Event emitted globally', {
        eventType,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      this.handleValidationError(eventType, error, { broadcast: 'global' });
    }
  }

  /**
   * Gets the number of connected clients in a room
   */
  getRoomSize(roomName: string): number {
    if (!this.server) {
      return 0;
    }

    const room = this.server.sockets.adapter.rooms.get(roomName);
    return room ? room.size : 0;
  }

  /**
   * Gets all rooms a socket is currently in
   */
  getSocketRooms(socketId: string): string[] {
    if (!this.server) {
      return [];
    }

    const socket = this.server.sockets.sockets?.get(socketId);
    return socket && socket.rooms ? Array.from(socket.rooms) : [];
  }

  /**
   * Gets statistics about connected clients
   */
  getConnectionStats(): {
    totalConnections: number;
    roomCount: number;
  } {
    if (!this.server) {
      return { totalConnections: 0, roomCount: 0 };
    }

    // Handle different Socket.io versions and potential undefined properties
    const totalConnections =
      this.server.sockets.sockets?.size ||
      this.server.engine?.clientsCount ||
      0;
    const roomCount = this.server.sockets.adapter?.rooms?.size || 0;

    return {
      totalConnections,
      roomCount,
    };
  }

  /**
   * Generates project room name with branded types
   */
  getProjectRoomName(projectId: string | UUID): RoomName {
    const projectUUID =
      typeof projectId === 'string' ? createUUID(projectId) : projectId;
    return createRoomName('project', projectUUID);
  }

  /**
   * Generates user room name with branded types
   */
  getUserRoomName(userId: string | UUID): RoomName {
    const userUUID = typeof userId === 'string' ? createUUID(userId) : userId;
    return createRoomName('user', userUUID);
  }

  /**
   * Checks if WebSocket server is ready
   */
  isServerReady(): boolean {
    return this.server !== null;
  }

  /**
   * Get event emission statistics for monitoring
   */
  getEventStats(): Record<WebSocketEventType, number> {
    const stats: Record<string, number> = {};
    for (const [eventType, count] of this.eventStats.entries()) {
      stats[eventType] = count;
    }
    return stats as Record<WebSocketEventType, number>;
  }

  /**
   * Get validation error statistics for monitoring
   */
  getValidationErrorStats(): Record<WebSocketEventType, number> {
    const errors: Record<string, number> = {};
    for (const [eventType, count] of this.validationErrors.entries()) {
      errors[eventType] = count;
    }
    return errors as Record<WebSocketEventType, number>;
  }

  /**
   * Reset statistics (useful for testing or periodic resets)
   */
  resetStats(): void {
    this.eventStats.clear();
    this.validationErrors.clear();
    this.logger.log('WebSocket event statistics reset');
  }

  /**
   * Get comprehensive monitoring data
   */
  getMonitoringData(): {
    connectionStats: {
      totalConnections: number;
      roomCount: number;
    };
    eventStats: Record<WebSocketEventType, number>;
    validationErrors: Record<WebSocketEventType, number>;
    serverReady: boolean;
    totalEventsEmitted: number;
    totalValidationErrors: number;
  } {
    const eventStats = this.getEventStats();
    const validationErrors = this.getValidationErrorStats();

    const totalEventsEmitted = Object.values(eventStats).reduce(
      (sum, count) => sum + count,
      0,
    );
    const totalValidationErrors = Object.values(validationErrors).reduce(
      (sum, count) => sum + count,
      0,
    );

    return {
      connectionStats: this.getConnectionStats(),
      eventStats,
      validationErrors,
      serverReady: this.isServerReady(),
      totalEventsEmitted,
      totalValidationErrors,
    };
  }

  // ========================================
  // Presence-specific Event Broadcasting
  // ========================================

  /**
   * Broadcast presence status change to project members
   */
  broadcastPresenceStatusChange(
    projectId: string,
    excludeUserId: string,
    data: {
      userId: string;
      status: 'online' | 'offline' | 'away';
      timestamp: string;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    },
  ): void {
    if (!this.server) {
      this.logger.warn('WebSocket server not ready for presence broadcast');
      return;
    }

    try {
      const projectRoom = this.getProjectRoomName(projectId);
      const excludeSocketRoom = this.getUserRoomName(excludeUserId);

      // Use Socket.IO's built-in room broadcasting with exclusion
      // This is more reliable than manually iterating through room members
      this.server
        .to(projectRoom)
        .except(excludeSocketRoom)
        .emit('presence.status.changed', {
          ...data,
          projectId,
        });

      this.logger.debug('Presence status change broadcasted', {
        projectId,
        userId: data.userId,
        status: data.status,
        excludeUserId,
      });
    } catch (error) {
      this.logger.error('Error broadcasting presence status change', {
        projectId,
        excludeUserId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Broadcast typing indicator start to project members
   */
  broadcastTypingStart(
    projectId: string,
    excludeUserId: string,
    data: {
      userId: string;
      taskId?: string;
      location: 'task_description' | 'task_comment' | 'project_description';
      timestamp: string;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    },
  ): void {
    if (!this.server) {
      this.logger.warn('WebSocket server not ready for typing start broadcast');
      return;
    }

    try {
      const projectRoom = this.getProjectRoomName(projectId);
      const excludeSocketRoom = this.getUserRoomName(excludeUserId);

      // Use Socket.IO's built-in room broadcasting with exclusion
      this.server
        .to(projectRoom)
        .except(excludeSocketRoom)
        .emit('presence.typing.start', {
          ...data,
          projectId,
        });

      this.logger.debug('Typing start broadcasted', {
        projectId,
        userId: data.userId,
        location: data.location,
        taskId: data.taskId,
      });
    } catch (error) {
      this.logger.error('Error broadcasting typing start', {
        projectId,
        excludeUserId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Broadcast typing indicator stop to project members
   */
  broadcastTypingStop(
    projectId: string,
    excludeUserId: string,
    data: {
      userId: string;
      taskId?: string;
      location: 'task_description' | 'task_comment' | 'project_description';
      timestamp: string;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    },
  ): void {
    if (!this.server) {
      this.logger.warn('WebSocket server not ready for typing stop broadcast');
      return;
    }

    try {
      const projectRoom = this.getProjectRoomName(projectId);
      const excludeSocketRoom = this.getUserRoomName(excludeUserId);

      // Use Socket.IO's built-in room broadcasting with exclusion
      this.server
        .to(projectRoom)
        .except(excludeSocketRoom)
        .emit('presence.typing.stop', {
          ...data,
          projectId,
        });

      this.logger.debug('Typing stop broadcasted', {
        projectId,
        userId: data.userId,
        location: data.location,
        taskId: data.taskId,
      });
    } catch (error) {
      this.logger.error('Error broadcasting typing stop', {
        projectId,
        excludeUserId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Broadcast task viewing start to project members
   */
  broadcastTaskViewingStart(
    taskId: string,
    projectId: string,
    excludeUserId: string,
    data: {
      userId: string;
      timestamp: string;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    },
  ): void {
    if (!this.server) {
      this.logger.warn(
        'WebSocket server not ready for task viewing start broadcast',
      );
      return;
    }

    try {
      const projectRoom = this.getProjectRoomName(projectId);
      const excludeSocketRoom = this.getUserRoomName(excludeUserId);

      // Use Socket.IO's built-in room broadcasting with exclusion
      this.server
        .to(projectRoom)
        .except(excludeSocketRoom)
        .emit('presence.viewing.task.start', {
          ...data,
          taskId,
          projectId,
        });

      this.logger.debug('Task viewing start broadcasted', {
        taskId,
        projectId,
        userId: data.userId,
      });
    } catch (error) {
      this.logger.error('Error broadcasting task viewing start', {
        taskId,
        projectId,
        excludeUserId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Broadcast task viewing stop to project members
   */
  broadcastTaskViewingStop(
    taskId: string,
    projectId: string,
    excludeUserId: string,
    data: {
      userId: string;
      timestamp: string;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    },
  ): void {
    if (!this.server) {
      this.logger.warn(
        'WebSocket server not ready for task viewing stop broadcast',
      );
      return;
    }

    try {
      const projectRoom = this.getProjectRoomName(projectId);
      const excludeSocketRoom = this.getUserRoomName(excludeUserId);

      // Use Socket.IO's built-in room broadcasting with exclusion
      this.server
        .to(projectRoom)
        .except(excludeSocketRoom)
        .emit('presence.viewing.task.stop', {
          ...data,
          taskId,
          projectId,
        });

      this.logger.debug('Task viewing stop broadcasted', {
        taskId,
        projectId,
        userId: data.userId,
      });
    } catch (error) {
      this.logger.error('Error broadcasting task viewing stop', {
        taskId,
        projectId,
        excludeUserId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
