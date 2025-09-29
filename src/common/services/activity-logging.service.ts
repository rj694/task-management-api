import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@database';
import { Prisma } from '@prisma/client';
import type { Activity, ActivityType } from '@prisma/client';
import type {
  IActivityLoggingService,
  ActivityLogData,
  BatchActivityLogData,
  ActivityFilter,
  PaginatedActivities,
  ActivityWithRelations,
  ActivityStats,
} from '../interfaces/activity-logging.interface';
import { ActivityDiffService } from './activity-diff.service';

/**
 * Enhanced Activity Logging Service
 *
 * Provides comprehensive activity logging with features including:
 * - Batch logging for performance
 * - Advanced filtering and pagination
 * - Activity statistics and analytics
 * - Automatic cleanup and retention policies
 * - Error handling and logging
 */
@Injectable()
export class ActivityLoggingService implements IActivityLoggingService {
  private readonly logger = new Logger(ActivityLoggingService.name);
  private readonly DEFAULT_PAGE_SIZE = 50;
  private readonly MAX_BATCH_SIZE = 100;

  constructor(
    private readonly prisma: PrismaService,
    private readonly diffService: ActivityDiffService,
  ) {}

  /**
   * Log a single activity with enhanced metadata and error handling
   */
  async logActivity(data: ActivityLogData): Promise<Activity> {
    try {
      const activityData: Prisma.ActivityCreateInput = {
        type: data.type,
        description: data.description,
        user: { connect: { id: data.userId } },
        project: data.projectId
          ? { connect: { id: data.projectId } }
          : undefined,
        task: data.taskId ? { connect: { id: data.taskId } } : undefined,
        metadata: this.prepareMetadata(data),
      };

      const activity = await this.prisma.activity.create({
        data: activityData,
      });

      this.logger.debug(
        `Activity logged: ${data.type} by user ${data.userId}`,
        {
          requestId: data.requestId,
          activityId: activity.id,
        },
      );

      return activity;
    } catch (error) {
      this.logger.error('Failed to log activity', {
        error: error instanceof Error ? error.message : 'Unknown error',
        data,
      });
      throw error;
    }
  }

  /**
   * Log multiple activities in a single transaction for better performance
   */
  async logActivitiesBatch(data: BatchActivityLogData): Promise<Activity[]> {
    if (data.activities.length === 0) {
      return [];
    }

    if (data.activities.length > this.MAX_BATCH_SIZE) {
      throw new Error(
        `Batch size cannot exceed ${this.MAX_BATCH_SIZE} activities`,
      );
    }

    try {
      const activitiesData = data.activities.map(activity => ({
        type: activity.type,
        description: activity.description,
        user: { connect: { id: data.userId } },
        project: activity.projectId
          ? { connect: { id: activity.projectId } }
          : undefined,
        task: activity.taskId
          ? { connect: { id: activity.taskId } }
          : undefined,
        metadata: this.prepareMetadata({
          ...activity,
          userId: data.userId,
          requestId: data.requestId,
        }),
      }));

      // Use transaction to ensure all activities are logged or none
      const activities = await this.prisma.$transaction(
        activitiesData.map(activityData =>
          this.prisma.activity.create({
            data: activityData,
          }),
        ),
      );

      this.logger.debug(
        `Batch logged ${activities.length} activities for user ${data.userId}`,
        {
          requestId: data.requestId,
          activityCount: activities.length,
        },
      );

      return activities;
    } catch (error) {
      this.logger.error('Failed to log activities batch', {
        error: error instanceof Error ? error.message : 'Unknown error',
        batchSize: data.activities.length,
        userId: data.userId,
      });
      throw error;
    }
  }

