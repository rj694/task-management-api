/**
 * Queue names and configuration constants
 */
export const QUEUE_NAMES = {
  NOTIFICATIONS: 'notifications',
  TASK_REMINDERS: 'task-reminders',
  ACTIVITY_CLEANUP: 'activity-cleanup',
  PROJECT_STATISTICS: 'project-statistics',
  RECURRING_TASKS: 'recurring-tasks',
  EMAIL: 'email',
  EXPORT: 'export',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/**
 * Job types for each queue
 */
export const JOB_TYPES = {
  // Notifications queue
  TASK_DUE_TODAY: 'task-due-today',
  TASK_OVERDUE: 'task-overdue',
  TASK_REMINDER: 'task-reminder',

  // Activity cleanup queue
  CLEANUP_OLD_ACTIVITIES: 'cleanup-old-activities',
  CLEANUP_OLD_SESSIONS: 'cleanup-old-sessions',

  // Project statistics queue
  CALCULATE_PROJECT_METRICS: 'calculate-project-metrics',
  GENERATE_REPORTS: 'generate-reports',

  // Recurring tasks queue
  GENERATE_RECURRING_TASKS: 'generate-tasks',

  // Email queue
  SEND_EMAIL: 'send-email',
  SEND_TASK_REMINDER_EMAIL: 'send-task-reminder-email',
  SEND_OVERDUE_EMAIL: 'send-overdue-email',
  SEND_DAILY_SUMMARY_EMAIL: 'send-daily-summary-email',
  SEND_WEEKLY_SUMMARY_EMAIL: 'send-weekly-summary-email',
  SEND_PROJECT_INVITATION_EMAIL: 'send-project-invitation-email',

  // Export queue
  EXPORT_TASKS_CSV: 'export-tasks-csv',
  EXPORT_TASKS_PDF: 'export-tasks-pdf',
  EXPORT_PROJECT_REPORT: 'export-project-report',
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

/**
 * Default job options
 */
export const DEFAULT_JOB_OPTIONS = {
  removeOnComplete: 50, // Keep last 50 completed jobs
  removeOnFail: 25, // Keep last 25 failed jobs
  attempts: 3, // Retry failed jobs up to 3 times
  backoff: {
    type: 'exponential',
    delay: 2000, // Initial delay of 2 seconds
  },
};

/**
 * Schedule patterns for recurring jobs
 */
export const CRON_SCHEDULES = {
  DAILY_MORNING: '0 8 * * *', // 8:00 AM daily
  DAILY_EVENING: '0 18 * * *', // 6:00 PM daily
  HOURLY: '0 * * * *', // Every hour
  EVERY_15_MINUTES: '*/15 * * * *', // Every 15 minutes
  WEEKLY: '0 8 * * 1', // Monday 8:00 AM
  MONTHLY: '0 8 1 * *', // First day of month 8:00 AM
} as const;
