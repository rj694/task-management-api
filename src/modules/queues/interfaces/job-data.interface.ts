import type { ActivityType, TaskStatus } from '@prisma/client';

/**
 * Base interface for all job data
 */
export interface BaseJobData {
  userId?: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

/**
 * Task reminder job data
 */
export interface TaskReminderJobData extends BaseJobData {
  taskId: string;
  taskTitle: string;
  projectId: string;
  assigneeId: string;
  dueDate: Date;
  reminderType: 'due-today' | 'overdue' | 'upcoming';
}

/**
 * Task due today notification job data
 */
export interface TaskDueTodayJobData extends BaseJobData {
  userId: string;
  tasks: Array<{
    id: string;
    title: string;
    projectId: string;
    projectName: string;
    dueDate: Date;
  }>;
}

/**
 * Overdue tasks notification job data
 */
export interface OverdueTasksJobData extends BaseJobData {
  userId: string;
  tasks: Array<{
    id: string;
    title: string;
    projectId: string;
    projectName: string;
    dueDate: Date;
    daysPastDue: number;
  }>;
}

/**
 * Activity cleanup job data
 */
export interface ActivityCleanupJobData extends BaseJobData {
  retentionDays: number;
  batchSize: number;
  activityTypes?: ActivityType[];
}

/**
 * Old session cleanup job data
 */
export interface SessionCleanupJobData extends BaseJobData {
  batchSize: number;
}

/**
 * Project statistics calculation job data
 */
export interface ProjectMetricsJobData extends BaseJobData {
  projectId?: string; // If not provided, calculate for all projects
  userId?: string;
  metricsType:
    | 'completion-rate'
    | 'activity-summary'
    | 'member-performance'
    | 'all';
}

/**
 * Report generation job data
 */
export interface ReportGenerationJobData extends BaseJobData {
  userId: string;
  reportType: 'project-summary' | 'user-activity' | 'task-analytics';
  projectId?: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  format: 'pdf' | 'csv' | 'excel';
}

/**
 * Email job data for task reminders
 */
export interface TaskReminderEmailJobData extends BaseJobData {
  userId: string;
  taskId: string;
  taskTitle: string;
  projectName: string;
  dueDate: Date;
  reminderType: 'due-today' | 'overdue' | 'upcoming';
  recipientEmail: string;
  recipientName?: string;
}

/**
 * Email job data for daily summary
 */
export interface DailySummaryEmailJobData extends BaseJobData {
  userId: string;
  recipientEmail: string;
  recipientName?: string;
  summary: {
    tasksCompleted: number;
    tasksDueToday: number;
    tasksOverdue: number;
    newTasksAssigned: number;
    tasks: Array<{
      id: string;
      title: string;
      status: string;
      projectName: string;
      dueDate?: Date;
    }>;
  };
}

/**
 * Weekly user statistics interface
 */
export interface WeeklyUserStats {
  hasActivity: boolean;
  tasksCompleted: number;
  tasksCreated: number;
  projectsActive: number;
  completionRate: number;
  topProjects: Array<{
    name: string;
    tasksCompleted: number;
    tasksRemaining: number;
  }>;
  upcomingDeadlines: Array<{
    taskTitle: string;
    projectName: string;
    dueDate: Date;
  }>;
}

/**
 * Email job data for weekly summary
 */
export interface WeeklySummaryEmailJobData extends BaseJobData {
  userId: string;
  recipientEmail: string;
  recipientName?: string;
  weekStart: Date;
  weekEnd: Date;
  summary: WeeklyUserStats;
}

/**
 * Email job data for project invitation
 */
export interface ProjectInvitationEmailJobData extends BaseJobData {
  projectId: string;
  projectName: string;
  inviterId: string;
  inviterName: string;
  recipientEmail: string;
  recipientName?: string;
  role: 'VIEWER' | 'MEMBER' | 'ADMIN';
  invitationToken?: string;
}

/**
 * Export job data
 */
export interface ExportJobData extends BaseJobData {
  userId: string;
  exportType: 'tasks' | 'project-report' | 'user-activity';
  format: 'csv' | 'pdf';
  filters?: {
    projectId?: string;
    status?: TaskStatus[];
    dateRange?: {
      start: Date;
      end: Date;
    };
  };
  filename?: string;
}

/**
 * Union type for all job data types
 */
export type QueueJobData =
  | TaskReminderJobData
  | TaskDueTodayJobData
  | OverdueTasksJobData
  | ActivityCleanupJobData
  | SessionCleanupJobData
  | ProjectMetricsJobData
  | ReportGenerationJobData
  | TaskReminderEmailJobData
  | DailySummaryEmailJobData
  | WeeklySummaryEmailJobData
  | ProjectInvitationEmailJobData
  | ExportJobData;

/**
 * Job result interface
 */
export interface JobResult {
  success: boolean;
  processedCount?: number;
  message?: string;
  data?: unknown;
  error?: string;
}

/**
 * Queue statistics interface
 */
export interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}
