import type { Activity, ActivityType } from '@prisma/client';

/**
 * Interface for activity logging data
 */
export interface ActivityLogData {
  type: ActivityType;
  description: string;
  userId: string;
  projectId?: string;
  taskId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Interface for batch activity logging
 */
export interface BatchActivityLogData {
  activities: Omit<ActivityLogData, 'userId'>[];
  userId: string;
  requestId?: string;
}

/**
 * Interface for activity filtering options
 */
export interface ActivityFilter {
  userId?: string;
  projectId?: string;
  taskId?: string;
  types?: ActivityType[];
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
  search?: string;
}

/**
 * Interface for paginated activity results
 */
export interface PaginatedActivities {
  activities: ActivityWithRelations[];
  total: number;
  hasMore: boolean;
  nextOffset?: number;
}

/**
 * Activity with related entities loaded
 */
export interface ActivityWithRelations extends Activity {
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  project?: {
    id: string;
    name: string;
  };
  task?: {
    id: string;
    title: string;
  };
}

/**
 * Interface for activity statistics
 */
export interface ActivityStats {
  totalActivities: number;
  activitiesByType: Record<ActivityType, number>;
  mostActiveUsers: Array<{
    userId: string;
    userName: string;
    activityCount: number;
  }>;
  activityTrend: Array<{
    date: string;
    count: number;
  }>;
}

/**
 * Interface for activity logging service
 */
export interface IActivityLoggingService {
  /**
   * Log a single activity
   */
  logActivity(data: ActivityLogData): Promise<Activity>;

  /**
   * Log multiple activities in a batch
   */
  logActivitiesBatch(data: BatchActivityLogData): Promise<Activity[]>;

  /**
   * Get activities with filtering and pagination
   */
  getActivities(filter: ActivityFilter): Promise<PaginatedActivities>;

  /**
   * Get activity statistics
   */
  getActivityStats(
    projectId?: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<ActivityStats>;

  /**
   * Delete old activities based on retention policy
   */
  cleanupOldActivities(retentionDays: number): Promise<number>;
}

/**
 * Activity metadata interfaces for different activity types
 */
export interface UserActivityMetadata {
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface ProjectActivityMetadata extends UserActivityMetadata {
  memberRole?: string;
  invitationEmail?: string;
  settingsChanged?: string[];
}

export interface TaskActivityMetadata extends UserActivityMetadata {
  statusChanged?: {
    from: string;
    to: string;
  };
  assigneeChanged?: {
    from?: string;
    to?: string;
  };
  priorityChanged?: {
    from: string;
    to: string;
  };
  dueDateChanged?: {
    from?: string;
    to?: string;
  };
}
