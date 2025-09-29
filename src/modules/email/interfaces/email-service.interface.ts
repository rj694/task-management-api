/**
 * Email service interface for sending various types of emails
 * Provides abstraction over email providers (SMTP, SendGrid, etc.)
 */
export interface EmailService {
  /**
   * Send a single email
   */
  sendEmail(options: SendEmailOptions): Promise<EmailResult>;

  /**
   * Send multiple emails in batch
   */
  sendBulkEmails(emails: SendEmailOptions[]): Promise<EmailResult[]>;

  /**
   * Send task reminder email
   */
  sendTaskReminder(options: TaskReminderEmailOptions): Promise<EmailResult>;

  /**
   * Send overdue tasks notification
   */
  sendOverdueNotification(
    options: OverdueNotificationOptions,
  ): Promise<EmailResult>;

  /**
   * Send daily summary email
   */
  sendDailySummary(options: DailySummaryOptions): Promise<EmailResult>;

  /**
   * Send project invitation email
   */
  sendProjectInvitation(
    options: ProjectInvitationOptions,
  ): Promise<EmailResult>;

  /**
   * Verify email configuration is valid
   */
  verifyConnection(): Promise<boolean>;
}

/**
 * Base email options
 */
export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
  headers?: Record<string, string>;
}

/**
 * Email attachment interface
 */
export interface EmailAttachment {
  filename: string;
  content?: Buffer | string;
  path?: string;
  contentType?: string;
}

/**
 * Email send result
 */
export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  timestamp: Date;
}

/**
 * Task reminder email options
 */
export interface TaskReminderEmailOptions {
  to: string;
  userName: string;
  taskTitle: string;
  taskDescription?: string;
  projectName: string;
  dueDate: Date;
  taskUrl: string;
}

/**
 * Overdue tasks notification options
 */
export interface OverdueNotificationOptions {
  to: string;
  userName: string;
  tasks: Array<{
    title: string;
    projectName: string;
    dueDate: Date;
    daysOverdue: number;
    url: string;
  }>;
}

/**
 * Daily summary email options
 */
export interface DailySummaryOptions {
  to: string;
  userName: string;
  date: Date;
  stats: {
    tasksCompleted: number;
    tasksCreated: number;
    tasksOverdue: number;
    upcomingTasks: number;
  };
  completedTasks: Array<{
    title: string;
    projectName: string;
  }>;
  upcomingTasks: Array<{
    title: string;
    projectName: string;
    dueDate: Date;
  }>;
  overdueTasks: Array<{
    title: string;
    projectName: string;
    dueDate: Date;
    daysOverdue: number;
  }>;
}

/**
 * Project invitation email options
 */
export interface ProjectInvitationOptions {
  to: string;
  inviteeName: string;
  inviterName: string;
  projectName: string;
  projectDescription?: string;
  role: 'VIEWER' | 'MEMBER' | 'ADMIN';
  invitationUrl: string;
  expiresAt: Date;
}

/**
 * Email template names
 */
export enum EmailTemplate {
  TASK_REMINDER = 'task-reminder',
  OVERDUE_NOTIFICATION = 'overdue-notification',
  DAILY_SUMMARY = 'daily-summary',
  PROJECT_INVITATION = 'project-invitation',
  WELCOME = 'welcome',
  PASSWORD_RESET = 'password-reset',
}

/**
 * User notification preferences
 */
export interface NotificationPreferences {
  emailNotificationsEnabled: boolean;
  notificationFrequency: NotificationFrequency;
  reminderHoursBefore: number;
  dailySummaryTime: string; // HH:mm format
  instantNotifications: {
    taskAssigned: boolean;
    taskCompleted: boolean;
    projectInvitation: boolean;
    taskComment: boolean;
  };
}

/**
 * Notification frequency options
 */
export enum NotificationFrequency {
  INSTANT = 'INSTANT',
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  NEVER = 'NEVER',
}
