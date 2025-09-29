import { Processor, Process } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Job, Queue } from 'bull';

import { PrismaService } from '@database';
import { TypedWebSocketEmitterService } from '../../notifications';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type {
  TaskReminderJobData,
  TaskDueTodayJobData,
  OverdueTasksJobData,
  JobResult,
  DailySummaryEmailJobData,
} from '../interfaces';

/**
 * Notification processor for handling task reminders and notifications
 *
 * Processes:
 * - Task due today notifications
 * - Overdue task notifications
 * - Individual task reminders
 * - Real-time WebSocket notifications
 */
@Processor(QUEUE_NAMES.NOTIFICATIONS)
@Injectable()
export class NotificationProcessor {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly typedWebSocketEmitter: TypedWebSocketEmitterService,
    @InjectQueue(QUEUE_NAMES.EMAIL)
    private readonly emailQueue: Queue,
  ) {}

  /**
   * Process task due today notifications
   */
  @Process(JOB_TYPES.TASK_DUE_TODAY)
  async processDueTodayNotifications(
    job: Job<TaskDueTodayJobData>,
  ): Promise<JobResult> {
    const { userId, tasks } = job.data;

    try {
      this.logger.log(
        `Processing due today notifications for user ${userId}, ${tasks.length} tasks`,
      );

      // Send real-time notification to user
      this.typedWebSocketEmitter.emitUserActivity({
        projectId: tasks[0]?.projectId || '',
        userId,
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-due-today',
          taskCount: tasks.length,
          tasks: tasks.map(task => ({
            id: task.id,
            title: task.title,
            projectName: task.projectName,
          })),
        },
      });

      // Get user details for email
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          first_name: true,
          last_name: true,
          email_notifications_enabled: true,
        },
      });

      // Queue email notification if user has email notifications enabled
      if (user && user.email_notifications_enabled) {
        const emailData: DailySummaryEmailJobData = {
          userId,
          recipientEmail: user.email,
          recipientName:
            `${user.first_name || ''} ${user.last_name || ''}`.trim(),
          timestamp: new Date(),
          summary: {
            tasksCompleted: 0,
            tasksDueToday: tasks.length,
            tasksOverdue: 0,
            newTasksAssigned: 0,
            tasks: tasks.map(task => ({
              id: task.id,
              title: task.title,
              status: 'TODO',
              projectName: task.projectName,
              dueDate: task.dueDate,
            })),
          },
        };

        await this.emailQueue.add(
          JOB_TYPES.SEND_DAILY_SUMMARY_EMAIL,
          emailData,
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
          },
        );

        this.logger.debug(`Queued due today email for user ${userId}`);
      }

      return {
        success: true,
        processedCount: tasks.length,
        message: `Processed due today notifications for ${tasks.length} tasks`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process due today notifications for user ${userId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process overdue task notifications
   */
  @Process(JOB_TYPES.TASK_OVERDUE)
  async processOverdueNotifications(
    job: Job<OverdueTasksJobData>,
  ): Promise<JobResult> {
    const { userId, tasks } = job.data;

    try {
      this.logger.log(
        `Processing overdue notifications for user ${userId}, ${tasks.length} tasks`,
      );

      // Group tasks by days past due for better notification
      const tasksByDays = tasks.reduce(
        (acc, task) => {
          const key = task.daysPastDue.toString();
          if (!acc[key]) {
            acc[key] = [];
          }
          acc[key].push(task);
          return acc;
        },
        {} as Record<string, typeof tasks>,
      );

      // Send notifications grouped by urgency
      for (const [daysPastDue, tasksGroup] of Object.entries(tasksByDays)) {
        this.typedWebSocketEmitter.emitUserActivity({
          projectId: tasksGroup[0]?.projectId || '',
          userId,
          activityType: 'viewing_task',
          metadata: {
            notificationType: 'tasks-overdue',
            daysPastDue: parseInt(daysPastDue, 10),
            taskCount: tasksGroup.length,
            tasks: tasksGroup.map(task => ({
              id: task.id,
              title: task.title,
              projectName: task.projectName,
              daysPastDue: task.daysPastDue,
            })),
          },
        });
      }

      // Get user details for email
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          first_name: true,
          last_name: true,
          email_notifications_enabled: true,
        },
      });

      // Queue overdue email notification if user has email notifications enabled
      if (user && user.email_notifications_enabled) {
        const emailData: DailySummaryEmailJobData = {
          userId,
          recipientEmail: user.email,
          recipientName:
            `${user.first_name || ''} ${user.last_name || ''}`.trim(),
          timestamp: new Date(),
          summary: {
            tasksCompleted: 0,
            tasksDueToday: 0,
            tasksOverdue: tasks.length,
            newTasksAssigned: 0,
            tasks: tasks.map(task => ({
              id: task.id,
              title: task.title,
              status: 'TODO',
              projectName: task.projectName,
              dueDate: new Date(), // Will be properly set in the processor
            })),
          },
        };

        await this.emailQueue.add(JOB_TYPES.SEND_OVERDUE_EMAIL, emailData, {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        });

        this.logger.debug(`Queued overdue email for user ${userId}`);
      }

      return {
        success: true,
        processedCount: tasks.length,
        message: `Processed overdue notifications for ${tasks.length} tasks`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process overdue notifications for user ${userId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Process individual task reminder notifications
   */
  @Process(JOB_TYPES.TASK_REMINDER)
  async processTaskReminder(job: Job<TaskReminderJobData>): Promise<JobResult> {
    const { taskId, taskTitle, projectId, assigneeId, reminderType } = job.data;

    try {
      this.logger.log(
        `Processing task reminder for task ${taskId}, type: ${reminderType}`,
      );

      // Verify task still exists and is not completed
      const task = await this.prisma.task.findUnique({
        where: { id: taskId },
        select: {
          id: true,
          title: true,
          status: true,
          is_archived: true,
          assignee: {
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
        },
      });

      if (!task || task.is_archived || task.status === 'COMPLETED') {
        this.logger.log(
          `Task ${taskId} no longer needs reminder (completed/archived)`,
        );
        return {
          success: true,
          message: 'Task no longer needs reminder',
        };
      }

      // Send real-time notification to assignee
      if (task.assignee) {
        this.typedWebSocketEmitter.emitUserActivity({
          projectId,
          userId: assigneeId,
          activityType: 'viewing_task',
          taskId,
          metadata: {
            notificationType: 'task-reminder',
            reminderType,
            task: {
              id: task.id,
              title: task.title,
              projectName: task.project.name,
            },
          },
        });
      }

      return {
        success: true,
        processedCount: 1,
        message: `Processed task reminder for ${taskTitle}`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process task reminder for task ${taskId}`,
        error instanceof Error ? error.stack : error,
      );

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
