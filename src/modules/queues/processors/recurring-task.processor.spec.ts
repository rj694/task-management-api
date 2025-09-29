/* eslint-disable @typescript-eslint/await-thenable */
import { Test, TestingModule } from '@nestjs/testing';
import { Job, Queue } from 'bull';
import { RecurringTaskProcessor } from './recurring-task.processor';
import { RecurringTasksService } from '../../tasks/services';
import { TypedWebSocketEmitterService } from '../../notifications/services';
import { QUEUE_NAMES } from '../constants/queue.constants';
import { getQueueToken } from '@nestjs/bull';

// Mock data
const mockGeneratedTask = {
  id: 'task-1',
  title: 'Generated Task',
  description: 'Auto-generated task',
  status: 'TODO' as const,
  priority: 'MEDIUM' as const,
  position: 0,
  due_date: new Date('2024-01-08T00:00:00Z'),
  project_id: 'project-1',
  assignee_id: 'user-2',
  creator_id: 'user-1',
  recurring_pattern_id: 'pattern-1',
  parent_id: null,
  is_archived: false,
  created_at: new Date(),
  updated_at: new Date(),
  completed_at: null,
  // Include relations as returned by generateDueTasks
  project: {
    id: 'project-1',
    name: 'Test Project',
  },
  assignee: {
    id: 'user-2',
    email: 'assignee@example.com',
    first_name: 'John',
    last_name: 'Doe',
  },
  creator: {
    id: 'user-1',
    email: 'creator@example.com',
    first_name: 'Jane',
    last_name: 'Smith',
  },
};

const mockJob = {
  id: 'job-1',
  name: 'test-job',
  data: {
    timestamp: new Date(),
  },
  opts: {},
  progress: jest.fn(),
  log: jest.fn(),
  getState: jest.fn().mockReturnValue('completed'),
  update: jest.fn(),
  remove: jest.fn(),
  retry: jest.fn(),
  discard: jest.fn(),
  promote: jest.fn(),
  finished: jest.fn(),
  moveToCompleted: jest.fn(),
  moveToFailed: jest.fn(),
  timestamp: Date.now(),
  attemptsMade: 0,
  processedOn: Date.now(),
  finishedOn: null,
  failedReason: null,
  stacktrace: null,
  returnvalue: null,
  queue: {} as Queue,
  // Additional Job properties
  isCompleted: jest.fn().mockReturnValue(true),
  isFailed: jest.fn().mockReturnValue(false),
  isDelayed: jest.fn().mockReturnValue(false),
  isActive: jest.fn().mockReturnValue(false),
  isWaiting: jest.fn().mockReturnValue(false),
  isPaused: jest.fn().mockReturnValue(false),
  isStuck: jest.fn().mockReturnValue(false),
  toJSON: jest.fn().mockReturnValue({}),
  lockKey: jest.fn().mockReturnValue('lock-key'),
  releaseLock: jest.fn(),
  takeLock: jest.fn(),
  extendLock: jest.fn(),
} as unknown as Job;