  /**
   * Get activities with advanced filtering, pagination, and relations
   */
  async getActivities(filter: ActivityFilter): Promise<PaginatedActivities> {
    try {
      const limit = Math.min(filter.limit || this.DEFAULT_PAGE_SIZE, 100);
      const offset = filter.offset || 0;

      // Build where clause
      const where: Prisma.ActivityWhereInput = {};

      if (filter.userId) where.user_id = filter.userId;
      if (filter.projectId) where.project_id = filter.projectId;
      if (filter.taskId) where.task_id = filter.taskId;
      if (filter.types && filter.types.length > 0) {
        where.type = { in: filter.types };
      }

      // Date range filtering
      if (filter.startDate || filter.endDate) {
        where.created_at = {};
        if (filter.startDate) where.created_at.gte = filter.startDate;
        if (filter.endDate) where.created_at.lte = filter.endDate;
      }

      // Text search in description
      if (filter.search) {
        where.description = {
          contains: filter.search,
          mode: 'insensitive',
        };
      }

      // Get total count for pagination
      const total = await this.prisma.activity.count({ where });

      // Get activities with relations
      const activities = await this.prisma.activity.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true,
            },
          },
          project: {
            select: {
              id: true,
              name: true,
            },
          },
          task: {
            select: {
              id: true,
              title: true,
            },
          },
        },
        orderBy: { created_at: 'desc' },
        take: limit + 1, // Take one extra to check if there are more
        skip: offset,
      });

      const hasMore = activities.length > limit;
      const resultActivities = hasMore
        ? activities.slice(0, limit)
        : activities;

      return {
        activities: resultActivities.map(activity =>
          this.transformActivity(activity),
        ),
        total,
        hasMore,
        nextOffset: hasMore ? offset + limit : undefined,
      };
    } catch (error) {
      this.logger.error('Failed to get activities', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Get comprehensive activity statistics
   */
  async getActivityStats(
    projectId?: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<ActivityStats> {
    try {
      const where: Prisma.ActivityWhereInput = {};
      if (projectId) where.project_id = projectId;
      if (startDate || endDate) {
        where.created_at = {};
        if (startDate) where.created_at.gte = startDate;
        if (endDate) where.created_at.lte = endDate;
      }

      // Get total count
      const totalActivities = await this.prisma.activity.count({ where });

      // Get activities by type
      const activitiesByTypeRaw = await this.prisma.activity.groupBy({
        by: ['type'],
        where,
        _count: { type: true },
      });

      const activitiesByType = activitiesByTypeRaw.reduce(
        (acc, item) => {
          acc[item.type] = item._count.type;
          return acc;
        },
        {} as Record<ActivityType, number>,
      );

      // Get most active users
      const mostActiveUsersRaw = await this.prisma.activity.groupBy({
        by: ['user_id'],
        where,
        _count: { user_id: true },
        orderBy: { _count: { user_id: 'desc' } },
        take: 10,
      });

      // Get user details for most active users
      const userIds = mostActiveUsersRaw.map(item => item.user_id);
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
        },
      });

      const mostActiveUsers = mostActiveUsersRaw.map(item => {
        const user = users.find(u => u.id === item.user_id);
        const userName = user
          ? `${user.first_name || ''} ${user.last_name || ''}`.trim() ||
            user.email
          : 'Unknown User';

        return {
          userId: item.user_id,
          userName,
          activityCount: item._count.user_id,
        };
      });

      // Get activity trend (last 30 days)
      const trendStartDate = new Date();
      trendStartDate.setDate(trendStartDate.getDate() - 30);

      const activityTrendRaw = await this.prisma.$queryRaw<
        Array<{ date: string; count: bigint }>
      >`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM activities
        WHERE created_at >= ${trendStartDate}
        ${projectId ? Prisma.sql`AND project_id = ${projectId}` : Prisma.empty}
        GROUP BY DATE(created_at)
        ORDER BY date DESC
        LIMIT 30
      `;

      const activityTrend = activityTrendRaw.map(item => ({
        date: item.date,
        count: Number(item.count),
      }));

      return {
        totalActivities,
        activitiesByType,
        mostActiveUsers,
        activityTrend,
      };
    } catch (error) {
      this.logger.error('Failed to get activity statistics', {
        error: error instanceof Error ? error.message : 'Unknown error',
        projectId,
        startDate,
        endDate,
      });
      throw error;
    }
  }

  /**
   * Clean up old activities based on retention policy
   */
  async cleanupOldActivities(retentionDays: number = 90): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

      const result = await this.prisma.activity.deleteMany({
        where: {
          created_at: {
            lt: cutoffDate,
          },
        },
      });

      this.logger.log(
        `Deleted ${result.count} activities older than ${retentionDays} days`,
        {
          cutoffDate: cutoffDate.toISOString(),
          deletedCount: result.count,
        },
      );

      return result.count;
    } catch (error) {
      this.logger.error('Failed to cleanup old activities', {
        error: error instanceof Error ? error.message : 'Unknown error',
        retentionDays,
      });
      throw error;
    }
  }

  /**
   * Legacy method for backward compatibility
   * @deprecated Use logActivity instead
   */
  async logActivityLegacy(
    type: ActivityType,
    description: string,
    userId: string,
    projectId?: string,
    taskId?: string,
    metadata?: Record<string, unknown>,
  ): Promise<Activity> {
    return this.logActivity({
      type,
      description,
      userId,
      projectId,
      taskId,
      metadata,
    });
  }

  /**
   * Log an entity change with automatic diff generation
   *
   * @param type - Activity type
   * @param description - Description of the activity
   * @param entityType - Type of entity being changed (Task, Project, User)
   * @param entityId - ID of the entity
   * @param beforeState - State before changes
   * @param afterState - State after changes
   * @param userId - ID of user making the change
   * @param projectId - Optional project ID
   * @param taskId - Optional task ID
   * @param requestId - Optional request correlation ID
   * @param ipAddress - Optional IP address
   * @param userAgent - Optional user agent
   * @returns Created activity
   */
  async logEntityChange(params: {
    type: ActivityType;
    description?: string;
    entityType: string;
    entityId: string;
    beforeState: Record<string, unknown>;
    afterState: Record<string, unknown>;
    userId: string;
    projectId?: string;
    taskId?: string;
    requestId?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<Activity> {
    const {
      type,
      description,
      entityType,
      entityId,
      beforeState,
      afterState,
      userId,
      projectId,
      taskId,
      requestId,
      ipAddress,
      userAgent,
    } = params;

    // Generate diff metadata
    const changeMetadata = this.diffService.createChangeMetadata(
      entityType,
      beforeState,
      afterState,
      {
        entityId,
        requestId,
        ipAddress,
        userAgent,
      },
    );

    // Use the change summary as description if not provided
    const activityDescription =
      description || (changeMetadata.changeSummary as string);

    return this.logActivity({
      type,
      description: activityDescription,
      userId,
      projectId,
      taskId,
      metadata: changeMetadata,
      requestId,
      ipAddress,
      userAgent,
    });
  }

  /**
   * Create a snapshot of entity state for change tracking
   * Removes sensitive fields and standardises the format
   *
   * @param entity - Entity object to create snapshot from
   * @returns Sanitised entity state
   */
  createEntitySnapshot(
    entity: Record<string, unknown>,
  ): Record<string, unknown> {
    const snapshot = { ...entity };

    // Remove Prisma-specific fields that aren't part of the actual entity
    delete snapshot._count;
    delete snapshot.__typename;

    // Remove relations to avoid circular references (keep IDs only)
    Object.keys(snapshot).forEach(key => {
      const value = snapshot[key];
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        !(value instanceof Date)
      ) {
        // If it looks like a relation object, remove it (the foreign key ID should remain)
        if ('id' in value) {
          delete snapshot[key];
        }
      }
    });

    return snapshot;
  }

  /**
   * Prepare metadata with enhanced information
   */
  private prepareMetadata(data: ActivityLogData): Prisma.InputJsonValue {
    const metadata: Record<string, unknown> = { ...(data.metadata || {}) };

    // Add request correlation information
    if (data.requestId) {
      metadata.requestId = data.requestId;
    }

    if (data.ipAddress) {
      metadata.ipAddress = data.ipAddress;
    }

    if (data.userAgent) {
      metadata.userAgent = data.userAgent;
    }

    // Add timestamp for precise tracking
    metadata.loggedAt = new Date().toISOString();

    return JSON.parse(JSON.stringify(metadata)) as Prisma.InputJsonValue;
  }

  /**
   * Transform activity data for response
   */
  private transformActivity(
    activity: Activity & {
      user: {
        id: string;
        email: string;
        first_name: string | null;
        last_name: string | null;
      };
      project: {
        id: string;
        name: string;
      } | null;
      task: {
        id: string;
        title: string;
      } | null;
    },
  ): ActivityWithRelations {
    return {
      ...activity,
      user: {
        id: activity.user.id,
        email: activity.user.email,
        firstName: activity.user.first_name,
        lastName: activity.user.last_name,
      },
      project: activity.project
        ? {
            id: activity.project.id,
            name: activity.project.name,
          }
        : undefined,
      task: activity.task
        ? {
            id: activity.task.id,
            title: activity.task.title,
          }
        : undefined,
    } as ActivityWithRelations;
  }
}
