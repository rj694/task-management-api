import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { Job } from 'bull';

import { NotificationProcessor } from './notification.processor';
import { PrismaService } from '@database';
import { TypedWebSocketEmitterService } from '../../notifications';
import { QUEUE_NAMES } from '../constants/queue.constants';
import type {
  TaskReminderJobData,
  TaskDueTodayJobData,
  OverdueTasksJobData,
} from '../interfaces';

describe('NotificationProcessor', () => {
  let processor: NotificationProcessor;
  let prismaService: jest.Mocked<PrismaService>;
  let typedWebSocketEmitter: jest.Mocked<TypedWebSocketEmitterService>;

  const mockLogger = {
    log: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationProcessor,
        {
          provide: PrismaService,
          useValue: {
            task: {
              findUnique: jest.fn(),
            },
            user: {
              findUnique: jest.fn(),
            },
          },
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: {
            emitUserActivity: jest.fn(),
          },
        },
        {
          provide: getQueueToken(QUEUE_NAMES.EMAIL),
          useValue: {
            add: jest.fn().mockResolvedValue({}),
          },
        },
      ],
    }).compile();

    processor = module.get<NotificationProcessor>(NotificationProcessor);
    prismaService = module.get(PrismaService);
    typedWebSocketEmitter = module.get(TypedWebSocketEmitterService);

    // Mock the logger by replacing the instance property
    Object.defineProperty(processor, 'logger', {
      value: mockLogger,
      writable: true,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('processDueTodayNotifications', () => {
    const mockJobData: TaskDueTodayJobData = {
      userId: 'user-123',
      timestamp: new Date(),
      tasks: [
        {
          id: 'task-1',
          title: 'Test Task 1',
          projectId: 'project-1',
          projectName: 'Test Project',
          dueDate: new Date(),
        },
        {
          id: 'task-2',
          title: 'Test Task 2',
          projectId: 'project-1',
          projectName: 'Test Project',
          dueDate: new Date(),
        },
      ],
    };

    it('should process due today notifications successfully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<TaskDueTodayJobData>;

      const result = await processor.processDueTodayNotifications(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(2);
      expect(result.message).toBe(
        'Processed due today notifications for 2 tasks',
      );

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        userId: 'user-123',
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-due-today',
          taskCount: 2,
          tasks: [
            {
              id: 'task-1',
              title: 'Test Task 1',
              projectName: 'Test Project',
            },
            {
              id: 'task-2',
              title: 'Test Task 2',
              projectName: 'Test Project',
            },
          ],
        },
      });
    });

    it('should handle empty task list', async () => {
      const emptyJobData: TaskDueTodayJobData = {
        userId: 'user-123',
        timestamp: new Date(),
        tasks: [],
      };

      const mockJob = {
        data: emptyJobData,
      } as Job<TaskDueTodayJobData>;

      const result = await processor.processDueTodayNotifications(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(0);

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: '',
        userId: 'user-123',
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-due-today',
          taskCount: 0,
          tasks: [],
        },
      });
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<TaskDueTodayJobData>;

      (
        jest.mocked(typedWebSocketEmitter).emitUserActivity as jest.Mock
      ).mockImplementation(() => {
        throw new Error('WebSocket error');
      });

      const result = await processor.processDueTodayNotifications(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('WebSocket error');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to process due today notifications for user user-123',
        expect.any(String),
      );
    });
  });

  describe('processOverdueNotifications', () => {
    const mockJobData: OverdueTasksJobData = {
      userId: 'user-123',
      timestamp: new Date(),
      tasks: [
        {
          id: 'task-1',
          title: 'Overdue Task 1',
          projectId: 'project-1',
          projectName: 'Test Project',
          dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          daysPastDue: 2,
        },
        {
          id: 'task-2',
          title: 'Overdue Task 2',
          projectId: 'project-1',
          projectName: 'Test Project',
          dueDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
          daysPastDue: 5,
        },
      ],
    };

    it('should process overdue notifications successfully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<OverdueTasksJobData>;

      const result = await processor.processOverdueNotifications(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(2);
      expect(result.message).toBe(
        'Processed overdue notifications for 2 tasks',
      );

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledTimes(2);

      // Verify grouped by days past due
      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        userId: 'user-123',
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-overdue',
          daysPastDue: 2,
          taskCount: 1,
          tasks: [
            {
              id: 'task-1',
              title: 'Overdue Task 1',
              projectName: 'Test Project',
              daysPastDue: 2,
            },
          ],
        },
      });

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        userId: 'user-123',
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-overdue',
          daysPastDue: 5,
          taskCount: 1,
          tasks: [
            {
              id: 'task-2',
              title: 'Overdue Task 2',
              projectName: 'Test Project',
              daysPastDue: 5,
            },
          ],
        },
      });
    });

    it('should group tasks by days past due', async () => {
      const groupedJobData: OverdueTasksJobData = {
        userId: 'user-123',
        timestamp: new Date(),
        tasks: [
          {
            id: 'task-1',
            title: 'Task 1',
            projectId: 'project-1',
            projectName: 'Project',
            dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
            daysPastDue: 2,
          },
          {
            id: 'task-2',
            title: 'Task 2',
            projectId: 'project-1',
            projectName: 'Project',
            dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
            daysPastDue: 2,
          },
        ],
      };

      const mockJob = {
        data: groupedJobData,
      } as Job<OverdueTasksJobData>;

      const result = await processor.processOverdueNotifications(mockJob);

      expect(result.success).toBe(true);

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledTimes(1);
      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        userId: 'user-123',
        activityType: 'viewing_task',
        metadata: {
          notificationType: 'tasks-overdue',
          daysPastDue: 2,
          taskCount: 2,
          tasks: expect.arrayContaining([
            expect.objectContaining({ id: 'task-1' }),
            expect.objectContaining({ id: 'task-2' }),
          ]) as unknown[],
        },
      });
    });

    it('should handle empty task list', async () => {
      const emptyJobData: OverdueTasksJobData = {
        userId: 'user-123',
        timestamp: new Date(),
        tasks: [],
      };

      const mockJob = {
        data: emptyJobData,
      } as Job<OverdueTasksJobData>;

      const result = await processor.processOverdueNotifications(mockJob);

      expect(result.success).toBe(true);
      expect(result.processedCount).toBe(0);

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).not.toHaveBeenCalled();
    });

    it('should handle errors gracefully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<OverdueTasksJobData>;

      (typedWebSocketEmitter.emitUserActivity as jest.Mock).mockImplementation(
        () => {
          throw new Error('WebSocket error');
        },
      );

      const result = await processor.processOverdueNotifications(mockJob);

      expect(result.success).toBe(false);
      expect(result.error).toBe('WebSocket error');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to process overdue notifications for user user-123',
        expect.any(String),
      );
    });
  });

  describe('processTaskReminder', () => {
    const mockJobData: TaskReminderJobData = {
      taskId: 'task-123',
      taskTitle: 'Important Task',
      projectId: 'project-123',
      assigneeId: 'user-123',
      dueDate: new Date(),
      reminderType: 'due-today',
      timestamp: new Date(),
    };

    it('should process task reminder successfully', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<TaskReminderJobData>;

      const mockTask = {
        id: 'task-123',
        title: 'Important Task',
        status: 'IN_PROGRESS',
        is_archived: false,
        assignee: {
          id: 'user-123',
          email: 'user@example.com',
          first_name: 'Test',
          last_name: 'User',
        },
        project: {
          id: 'project-123',
          name: 'Test Project',
        },
      };

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findUnique as jest.Mock).mockResolvedValue(mockTask);

      const result = await processor.processTaskReminder(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Processed task reminder for Important Task');

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).toHaveBeenCalledWith({
        projectId: 'project-123',
        userId: 'user-123',
        activityType: 'viewing_task',
        taskId: 'task-123',
        metadata: {
          notificationType: 'task-reminder',
          reminderType: 'due-today',
          task: {
            id: 'task-123',
            title: 'Important Task',
            projectName: 'Test Project',
          },
        },
      });
    });

    it('should handle task not found', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<TaskReminderJobData>;

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await processor.processTaskReminder(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Task no longer needs reminder');

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).not.toHaveBeenCalled();
    });

    it('should handle completed tasks', async () => {
      const mockJob = {
        data: mockJobData,
      } as Job<TaskReminderJobData>;

      const completedTask = {
        id: 'task-123',
        title: 'Important Task',
        status: 'COMPLETED',
        is_archived: false,
        assignee: {
          id: 'user-123',
          email: 'user@example.com',
          first_name: 'Test',
          last_name: 'User',
        },
        project: {
          id: 'project-123',
          name: 'Test Project',
        },
      };

      const mockedPrisma = jest.mocked(prismaService);
      (mockedPrisma.task.findUnique as jest.Mock).mockResolvedValue(
        completedTask,
      );

      const result = await processor.processTaskReminder(mockJob);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Task no longer needs reminder');

      expect(
        jest.mocked(typedWebSocketEmitter.emitUserActivity),
      ).not.toHaveBeenCalled();
    });
  });
});
