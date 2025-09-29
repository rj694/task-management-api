import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { TasksService } from './tasks.service';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { TypedWebSocketEmitterService } from '../../notifications';
import { TaskQueryBuilderService } from './task-query-builder.service';
import type {
  BulkTaskUpdateDto,
  BulkTaskDeleteDto,
  DuplicateTaskDto,
} from '../dto';

// Mock data
const mockUser = {
  id: 'user-123',
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'User',
  username: null,
};

const mockProject = {
  id: 'project-123',
  name: 'Test Project',
  color: '#blue',
  owner_id: 'user-123',
};

const mockTask = {
  id: 'task-123',
  title: 'Test Task',
  description: 'Test description',
  status: 'TODO',
  priority: 'MEDIUM',
  due_date: null,
  position: 1,
  project_id: 'project-123',
  creator_id: 'user-123',
  assignee_id: null,
  is_archived: false,
  created_at: new Date(),
  updated_at: new Date(),
  project: mockProject,
  creator: mockUser,
  assignee: null,
  _count: { comments: 0, tags: 0 },
};

describe('TasksService - Bulk Operations', () => {
  let service: TasksService;
  let prismaService: jest.Mocked<PrismaService>;
  let activityLoggingService: jest.Mocked<ActivityLoggingService>;
  let webSocketService: jest.Mocked<TypedWebSocketEmitterService>;

  beforeEach(async () => {
    const mockPrismaService = {
      task: {
        findMany: jest.fn() as jest.MockedFunction<any>,
        findUnique: jest.fn() as jest.MockedFunction<any>,
        findFirst: jest.fn() as jest.MockedFunction<any>,
        create: jest.fn() as jest.MockedFunction<any>,
        update: jest.fn() as jest.MockedFunction<any>,
        delete: jest.fn() as jest.MockedFunction<any>,
        count: jest.fn() as jest.MockedFunction<any>,
      },
      project: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      projectMember: {
        findUnique: jest.fn(),
      },
      taskTag: {
        createMany: jest.fn(),
      },
      taskComment: {
        createMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const mockActivityLoggingService = {
      logActivity: jest.fn(),
      logEntityChange: jest.fn(),
      createEntitySnapshot: jest.fn(),
    };

    const mockWebSocketService = {
      emitTaskCreated: jest.fn(),
      emitTaskUpdated: jest.fn(),
      emitTaskDeleted: jest.fn(),
    };

    const mockQueryBuilderService = {
      buildFilterQuery: jest.fn(),
      calculatePaginationMeta: jest.fn(),
      getAppliedFiltersSummary: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: mockPrismaService },
        {
          provide: ActivityLoggingService,
          useValue: mockActivityLoggingService,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mockWebSocketService,
        },
        { provide: TaskQueryBuilderService, useValue: mockQueryBuilderService },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
    prismaService = module.get(PrismaService);
    activityLoggingService = module.get(ActivityLoggingService);
    webSocketService = module.get(TypedWebSocketEmitterService);
  });

  describe('bulkUpdate', () => {
    it('should successfully update multiple tasks', async () => {
      const bulkUpdateDto: BulkTaskUpdateDto = {
        updates: [
          {
            taskId: 'task-1',
            updateData: { status: 'IN_PROGRESS', priority: 'HIGH' },
          },
          {
            taskId: 'task-2',
            updateData: { status: 'COMPLETED' },
          },
        ],
      };

      // Mock project access check
      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(true);

      // Mock task existence checks
      (prismaService.task.findFirst as jest.MockedFunction<any>)
        .mockResolvedValueOnce({ ...mockTask, id: 'task-1' } as any)
        .mockResolvedValueOnce({ ...mockTask, id: 'task-2' } as any);

      // Mock the update method calls
      jest
        .spyOn(service, 'update')
        .mockResolvedValueOnce(mockTask as any)
        .mockResolvedValueOnce(mockTask as any);

      const result = await service.bulkUpdate(
        'user-123',
        'project-123',
        bulkUpdateDto,
      );

      expect(result.totalProcessed).toBe(2);
      expect(result.successCount).toBe(2);
      expect(result.failureCount).toBe(0);
      expect(result.results).toHaveLength(2);
      expect(result.results[0]).toBeDefined();
      expect(result.results[1]).toBeDefined();
      expect(result.results[0]!.success).toBe(true);
      expect(result.results[1]!.success).toBe(true);
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TASK_UPDATED',
          description: 'Bulk updated 2 tasks',
        }),
      );
    });

    it('should handle partial failures in bulk update', async () => {
      const bulkUpdateDto: BulkTaskUpdateDto = {
        updates: [
          {
            taskId: 'task-1',
            updateData: { status: 'IN_PROGRESS' },
          },
          {
            taskId: 'non-existent',
            updateData: { status: 'COMPLETED' },
          },
        ],
      };

      // Mock project access check
      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(true);

      // Mock task existence checks
      (prismaService.task.findFirst as jest.MockedFunction<any>)
        .mockResolvedValueOnce({ ...mockTask, id: 'task-1' } as any)
        .mockResolvedValueOnce(null); // Non-existent task

      jest.spyOn(service, 'update').mockResolvedValueOnce(mockTask as any);

      const result = await service.bulkUpdate(
        'user-123',
        'project-123',
        bulkUpdateDto,
      );

      expect(result.totalProcessed).toBe(2);
      expect(result.successCount).toBe(1);
      expect(result.failureCount).toBe(1);
      expect(result.results[0]).toBeDefined();
      expect(result.results[1]).toBeDefined();
      expect(result.results[0]!.success).toBe(true);
      expect(result.results[1]!.success).toBe(false);
      expect(result.results[1]!.error).toBe('Task not found or not accessible');
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      const bulkUpdateDto: BulkTaskUpdateDto = {
        updates: [{ taskId: 'task-1', updateData: { status: 'COMPLETED' } }],
      };

      // Mock no project access
      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(false);

      await expect(
        service.bulkUpdate('user-123', 'project-123', bulkUpdateDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('bulkDelete', () => {
    it('should successfully delete multiple tasks', async () => {
      const bulkDeleteDto: BulkTaskDeleteDto = {
        taskIds: ['task-1', 'task-2'],
      };

      // Mock project access check
      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(true);

      // Mock task existence checks
      (prismaService.task.findFirst as jest.MockedFunction<any>)
        .mockResolvedValueOnce({ id: 'task-1', title: 'Task 1' } as any)
        .mockResolvedValueOnce({ id: 'task-2', title: 'Task 2' } as any);

      // Mock the hardDelete method calls
      jest
        .spyOn(service, 'hardDelete')
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);

      const result = await service.bulkDelete(
        'user-123',
        'project-123',
        bulkDeleteDto,
      );

      expect(result.totalProcessed).toBe(2);
      expect(result.successCount).toBe(2);
      expect(result.failureCount).toBe(0);
      expect(result.results).toHaveLength(2);
      expect(result.results[0]).toBeDefined();
      expect(result.results[1]).toBeDefined();
      expect(result.results[0]!.success).toBe(true);
      expect(result.results[1]!.success).toBe(true);
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TASK_DELETED',
          description: 'Bulk deleted 2 tasks',
        }),
      );
    });

    it('should handle partial failures in bulk delete', async () => {
      const bulkDeleteDto: BulkTaskDeleteDto = {
        taskIds: ['task-1', 'non-existent'],
      };

      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(true);

      (prismaService.task.findFirst as jest.MockedFunction<any>)
        .mockResolvedValueOnce({ id: 'task-1', title: 'Task 1' } as any)
        .mockResolvedValueOnce(null); // Non-existent task

      jest.spyOn(service, 'hardDelete').mockResolvedValueOnce(undefined);

      const result = await service.bulkDelete(
        'user-123',
        'project-123',
        bulkDeleteDto,
      );

      expect(result.totalProcessed).toBe(2);
      expect(result.successCount).toBe(1);
      expect(result.failureCount).toBe(1);
      expect(result.results[0]).toBeDefined();
      expect(result.results[1]).toBeDefined();
      expect(result.results[0]!.success).toBe(true);
      expect(result.results[1]!.success).toBe(false);
      expect(result.results[1]!.error).toBe('Task not found or not accessible');
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      const bulkDeleteDto: BulkTaskDeleteDto = {
        taskIds: ['task-1'],
      };

      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(false);

      await expect(
        service.bulkDelete('user-123', 'project-123', bulkDeleteDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('duplicate', () => {
    it('should successfully duplicate a task with default options', async () => {
      const duplicateDto: DuplicateTaskDto = {};

      const originalTaskWithIncludes = {
        ...mockTask,
        tags: [],
        comments: [],
      };

      (
        prismaService.task.findUnique as jest.MockedFunction<any>
      ).mockResolvedValue(originalTaskWithIncludes as any);
      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(true);

      const duplicatedTask = {
        ...mockTask,
        id: 'task-duplicate',
        title: 'Test Task (Copy)',
        status: 'TODO',
        due_date: null,
        position: 1.1,
      };

      (
        prismaService.$transaction as jest.MockedFunction<any>
      ).mockImplementation(async (callback: any) => {
        const mockTx = {
          task: {
            create: jest.fn().mockResolvedValue(duplicatedTask),
          },
          taskTag: {
            createMany: jest.fn(),
          },
          taskComment: {
            createMany: jest.fn(),
          },
          // Include all other required Prisma models as no-op mocks
          user: {},
          project: {},
          projectMember: {},
          activity: {},
          tag: {},
          taskAttachment: {},
          taskDependency: {},
          taskTemplate: {},
          recurringTaskPattern: {},
          refreshToken: {},
          emailVerificationToken: {},
          oAuthAccount: {},
          loginAttempt: {},
          $executeRaw: jest.fn(),
          $executeRawUnsafe: jest.fn(),
          $queryRaw: jest.fn(),
          $queryRawUnsafe: jest.fn(),
        } as any;
        return callback(mockTx);
      });

      jest
        .spyOn(service as any, 'formatTaskWithDetails')
        .mockReturnValue(duplicatedTask);

      const result = await service.duplicate(
        'task-123',
        'user-123',
        duplicateDto,
      );

      expect(result).toEqual(duplicatedTask);
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TASK_CREATED',
          description: expect.stringContaining('Duplicated task'),
        }),
      );
      expect(webSocketService.emitTaskCreated).toHaveBeenCalled();
    });

    it('should duplicate task with custom options', async () => {
      const duplicateDto: DuplicateTaskDto = {
        title: 'Custom Copy Title',
        description: 'Custom description',
        assigneeId: 'user-456',
        position: 5,
        copyTags: true,
        copyComments: false,
      };

      const originalTaskWithIncludes = {
        ...mockTask,
        tags: [{ tag_id: 'tag-1' }, { tag_id: 'tag-2' }],
        comments: [
          {
            id: 'comment-1',
            user_id: 'user-123',
            content: 'Test comment',
            user: mockUser,
          },
        ],
      };

      (
        prismaService.task.findUnique as jest.MockedFunction<any>
      ).mockResolvedValue(originalTaskWithIncludes as any);
      jest
        .spyOn(service as any, 'checkProjectAccess')
        .mockResolvedValueOnce(true) // Project access
        .mockResolvedValueOnce(true); // Assignee access

      const duplicatedTask = {
        ...mockTask,
        id: 'task-duplicate',
        title: 'Custom Copy Title',
        description: 'Custom description',
        assignee_id: 'user-456',
        position: 5,
      };

      prismaService.$transaction.mockImplementation(async callback => {
        const mockTx = {
          task: {
            create: jest.fn().mockResolvedValue(duplicatedTask),
          },
          taskTag: {
            createMany: jest.fn().mockResolvedValue({ count: 2 }),
          },
          taskComment: {
            createMany: jest.fn(),
          },
          // Include all other required Prisma models as no-op mocks
          user: {},
          project: {},
          projectMember: {},
          activity: {},
          tag: {},
          taskAttachment: {},
          taskDependency: {},
          taskTemplate: {},
          recurringTaskPattern: {},
          refreshToken: {},
          emailVerificationToken: {},
          oAuthAccount: {},
          loginAttempt: {},
          $executeRaw: jest.fn(),
          $executeRawUnsafe: jest.fn(),
          $queryRaw: jest.fn(),
          $queryRawUnsafe: jest.fn(),
        } as any;
        return callback(mockTx);
      });

      jest
        .spyOn(service as any, 'formatTaskWithDetails')
        .mockReturnValue(duplicatedTask);

      const result = await service.duplicate(
        'task-123',
        'user-123',
        duplicateDto,
      );

      expect(result).toEqual(duplicatedTask);
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            copyTags: true,
            copyComments: false,
          }),
        }),
      );
    });

    it('should throw BadRequestException when assignee is not a project member', async () => {
      const duplicateDto: DuplicateTaskDto = {
        assigneeId: 'non-member-user',
      };

      (
        prismaService.task.findUnique as jest.MockedFunction<any>
      ).mockResolvedValue({
        ...mockTask,
        tags: [],
        comments: [],
      } as any);

      jest
        .spyOn(service as any, 'checkProjectAccess')
        .mockResolvedValueOnce(true) // Project access
        .mockResolvedValueOnce(false); // Assignee access

      await expect(
        service.duplicate('task-123', 'user-123', duplicateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when original task does not exist', async () => {
      (
        prismaService.task.findUnique as jest.MockedFunction<any>
      ).mockResolvedValue(null);

      await expect(
        service.duplicate('non-existent', 'user-123', {}),
      ).rejects.toThrow('Task not found');
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      (
        prismaService.task.findUnique as jest.MockedFunction<any>
      ).mockResolvedValue({
        ...mockTask,
        tags: [],
        comments: [],
      } as any);

      jest.spyOn(service as any, 'checkProjectAccess').mockResolvedValue(false);

      await expect(
        service.duplicate('task-123', 'user-123', {}),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
