import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { JobOptions } from 'bull';
import type { Queue as QueueType } from 'bull';
import { Cron } from '@nestjs/schedule';

import { PrismaService } from '@database';
import {
  QUEUE_NAMES,
  JOB_TYPES,
  CRON_SCHEDULES,
} from '../constants/queue.constants';
import type {
  TaskReminderJobData,
  TaskDueTodayJobData,
  OverdueTasksJobData,
  ActivityCleanupJobData,
  SessionCleanupJobData,
  ProjectMetricsJobData,
  ReportGenerationJobData,
  QueueStats,
  WeeklyUserStats,
} from '../interfaces';

/**
 * Queue service for managing background jobs and scheduled tasks
 *
 * Provides methods for:
 * - Scheduling task reminders
 * - Adding notification jobs
 * - Scheduling maintenance tasks
 * - Getting queue statistics
 * - Managing recurring jobs
 */
@Injectable()
export class QueueService implements OnModuleInit {
  private readonly logger = new Logger(QueueService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS)
    private readonly notificationQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.TASK_REMINDERS)
    private readonly taskReminderQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.ACTIVITY_CLEANUP)
    private readonly activityCleanupQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.PROJECT_STATISTICS)
    private readonly projectStatisticsQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.RECURRING_TASKS)
    private readonly recurringTasksQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.EMAIL)
    private readonly emailQueue: QueueType,

    @InjectQueue(QUEUE_NAMES.EXPORT)
    private readonly exportQueue: QueueType,

    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.logger.log('Queue service initialised - setting up recurring jobs');
    await this.setupRecurringJobs();
  }

  // ========================================
  // Email Jobs
  // ========================================

  /**
   * Add a general email job to the queue
   */
  async addEmailJob(data: {
    to: string;
    subject: string;
    template?: string;
    html?: string;
    text?: string;
    context?: Record<string, unknown>;
  }): Promise<void> {
    await this.emailQueue.add(JOB_TYPES.SEND_EMAIL, data, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    this.logger.debug(`Email job queued for ${data.to}`);
  }

  // ========================================
  // Task Reminder Jobs
  // ========================================

  /**
   * Schedule a task reminder notification
   */
  async scheduleTaskReminder(
    data: TaskReminderJobData,
    options: {
      delay?: number;
      scheduledFor?: Date;
    } = {},
  ): Promise<void> {
    const jobOptions: JobOptions = {
      delay: options.delay,
      ...(options.scheduledFor && {
        delay: options.scheduledFor.getTime() - Date.now(),
      }),
    };

    await this.taskReminderQueue.add(JOB_TYPES.TASK_REMINDER, data, jobOptions);

    this.logger.debug(
      `Scheduled task reminder for task ${data.taskId} (${data.reminderType})`,
    );
  }

  /**
   * Cancel a task reminder (e.g., when task is completed or deleted)
   */
  async cancelTaskReminder(taskId: string): Promise<void> {
    const jobs = await this.taskReminderQueue.getJobs(['waiting', 'delayed']);

    for (const job of jobs) {
      const jobData = job.data as TaskReminderJobData;
      if (jobData.taskId === taskId) {
        await job.remove();
        this.logger.debug(`Cancelled task reminder for task ${taskId}`);
      }
    }
  }

  // ========================================
  // Notification Jobs
  // ========================================

  /**
   * Add task due today notification job
   */
  async addTaskDueTodayNotification(data: TaskDueTodayJobData): Promise<void> {
    await this.notificationQueue.add(JOB_TYPES.TASK_DUE_TODAY, data);
    this.logger.debug(
      `Added due today notification for user ${data.userId} (${data.tasks.length} tasks)`,
    );
  }

  /**
   * Add overdue tasks notification job
   */
  async addOverdueTasksNotification(data: OverdueTasksJobData): Promise<void> {
    await this.notificationQueue.add(JOB_TYPES.TASK_OVERDUE, data);
    this.logger.debug(
      `Added overdue notification for user ${data.userId} (${data.tasks.length} tasks)`,
    );
  }

  // ========================================
  // Maintenance Jobs
  // ========================================

  /**
   * Schedule activity cleanup job
   */
  async scheduleActivityCleanup(data: ActivityCleanupJobData): Promise<void> {
    await this.activityCleanupQueue.add(JOB_TYPES.CLEANUP_OLD_ACTIVITIES, data);
    this.logger.debug(
      `Scheduled activity cleanup (retention: ${data.retentionDays} days)`,
    );
  }

  /**
   * Schedule session cleanup job
   */
  async scheduleSessionCleanup(data: SessionCleanupJobData): Promise<void> {
    await this.activityCleanupQueue.add(JOB_TYPES.CLEANUP_OLD_SESSIONS, data);
    this.logger.debug('Scheduled session cleanup');
  }

  // ========================================
  // Statistics Jobs
  // ========================================

  /**
   * Schedule project metrics calculation
   */
  async scheduleProjectMetricsCalculation(
    data: ProjectMetricsJobData,
  ): Promise<void> {
    await this.projectStatisticsQueue.add(
      JOB_TYPES.CALCULATE_PROJECT_METRICS,
      data,
    );
    this.logger.debug(
      `Scheduled project metrics calculation (type: ${data.metricsType})`,
    );
  }

  /**
   * Schedule report generation
   */
  async scheduleReportGeneration(data: ReportGenerationJobData): Promise<void> {
    await this.projectStatisticsQueue.add(JOB_TYPES.GENERATE_REPORTS, data);
    this.logger.debug(
      `Scheduled report generation (type: ${data.reportType}) for user ${data.userId}`,
    );
  }

  // ========================================
  // Queue Management
  // ========================================

  /**
   * Get statistics for all queues
   */
  async getQueueStatistics(): Promise<Record<string, QueueStats>> {
    const stats: Record<string, QueueStats> = {};

    const queues = {
      [QUEUE_NAMES.NOTIFICATIONS]: this.notificationQueue,
      [QUEUE_NAMES.TASK_REMINDERS]: this.taskReminderQueue,
      [QUEUE_NAMES.ACTIVITY_CLEANUP]: this.activityCleanupQueue,
      [QUEUE_NAMES.PROJECT_STATISTICS]: this.projectStatisticsQueue,
      [QUEUE_NAMES.RECURRING_TASKS]: this.recurringTasksQueue,
    };

    for (const [name, queue] of Object.entries(queues)) {
      const isPaused = await queue.isPaused();
      stats[name] = {
        waiting: await queue.getWaiting().then(jobs => jobs.length),
        active: await queue.getActive().then(jobs => jobs.length),
        completed: await queue.getCompleted().then(jobs => jobs.length),
        failed: await queue.getFailed().then(jobs => jobs.length),
        delayed: await queue.getDelayed().then(jobs => jobs.length),
        paused: isPaused ? 1 : 0,
      };
    }

    return stats;
  }

  /**
   * Clear all completed and failed jobs from all queues
   */
  async cleanupAllQueues(): Promise<void> {
    const queues = [
      this.notificationQueue,
      this.taskReminderQueue,
      this.activityCleanupQueue,
      this.projectStatisticsQueue,
      this.recurringTasksQueue,
    ];

    for (const queue of queues) {
      await queue.clean(24 * 60 * 60 * 1000, 'completed'); // Remove completed jobs older than 1 day
      await queue.clean(7 * 24 * 60 * 60 * 1000, 'failed'); // Remove failed jobs older than 7 days
    }

    this.logger.log('Cleaned up old jobs from all queues');
  }

  // ========================================
  // Recurring Jobs Setup
  // ========================================

  /**
   * Set up recurring jobs that run on schedules
   */
  private async setupRecurringJobs(): Promise<void> {
    // Add recurring jobs to their respective queues
    await this.activityCleanupQueue.add(
      JOB_TYPES.CLEANUP_OLD_ACTIVITIES,
      {
        timestamp: new Date(),
        retentionDays: 30,
        batchSize: 100,
      },
      {
        repeat: { cron: CRON_SCHEDULES.DAILY_MORNING },
        removeOnComplete: 5,
        removeOnFail: 2,
      },
    );

    await this.activityCleanupQueue.add(
      JOB_TYPES.CLEANUP_OLD_SESSIONS,
      {
        timestamp: new Date(),
        batchSize: 50,
      },
      {
        repeat: { cron: CRON_SCHEDULES.HOURLY },
        removeOnComplete: 5,
        removeOnFail: 2,
      },
    );

    await this.projectStatisticsQueue.add(
      JOB_TYPES.CALCULATE_PROJECT_METRICS,
      {
        timestamp: new Date(),
        metricsType: 'all',
      },
      {
        repeat: { cron: CRON_SCHEDULES.DAILY_EVENING },
        removeOnComplete: 5,
        removeOnFail: 2,
      },
    );

    await this.recurringTasksQueue.add(
      JOB_TYPES.GENERATE_RECURRING_TASKS,
      {
        timestamp: new Date(),
      },
      {
        repeat: { cron: CRON_SCHEDULES.HOURLY },
        removeOnComplete: 10,
        removeOnFail: 3,
      },
    );

    this.logger.log('Set up recurring jobs successfully');
  }

  // ========================================
  // Cron Jobs for Notifications
  // ========================================

  /**
   * Hourly job to send personalised task reminder notifications
   * Respects each user's reminder_hours_before preference
   */
  @Cron(CRON_SCHEDULES.HOURLY)
  async sendDueTodayNotifications(): Promise<void> {
    this.logger.log('Starting personalised task reminder notifications');

    try {
      const now = new Date();

      // Get all active users with their reminder preferences
      const usersWithPreferences = await this.prisma.user.findMany({
        where: {
          is_active: true,
          email_notifications_enabled: true,
          instant_task_assigned: true, // Only users who want task notifications
        },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          reminder_hours_before: true,
        },
      });

      this.logger.debug(
        `Found ${usersWithPreferences.length} users with reminder preferences`,
      );

      let totalTasksProcessed = 0;
      let totalUsersNotified = 0;

      // Process each user individually based on their reminder preference
      for (const user of usersWithPreferences) {
        const reminderHours = user.reminder_hours_before;

        // Calculate the time window when tasks should trigger reminders for this user
        // For example, if reminder_hours_before is 24, we look for tasks due 24 hours from now
        const reminderWindowStart = new Date(
          now.getTime() + (reminderHours - 1) * 60 * 60 * 1000,
        );
        const reminderWindowEnd = new Date(
          now.getTime() + reminderHours * 60 * 60 * 1000,
        );

        // Find tasks assigned to this user that are due within their reminder window
        const tasksNeedingReminders = await this.prisma.task.findMany({
          where: {
            assignee_id: user.id,
            due_date: {
              gte: reminderWindowStart,
              lte: reminderWindowEnd,
            },
            status: {
              not: 'COMPLETED',
            },
            is_archived: false,
          },
          include: {
            project: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        });

        if (tasksNeedingReminders.length > 0) {
          await this.addTaskDueTodayNotification({
            userId: user.id,
            timestamp: now,
            tasks: tasksNeedingReminders.map(task => ({
              id: task.id,
              title: task.title,
              projectId: task.project.id,
              projectName: task.project.name,
              dueDate: task.due_date!,
            })),
          });

          totalTasksProcessed += tasksNeedingReminders.length;
          totalUsersNotified++;

          this.logger.debug(
            `Sent ${tasksNeedingReminders.length} task reminders to user ${user.id} (${reminderHours}h before due)`,
          );
        }
      }

      this.logger.log(
        `Sent personalised task reminders to ${totalUsersNotified} users for ${totalTasksProcessed} tasks`,
      );
    } catch (error) {
      this.logger.error(
        'Failed to send personalised task reminder notifications',
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Daily job to send overdue task notifications
   */
  @Cron(CRON_SCHEDULES.DAILY_EVENING)
  async sendOverdueNotifications(): Promise<void> {
    this.logger.log('Starting daily overdue notifications');

    try {
      const now = new Date();

      // Find all overdue tasks
      const overdueTasks = await this.prisma.task.findMany({
        where: {
          due_date: {
            lt: now,
          },
          status: {
            not: 'COMPLETED',
          },
          is_archived: false,
          assignee_id: {
            not: null,
          },
        },
        include: {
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

      // Group tasks by assignee and calculate days past due
      const tasksByUser = overdueTasks.reduce(
        (acc, task) => {
          if (!task.assignee || !task.due_date) return acc;

          const userId = task.assignee.id;
          if (!acc[userId]) {
            acc[userId] = [];
          }

          const daysPastDue = Math.floor(
            (now.getTime() - task.due_date.getTime()) / (1000 * 60 * 60 * 24),
          );

          acc[userId].push({
            id: task.id,
            title: task.title,
            projectId: task.project.id,
            projectName: task.project.name,
            dueDate: task.due_date,
            daysPastDue,
          });

          return acc;
        },
        {} as Record<
          string,
          Array<{
            id: string;
            title: string;
            projectId: string;
            projectName: string;
            dueDate: Date;
            daysPastDue: number;
          }>
        >,
      );

      // Send notifications for each user
      for (const [userId, tasks] of Object.entries(tasksByUser)) {
        await this.addOverdueTasksNotification({
          userId,
          timestamp: new Date(),
          tasks,
        });
      }

      this.logger.log(
        `Sent overdue notifications to ${Object.keys(tasksByUser).length} users for ${overdueTasks.length} tasks`,
      );
    } catch (error) {
      this.logger.error(
        'Failed to send overdue notifications',
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Job to send daily summary emails at user's preferred time
   * Runs every 15 minutes to check if any users need daily summaries
   */
  @Cron(CRON_SCHEDULES.EVERY_15_MINUTES)
  async sendDailySummaries(): Promise<void> {
    this.logger.debug('Checking for daily summary emails to send');

    try {
      const now = new Date();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();

      // Format current time as HH:MM for comparison with user preferences
      const currentTime = `${currentHour.toString().padStart(2, '0')}:${Math.floor(currentMinute / 15) * 15}`;

      // Find users who should receive daily summaries at this time
      // We check for 15-minute windows to accommodate the cron schedule
      const timeWindows = [
        currentTime,
        `${currentHour.toString().padStart(2, '0')}:${(Math.floor(currentMinute / 15) * 15 + 15) % 60}`,
      ];

      const users = await this.prisma.user.findMany({
        where: {
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'DAILY',
          daily_summary_time: {
            in: timeWindows,
          },
        },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          daily_summary_time: true,
        },
      });

      if (users.length === 0) {
        this.logger.debug(`No users found for daily summary at ${currentTime}`);
        return;
      }

      this.logger.log(
        `Found ${users.length} users for daily summary at ${currentTime}`,
      );

      // Calculate date range for the previous day
      const dayEnd = new Date();
      dayEnd.setHours(23, 59, 59, 999);
      dayEnd.setDate(dayEnd.getDate() - 1); // Previous day

      const dayStart = new Date(dayEnd);
      dayStart.setHours(0, 0, 0, 0);

      // Process each user
      for (const user of users) {
        // Get user's daily statistics
        const stats = await this.getUserDailyStats(user.id, dayStart, dayEnd);

        if (stats.hasActivity) {
          // Queue the email job
          await this.emailQueue.add(
            JOB_TYPES.SEND_DAILY_SUMMARY_EMAIL,
            {
              userId: user.id,
              recipientEmail: user.email,
              recipientName:
                `${user.first_name || ''} ${user.last_name || ''}`.trim(),
              dayStart,
              dayEnd,
              timestamp: new Date(),
              summary: stats,
            },
            {
              attempts: 3,
              backoff: {
                type: 'exponential',
                delay: 2000,
              },
            },
          );

          this.logger.debug(
            `Queued daily summary for user ${user.id} at ${user.daily_summary_time}`,
          );
        } else {
          this.logger.debug(
            `No activity for user ${user.id}, skipping daily summary`,
          );
        }
      }

      this.logger.log(
        `Daily summary emails processed for ${users.length} users`,
      );
    } catch (error) {
      this.logger.error(
        'Failed to send daily summary emails',
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Weekly job to send summary emails
   */
  @Cron(CRON_SCHEDULES.WEEKLY)
  async sendWeeklySummary(): Promise<void> {
    this.logger.log('Starting weekly summary emails');

    try {
      // Calculate date range for the past week
      const weekEnd = new Date();
      weekEnd.setHours(23, 59, 59, 999);
      const weekStart = new Date(weekEnd);
      weekStart.setDate(weekStart.getDate() - 7);
      weekStart.setHours(0, 0, 0, 0);

      // Get all active users with weekly notifications enabled
      const users = await this.prisma.user.findMany({
        where: {
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'WEEKLY',
        },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
        },
      });

      this.logger.log(`Found ${users.length} users for weekly summary`);

      // Process each user
      for (const user of users) {
        // Get user's task statistics for the week
        const stats = await this.getUserWeeklyStats(
          user.id,
          weekStart,
          weekEnd,
        );

        if (stats.hasActivity) {
          // Queue the email job
          await this.emailQueue.add(
            JOB_TYPES.SEND_WEEKLY_SUMMARY_EMAIL,
            {
              userId: user.id,
              recipientEmail: user.email,
              recipientName:
                `${user.first_name || ''} ${user.last_name || ''}`.trim(),
              weekStart,
              weekEnd,
              timestamp: new Date(),
              summary: stats,
            },
            {
              attempts: 3,
              backoff: {
                type: 'exponential',
                delay: 2000,
              },
            },
          );

          this.logger.debug(`Queued weekly summary for user ${user.id}`);
        }
      }

      this.logger.log(`Weekly summary emails queued for ${users.length} users`);
    } catch (error) {
      this.logger.error(
        'Failed to send weekly summary emails',
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Get weekly statistics for a user
   */
  private async getUserWeeklyStats(
    userId: string,
    weekStart: Date,
    weekEnd: Date,
  ): Promise<WeeklyUserStats> {
    // Get tasks completed this week
    const tasksCompleted = await this.prisma.task.count({
      where: {
        OR: [{ assignee_id: userId }, { creator_id: userId }],
        status: 'COMPLETED',
        completed_at: {
          gte: weekStart,
          lte: weekEnd,
        },
      },
    });

    // Get tasks created this week
    const tasksCreated = await this.prisma.task.count({
      where: {
        creator_id: userId,
        created_at: {
          gte: weekStart,
          lte: weekEnd,
        },
      },
    });

    // Get active projects
    const activeProjects = await this.prisma.projectMember.findMany({
      where: {
        user_id: userId,
        project: {
          is_archived: false,
        },
      },
      include: {
        project: {
          include: {
            tasks: {
              where: {
                OR: [
                  {
                    created_at: {
                      gte: weekStart,
                      lte: weekEnd,
                    },
                  },
                  {
                    updated_at: {
                      gte: weekStart,
                      lte: weekEnd,
                    },
                  },
                ],
              },
              select: {
                id: true,
                status: true,
              },
            },
          },
        },
      },
    });

    // Calculate top projects
    const topProjects = activeProjects
      .map(member => ({
        name: member.project.name,
        tasksCompleted: member.project.tasks.filter(
          t => t.status === 'COMPLETED',
        ).length,
        tasksRemaining: member.project.tasks.filter(
          t => t.status !== 'COMPLETED',
        ).length,
      }))
      .filter(p => p.tasksCompleted > 0 || p.tasksRemaining > 0)
      .sort(
        (a, b) =>
          b.tasksCompleted +
          b.tasksRemaining -
          (a.tasksCompleted + a.tasksRemaining),
      )
      .slice(0, 5);

    // Get upcoming deadlines
    const upcomingTasks = await this.prisma.task.findMany({
      where: {
        assignee_id: userId,
        status: {
          not: 'COMPLETED',
        },
        due_date: {
          gte: weekEnd,
          lte: new Date(weekEnd.getTime() + 14 * 24 * 60 * 60 * 1000), // Next 2 weeks
        },
      },
      select: {
        title: true,
        due_date: true,
        project: {
          select: {
            name: true,
          },
        },
      },
      orderBy: {
        due_date: 'asc',
      },
      take: 10,
    });

    const upcomingDeadlines = upcomingTasks.map(task => ({
      taskTitle: task.title,
      projectName: task.project.name,
      dueDate: task.due_date!,
    }));

    // Calculate completion rate
    const totalTasks = await this.prisma.task.count({
      where: {
        assignee_id: userId,
        created_at: {
          gte: weekStart,
          lte: weekEnd,
        },
      },
    });

    const completionRate =
      totalTasks > 0 ? Math.round((tasksCompleted / totalTasks) * 100) : 0;

    return {
      hasActivity: tasksCompleted > 0 || tasksCreated > 0,
      tasksCompleted,
      tasksCreated,
      projectsActive: activeProjects.length,
      completionRate,
      topProjects,
      upcomingDeadlines,
    };
  }

  /**
   * Get daily statistics for a user
   */
  private async getUserDailyStats(
    userId: string,
    dayStart: Date,
    dayEnd: Date,
  ): Promise<{
    hasActivity: boolean;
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
  }> {
    // Get tasks completed during the day
    const tasksCompletedCount = await this.prisma.task.count({
      where: {
        OR: [{ assignee_id: userId }, { creator_id: userId }],
        status: 'COMPLETED',
        completed_at: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
    });

    // Get tasks assigned to the user during the day (new assignments)
    const newTasksAssignedCount = await this.prisma.task.count({
      where: {
        assignee_id: userId,
        created_at: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
    });

    // Get all tasks for this user with their details for the email
    const allUserTasks = await this.prisma.task.findMany({
      where: {
        assignee_id: userId,
        is_archived: false,
      },
      select: {
        id: true,
        title: true,
        status: true,
        due_date: true,
        project: {
          select: {
            name: true,
          },
        },
      },
      take: 50, // Limit to avoid too much data
    });

    // Calculate tasks due today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const tasksDueTodayCount = allUserTasks.filter(
      task =>
        task.due_date &&
        task.due_date >= today &&
        task.due_date < tomorrow &&
        task.status !== 'COMPLETED',
    ).length;

    // Calculate overdue tasks
    const tasksOverdueCount = allUserTasks.filter(
      task =>
        task.due_date && task.due_date < today && task.status !== 'COMPLETED',
    ).length;

    // Format tasks for the email template
    const formattedTasks = allUserTasks.map(task => ({
      id: task.id,
      title: task.title,
      status: task.status,
      projectName: task.project.name,
      dueDate: task.due_date || undefined,
    }));

    return {
      hasActivity:
        tasksCompletedCount > 0 ||
        newTasksAssignedCount > 0 ||
        tasksDueTodayCount > 0,
      tasksCompleted: tasksCompletedCount,
      tasksDueToday: tasksDueTodayCount,
      tasksOverdue: tasksOverdueCount,
      newTasksAssigned: newTasksAssignedCount,
      tasks: formattedTasks,
    };
  }
}
