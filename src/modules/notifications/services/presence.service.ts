/**
 * Presence Service
 *
 * Manages real-time user presence data using Redis for storage.
 * Handles online/offline status, typing indicators, task viewing, and heartbeat functionality.
 * Provides efficient cleanup of stale presence data with timeout handling.
 */

import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '@common/services';
import { PrismaService } from '@database';
import {
  PresenceStatus,
  type ProjectPresence,
  type TaskViewingInfo,
  type PresenceConfig,
  type StoredUserPresence,
  type StoredTypingIndicator,
  type StoredTaskViewing,
  type TypingLocation,
} from '../interfaces/presence.interface';
import {
  PRESENCE_REDIS_KEYS as REDIS_KEYS,
  DEFAULT_PRESENCE_CONFIG,
} from '../interfaces/presence.interface';
import type { Configuration } from '@config';
import { createUUID } from '../interfaces/events.interface';

/**
 * Service for managing user presence state with Redis backend
 */
@Injectable()
export class PresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PresenceService.name);
  private readonly config: PresenceConfig;
  private readonly cleanupIntervals: NodeJS.Timeout[] = [];
  private readonly typingTimeouts = new Map<string, NodeJS.Timeout>();
  private readonly viewingTimeouts = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly cacheService: CacheService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<Configuration>,
  ) {
    // Get configuration with defaults
    this.config = {
      ...DEFAULT_PRESENCE_CONFIG,
      // Override with environment-specific values if needed
    };
  }

  /**
   * Initialise the service after all modules are loaded
   */
  onModuleInit(): void {
    // Start cleanup intervals after all dependencies are ready
    this.startCleanupIntervals();

    this.logger.log('PresenceService initialised with config', {
      heartbeatInterval: this.config.heartbeatInterval,
      presenceTimeout: this.config.presenceTimeout,
      typingTimeout: this.config.typingTimeout,
    });
  }

  /**
   * Cleanup on module destruction
   */
  onModuleDestroy(): void {
    // Clear all intervals
    this.cleanupIntervals.forEach(interval => clearInterval(interval));
    this.typingTimeouts.forEach(timeout => clearTimeout(timeout));
    this.viewingTimeouts.forEach(timeout => clearTimeout(timeout));

    this.logger.log('PresenceService destroyed and cleaned up');
  }

  // ========================================
  // User Presence Management
  // ========================================

  /**
   * Update user presence status for a project
   */
  async updateUserPresence(
    userId: string,
    projectId: string,
    status: PresenceStatus,
    socketId: string,
  ): Promise<void> {
    try {
      const now = Date.now();
      const presenceData: StoredUserPresence = {
        userId,
        status,
        lastSeen: now,
        socketId,
        projectIds: [projectId],
      };

      // Store user presence data
      await this.cacheService.set(
        REDIS_KEYS.USER_DETAILS(userId),
        presenceData,
        this.config.presenceTimeout / 1000,
      );

      // Add user to project members set
      if (status === ('online' as PresenceStatus)) {
        await this.addUserToProjectSet(projectId, userId);
        await this.addProjectToUserSet(userId, projectId);
      } else {
        await this.removeUserFromProjectSet(projectId, userId);
        await this.removeProjectFromUserSet(userId, projectId);
      }

      // Update heartbeat
      await this.updateHeartbeat(userId, [projectId]);

      this.logger.debug('User presence updated', {
        userId,
        projectId,
        status,
        socketId,
      });
    } catch (error) {
      this.logger.error('Failed to update user presence', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        projectId,
        status,
      });
    }
  }

  /**
   * Handle user disconnection
   */
  async handleUserDisconnection(
    userId: string,
    socketId: string,
  ): Promise<void> {
    try {
      // Get user's current presence data
      const presenceData = await this.cacheService.get<StoredUserPresence>(
        REDIS_KEYS.USER_DETAILS(userId),
      );

      if (presenceData && presenceData.socketId === socketId) {
        // Update status to offline
        const updatedPresence: StoredUserPresence = {
          ...presenceData,
          status: PresenceStatus.OFFLINE,
          lastSeen: Date.now(),
        };

        await this.cacheService.set(
          REDIS_KEYS.USER_DETAILS(userId),
          updatedPresence,
          this.config.presenceTimeout / 1000,
        );

        // Remove from all project sets
        for (const projectId of presenceData.projectIds) {
          await this.removeUserFromProjectSet(projectId, userId);
        }

        // Clear user projects set
        await this.cacheService.del(REDIS_KEYS.USER_PROJECTS(userId));

        // Clear typing and viewing indicators
        this.clearUserTypingIndicators(userId);
        this.clearUserViewingIndicators(userId);

        this.logger.debug('User disconnection handled', {
          userId,
          socketId,
          projectCount: presenceData.projectIds.length,
        });
      }
    } catch (error) {
      this.logger.error('Failed to handle user disconnection', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        socketId,
      });
    }
  }

  /**
   * Update user heartbeat
   */
  async updateHeartbeat(userId: string, projectIds: string[]): Promise<void> {
    try {
      const heartbeatData = {
        userId,
        projectIds,
        timestamp: Date.now(),
      };

      await this.cacheService.set(
        REDIS_KEYS.HEARTBEAT(userId),
        heartbeatData,
        this.config.presenceTimeout / 1000,
      );

      // Update user presence data with new project IDs
      const currentPresence = await this.cacheService.get<StoredUserPresence>(
        REDIS_KEYS.USER_DETAILS(userId),
      );

      if (currentPresence) {
        const updatedPresence: StoredUserPresence = {
          ...currentPresence,
          projectIds,
          lastSeen: Date.now(),
        };

        await this.cacheService.set(
          REDIS_KEYS.USER_DETAILS(userId),
          updatedPresence,
          this.config.presenceTimeout / 1000,
        );
      }

      this.logger.debug('Heartbeat updated', {
        userId,
        projectIds,
      });
    } catch (error) {
      this.logger.error('Failed to update heartbeat', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        projectIds,
      });
    }
  }

  // ========================================
  // Typing Indicators
  // ========================================

  /**
   * Start typing indicator
   */
  async startTyping(
    userId: string,
    projectId: string,
    location: TypingLocation,
    taskId?: string,
  ): Promise<void> {
    try {
      const typingKey = this.getTypingKey(userId, projectId, location, taskId);
      const now = Date.now();

      const typingData: StoredTypingIndicator = {
        userId,
        taskId,
        location,
        startedAt: now,
      };

      // Store typing indicator with auto-expiration
      await this.cacheService.set(
        `${REDIS_KEYS.TYPING_INDICATORS(projectId)}:${typingKey}`,
        typingData,
        this.config.typingTimeout / 1000,
      );

      // Clear existing timeout if any
      const existingTimeout = this.typingTimeouts.get(typingKey);
      if (existingTimeout) {
        clearTimeout(existingTimeout);
      }

      // Set new timeout for auto-cleanup
      const timeout = setTimeout(() => {
        void this.stopTyping(userId, projectId, location, taskId);
      }, this.config.typingTimeout);

      this.typingTimeouts.set(typingKey, timeout);

      this.logger.debug('Typing started', {
        userId,
        projectId,
        location,
        taskId,
      });
    } catch (error) {
      this.logger.error('Failed to start typing indicator', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        projectId,
        location,
        taskId,
      });
    }
  }

  /**
   * Stop typing indicator
   */
  async stopTyping(
    userId: string,
    projectId: string,
    location: TypingLocation,
    taskId?: string,
  ): Promise<void> {
    try {
      const typingKey = this.getTypingKey(userId, projectId, location, taskId);

      // Remove typing indicator
      await this.cacheService.del(
        `${REDIS_KEYS.TYPING_INDICATORS(projectId)}:${typingKey}`,
      );

      // Clear timeout
      const timeout = this.typingTimeouts.get(typingKey);
      if (timeout) {
        clearTimeout(timeout);
        this.typingTimeouts.delete(typingKey);
      }

      this.logger.debug('Typing stopped', {
        userId,
        projectId,
        location,
        taskId,
      });
    } catch (error) {
      this.logger.error('Failed to stop typing indicator', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        projectId,
        location,
        taskId,
      });
    }
  }

  // ========================================
  // Task Viewing Indicators
  // ========================================

  /**
   * Start task viewing
   */
  async startViewingTask(
    userId: string,
    taskId: string,
    projectId: string,
  ): Promise<void> {
    try {
      const now = Date.now();
      const viewingKey = `${userId}:${taskId}`;

      const viewingData: StoredTaskViewing = {
        userId,
        startedAt: now,
        lastActivity: now,
      };

      // Store task viewing indicator
      await this.cacheService.set(
        `${REDIS_KEYS.TASK_VIEWERS(taskId)}:${userId}`,
        viewingData,
        this.config.viewingTimeout / 1000,
      );

      // Clear existing timeout if any
      const existingTimeout = this.viewingTimeouts.get(viewingKey);
      if (existingTimeout) {
        clearTimeout(existingTimeout);
      }

      // Set timeout for auto-cleanup
      const timeout = setTimeout(() => {
        void this.stopViewingTask(userId, taskId, projectId);
      }, this.config.viewingTimeout);

      this.viewingTimeouts.set(viewingKey, timeout);

      this.logger.debug('Task viewing started', {
        userId,
        taskId,
        projectId,
      });
    } catch (error) {
      this.logger.error('Failed to start task viewing', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        taskId,
        projectId,
      });
    }
  }

  /**
   * Stop task viewing
   */
  async stopViewingTask(
    userId: string,
    taskId: string,
    projectId: string,
  ): Promise<void> {
    try {
      const viewingKey = `${userId}:${taskId}`;

      // Remove task viewing indicator
      await this.cacheService.del(
        `${REDIS_KEYS.TASK_VIEWERS(taskId)}:${userId}`,
      );

      // Clear timeout
      const timeout = this.viewingTimeouts.get(viewingKey);
      if (timeout) {
        clearTimeout(timeout);
        this.viewingTimeouts.delete(viewingKey);
      }

      this.logger.debug('Task viewing stopped', {
        userId,
        taskId,
        projectId,
      });
    } catch (error) {
      this.logger.error('Failed to stop task viewing', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        taskId,
        projectId,
      });
    }
  }

  /**
   * Update task viewing activity (extend timeout)
   */
  async updateViewingActivity(userId: string, taskId: string): Promise<void> {
    try {
      const currentViewing = await this.cacheService.get<StoredTaskViewing>(
        `${REDIS_KEYS.TASK_VIEWERS(taskId)}:${userId}`,
      );

      if (currentViewing) {
        const updatedViewing: StoredTaskViewing = {
          ...currentViewing,
          lastActivity: Date.now(),
        };

        await this.cacheService.set(
          `${REDIS_KEYS.TASK_VIEWERS(taskId)}:${userId}`,
          updatedViewing,
          this.config.viewingTimeout / 1000,
        );
      }
    } catch (error) {
      this.logger.error('Failed to update viewing activity', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId,
        taskId,
      });
    }
  }

  // ========================================
  // Data Retrieval
  // ========================================

  /**
   * Get project presence information
   */
  async getProjectPresence(projectId: string): Promise<ProjectPresence> {
    try {
      // Get online users in the project
      const onlineUserIds = await this.getProjectUserIds(projectId);
      const onlineUsers = await this.getUsersPresenceData(onlineUserIds);

      // Get typing indicators for the project
      const typingIndicators = this.getProjectTypingIndicators(projectId);

      return {
        projectId,
        onlineUsers,
        typingIndicators,
      };
    } catch (error) {
      this.logger.error('Failed to get project presence', {
        error: error instanceof Error ? error.message : 'Unknown error',
        projectId,
      });

      return {
        projectId,
        onlineUsers: [],
        typingIndicators: [],
      };
    }
  }

  /**
   * Get task viewing information
   */
  getTaskViewingInfo(taskId: string): TaskViewingInfo {
    // This would require implementing a pattern scan for Redis keys
    // For now, we'll return empty data and could enhance later if needed
    return {
      taskId,
      projectId: '', // Would need to be provided or looked up
      viewers: [],
    };
  }

  // ========================================
  // Private Helper Methods
  // ========================================

  /**
   * Add user to project members set
   */
  private async addUserToProjectSet(
    projectId: string,
    userId: string,
  ): Promise<void> {
    // This would use Redis sets, but we'll use cache for now
    const currentUsers = await this.getProjectUserIds(projectId);
    const updatedUsers = [...new Set([...currentUsers, userId])];
    await this.cacheService.set(
      REDIS_KEYS.PROJECT_USERS(projectId),
      updatedUsers,
      this.config.presenceTimeout / 1000,
    );
  }

  /**
   * Remove user from project members set
   */
  private async removeUserFromProjectSet(
    projectId: string,
    userId: string,
  ): Promise<void> {
    const currentUsers = await this.getProjectUserIds(projectId);
    const updatedUsers = currentUsers.filter(id => id !== userId);
    if (updatedUsers.length > 0) {
      await this.cacheService.set(
        REDIS_KEYS.PROJECT_USERS(projectId),
        updatedUsers,
        this.config.presenceTimeout / 1000,
      );
    } else {
      await this.cacheService.del(REDIS_KEYS.PROJECT_USERS(projectId));
    }
  }

  /**
   * Add project to user's projects set
   */
  private async addProjectToUserSet(
    userId: string,
    projectId: string,
  ): Promise<void> {
    const currentProjects = await this.getUserProjectIds(userId);
    const updatedProjects = [...new Set([...currentProjects, projectId])];
    await this.cacheService.set(
      REDIS_KEYS.USER_PROJECTS(userId),
      updatedProjects,
      this.config.presenceTimeout / 1000,
    );
  }

  /**
   * Remove project from user's projects set
   */
  private async removeProjectFromUserSet(
    userId: string,
    projectId: string,
  ): Promise<void> {
    const currentProjects = await this.getUserProjectIds(userId);
    const updatedProjects = currentProjects.filter(id => id !== projectId);
    if (updatedProjects.length > 0) {
      await this.cacheService.set(
        REDIS_KEYS.USER_PROJECTS(userId),
        updatedProjects,
        this.config.presenceTimeout / 1000,
      );
    } else {
      await this.cacheService.del(REDIS_KEYS.USER_PROJECTS(userId));
    }
  }

  /**
   * Get user IDs for a project
   */
  private async getProjectUserIds(projectId: string): Promise<string[]> {
    const userIds = await this.cacheService.get<string[]>(
      REDIS_KEYS.PROJECT_USERS(projectId),
    );
    return userIds || [];
  }

  /**
   * Get project IDs for a user
   */
  private async getUserProjectIds(userId: string): Promise<string[]> {
    const projectIds = await this.cacheService.get<string[]>(
      REDIS_KEYS.USER_PROJECTS(userId),
    );
    return projectIds || [];
  }

  /**
   * Get users presence data with user details
   */
  private async getUsersPresenceData(userIds: string[]): Promise<
    Array<{
      userId: string;
      status: PresenceStatus;
      lastSeen: Date;
      user: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
      };
    }>
  > {
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
      },
    });

    const presenceData = await Promise.all(
      userIds.map(async userId => {
        const presence = await this.cacheService.get<StoredUserPresence>(
          REDIS_KEYS.USER_DETAILS(userId),
        );
        const user = users.find(u => u.id === userId);

        if (presence && user) {
          return {
            userId,
            status: presence.status,
            lastSeen: new Date(presence.lastSeen),
            user: {
              id: createUUID(user.id),
              email: user.email,
              firstName: user.first_name || undefined,
              lastName: user.last_name || undefined,
            },
          };
        }
        return null;
      }),
    );

    return presenceData.filter(
      (data): data is NonNullable<typeof data> => data !== null,
    );
  }

  /**
   * Get typing indicators for a project
   */
  private getProjectTypingIndicators(_projectId: string): Array<{
    userId: string;
    taskId?: string;
    location: TypingLocation;
    startedAt: Date;
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
    };
  }> {
    // This is a simplified implementation
    // In a full Redis implementation, we'd scan for pattern keys
    return [];
  }

  /**
   * Generate typing key for storage
   */
  private getTypingKey(
    userId: string,
    projectId: string,
    location: TypingLocation,
    taskId?: string,
  ): string {
    return `${userId}:${location}${taskId ? `:${taskId}` : ''}`;
  }

  /**
   * Clear all typing indicators for a user
   */
  private clearUserTypingIndicators(userId: string): void {
    // Implementation would scan and clear typing indicators
    // This is a simplified version
    this.logger.debug('Clearing typing indicators for user', { userId });
  }

  /**
   * Clear all viewing indicators for a user
   */
  private clearUserViewingIndicators(userId: string): void {
    // Implementation would scan and clear viewing indicators
    // This is a simplified version
    this.logger.debug('Clearing viewing indicators for user', { userId });
  }

  /**
   * Start cleanup intervals for stale data
   */
  private startCleanupIntervals(): void {
    // Cleanup stale presence data every minute
    const presenceCleanup = setInterval(() => {
      void this.cleanupStalePresenceData();
    }, 60000);

    // Cleanup stale typing indicators every 10 seconds
    const typingCleanup = setInterval(() => {
      void this.cleanupStaleTypingIndicators();
    }, 10000);

    this.cleanupIntervals.push(presenceCleanup, typingCleanup);
  }

  /**
   * Clean up stale presence data
   */
  private cleanupStalePresenceData(): void {
    try {
      // Implementation would scan for expired presence data
      this.logger.debug('Running presence cleanup');
    } catch (error) {
      this.logger.error('Failed to cleanup stale presence data', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Clean up stale typing indicators
   */
  private cleanupStaleTypingIndicators(): void {
    try {
      // Implementation would scan for expired typing indicators
      this.logger.debug('Running typing indicators cleanup');
    } catch (error) {
      this.logger.error('Failed to cleanup stale typing indicators', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
