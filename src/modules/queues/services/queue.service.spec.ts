import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { Queue, Job } from 'bull';

import { QueueService } from './queue.service';
import { PrismaService } from '@database';
import { QUEUE_NAMES, JOB_TYPES } from '../constants/queue.constants';
import type {
  TaskReminderJobData,
  TaskDueTodayJobData,
  OverdueTasksJobData,
  QueueStats,
} from '../interfaces';

// Proper type for mock jobs
type MockJob<T> = Partial<Job<T>> & {
  data: T;
  remove: jest.Mock;
};

describe('QueueService Integration', () => {
  let service: QueueService;
  let notificationQueue: jest.Mocked<Partial<Queue>>;
  let taskReminderQueue: jest.Mocked<Partial<Queue>>;
  let activityCleanupQueue: jest.Mocked<Partial<Queue>>;
  let projectStatisticsQueue: jest.Mocked<Partial<Queue>>;
  let recurringTasksQueue: jest.Mocked<Partial<Queue>>;
  let prismaService: jest.Mocked<PrismaService>;

  const createMockQueue = (): jest.Mocked<Partial<Queue>> => {
    return {
      add: jest.fn().mockResolvedValue({}),
      getJobs: jest.fn().mockResolvedValue([]),
      getWaiting: jest.fn().mockResolvedValue([]),
      getActive: jest.fn().mockResolvedValue([]),
      getCompleted: jest.fn().mockResolvedValue([]),
      getFailed: jest.fn().mockResolvedValue([]),
      getDelayed: jest.fn().mockResolvedValue([]),
      isPaused: jest.fn().mockResolvedValue(false),
      clean: jest.fn().mockResolvedValue(0),
      process: jest.fn(),
      on: jest.fn(),
      removeAllListeners: jest.fn(),
    } as jest.Mocked<Partial<Queue>>;
  };

  beforeEach(async () => {
    const mockNotificationQueue = createMockQueue();
    const mockTaskReminderQueue = createMockQueue();
    const mockActivityCleanupQueue = createMockQueue();
    const mockProjectStatisticsQueue = createMockQueue();
    const mockRecurringTasksQueue = createMockQueue();
    const mockEmailQueue = createMockQueue();
    const mockExportQueue = createMockQueue();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QueueService,
        {
          provide: getQueueToken(QUEUE_NAMES.NOTIFICATIONS),
          useValue: mockNotificationQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.TASK_REMINDERS),
          useValue: mockTaskReminderQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.ACTIVITY_CLEANUP),
          useValue: mockActivityCleanupQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.PROJECT_STATISTICS),
          useValue: mockProjectStatisticsQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.RECURRING_TASKS),
          useValue: mockRecurringTasksQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.EMAIL),
          useValue: mockEmailQueue,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.EXPORT),
          useValue: mockExportQueue,
        },
        {
          provide: PrismaService,
          useValue: {
            task: {
              findMany: jest.fn(),
              count: jest.fn(),
            },
            user: {
              findMany: jest.fn(),
            },
            projectMember: {
              findMany: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<QueueService>(QueueService);
    notificationQueue = module.get(getQueueToken(QUEUE_NAMES.NOTIFICATIONS));
    taskReminderQueue = module.get(getQueueToken(QUEUE_NAMES.TASK_REMINDERS));
    activityCleanupQueue = module.get(
      getQueueToken(QUEUE_NAMES.ACTIVITY_CLEANUP),
    );
    projectStatisticsQueue = module.get(
      getQueueToken(QUEUE_NAMES.PROJECT_STATISTICS),
    );
    recurringTasksQueue = module.get(
      getQueueToken(QUEUE_NAMES.RECURRING_TASKS),
    );
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Task Reminder Jobs', () => {
    it('should schedule task reminder with delay', async () => {
      const reminderData: TaskReminderJobData = {
        taskId: 'task-123',
        taskTitle: 'Test Task',
        projectId: 'project-123',
        assigneeId: 'user-123',
        dueDate: new Date(),
        reminderType: 'due-today',
        timestamp: new Date(),
      };

      const options = {
        delay: 3600000, // 1 hour
      };

      await service.scheduleTaskReminder(reminderData, options);

      const addMock = taskReminderQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.TASK_REMINDER,
        reminderData,
        {
          delay: 3600000,
        },
      );
    });

    it('should schedule task reminder for specific date', async () => {
      const reminderData: TaskReminderJobData = {
        taskId: 'task-123',
        taskTitle: 'Test Task',
        projectId: 'project-123',
        assigneeId: 'user-123',
        dueDate: new Date(),
        reminderType: 'upcoming',
        timestamp: new Date(),
      };

      const scheduledFor = new Date(Date.now() + 24 * 60 * 60 * 1000); // Tomorrow
      const options = { scheduledFor };

      await service.scheduleTaskReminder(reminderData, options);

      const addMock = taskReminderQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.TASK_REMINDER,
        reminderData,
        {
          delay: expect.any(Number) as number,
        },
      );
    });

    it('should cancel task reminders', async () => {
      const mockJobs: MockJob<TaskReminderJobData>[] = [
        {
          data: {
            taskId: 'task-123',
            taskTitle: 'Task 1',
            projectId: 'project-123',
            assigneeId: 'user-123',
            dueDate: new Date(),
            reminderType: 'due-today',
            timestamp: new Date(),
          },
          remove: jest.fn(),
        },
        {
          data: {
            taskId: 'task-456',
            taskTitle: 'Task 2',
            projectId: 'project-123',
            assigneeId: 'user-123',
            dueDate: new Date(),
            reminderType: 'due-today',
            timestamp: new Date(),
          },
          remove: jest.fn(),
        },
        {
          data: {
            taskId: 'task-123',
            taskTitle: 'Task 3',
            projectId: 'project-123',
            assigneeId: 'user-123',
            dueDate: new Date(),
            reminderType: 'upcoming',
            timestamp: new Date(),
          },
          remove: jest.fn(),
        },
      ];

      const getJobsMock = taskReminderQueue.getJobs as jest.Mock;
      getJobsMock.mockResolvedValue(mockJobs);

      await service.cancelTaskReminder('task-123');

      expect(getJobsMock).toHaveBeenCalledWith(['waiting', 'delayed']);
      expect(mockJobs[0]!.remove).toHaveBeenCalled();
      expect(mockJobs[2]!.remove).toHaveBeenCalled();
      expect(mockJobs[1]!.remove).not.toHaveBeenCalled();
    });
  });

  describe('Notification Jobs', () => {
    it('should add due today notification', async () => {
      const dueTodayData: TaskDueTodayJobData = {
        userId: 'user-123',
        timestamp: new Date(),
        tasks: [
          {
            id: 'task-1',
            title: 'Task 1',
            projectId: 'project-1',
            projectName: 'Project 1',
            dueDate: new Date(),
          },
        ],
      };

      await service.addTaskDueTodayNotification(dueTodayData);

      const addMock = notificationQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.TASK_DUE_TODAY,
        dueTodayData,
      );
    });

    it('should add overdue tasks notification', async () => {
      const overdueData: OverdueTasksJobData = {
        userId: 'user-123',
        timestamp: new Date(),
        tasks: [
          {
            id: 'task-1',
            title: 'Task 1',
            projectId: 'project-1',
            projectName: 'Project 1',
            dueDate: new Date(),
            daysPastDue: 2,
          },
        ],
      };

      await service.addOverdueTasksNotification(overdueData);

      const addMock = notificationQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(JOB_TYPES.TASK_OVERDUE, overdueData);
    });
  });

  describe('Queue Statistics', () => {
    it('should get queue statistics', async () => {
      const mockJobs: Job[] = [];

      (notificationQueue.getWaiting as jest.Mock).mockResolvedValue(
        new Array(5).fill(mockJobs[0]),
      );
      (notificationQueue.getActive as jest.Mock).mockResolvedValue(
        new Array(2).fill(mockJobs[0]),
      );
      (notificationQueue.getCompleted as jest.Mock).mockResolvedValue(
        new Array(10).fill(mockJobs[0]),
      );
      (notificationQueue.getFailed as jest.Mock).mockResolvedValue(
        new Array(1).fill(mockJobs[0]),
      );
      (notificationQueue.getDelayed as jest.Mock).mockResolvedValue(
        new Array(3).fill(mockJobs[0]),
      );
      (notificationQueue.isPaused as jest.Mock).mockResolvedValue(false);

      (taskReminderQueue.getWaiting as jest.Mock).mockResolvedValue([]);
      (taskReminderQueue.getActive as jest.Mock).mockResolvedValue([]);
      (taskReminderQueue.getCompleted as jest.Mock).mockResolvedValue([]);
      (taskReminderQueue.getFailed as jest.Mock).mockResolvedValue([]);
      (taskReminderQueue.getDelayed as jest.Mock).mockResolvedValue([]);
      (taskReminderQueue.isPaused as jest.Mock).mockResolvedValue(false);

      (activityCleanupQueue.getWaiting as jest.Mock).mockResolvedValue([]);
      (activityCleanupQueue.getActive as jest.Mock).mockResolvedValue([]);
      (activityCleanupQueue.getCompleted as jest.Mock).mockResolvedValue([]);
      (activityCleanupQueue.getFailed as jest.Mock).mockResolvedValue([]);
      (activityCleanupQueue.getDelayed as jest.Mock).mockResolvedValue([]);
      (activityCleanupQueue.isPaused as jest.Mock).mockResolvedValue(false);

      (projectStatisticsQueue.getWaiting as jest.Mock).mockResolvedValue([]);
      (projectStatisticsQueue.getActive as jest.Mock).mockResolvedValue([]);
      (projectStatisticsQueue.getCompleted as jest.Mock).mockResolvedValue([]);
      (projectStatisticsQueue.getFailed as jest.Mock).mockResolvedValue([]);
      (projectStatisticsQueue.getDelayed as jest.Mock).mockResolvedValue([]);
      (projectStatisticsQueue.isPaused as jest.Mock).mockResolvedValue(false);

      (recurringTasksQueue.getWaiting as jest.Mock).mockResolvedValue([]);
      (recurringTasksQueue.getActive as jest.Mock).mockResolvedValue([]);
      (recurringTasksQueue.getCompleted as jest.Mock).mockResolvedValue([]);
      (recurringTasksQueue.getFailed as jest.Mock).mockResolvedValue([]);
      (recurringTasksQueue.getDelayed as jest.Mock).mockResolvedValue([]);
      (recurringTasksQueue.isPaused as jest.Mock).mockResolvedValue(false);

      const stats = await service.getQueueStatistics();

      expect(stats).toEqual<Record<string, QueueStats>>({
        [QUEUE_NAMES.NOTIFICATIONS]: {
          waiting: 5,
          active: 2,
          completed: 10,
          failed: 1,
          delayed: 3,
          paused: 0,
        },
        [QUEUE_NAMES.TASK_REMINDERS]: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
          paused: 0,
        },
        [QUEUE_NAMES.ACTIVITY_CLEANUP]: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
          paused: 0,
        },
        [QUEUE_NAMES.PROJECT_STATISTICS]: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
          paused: 0,
        },
        [QUEUE_NAMES.RECURRING_TASKS]: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
          paused: 0,
        },
      });
    });

    it('should cleanup all queues', async () => {
      await service.cleanupAllQueues();

      const cleanMock1 = notificationQueue.clean as jest.Mock;
      const cleanMock2 = taskReminderQueue.clean as jest.Mock;
      const cleanMock3 = activityCleanupQueue.clean as jest.Mock;
      const cleanMock4 = projectStatisticsQueue.clean as jest.Mock;
      const cleanMock5 = recurringTasksQueue.clean as jest.Mock;

      expect(cleanMock1).toHaveBeenCalledWith(86400000, 'completed');
      expect(cleanMock1).toHaveBeenCalledWith(604800000, 'failed');
      expect(cleanMock2).toHaveBeenCalledWith(86400000, 'completed');
      expect(cleanMock2).toHaveBeenCalledWith(604800000, 'failed');
      expect(cleanMock3).toHaveBeenCalledWith(86400000, 'completed');
      expect(cleanMock3).toHaveBeenCalledWith(604800000, 'failed');
      expect(cleanMock4).toHaveBeenCalledWith(86400000, 'completed');
      expect(cleanMock4).toHaveBeenCalledWith(604800000, 'failed');
      expect(cleanMock5).toHaveBeenCalledWith(86400000, 'completed');
      expect(cleanMock5).toHaveBeenCalledWith(604800000, 'failed');
    });
  });

  describe('Cron Jobs', () => {
    it('should send personalised task reminders based on user preference', async () => {
      // Arrange
      const mockUsers = [
        {
          id: 'user-1',
          email: 'user1@example.com',
          first_name: 'John',
          last_name: 'Doe',
          reminder_hours_before: 24, // Wants reminders 24 hours before due
        },
        {
          id: 'user-2',
          email: 'user2@example.com',
          first_name: 'Jane',
          last_name: 'Smith',
          reminder_hours_before: 2, // Wants reminders 2 hours before due
        },
      ];

      const now = new Date();

      // Mock tasks for user-1 (24h reminder window)
      const tasksForUser1 = [
        {
          id: 'task-1',
          title: 'Task due in 24h',
          due_date: new Date(now.getTime() + 24 * 60 * 60 * 1000), // Due in 24 hours
          status: 'TODO',
          project: {
            id: 'project-1',
            name: 'Project Alpha',
          },
        },
      ];

      // Mock tasks for user-2 (2h reminder window) - no tasks in window
      const tasksForUser2: any[] = [];

      const mockedPrisma = jest.mocked(prismaService);

      // Mock user query
      (mockedPrisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      // Mock task queries - first call for user-1, second call for user-2
      (mockedPrisma.task.findMany as jest.Mock)
        .mockResolvedValueOnce(tasksForUser1)
        .mockResolvedValueOnce(tasksForUser2);

      // Act
      await service.sendDueTodayNotifications();

      // Assert
      expect(mockedPrisma.user.findMany).toHaveBeenCalledWith({
        where: {
          is_active: true,
          email_notifications_enabled: true,
          instant_task_assigned: true,
        },
        select: {
          id: true,
          email: true,
          first_name: true,
          last_name: true,
          reminder_hours_before: true,
        },
      });

      // Should find tasks for both users within their respective reminder windows
      expect(mockedPrisma.task.findMany).toHaveBeenCalledTimes(2);

      // Should send notification only for user-1 (who has tasks in reminder window)
      const addMock = notificationQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledTimes(1);

      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.TASK_DUE_TODAY,
        expect.objectContaining({
          userId: 'user-1',
          timestamp: expect.any(Date),
          tasks: expect.arrayContaining([
            expect.objectContaining({
              id: 'task-1',
              title: 'Task due in 24h',
              projectId: 'project-1',
              projectName: 'Project Alpha',
              dueDate: expect.any(Date),
            }),
          ]),
        }),
      );
    });

    it('should send overdue notifications for overdue tasks', async () => {
      const overdueTasks = [
        {
          id: 'task-1',
          title: 'Overdue Task 1',
          due_date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          status: 'IN_PROGRESS',
          assignee: {
            id: 'user-1',
            email: 'user1@example.com',
            first_name: 'John',
            last_name: 'Doe',
          },
          project: {
            id: 'project-1',
            name: 'Project 1',
          },
        },
      ];

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue(overdueTasks);

      await service.sendOverdueNotifications();

      expect(jest.mocked(prismaService.task.findMany)).toHaveBeenCalled();
      const addMock = notificationQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledTimes(1);
    });

    it('should send weekly summary emails for users with weekly notifications', async () => {
      // Arrange

      const mockUsers = [
        {
          id: 'user-1',
          email: 'user1@example.com',
          first_name: 'John',
          last_name: 'Doe',
        },
        {
          id: 'user-2',
          email: 'user2@example.com',
          first_name: 'Jane',
          last_name: 'Smith',
        },
      ];

      // Mock user queries
      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      // Mock task counts and project members for getUserWeeklyStats
      (mockedPrisma.task.count as jest.Mock)
        .mockResolvedValueOnce(5) // tasksCompleted for user-1
        .mockResolvedValueOnce(3) // tasksCreated for user-1
        .mockResolvedValueOnce(10) // totalTasks for user-1 completion rate
        .mockResolvedValueOnce(8) // tasksCompleted for user-2
        .mockResolvedValueOnce(2) // tasksCreated for user-2
        .mockResolvedValueOnce(15); // totalTasks for user-2 completion rate;

      // Mock project members
      const mockProjectMembers = [
        {
          project: {
            name: 'Project A',
            tasks: [
              { id: 'task-1', status: 'COMPLETED' },
              { id: 'task-2', status: 'TODO' },
            ],
          },
        },
      ];
      (mockedPrisma.projectMember.findMany as jest.Mock).mockResolvedValue(
        mockProjectMembers,
      );

      // Mock upcoming tasks
      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue([
        {
          title: 'Upcoming Task',
          due_date: new Date('2023-12-15T10:00:00.000Z'),
          project: { name: 'Project A' },
        },
      ]);

      // Mock email queue
      const emailQueue = {
        add: jest.fn().mockResolvedValue({}),
      };

      // Replace the email queue in the service

      (service as any).emailQueue = emailQueue;

      // Act
      await service.sendWeeklySummary();

      // Assert
      expect(mockedPrisma.user.findMany).toHaveBeenCalledWith({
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

      // Should queue email for users with activity
      expect(emailQueue.add).toHaveBeenCalledWith(
        JOB_TYPES.SEND_WEEKLY_SUMMARY_EMAIL,
        expect.objectContaining({
          userId: expect.any(String),

          recipientEmail: expect.any(String),

          recipientName: expect.any(String),

          summary: expect.objectContaining({
            hasActivity: true,

            tasksCompleted: expect.any(Number),

            tasksCreated: expect.any(Number),
          }),
        }),
        expect.objectContaining({
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        }),
      );
    });

    it('should not queue emails for users without activity in weekly summary', async () => {
      // Arrange
      const mockUsers = [
        {
          id: 'user-inactive',
          email: 'inactive@example.com',
          first_name: 'Inactive',
          last_name: 'User',
        },
      ];

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      // Mock no activity (0 tasks completed and created)
      (mockedPrisma.task.count as jest.Mock)
        .mockResolvedValueOnce(0) // tasksCompleted
        .mockResolvedValueOnce(0) // tasksCreated
        .mockResolvedValueOnce(0); // totalTasks

      (mockedPrisma.projectMember.findMany as jest.Mock).mockResolvedValue([]);
      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue([]);

      const emailQueue = { add: jest.fn().mockResolvedValue({}) };

      (service as any).emailQueue = emailQueue;

      // Act
      await service.sendWeeklySummary();

      // Assert - no emails should be queued for inactive users
      expect(emailQueue.add).not.toHaveBeenCalled();
    });

    it('should handle errors in sendDueTodayNotifications gracefully', async () => {
      // Arrange
      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      // Act & Assert - should not throw
      await expect(
        service.sendDueTodayNotifications(),
      ).resolves.toBeUndefined();
    });

    it('should handle errors in sendOverdueNotifications gracefully', async () => {
      // Arrange
      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      // Act & Assert - should not throw
      await expect(service.sendOverdueNotifications()).resolves.toBeUndefined();
    });

    it('should handle errors in sendWeeklySummary gracefully', async () => {
      // Arrange
      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      // Act & Assert - should not throw
      await expect(service.sendWeeklySummary()).resolves.toBeUndefined();
    });

    it('should send daily summary emails at user preferred times', async () => {
      // Arrange
      const mockUsers = [
        {
          id: 'user-1',
          email: 'user1@example.com',
          first_name: 'User',
          last_name: 'One',
          daily_summary_time: '09:00',
        },
        {
          id: 'user-2',
          email: 'user2@example.com',
          first_name: 'User',
          last_name: 'Two',
          daily_summary_time: '09:15',
        },
      ];

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      // Mock task counts and data for daily stats
      (mockedPrisma.task.count as jest.Mock)
        .mockResolvedValueOnce(3) // tasksCompletedCount for user-1
        .mockResolvedValueOnce(2) // newTasksAssignedCount for user-1
        .mockResolvedValueOnce(1) // tasksCompletedCount for user-2
        .mockResolvedValueOnce(0); // newTasksAssignedCount for user-2

      const mockTasks = [
        {
          id: 'task-1',
          title: 'Test Task 1',
          status: 'COMPLETED',
          due_date: new Date(),
          project: { name: 'Project A' },
        },
        {
          id: 'task-2',
          title: 'Test Task 2',
          status: 'TODO',
          due_date: new Date(Date.now() + 24 * 60 * 60 * 1000), // Tomorrow
          project: { name: 'Project B' },
        },
      ];

      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue(mockTasks);

      // Mock email queue
      const emailQueue = {
        add: jest.fn().mockResolvedValue({}),
      };

      (service as any).emailQueue = emailQueue;

      // Act
      await service.sendDailySummaries();

      // Assert
      expect(mockedPrisma.user.findMany).toHaveBeenCalledWith({
        where: {
          is_active: true,
          email_notifications_enabled: true,
          notification_frequency: 'DAILY',
          daily_summary_time: {
            in: expect.arrayContaining([
              expect.stringMatching(/^\d{2}:\d{2}$/), // HH:MM format
            ]),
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

      // Should queue daily summary emails for users with activity
      expect(emailQueue.add).toHaveBeenCalledWith(
        JOB_TYPES.SEND_DAILY_SUMMARY_EMAIL,
        expect.objectContaining({
          userId: expect.any(String),
          recipientEmail: expect.any(String),
          recipientName: expect.any(String),
          summary: expect.objectContaining({
            hasActivity: true,
            tasksCompleted: expect.any(Number),
            tasksDueToday: expect.any(Number),
            tasksOverdue: expect.any(Number),
            newTasksAssigned: expect.any(Number),
            tasks: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                title: expect.any(String),
                status: expect.any(String),
                projectName: expect.any(String),
              }),
            ]),
          }),
        }),
        expect.objectContaining({
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        }),
      );
    });

    it('should not queue daily emails for users without activity', async () => {
      // Arrange
      const mockUsers = [
        {
          id: 'user-inactive',
          email: 'inactive@example.com',
          first_name: 'Inactive',
          last_name: 'User',
          daily_summary_time: '09:00',
        },
      ];

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      // Mock no activity - all counts return 0
      (mockedPrisma.task.count as jest.Mock)
        .mockResolvedValueOnce(0) // tasksCompletedCount
        .mockResolvedValueOnce(0); // newTasksAssignedCount

      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue([]); // No tasks

      const emailQueue = {
        add: jest.fn().mockResolvedValue({}),
      };

      (service as any).emailQueue = emailQueue;

      // Act
      await service.sendDailySummaries();

      // Assert
      expect(emailQueue.add).not.toHaveBeenCalled();
    });

    it('should handle errors in sendDailySummaries gracefully', async () => {
      // Arrange
      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.user.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      // Act & Assert - should not throw
      await expect(service.sendDailySummaries()).resolves.toBeUndefined();
    });
  });

  describe('Maintenance Jobs', () => {
    it('should schedule activity cleanup job', async () => {
      // Arrange
      const cleanupData = {
        timestamp: new Date(),
        retentionDays: 30,
        batchSize: 100,
      };

      // Act
      await service.scheduleActivityCleanup(cleanupData);

      // Assert
      const addMock = activityCleanupQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.CLEANUP_OLD_ACTIVITIES,
        cleanupData,
      );
    });

    it('should schedule session cleanup job', async () => {
      // Arrange
      const cleanupData = {
        timestamp: new Date(),
        batchSize: 50,
      };

      // Act
      await service.scheduleSessionCleanup(cleanupData);

      // Assert
      const addMock = activityCleanupQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.CLEANUP_OLD_SESSIONS,
        cleanupData,
      );
    });
  });

  describe('Statistics Jobs', () => {
    it('should schedule project metrics calculation', async () => {
      // Arrange
      const metricsData = {
        timestamp: new Date(),
        projectId: 'project-123',
        metricsType: 'completion-rate' as const,
      };

      // Act
      await service.scheduleProjectMetricsCalculation(metricsData);

      // Assert
      const addMock = projectStatisticsQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.CALCULATE_PROJECT_METRICS,
        metricsData,
      );
    });

    it('should schedule report generation', async () => {
      // Arrange
      const reportData = {
        timestamp: new Date(),
        userId: 'user-123',
        reportType: 'project-summary' as const,
        dateRange: {
          startDate: new Date('2023-12-01'),
          endDate: new Date('2023-12-31'),
        },
        format: 'pdf' as const,
      };

      // Act
      await service.scheduleReportGeneration(reportData);

      // Assert
      const addMock = projectStatisticsQueue.add as jest.Mock;
      expect(addMock).toHaveBeenCalledWith(
        JOB_TYPES.GENERATE_REPORTS,
        reportData,
      );
    });
  });

  describe('Weekly Statistics Helper', () => {
    it('should calculate weekly user statistics correctly', async () => {
      // Arrange
      const userId = 'user-123';
      const weekStart = new Date('2023-12-04T00:00:00.000Z');
      const weekEnd = new Date('2023-12-11T23:59:59.999Z');

      const mockedPrisma = jest.mocked(prismaService);

      // Mock completed tasks
      (mockedPrisma.task.count as jest.Mock)
        .mockResolvedValueOnce(5) // tasksCompleted
        .mockResolvedValueOnce(3) // tasksCreated
        .mockResolvedValueOnce(10); // totalTasks for completion rate

      // Mock active projects with tasks
      const mockProjectMembers = [
        {
          project: {
            name: 'Active Project',
            tasks: [
              { id: 'task-1', status: 'COMPLETED' },
              { id: 'task-2', status: 'TODO' },
              { id: 'task-3', status: 'IN_PROGRESS' },
            ],
          },
        },
      ];
      (mockedPrisma.projectMember.findMany as jest.Mock).mockResolvedValue(
        mockProjectMembers,
      );

      // Mock upcoming tasks
      const mockUpcomingTasks = [
        {
          title: 'Upcoming Task 1',
          due_date: new Date('2023-12-15T10:00:00.000Z'),
          project: { name: 'Active Project' },
        },
        {
          title: 'Upcoming Task 2',
          due_date: new Date('2023-12-18T15:00:00.000Z'),
          project: { name: 'Active Project' },
        },
      ];
      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue(
        mockUpcomingTasks,
      );

      // Act - call the private method through sendWeeklySummary context

      const stats = await (service as any).getUserWeeklyStats(
        userId,
        weekStart,
        weekEnd,
      );

      // Assert
      expect(stats).toEqual({
        hasActivity: true,
        tasksCompleted: 5,
        tasksCreated: 3,
        projectsActive: 1,
        completionRate: 50, // 5/10 * 100
        topProjects: [
          {
            name: 'Active Project',
            tasksCompleted: 1,
            tasksRemaining: 2,
          },
        ],
        upcomingDeadlines: [
          {
            taskTitle: 'Upcoming Task 1',
            projectName: 'Active Project',
            dueDate: new Date('2023-12-15T10:00:00.000Z'),
          },
          {
            taskTitle: 'Upcoming Task 2',
            projectName: 'Active Project',
            dueDate: new Date('2023-12-18T15:00:00.000Z'),
          },
        ],
      });

      // Verify database queries
      expect(mockedPrisma.task.count).toHaveBeenCalledWith({
        where: {
          OR: [{ assignee_id: userId }, { creator_id: userId }],
          status: 'COMPLETED',
          completed_at: {
            gte: weekStart,
            lte: weekEnd,
          },
        },
      });
    });

    it('should return no activity when user has no tasks', async () => {
      // Arrange
      const userId = 'user-inactive';
      const weekStart = new Date('2023-12-04T00:00:00.000Z');
      const weekEnd = new Date('2023-12-11T23:59:59.999Z');

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.count as jest.Mock).mockResolvedValue(0);
      (mockedPrisma.projectMember.findMany as jest.Mock).mockResolvedValue([]);
      (mockedPrisma.task.findMany as jest.Mock).mockResolvedValue([]);

      // Act

      const stats = await (service as any).getUserWeeklyStats(
        userId,
        weekStart,
        weekEnd,
      );

      // Assert

      expect(stats.hasActivity).toBe(false);

      expect(stats.tasksCompleted).toBe(0);

      expect(stats.tasksCreated).toBe(0);

      expect(stats.completionRate).toBe(0);
    });
  });

  describe('Module Initialization', () => {
    it('should call setupRecurringJobs on module init', async () => {
      // Arrange - spy on the setupRecurringJobs method

      const setupRecurringJobsSpy = jest.spyOn(
        service as any,
        'setupRecurringJobs',
      );

      // Act
      await service.onModuleInit();

      // Assert
      expect(setupRecurringJobsSpy).toHaveBeenCalled();
    });

    it('should set up all recurring jobs with correct schedules', async () => {
      // Act - call setupRecurringJobs directly

      await (service as any).setupRecurringJobs();

      // Assert - verify all recurring jobs are added
      const cleanupAddMock = activityCleanupQueue.add as jest.Mock;
      const statisticsAddMock = projectStatisticsQueue.add as jest.Mock;
      const recurringAddMock = recurringTasksQueue.add as jest.Mock;

      // Activity cleanup jobs
      expect(cleanupAddMock).toHaveBeenCalledWith(
        JOB_TYPES.CLEANUP_OLD_ACTIVITIES,
        expect.objectContaining({
          retentionDays: 30,
          batchSize: 100,
        }),
        expect.objectContaining({
          repeat: { cron: '0 8 * * *' }, // DAILY_MORNING
        }),
      );

      expect(cleanupAddMock).toHaveBeenCalledWith(
        JOB_TYPES.CLEANUP_OLD_SESSIONS,
        expect.objectContaining({
          batchSize: 50,
        }),
        expect.objectContaining({
          repeat: { cron: '0 * * * *' }, // HOURLY
        }),
      );

      // Project statistics job
      expect(statisticsAddMock).toHaveBeenCalledWith(
        JOB_TYPES.CALCULATE_PROJECT_METRICS,
        expect.objectContaining({
          metricsType: 'all',
        }),
        expect.objectContaining({
          repeat: { cron: '0 18 * * *' }, // DAILY_EVENING
        }),
      );

      // Recurring tasks job
      expect(recurringAddMock).toHaveBeenCalledWith(
        JOB_TYPES.GENERATE_RECURRING_TASKS,
        expect.any(Object),
        expect.objectContaining({
          repeat: { cron: '0 * * * *' }, // HOURLY
        }),
      );
    });
  });
});