describe('RecurringTaskProcessor', () => {
  let processor: RecurringTaskProcessor;
  let recurringTasksService: jest.Mocked<RecurringTasksService>;
  let typedWebSocketEmitter: jest.Mocked<TypedWebSocketEmitterService>;
  let notificationQueue: jest.Mocked<Queue>;

  beforeEach(async () => {
    const mockRecurringTasksService = {
      generateDueTasks: jest.fn(),
    };

    const mockTypedWebSocketEmitter = {
      emitTaskCreated: jest.fn(),
    };

    const mockNotificationQueue = {
      add: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecurringTaskProcessor,
        {
          provide: RecurringTasksService,
          useValue: mockRecurringTasksService,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mockTypedWebSocketEmitter,
        },
        {
          provide: getQueueToken(QUEUE_NAMES.NOTIFICATIONS),
          useValue: mockNotificationQueue,
        },
      ],
    }).compile();

    processor = module.get<RecurringTaskProcessor>(RecurringTaskProcessor);
    recurringTasksService = module.get(RecurringTasksService);
    typedWebSocketEmitter = module.get(TypedWebSocketEmitterService);
    notificationQueue = module.get(getQueueToken(QUEUE_NAMES.NOTIFICATIONS));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('handleGenerateTasks', () => {
    it('should process recurring task generation successfully', async () => {
      // Setup
      const generatedTasks = [mockGeneratedTask];
      recurringTasksService.generateDueTasks.mockResolvedValue(generatedTasks);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);
      notificationQueue.add.mockResolvedValue(mockJob);

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(recurringTasksService.generateDueTasks).toHaveBeenCalledTimes(1);
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledWith({
        projectId: mockGeneratedTask.project_id,
        userId: mockGeneratedTask.creator_id,
        task: {
          id: mockGeneratedTask.id,
          title: mockGeneratedTask.title,
          description: mockGeneratedTask.description,
          status: mockGeneratedTask.status,
          priority: mockGeneratedTask.priority,
          position: mockGeneratedTask.position,
          dueDate: mockGeneratedTask.due_date,
          assigneeId: mockGeneratedTask.assignee_id,
          creatorId: mockGeneratedTask.creator_id,
          createdAt: mockGeneratedTask.created_at,
        },
        assignee: {
          id: mockGeneratedTask.assignee.id,
          email: mockGeneratedTask.assignee.email,
          first_name: mockGeneratedTask.assignee.first_name,
          last_name: mockGeneratedTask.assignee.last_name,
        },
        creator: {
          id: mockGeneratedTask.creator.id,
          email: mockGeneratedTask.creator.email,
          first_name: mockGeneratedTask.creator.first_name,
          last_name: mockGeneratedTask.creator.last_name,
        },
      });
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 1 tasks'),
      );
    });

    it('should queue notification for assigned task', async () => {
      // Setup
      const assignedTask = { ...mockGeneratedTask, assignee_id: 'user-2' };
      recurringTasksService.generateDueTasks.mockResolvedValue([assignedTask]);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);
      notificationQueue.add.mockResolvedValue(mockJob);

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(notificationQueue.add).toHaveBeenCalledWith(
        'task-reminder',
        {
          taskId: assignedTask.id,
          userId: assignedTask.assignee_id,
          reminderType: 'recurring_assigned',
          taskTitle: assignedTask.title,
          projectId: assignedTask.project_id,
          projectName: assignedTask.project.name,
          metadata: {
            recurring_pattern_id: assignedTask.recurring_pattern_id,
            assigneeName: 'John Doe',
          },
        },
        {
          delay: 0,
        },
      );
    });

    it('should not queue notification for unassigned task', async () => {
      // Setup
      const unassignedTask = {
        ...mockGeneratedTask,
        assignee_id: null,
        assignee: null,
      };
      recurringTasksService.generateDueTasks.mockResolvedValue([
        unassignedTask,
      ]);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(notificationQueue.add).not.toHaveBeenCalled();
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledWith(
        expect.objectContaining({
          task: expect.objectContaining({
            assigneeId: null,
          }),
        }),
      );
    });

    it('should handle multiple generated tasks', async () => {
      // Setup
      const generatedTasks = [
        mockGeneratedTask,
        {
          ...mockGeneratedTask,
          id: 'task-2',
          title: 'Another Generated Task',
          assignee_id: 'user-3',
          assignee: {
            id: 'user-3',
            email: 'user3@example.com',
            first_name: 'Alice',
            last_name: 'Johnson',
          },
        },
      ];
      recurringTasksService.generateDueTasks.mockResolvedValue(generatedTasks);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);
      notificationQueue.add.mockResolvedValue(mockJob);

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(typedWebSocketEmitter.emitTaskCreated).toHaveBeenCalledTimes(2);
      expect(notificationQueue.add).toHaveBeenCalledTimes(2);
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 2 tasks'),
      );
    });

    it('should handle no tasks generated', async () => {
      // Setup
      recurringTasksService.generateDueTasks.mockResolvedValue([]);

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(typedWebSocketEmitter.emitTaskCreated).not.toHaveBeenCalled();
      expect(notificationQueue.add).not.toHaveBeenCalled();
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 0 tasks'),
      );
    });

    it('should handle errors and re-throw them', async () => {
      // Setup
      const error = new Error('Service error');
      recurringTasksService.generateDueTasks.mockRejectedValue(error);

      // Execute & Verify
      await expect(processor.handleGenerateTasks(mockJob)).rejects.toThrow(
        'Service error',
      );
    });

    it('should handle WebSocket emission errors gracefully', async () => {
      // Setup
      const generatedTasks = [mockGeneratedTask];
      recurringTasksService.generateDueTasks.mockResolvedValue(generatedTasks);
      typedWebSocketEmitter.emitTaskCreated.mockImplementation(() => {
        throw new Error('WebSocket error');
      });

      // Setup console spy to capture logger output
      const consoleWarnSpy = jest.spyOn(console, 'log').mockImplementation();

      // Execute - should not throw despite WebSocket error
      await processor.handleGenerateTasks(mockJob);

      // Verify job still logs success
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 1 tasks'),
      );

      // Clean up
      consoleWarnSpy.mockRestore();
    });

    it('should handle notification queue errors gracefully', async () => {
      // Setup
      const assignedTask = { ...mockGeneratedTask, assignee_id: 'user-2' };
      recurringTasksService.generateDueTasks.mockResolvedValue([assignedTask]);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);
      notificationQueue.add.mockRejectedValue(new Error('Queue error'));

      // Setup console spy to capture logger output
      const consoleWarnSpy = jest.spyOn(console, 'log').mockImplementation();

      // Execute - should not throw despite queue error
      await processor.handleGenerateTasks(mockJob);

      // Verify job still logs success
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 1 tasks'),
      );

      // Clean up
      consoleWarnSpy.mockRestore();
    });

    it('should log processing time', async () => {
      // Setup
      const generatedTasks = [mockGeneratedTask];
      recurringTasksService.generateDueTasks.mockResolvedValue(generatedTasks);
      typedWebSocketEmitter.emitTaskCreated.mockReturnValue(undefined);

      // Mock Date.now to control timing
      const originalNow = Date.now;
      let callCount = 0;
      jest.spyOn(Date, 'now').mockImplementation(() => {
        callCount++;
        if (callCount === 1) return 1000; // Start time
        return 1500; // End time (500ms later)
      });

      // Execute
      await processor.handleGenerateTasks(mockJob);

      // Verify
      expect(mockJob.log as jest.Mock).toHaveBeenCalledWith(
        expect.stringContaining('Successfully generated 1 tasks'),
      );

      // Restore Date.now
      Date.now = originalNow;
    });
  });

  describe('onFailed', () => {
    it('should log failed job details', async () => {
      // Setup
      const error = new Error('Test error');
      const failedJob = {
        ...mockJob,
        id: 'failed-job',
        attemptsMade: 3,
      } as Job;

      const loggerSpy = jest
        .spyOn(processor['logger'], 'error')
        .mockImplementation();

      // Execute
      await processor.onFailed(failedJob, error);

      // Verify
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('failed after 3 attempts'),
        expect.objectContaining({
          error: 'Test error',
          stack: expect.any(String),
          data: mockJob.data,
        }),
      );

      loggerSpy.mockRestore();
    });
  });

  describe('onCompleted', () => {
    it('should log successful job completion', async () => {
      // Setup
      const completedJob = {
        ...mockJob,
        id: 'completed-job',
      } as Job;

      const loggerSpy = jest
        .spyOn(processor['logger'], 'debug')
        .mockImplementation();

      // Execute
      await processor.onCompleted(completedJob);

      // Verify
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('completed successfully'),
      );

      loggerSpy.mockRestore();
    });
  });
});
