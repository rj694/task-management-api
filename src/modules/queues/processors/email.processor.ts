import { Processor, Process } from '@nestjs/bull';
import { Injectable, Logger, Inject } from '@nestjs/common';
import type { Job } from 'bull';

import { PrismaService } from '@database';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type { EmailService } from '../../email/interfaces';
import type {
  TaskReminderEmailJobData,
  DailySummaryEmailJobData,
  WeeklySummaryEmailJobData,
  ProjectInvitationEmailJobData,
  JobResult,
} from '../interfaces';

/**
 * Email processor for handling email sending jobs
 *
 * Processes:
 * - Task reminder emails
 * - Daily summary emails
 * - Weekly summary emails
 * - Project invitation emails
 * - Overdue task notifications
 */
@Processor(QUEUE_NAMES.EMAIL)
@Injectable()
export class EmailProcessor {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject('EmailService')
    private readonly emailService: EmailService,
  ) {}

  /**
   * Process general email jobs
   */
  @Process(JOB_TYPES.SEND_EMAIL)
  async sendEmail(
    job: Job<{
      to: string;
      subject: string;
      template?: string;
      html?: string;
      text?: string;
      context?: Record<string, unknown>;
    }>,
  ): Promise<JobResult> {
    const { to, subject, template, html, text, context } = job.data;

    try {
      this.logger.log(`Sending email to ${to} with subject: ${subject}`);

      const emailHtml = html;

      // If a template is specified, render it with the email service
      if (template && context) {
        // For template-based emails, we need to use the sendTemplatedEmail method
        // which is implemented in the email service to handle Handlebars templates
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
        const result = await (this.emailService as any).sendTemplatedEmail({
          to,
          subject,
          template,
          context,
        });

        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        if (result.success) {
          this.logger.log(`Templated email sent successfully to ${to}`);
          return {
            success: true,
            message: `Email sent to ${to}`,
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
            data: { messageId: result.messageId },
          };
        } else {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access
          throw new Error(result.error || 'Failed to send templated email');
        }
      }

      // Send regular email without template
      const result = await this.emailService.sendEmail({
        to,
        subject,
        html: emailHtml,
        text,
      });

      if (result.success) {
        this.logger.log(`Email sent successfully to ${to}`);
        return {
          success: true,
          message: `Email sent to ${to}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${to}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process task reminder email jobs
   */
  @Process(JOB_TYPES.SEND_TASK_REMINDER_EMAIL)
  async sendTaskReminderEmail(
    job: Job<TaskReminderEmailJobData>,
  ): Promise<JobResult> {
    const {
      taskId,
      taskTitle,
      projectName,
      dueDate,
      recipientEmail,
      recipientName,
    } = job.data;

    try {
      this.logger.log(
        `Sending task reminder email for task ${taskId} to ${recipientEmail}`,
      );

      // Check if user has email notifications enabled
      const user = await this.prisma.user.findUnique({
        where: { id: job.data.userId },
        select: {
          email_notifications_enabled: true,
          instant_task_assigned: true,
          instant_task_completed: true,
        },
      });

      if (!user?.email_notifications_enabled) {
        this.logger.log(
          `User ${job.data.userId} has email notifications disabled`,
        );
        return {
          success: true,
          message: 'Email notifications disabled for user',
        };
      }

      // Send the email
      const result = await this.emailService.sendTaskReminder({
        to: recipientEmail,
        userName: recipientName || recipientEmail,
        taskTitle,
        taskDescription: undefined,
        projectName,
        dueDate,
        taskUrl: `${process.env.APP_URL || 'http://localhost:3000'}/tasks/${taskId}`,
      });

      if (result.success) {
        this.logger.log(
          `Task reminder email sent successfully to ${recipientEmail}`,
        );
        return {
          success: true,
          message: `Email sent to ${recipientEmail}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send task reminder email for task ${taskId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process daily summary email jobs
   */
  @Process(JOB_TYPES.SEND_DAILY_SUMMARY_EMAIL)
  async sendDailySummaryEmail(
    job: Job<DailySummaryEmailJobData>,
  ): Promise<JobResult> {
    const { userId, recipientEmail, recipientName, summary } = job.data;

    try {
      this.logger.log(
        `Sending daily summary email to ${recipientEmail} for user ${userId}`,
      );

      // Check user preferences
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email_notifications_enabled: true,
          notification_frequency: true,
        },
      });

      if (
        !user?.email_notifications_enabled ||
        user.notification_frequency === 'NEVER'
      ) {
        this.logger.log(`User ${userId} has daily summaries disabled`);
        return {
          success: true,
          message: 'Daily summaries disabled for user',
        };
      }

      // Send the email
      const result = await this.emailService.sendDailySummary({
        to: recipientEmail,
        userName: recipientName || recipientEmail,
        date: new Date(),
        stats: {
          tasksCompleted: summary.tasksCompleted,
          tasksCreated: summary.newTasksAssigned,
          tasksOverdue: summary.tasksOverdue,
          upcomingTasks: summary.tasksDueToday,
        },
        completedTasks: summary.tasks
          .filter(t => t.status === 'COMPLETED')
          .map(t => ({ title: t.title, projectName: t.projectName })),
        upcomingTasks: summary.tasks
          .filter(t => t.dueDate && new Date(t.dueDate) > new Date())
          .map(t => ({
            title: t.title,
            projectName: t.projectName,
            dueDate: t.dueDate!,
          })),
        overdueTasks: summary.tasks
          .filter(t => t.dueDate && new Date(t.dueDate) < new Date())
          .map(t => ({
            title: t.title,
            projectName: t.projectName,
            dueDate: t.dueDate!,
            daysOverdue: Math.floor(
              (new Date().getTime() - new Date(t.dueDate!).getTime()) /
                (1000 * 60 * 60 * 24),
            ),
          })),
      });

      if (result.success) {
        this.logger.log(
          `Daily summary email sent successfully to ${recipientEmail}`,
        );
        return {
          success: true,
          message: `Daily summary sent to ${recipientEmail}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send daily summary email to ${recipientEmail}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process weekly summary email jobs
   */
  @Process(JOB_TYPES.SEND_WEEKLY_SUMMARY_EMAIL)
  async sendWeeklySummaryEmail(
    job: Job<WeeklySummaryEmailJobData>,
  ): Promise<JobResult> {
    const { userId, recipientEmail, recipientName, weekEnd, summary } =
      job.data;

    try {
      this.logger.log(
        `Sending weekly summary email to ${recipientEmail} for user ${userId}`,
      );

      // Check user preferences
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email_notifications_enabled: true,
          notification_frequency: true,
        },
      });

      if (
        !user?.email_notifications_enabled ||
        user.notification_frequency === 'NEVER' ||
        user.notification_frequency === 'DAILY'
      ) {
        this.logger.log(`User ${userId} has weekly summaries disabled`);
        return {
          success: true,
          message: 'Weekly summaries disabled for user',
        };
      }

      // Send the email (using daily summary template for now, would need weekly template)
      const result = await this.emailService.sendDailySummary({
        to: recipientEmail,
        userName: recipientName || recipientEmail,
        date: weekEnd,
        stats: {
          tasksCompleted: summary.tasksCompleted,
          tasksCreated: summary.tasksCreated,
          tasksOverdue: 0,
          upcomingTasks: summary.upcomingDeadlines.length,
        },
        completedTasks: [], // We don't have this data in weekly summary
        upcomingTasks: summary.upcomingDeadlines.map(deadline => ({
          title: deadline.taskTitle,
          projectName: deadline.projectName,
          dueDate: deadline.dueDate,
        })),
        overdueTasks: [], // No overdue tasks for weekly summary
      });

      if (result.success) {
        this.logger.log(
          `Weekly summary email sent successfully to ${recipientEmail}`,
        );
        return {
          success: true,
          message: `Weekly summary sent to ${recipientEmail}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send weekly summary email to ${recipientEmail}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process project invitation email jobs
   */
  @Process(JOB_TYPES.SEND_PROJECT_INVITATION_EMAIL)
  async sendProjectInvitationEmail(
    job: Job<ProjectInvitationEmailJobData>,
  ): Promise<JobResult> {
    const {
      projectId,
      projectName,
      inviterName,
      recipientEmail,
      recipientName,
      role,
    } = job.data;

    try {
      this.logger.log(
        `Sending project invitation email for project ${projectId} to ${recipientEmail}`,
      );

      // Send the email
      const result = await this.emailService.sendProjectInvitation({
        to: recipientEmail,
        inviteeName: recipientName || recipientEmail,
        inviterName,
        projectName,
        projectDescription: undefined,
        role,
        invitationUrl: `${process.env.APP_URL || 'http://localhost:3000'}/projects/${projectId}/join`,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
      });

      if (result.success) {
        this.logger.log(
          `Project invitation email sent successfully to ${recipientEmail}`,
        );
        return {
          success: true,
          message: `Invitation sent to ${recipientEmail}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send project invitation email to ${recipientEmail}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process overdue task notification email jobs
   */
  @Process(JOB_TYPES.SEND_OVERDUE_EMAIL)
  async sendOverdueEmail(
    job: Job<DailySummaryEmailJobData>,
  ): Promise<JobResult> {
    const { userId, recipientEmail, recipientName, summary } = job.data;

    try {
      this.logger.log(
        `Sending overdue tasks email to ${recipientEmail} for user ${userId}`,
      );

      // Check user preferences
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email_notifications_enabled: true,
        },
      });

      if (!user?.email_notifications_enabled) {
        this.logger.log(`User ${userId} has email notifications disabled`);
        return {
          success: true,
          message: 'Email notifications disabled for user',
        };
      }

      // Filter for overdue tasks only
      const overdueTasks = summary.tasks.filter(
        task => task.dueDate && new Date(task.dueDate) < new Date(),
      );

      if (overdueTasks.length === 0) {
        this.logger.log(`No overdue tasks for user ${userId}`);
        return {
          success: true,
          message: 'No overdue tasks to notify',
        };
      }

      // Send the email
      const result = await this.emailService.sendOverdueNotification({
        to: recipientEmail,
        userName: recipientName || recipientEmail,
        tasks: overdueTasks.map(task => ({
          title: task.title,
          projectName: task.projectName,
          dueDate: task.dueDate!,
          daysOverdue: Math.floor(
            (new Date().getTime() - new Date(task.dueDate!).getTime()) /
              (1000 * 60 * 60 * 24),
          ),
          url: `${process.env.APP_URL || 'http://localhost:3000'}/tasks/${task.id}`,
        })),
      });

      if (result.success) {
        this.logger.log(
          `Overdue notification email sent successfully to ${recipientEmail}`,
        );
        return {
          success: true,
          message: `Overdue notification sent to ${recipientEmail}`,
          data: { messageId: result.messageId },
        };
      } else {
        throw new Error(result.error || 'Failed to send email');
      }
    } catch (error) {
      this.logger.error(
        `Failed to send overdue notification email to ${recipientEmail}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
