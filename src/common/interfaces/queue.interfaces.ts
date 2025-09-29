import type { Task } from '@prisma/client';

/**
 * Task with relations for recurring task generation
 */
type TaskWithRelations = Task & {
  project: { id: string; name: string };
  assignee: {
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
  } | null;
  creator: {
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
  };
};

/**
 * Queue service interfaces for dependency inversion
 *
 * These interfaces allow services to depend on abstractions
 * rather than concrete implementations, breaking circular dependencies.
 */

/**
 * Email job data interface
 */
export interface EmailJobData {
  to: string;
  subject: string;
  template?: string;
  html?: string;
  text?: string;
  context?: Record<string, unknown>;
}

/**
 * Task reminder job data interface
 */
export interface TaskReminderJobData {
  taskId: string;
  userId: string;
  dueDate: Date;
  reminderType: 'due_today' | 'overdue' | 'due_soon';
}

/**
 * Recurring task job data interface
 */
export interface RecurringTaskJobData {
  patternId: string;
  scheduledFor: Date;
}

/**
 * Queue service interface for email operations
 */
export interface IEmailQueueService {
  /**
   * Add an email job to the queue
   */
  addEmailJob(data: EmailJobData): Promise<void>;

  /**
   * Schedule a task reminder email
   */
  scheduleTaskReminder(data: TaskReminderJobData): Promise<void>;

  /**
   * Cancel a scheduled task reminder
   */
  cancelTaskReminder(taskId: string): Promise<void>;
}

/**
 * Queue service interface for task operations
 */
export interface ITaskQueueService {
  /**
   * Schedule recurring task generation
   */
  scheduleRecurringTask(data: RecurringTaskJobData): Promise<void>;

  /**
   * Process recurring tasks
   */
  processRecurringTasks(): Promise<void>;
}

/**
 * Recurring task service interface
 */
export interface IRecurringTaskService {
  /**
   * Generate tasks from due recurring patterns
   * @returns Array of generated tasks with their relations
   */
  generateDueTasks(): Promise<TaskWithRelations[]>;
}

/**
 * Main queue service interface combining all queue operations
 */
export interface IQueueService extends IEmailQueueService, ITaskQueueService {
  /**
   * Initialise module (for lifecycle management)
   */
  onModuleInit(): Promise<void>;

  /**
   * Send weekly summary emails
   */
  sendWeeklySummary(): Promise<void>;

  /**
   * Clean up old sessions
   */
  cleanupOldSessions(): Promise<void>;
}
