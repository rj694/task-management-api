import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import {
  TypedWebSocketEmitterService,
  TransactionalWebSocketEmitterService,
} from '../../notifications/services';
import { TasksService, type TaskWithDetails } from './tasks.service';
import { TaskQueryBuilderService } from './task-query-builder.service';
import { TaskDependenciesService } from './task-dependencies.service';
import type { CreateTaskDto, UpdateTaskDto, AssignTaskDto } from '../dto';
import { TaskFilterDto } from '../dto';
import type { Task, User, Project, Priority, TaskStatus } from '@prisma/client';

describe('TasksService', () => {
  let service: TasksService;
  let prismaService: jest.Mocked<PrismaService>;
  let activityLoggingService: jest.Mocked<ActivityLoggingService>;
  let typedWebSocketEmitterService: jest.Mocked<TypedWebSocketEmitterService>;
  let transactionalWebSocketEmitterService: jest.Mocked<TransactionalWebSocketEmitterService>;

  // Extract mock functions to avoid unbound method warnings
  let mockTaskCreate: jest.MockedFunction<typeof prismaService.task.create>;
  let mockTaskFindMany: jest.MockedFunction<typeof prismaService.task.findMany>;
  let mockTaskFindUnique: jest.MockedFunction<
    typeof prismaService.task.findUnique
  >;
  let mockTaskFindFirst: jest.MockedFunction<
    typeof prismaService.task.findFirst
  >;
  let mockTaskUpdate: jest.MockedFunction<typeof prismaService.task.update>;
  let mockTaskDelete: jest.MockedFunction<typeof prismaService.task.delete>;
  let mockProjectFindFirst: jest.MockedFunction<
    typeof prismaService.project.findFirst
  >;

  // Mock data
  const mockUser: User = {
    id: 'user-1',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2024-01-01T00:00:00Z'),
    updated_at: new Date('2024-01-01T00:00:00Z'),
    // Notification preferences
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockAssignee: User = {
    ...mockUser,
    id: 'user-2',
    email: 'assignee@example.com',
    username: 'assignee',
  };

  const mockProject: Project = {
    id: 'project-1',
    name: 'Test Project',
    description: 'A test project',
    color: '#3b82f6',
    is_archived: false,
    created_at: new Date('2024-01-01T00:00:00Z'),
    updated_at: new Date('2024-01-01T00:00:00Z'),
    owner_id: 'user-1',
  };

  const mockTask: Task = {
    id: 'task-1',
    title: 'Test Task',
    description: 'A test task',
    status: 'TODO',
    priority: 'MEDIUM',
    position: 1,
    due_date: new Date('2024-02-01T00:00:00Z'),
    completed_at: null,
    is_archived: false,
    created_at: new Date('2024-01-01T00:00:00Z'),
    updated_at: new Date('2024-01-01T00:00:00Z'),
    project_id: 'project-1',
    assignee_id: 'user-2',
    creator_id: 'user-1',
    recurring_pattern_id: null,
    parent_id: null,
  };

  const mockTaskWithDetails: TaskWithDetails = {
    ...mockTask,
    project: {
      id: mockProject.id,
      name: mockProject.name,
      color: mockProject.color,
    },
    assignee: {
      id: mockAssignee.id,
      email: mockAssignee.email,
      username: mockAssignee.username!,
      first_name: mockAssignee.first_name,
      last_name: mockAssignee.last_name,
    },
    creator: {
      id: mockUser.id,
      email: mockUser.email,
      username: mockUser.username,
      first_name: mockUser.first_name,
      last_name: mockUser.last_name,
    },
    commentCount: 0,
    tagCount: 0,
  };

  beforeEach(async () => {
    // Create mock implementations
    const mockPrismaService = {
      task: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      project: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      activity: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const mockActivityLoggingService = {
      logActivity: jest.fn(),
    };

    const mockTypedWebSocketEmitterService = {
      emitTaskCreated: jest.fn(),
      emitTaskUpdated: jest.fn(),
      emitTaskStatusChanged: jest.fn(),
      emitTaskAssigned: jest.fn(),
      emitTaskDeleted: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: ActivityLoggingService,
          useValue: mockActivityLoggingService,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mockTypedWebSocketEmitterService,
        },
        {
          provide: TransactionalWebSocketEmitterService,
          useValue: {
            executeWithEvents: jest.fn().mockImplementation(async operation => {
              // Mock the Prisma transaction client
              const mockPrismaClient = {
                task: mockPrismaService.task,
                project: mockPrismaService.project,
                activity: mockPrismaService.activity,
              };

              // Mock event queue
              const mockEventQueue = {
                queueTaskCreated: jest.fn(),
                queueTaskUpdated: jest.fn(),
                queueTaskStatusChanged: jest.fn(),
                queueTaskDeleted: jest.fn(),
                queueTaskAssigned: jest.fn(),
                queueProjectCreated: jest.fn(),
                queueProjectUpdated: jest.fn(),
                queueProjectMemberAdded: jest.fn(),
                queueProjectMemberRemoved: jest.fn(),
                queueUserActivity: jest.fn(),
              };

              return await operation(mockPrismaClient, mockEventQueue);
            }),
          },
        },
        {
          provide: TaskQueryBuilderService,
          useValue: {
            buildQueryOptions: jest.fn(),
            calculatePaginationMeta: jest.fn(),
            getAppliedFiltersSummary: jest.fn(),
            buildCrossProjectWhereClause: jest.fn(),
            buildSortOrder: jest.fn(),
            buildCrossProjectCursorQueryOptions: jest.fn(),
            buildCursorQueryOptions: jest.fn(),
            buildWhereClause: jest.fn(),
            extractTaskCursor: jest.fn(),
          },
        },
        {
          provide: TaskDependenciesService,
          useValue: {
            addDependencies: jest.fn(),
            validateDependenciesForStatusChange: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
    prismaService = module.get(PrismaService);
    activityLoggingService = module.get(ActivityLoggingService);
    typedWebSocketEmitterService = module.get(TypedWebSocketEmitterService);
    transactionalWebSocketEmitterService = module.get(
      TransactionalWebSocketEmitterService,
    );

    // Bind mock functions
    mockTaskCreate = prismaService.task.create as jest.MockedFunction<
      typeof prismaService.task.create
    >;
    mockTaskFindMany = prismaService.task.findMany as jest.MockedFunction<
      typeof prismaService.task.findMany
    >;
    mockTaskFindUnique = prismaService.task.findUnique as jest.MockedFunction<
      typeof prismaService.task.findUnique
    >;
    mockTaskFindFirst = prismaService.task.findFirst as jest.MockedFunction<
      typeof prismaService.task.findFirst
    >;
    mockTaskUpdate = prismaService.task.update as jest.MockedFunction<
      typeof prismaService.task.update
    >;
    mockTaskDelete = prismaService.task.delete as jest.MockedFunction<
      typeof prismaService.task.delete
    >;
    mockProjectFindFirst = prismaService.project
      .findFirst as jest.MockedFunction<typeof prismaService.project.findFirst>;

    // Set default user.findUnique mock to return mockUser
    (prismaService.user.findUnique as jest.Mock).mockResolvedValue(mockUser);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a new task successfully', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
        description: 'A new test task',
        priority: 'HIGH' as Priority,
        dueDate: '2024-02-15T23:59:59.000Z',
        assigneeId: 'user-2',
      };

      // Mock project access validation for user
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      // Mock project access validation for assignee
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      // Mock getting highest position
      mockTaskFindFirst.mockResolvedValueOnce({ position: 5 } as any);

      const mockCreatedTask = {
        ...mockTask,
        title: createTaskDto.title,
        description: createTaskDto.description || null,
        priority: createTaskDto.priority || ('MEDIUM' as const),
        due_date: createTaskDto.dueDate
          ? new Date(createTaskDto.dueDate)
          : null,
        assignee_id: createTaskDto.assigneeId || null,
        project: mockTaskWithDetails.project,
        assignee: createTaskDto.assigneeId
          ? mockTaskWithDetails.assignee
          : null,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskCreate.mockResolvedValue(mockCreatedTask as any);
      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_CREATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: null,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.create('user-1', 'project-1', createTaskDto);

      expect(prismaService.task.create as jest.Mock).toHaveBeenCalledWith({
        data: {
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: createTaskDto.priority || 'MEDIUM',
          status: createTaskDto.status || 'TODO',
          position: 6, // highest position (5) + 1
          due_date: createTaskDto.dueDate
            ? new Date(createTaskDto.dueDate)
            : null,
          project_id: 'project-1',
          creator_id: 'user-1',
          assignee_id: createTaskDto.assigneeId || null,
        },
        include: expect.any(Object),
      });

      expect(activityLoggingService.logActivity).toHaveBeenCalledTimes(1);
      expect(result.title).toBe(createTaskDto.title);
      expect(result.commentCount).toBe(0);

      // Verify that transactional WebSocket emission is used
      expect(
        transactionalWebSocketEmitterService.executeWithEvents,
      ).toHaveBeenCalledTimes(1);

      // Direct WebSocket emission should not be called (handled by transactional service)
      expect(
        typedWebSocketEmitterService.emitTaskCreated,
      ).toHaveBeenCalledTimes(0);
    });

    it('should throw ForbiddenException if project does not exist', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
      };

      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', 'non-existent-project', createTaskDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException if user lacks project access', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
      };

      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', 'project-1', createTaskDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException if assignee is not a project member', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
        assigneeId: 'non-member-user',
      };

      // Mock project access validation (user has access)
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      // Mock getting highest position
      mockTaskFindFirst.mockResolvedValueOnce({ position: 5 } as any);

      // Mock assignee validation (assignee is not a member)
      mockProjectFindFirst.mockResolvedValueOnce(null);

      await expect(
        service.create('user-1', 'project-1', createTaskDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should create a task with specified status', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'Task In Progress',
        status: 'IN_PROGRESS' as TaskStatus,
      };

      // Mock project access validation
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);
      // Mock getting highest position
      mockTaskFindFirst.mockResolvedValueOnce({ position: 5 } as any);

      const mockCreatedTask = {
        ...mockTask,
        title: createTaskDto.title,
        status: 'IN_PROGRESS',
        project: mockTaskWithDetails.project,
        assignee: null,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };
      mockTaskCreate.mockResolvedValue(mockCreatedTask as any);

      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_CREATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: mockCreatedTask.id,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.create('user-1', 'project-1', createTaskDto);

      expect(prismaService.task.create as jest.Mock).toHaveBeenCalledWith({
        data: {
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: createTaskDto.priority || 'MEDIUM',
          status: createTaskDto.status || 'TODO',
          position: 6,
          due_date: createTaskDto.dueDate
            ? new Date(createTaskDto.dueDate)
            : null,
          project_id: 'project-1',
          creator_id: 'user-1',
          assignee_id: createTaskDto.assigneeId || null,
        },
        include: expect.any(Object),
      });

      expect(result.title).toBe(createTaskDto.title);
    });

    it('should create a task with default TODO status when not specified', async () => {
      const createTaskDto: CreateTaskDto = {
        title: 'Task Without Status',
      };

      // Mock project access validation
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);
      // Mock getting highest position
      mockTaskFindFirst.mockResolvedValueOnce({ position: 5 } as any);

      const mockCreatedTask = {
        ...mockTask,
        title: createTaskDto.title,
        status: 'TODO',
        project: mockTaskWithDetails.project,
        assignee: null,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };
      mockTaskCreate.mockResolvedValue(mockCreatedTask as any);

      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_CREATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: mockCreatedTask.id,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.create('user-1', 'project-1', createTaskDto);

      expect(prismaService.task.create as jest.Mock).toHaveBeenCalledWith({
        data: {
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: createTaskDto.priority || 'MEDIUM',
          status: 'TODO', // Should default to TODO
          position: 6,
          due_date: createTaskDto.dueDate
            ? new Date(createTaskDto.dueDate)
            : null,
          project_id: 'project-1',
          creator_id: 'user-1',
          assignee_id: createTaskDto.assigneeId || null,
        },
        include: expect.any(Object),
      });

      expect(result.title).toBe(createTaskDto.title);
    });
  });

  describe('findAllByProject', () => {
    it('should return all tasks for a project', async () => {
      // Mock project access validation
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockTasks = [
        {
          ...mockTask,
          project: mockTaskWithDetails.project,
          assignee: mockTaskWithDetails.assignee,
          creator: mockTaskWithDetails.creator,
          _count: { comments: 0, tags: 0 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockTasks);

      const result = await service.findAllByProject('project-1', 'user-1');

      expect(prismaService.task.findMany as jest.Mock).toHaveBeenCalledWith({
        where: {
          project_id: 'project-1',
          is_archived: false,
        },
        include: expect.any(Object),
        orderBy: [{ position: 'asc' }, { created_at: new Date('asc') }],
      });

      expect(result).toHaveLength(1);
      expect(result[0]?.commentCount).toBe(0);
    });

    it('should include archived tasks when requested', async () => {
      // Mock project access validation
      mockProjectFindFirst.mockResolvedValue(mockProject);

      mockTaskFindMany.mockResolvedValue([]);

      await service.findAllByProject('project-1', 'user-1', true);

      expect(prismaService.task.findMany as jest.Mock).toHaveBeenCalledWith({
        where: {
          project_id: 'project-1',
        },
        include: expect.any(Object),
        orderBy: [{ position: 'asc' }, { created_at: new Date('asc') }],
      });
    });
  });

  describe('findById', () => {
    it('should return a task by ID when user has access', async () => {
      const mockTaskWithInclude = {
        ...mockTask,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskFindUnique.mockResolvedValue(mockTaskWithInclude);

      // Mock project access validation
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const result = await service.findById('task-1', 'user-1');

      expect(prismaService.task.findUnique as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'task-1' },
        include: expect.any(Object),
      });

      expect(result.id).toBe('task-1');
      expect(result.commentCount).toBe(0);
    });

    it('should throw NotFoundException if task does not exist', async () => {
      mockTaskFindUnique.mockResolvedValue(null);

      await expect(
        service.findById('non-existent-task', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('should update a task successfully', async () => {
      const updateTaskDto: UpdateTaskDto = {
        title: 'Updated Task',
        status: 'IN_PROGRESS' as TaskStatus,
      };

      // Mock existing task retrieval
      const mockExistingTask = {
        ...mockTask,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskFindUnique.mockResolvedValueOnce(mockExistingTask);

      // Mock project access validation
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockExistingTask,
        ...updateTaskDto,
        due_date: updateTaskDto.dueDate
          ? new Date(updateTaskDto.dueDate)
          : mockExistingTask.due_date,
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask as any);
      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_UPDATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: null,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.update('task-1', 'user-1', updateTaskDto);

      expect(prismaService.task.update as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'task-1' },
        data: {
          title: updateTaskDto.title,
          description: undefined,
          priority: undefined,
          due_date: undefined,
          position: undefined,
          assignee: undefined,
          status: updateTaskDto.status,
          completed_at: null,
        },
        include: expect.any(Object),
      });

      expect(activityLoggingService.logActivity).toHaveBeenCalled();
      expect(result.title).toBe(updateTaskDto.title);

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitTaskUpdated,
      ).toHaveBeenCalledTimes(1);
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        {
          projectId: 'project-1',
          userId: 'user-1',
          task: expect.objectContaining({
            id: mockUpdatedTask.id,
            title: mockUpdatedTask.title,
            status: mockUpdatedTask.status,
            priority: mockUpdatedTask.priority,
          }),
          assignee: expect.objectContaining({
            id: mockUpdatedTask.assignee!.id,
            email: mockUpdatedTask.assignee!.email,
            first_name: mockUpdatedTask.assignee!.first_name,
            last_name: mockUpdatedTask.assignee!.last_name,
          }),
          updatedBy: expect.objectContaining({
            id: mockUser.id,
            email: mockUser.email,
            first_name: mockUser.first_name,
            last_name: mockUser.last_name,
          }),
          changes: expect.any(Object),
        },
      );
    });

    it('should set completed_at when status changes to COMPLETED', async () => {
      const updateTaskDto: UpdateTaskDto = {
        status: 'COMPLETED' as TaskStatus,
      };

      // Mock existing task with TODO status
      const mockExistingTask = {
        ...mockTask,
        status: 'TODO' as TaskStatus,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskFindUnique.mockResolvedValueOnce(mockExistingTask);

      // Mock project access validation
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockExistingTask,
        status: 'COMPLETED' as TaskStatus,
        completed_at: new Date(),
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);
      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_UPDATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: null,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.update('task-1', 'user-1', updateTaskDto);

      expect(result).toBeDefined();

      expect(prismaService.task.update as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'task-1' },
        data: {
          status: 'COMPLETED',
          completed_at: expect.any(Date),
        },
        include: expect.any(Object),
      });

      expect(activityLoggingService.logActivity).toHaveBeenCalledTimes(1); // Just update (completion is part of status change)
    });
  });

  describe('assign', () => {
    it('should assign a task successfully', async () => {
      const assignTaskDto: AssignTaskDto = {
        assigneeId: 'user-2',
      };

      // Mock task exists check
      mockTaskFindUnique.mockResolvedValueOnce({
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as any);

      // Mock project access check for user
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      // Mock project access check for assignee
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      // Mock the task update
      const mockUpdatedTask = {
        ...mockTaskWithDetails,
        assignee_id: 'user-2',
        assignee: {
          id: 'user-2',
          email: 'assignee@example.com',
          username: 'assignee',
          first_name: 'Assignee',
          last_name: 'User',
        },
        _count: { comments: 0, tags: 0 },
      };
      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_ASSIGNED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: 'task-1',
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.assign('task-1', 'user-1', assignTaskDto);

      expect(result).toBeDefined();
      expect(result.assignee_id).toBe('user-2');
      expect(prismaService.task.update as jest.Mock).toHaveBeenCalled();

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitTaskAssigned,
      ).toHaveBeenCalledTimes(1);
      expect(
        typedWebSocketEmitterService.emitTaskAssigned,
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        taskId: 'task-1',
        taskTitle: 'Test Task',
        assignee: expect.objectContaining({
          id: mockUpdatedTask.assignee.id,
          email: mockUpdatedTask.assignee.email,
          first_name: mockUpdatedTask.assignee.first_name,
          last_name: mockUpdatedTask.assignee.last_name,
        }),
        assignedBy: expect.objectContaining({
          id: mockUser.id,
          email: mockUser.email,
          first_name: mockUser.first_name,
          last_name: mockUser.last_name,
        }),
        previousAssignee: undefined,
      });
    });
  });

  describe('hardDelete', () => {
    it('should delete a task permanently', async () => {
      // Mock task exists check
      mockTaskFindUnique.mockResolvedValueOnce({
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as any);

      // Mock project access check
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      mockTaskDelete.mockResolvedValue(mockTask);
      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_UPDATED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: null,
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      await service.hardDelete('task-1', 'user-1');

      expect(prismaService.task.delete as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'task-1' },
      });
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        type: 'TASK_DELETED',
        description: expect.stringContaining('Permanently deleted task'),
        userId: 'user-1',
        projectId: 'project-1',
        taskId: undefined,
        metadata: expect.objectContaining({
          taskTitle: 'Test Task',
          hardDelete: true,
        }),
      });

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitTaskDeleted,
      ).toHaveBeenCalledTimes(1);
      expect(typedWebSocketEmitterService.emitTaskDeleted).toHaveBeenCalledWith(
        {
          projectId: 'project-1',
          taskId: 'task-1',
          deletedBy: expect.objectContaining({
            id: mockUser.id,
            email: mockUser.email,
            first_name: mockUser.first_name,
            last_name: mockUser.last_name,
          }),
        },
      );
    });
  });

  describe('findAllByProject error cases', () => {
    it('should throw ForbiddenException when user lacks project access', async () => {
      // Mock no project access (line 236)
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.findAllByProject('project-1', 'user-1'),
      ).rejects.toThrow(
        new ForbiddenException('You do not have access to this project'),
      );
    });
  });

  describe('findById error cases', () => {
    it('should throw ForbiddenException when user lacks task access', async () => {
      const mockTaskWithInclude = {
        ...mockTask,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskFindUnique.mockResolvedValue(mockTaskWithInclude);
      // Mock no project access (line 340)
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(service.findById('task-1', 'user-1')).rejects.toThrow(
        new ForbiddenException('You do not have access to this task'),
      );
    });
  });

  describe('update error cases', () => {
    it('should throw NotFoundException when task does not exist', async () => {
      // Mock task not found (line 379)
      mockTaskFindUnique.mockResolvedValue(null);

      await expect(
        service.update('non-existent-task', 'user-1', { title: 'Updated' }),
      ).rejects.toThrow(new NotFoundException('Task not found'));
    });

    it('should throw ForbiddenException when user lacks task access', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO',
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM',
        due_date: null,
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
      } as Task);
      // Mock no project access (line 388)
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.update('task-1', 'user-1', { title: 'Updated' }),
      ).rejects.toThrow(
        new ForbiddenException('You do not have access to this task'),
      );
    });

    it('should throw BadRequestException when assignee is not a project member', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO',
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM',
        due_date: null,
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
      } as Task);
      // Mock user has project access
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);
      // Mock assignee doesn't have project access (lines 393-399)
      mockProjectFindFirst.mockResolvedValueOnce(null);

      await expect(
        service.update('task-1', 'user-1', { assigneeId: 'non-member-user' }),
      ).rejects.toThrow(
        new BadRequestException('Assignee must be a project member'),
      );
    });

    it('should track changes for description field', async () => {
      const updateDto = { description: 'Updated description' };

      const existingTask = {
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO' as TaskStatus,
        title: 'Test Task',
        description: 'Original description',
        priority: 'MEDIUM' as Priority,
        due_date: null,
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
        parent_id: null,
        recurring_pattern_id: null,
      };

      mockTaskFindUnique.mockResolvedValueOnce(existingTask);
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockTask,
        description: updateDto.description,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      const result = await service.update('task-1', 'user-1', updateDto);

      expect(result).toBeDefined();
      // This covers lines 501-505 for description change tracking
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              field: 'description',
              oldValue: 'Original description',
              newValue: 'Updated description',
            }),
          ]),
        }),
      );
    });

    it('should track changes for priority field', async () => {
      const updateDto = { priority: 'HIGH' as Priority };

      const existingTask = {
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO' as TaskStatus,
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM' as Priority,
        due_date: null,
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
        parent_id: null,
        recurring_pattern_id: null,
      };

      mockTaskFindUnique.mockResolvedValueOnce(existingTask);
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockTask,
        priority: updateDto.priority,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      await service.update('task-1', 'user-1', updateDto);

      // This covers lines 507-512 for priority change tracking
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              field: 'priority',
              oldValue: 'MEDIUM',
              newValue: 'HIGH',
            }),
          ]),
        }),
      );
    });

    it('should track changes for due_date field', async () => {
      const newDueDate = '2024-03-01T23:59:59.000Z';
      const updateDto = { dueDate: newDueDate };

      const existingTask = {
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO' as TaskStatus,
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM' as Priority,
        due_date: new Date('2024-02-01T23:59:59.000Z'),
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
        parent_id: null,
        recurring_pattern_id: null,
      };

      mockTaskFindUnique.mockResolvedValueOnce(existingTask);
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockTask,
        due_date: new Date(newDueDate),
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      await service.update('task-1', 'user-1', updateDto);

      // This covers lines 515-518 for due_date change tracking
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              field: 'due_date',
              oldValue: existingTask.due_date,
              newValue: new Date(newDueDate),
            }),
          ]),
        }),
      );
    });

    it('should track changes for position field', async () => {
      const updateDto = { position: 5 };

      const existingTask = {
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO' as TaskStatus,
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM' as Priority,
        due_date: null,
        position: 1,
        assignee_id: null,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
        parent_id: null,
        recurring_pattern_id: null,
      };

      mockTaskFindUnique.mockResolvedValueOnce(existingTask);
      mockProjectFindFirst.mockResolvedValue(mockProject);

      const mockUpdatedTask = {
        ...mockTask,
        position: updateDto.position,
        project: mockTaskWithDetails.project,
        assignee: mockTaskWithDetails.assignee,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      await service.update('task-1', 'user-1', updateDto);

      // This covers lines 525-530 for position change tracking
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              field: 'position',
              oldValue: 1,
              newValue: 5,
            }),
          ]),
        }),
      );
    });

    it('should track changes for assignee_id field', async () => {
      const updateDto = { assigneeId: 'user-3' };

      const existingTask = {
        id: 'task-1',
        project_id: 'project-1',
        status: 'TODO' as TaskStatus,
        title: 'Test Task',
        description: null,
        priority: 'MEDIUM' as Priority,
        due_date: null,
        position: 1,
        assignee_id: 'user-2',
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        is_archived: false,
        completed_at: null,
        creator_id: 'user-1',
        parent_id: null,
        recurring_pattern_id: null,
      };

      mockTaskFindUnique.mockResolvedValueOnce(existingTask);
      // User has project access
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);
      // New assignee has project access
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);

      const mockUpdatedTask = {
        ...mockTask,
        assignee_id: updateDto.assigneeId,
        assignee: {
          id: 'user-3',
          email: 'user3@example.com',
          username: 'user3',
          first_name: 'User',
          last_name: 'Three',
        },
        project: mockTaskWithDetails.project,
        creator: mockTaskWithDetails.creator,
        _count: { comments: 0, tags: 0 },
      };

      mockTaskUpdate.mockResolvedValue(mockUpdatedTask);

      // Mock previous assignee lookup for WebSocket event (lines 598-609)
      (prismaService.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockUser) // updatedBy user
        .mockResolvedValueOnce({
          id: 'user-2',
          email: 'user2@example.com',
          username: 'user2',
          first_name: 'User',
          last_name: 'Two',
        }); // previous assignee

      await service.update('task-1', 'user-1', updateDto);

      // This covers lines 536-540 for assignee_id change tracking
      expect(typedWebSocketEmitterService.emitTaskUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: expect.arrayContaining([
            expect.objectContaining({
              field: 'assignee_id',
              oldValue: 'user-2',
              newValue: 'user-3',
            }),
          ]),
        }),
      );

      // This covers lines 611-621 for task assignment event
      expect(
        typedWebSocketEmitterService.emitTaskAssigned,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'project-1',
          taskId: 'task-1',
          taskTitle: 'Test Task',
          assignee: expect.objectContaining({
            id: 'user-3',
            email: 'user3@example.com',
          }),
          assignedBy: expect.objectContaining({
            id: 'user-1',
            email: 'test@example.com',
          }),
          previousAssignee: expect.objectContaining({
            id: 'user-2',
            email: 'user2@example.com',
          }),
        }),
      );
    });
  });

  describe('assign error cases', () => {
    it('should throw NotFoundException when task does not exist', async () => {
      // Mock task not found (line 656)
      mockTaskFindUnique.mockResolvedValue(null);

      await expect(
        service.assign('non-existent-task', 'user-1', {
          assigneeId: 'user-2',
        }),
      ).rejects.toThrow(new NotFoundException('Task not found'));
    });

    it('should throw ForbiddenException when user lacks task access', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        ...mockTask,
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as Task);
      // Mock no project access (line 665)
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.assign('task-1', 'user-1', { assigneeId: 'user-2' }),
      ).rejects.toThrow(
        new ForbiddenException('You do not have access to this task'),
      );
    });

    it('should throw BadRequestException when assignee is not a project member', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        ...mockTask,
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as Task);
      // Mock user has project access
      mockProjectFindFirst.mockResolvedValueOnce(mockProject);
      // Mock assignee doesn't have project access (line 675)
      mockProjectFindFirst.mockResolvedValueOnce(null);

      await expect(
        service.assign('task-1', 'user-1', { assigneeId: 'non-member-user' }),
      ).rejects.toThrow(
        new BadRequestException('Assignee must be a project member'),
      );
    });
  });

  describe('archive method', () => {
    it('should archive a task successfully', async () => {
      // Mock task exists (lines 775-782)
      mockTaskFindUnique.mockResolvedValueOnce({
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
        status: 'TODO' as TaskStatus,
        description: null,
        priority: 'MEDIUM' as Priority,
        position: 1,
        due_date: null,
        completed_at: null,
        is_archived: false,
        created_at: new Date('2024-01-01T00:00:00Z'),
        updated_at: new Date('2024-01-01T00:00:00Z'),
        assignee_id: null,
        creator_id: 'user-1',
      } as Task);

      // Mock project access check (lines 789-795)
      mockProjectFindFirst.mockResolvedValue(mockProject);

      // Mock task update (lines 798-805)
      mockTaskUpdate.mockResolvedValue(mockTask);

      const mockActivity = {
        id: 'activity-1',
        type: 'TASK_DELETED' as any,
        description: 'test',
        user_id: 'user-1',
        project_id: 'project-1',
        task_id: 'task-1',
        metadata: {},
        created_at: new Date(),
      };
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      await service.archive('task-1', 'user-1');

      // Verify task was archived (lines 798-805)
      expect(prismaService.task.update as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'task-1' },
        data: {
          is_archived: true,
          status: 'COMPLETED',
          completed_at: expect.any(Date),
        },
      });

      // Verify activity was logged (lines 808-817)
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        type: 'TASK_DELETED',
        description: 'Archived task "Test Task"',
        userId: 'user-1',
        projectId: 'project-1',
        taskId: 'task-1',
        metadata: {
          taskTitle: 'Test Task',
        },
      });

      // Verify WebSocket event (lines 832-836)
      expect(typedWebSocketEmitterService.emitTaskDeleted).toHaveBeenCalledWith(
        {
          projectId: 'project-1',
          taskId: 'task-1',
          deletedBy: expect.objectContaining({
            id: 'user-1',
            email: 'test@example.com',
          }),
        },
      );
    });

    it('should throw NotFoundException when task does not exist in archive', async () => {
      // Mock task not found
      mockTaskFindUnique.mockResolvedValue(null);

      await expect(
        service.archive('non-existent-task', 'user-1'),
      ).rejects.toThrow(new NotFoundException('Task not found'));
    });

    it('should throw ForbiddenException when user lacks task access in archive', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        ...mockTask,
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as Task);
      // Mock no project access
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(service.archive('task-1', 'user-1')).rejects.toThrow(
        new ForbiddenException('You do not have access to this task'),
      );
    });
  });

  describe('hardDelete error cases', () => {
    it('should throw NotFoundException when task does not exist', async () => {
      // Mock task not found (line 859)
      mockTaskFindUnique.mockResolvedValue(null);

      await expect(
        service.hardDelete('non-existent-task', 'user-1'),
      ).rejects.toThrow(new NotFoundException('Task not found'));
    });

    it('should throw ForbiddenException when user lacks task access', async () => {
      // Mock task exists
      mockTaskFindUnique.mockResolvedValue({
        ...mockTask,
        id: 'task-1',
        project_id: 'project-1',
        title: 'Test Task',
      } as Task);
      // Mock no project access (line 868)
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(service.hardDelete('task-1', 'user-1')).rejects.toThrow(
        new ForbiddenException('You do not have access to this task'),
      );
    });
  });

  describe('filterTasks', () => {
    let mockTaskFindMany: jest.MockedFunction<
      typeof prismaService.task.findMany
    >;
    let mockTaskCount: jest.MockedFunction<typeof prismaService.task.count>;
    let queryBuilderService: jest.Mocked<TaskQueryBuilderService>;

    beforeEach(() => {
      mockTaskFindMany = prismaService.task.findMany as jest.MockedFunction<
        typeof prismaService.task.findMany
      >;
      mockTaskCount = prismaService.task.count as jest.MockedFunction<
        typeof prismaService.task.count
      >;

      // Get the mocked query builder service

      queryBuilderService = (service as any).queryBuilder;
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      const filters = new TaskFilterDto();
      filters.page = 1;
      filters.limit = 20;

      // Mock no project access - this covers the conditional branch on line 1009
      mockProjectFindFirst.mockResolvedValue(null);

      await expect(
        service.filterTasks('user-1', 'project-1', filters),
      ).rejects.toThrow(
        new ForbiddenException('You do not have access to this project'),
      );

      expect(mockProjectFindFirst).toHaveBeenCalledWith({
        where: {
          id: 'project-1',
          OR: [
            { owner_id: 'user-1' },
            {
              members: {
                some: {
                  user_id: 'user-1',
                },
              },
            },
          ],
        },
      });
    });

    it('should successfully filter tasks with default pagination values', async () => {
      const filters = new TaskFilterDto(); // Empty filters to test fallback values

      // Mock project access
      mockProjectFindFirst.mockResolvedValue(mockProject);

      // Mock query builder responses
      const mockQueryOptions = {
        where: { project_id: 'project-1' },
        include: {
          project: { select: { id: true, name: true, color: true } },
          assignee: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          _count: { select: { comments: true, tags: true } },
        },
        skip: 0,
        take: 20,
        orderBy: { created_at: 'desc' as const },
      };

      queryBuilderService.buildQueryOptions.mockReturnValue(mockQueryOptions);
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue({});

      // Mock database responses
      const mockTasks = [
        {
          id: 'task-1',
          title: 'Test Task 1',
          project: mockProject,
          assignee: null,
          creator: mockUser,
          _count: { comments: 2, tags: 1 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockTasks as any);
      mockTaskCount.mockResolvedValue(5);

      const result = await service.filterTasks('user-1', 'project-1', filters);

      expect(result).toEqual({
        tasks: expect.any(Array),
        meta: expect.objectContaining({
          page: 1,
          limit: 20,
          total: 5,
        }),
        filters_applied: {},
      });
    });

    it('should successfully filter tasks with custom pagination values', async () => {
      const filters = new TaskFilterDto();
      filters.page = 2;
      filters.limit = 10;

      // Mock project access
      mockProjectFindFirst.mockResolvedValue(mockProject);

      // Mock query builder responses
      const mockQueryOptions = {
        where: { project_id: 'project-1' },
        include: {
          project: { select: { id: true, name: true, color: true } },
          assignee: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          _count: { select: { comments: true, tags: true } },
        },
        skip: 10,
        take: 10,
        orderBy: { created_at: 'desc' as const },
      };

      queryBuilderService.buildQueryOptions.mockReturnValue(mockQueryOptions);
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue({
        page: 2,
        limit: 10,
      });

      // Mock database responses
      const mockTasks = [
        {
          id: 'task-2',
          title: 'Test Task 2',
          project: mockProject,
          assignee: mockUser,
          creator: mockUser,
          _count: { comments: 1, tags: 0 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockTasks as any);
      mockTaskCount.mockResolvedValue(25);

      const result = await service.filterTasks('user-1', 'project-1', filters);

      expect(result.meta.page).toBe(2);
      expect(result.meta.limit).toBe(10);
      expect(result.meta.total).toBe(25);
    });

    it('should handle complex filter scenarios with applied filters summary', async () => {
      const filters = new TaskFilterDto();
      filters.search = 'important task';
      filters.status = ['TODO', 'IN_PROGRESS'] as any;
      filters.page = 1;
      filters.limit = 5;

      // Mock project access
      mockProjectFindFirst.mockResolvedValue(mockProject);

      // Mock query builder responses
      const mockQueryOptions = {
        where: {
          project_id: 'project-1',
          AND: [
            { OR: [{ title: { contains: 'important task' } }] },
            {
              status: {
                in: ['TODO' as TaskStatus, 'IN_PROGRESS' as TaskStatus],
              },
            },
          ],
        },
        include: {
          project: { select: { id: true, name: true, color: true } },
          assignee: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          _count: { select: { comments: true, tags: true } },
        },
        skip: 0,
        take: 5,
        orderBy: { created_at: 'desc' as const },
      };

      queryBuilderService.buildQueryOptions.mockReturnValue(mockQueryOptions);
      // Mock pagination calculations will be done inline by the service

      const expectedFiltersSummary = {
        search: 'important task',
        status: ['TODO', 'IN_PROGRESS'],
      };
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue(
        expectedFiltersSummary,
      );

      // Mock database responses
      const mockTasks = [
        {
          id: 'task-3',
          title: 'Important Task 1',
          status: 'TODO',
          project: mockProject,
          assignee: mockUser,
          creator: mockUser,
          _count: { comments: 0, tags: 2 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockTasks as any);
      mockTaskCount.mockResolvedValue(3);

      const result = await service.filterTasks('user-1', 'project-1', filters);

      expect(result.filters_applied).toEqual(expectedFiltersSummary);
      expect(result.tasks).toHaveLength(1);
      expect(result.meta.total).toBe(3);

      // Verify activity logging was called with filter metadata
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        type: 'TASK_UPDATED',
        userId: 'user-1',
        projectId: 'project-1',
        description: 'Filtered tasks in project',
        metadata: {
          filters: expectedFiltersSummary,
          resultCount: 1,
          totalCount: 3,
          paginationType: 'offset',
        },
      });
    });

    it('should handle empty results scenario', async () => {
      const filters = new TaskFilterDto();
      filters.search = 'nonexistent';

      // Mock project access
      mockProjectFindFirst.mockResolvedValue(mockProject);

      // Mock query builder responses
      const mockQueryOptions = {
        where: { project_id: 'project-1', title: { contains: 'nonexistent' } },
        include: {
          project: { select: { id: true, name: true, color: true } },
          assignee: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          creator: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          _count: { select: { comments: true, tags: true } },
        },
        skip: 0,
        take: 20,
        orderBy: { created_at: 'desc' as const },
      };

      queryBuilderService.buildQueryOptions.mockReturnValue(mockQueryOptions);
      // Mock pagination calculations will be done inline by the service
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue({
        search: 'nonexistent',
      });

      // Mock empty results
      mockTaskFindMany.mockResolvedValue([]);
      mockTaskCount.mockResolvedValue(0);

      const result = await service.filterTasks('user-1', 'project-1', filters);

      expect(result.tasks).toHaveLength(0);
      expect(result.meta.total).toBe(0);
      expect(result.filters_applied).toEqual({ search: 'nonexistent' });

      // Verify activity logging includes zero counts
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        type: 'TASK_UPDATED',
        userId: 'user-1',
        projectId: 'project-1',
        description: 'Filtered tasks in project',
        metadata: {
          filters: { search: 'nonexistent' },
          resultCount: 0,
          totalCount: 0,
          paginationType: 'offset',
        },
      });
    });
  });

  describe('findAllForUser', () => {
    let mockProjectFindMany: jest.MockedFunction<
      typeof prismaService.project.findMany
    >;

    beforeEach(() => {
      mockProjectFindMany = prismaService.project
        .findMany as jest.MockedFunction<typeof prismaService.project.findMany>;
    });

    it('should return tasks from all accessible projects', async () => {
      // Mock accessible projects
      const mockProjects = [
        { ...mockProject, id: 'project-1' },
        { ...mockProject, id: 'project-2', name: 'Another Project' },
      ];

      mockProjectFindMany.mockResolvedValue(mockProjects);

      // Mock tasks from multiple projects
      const mockTasks = [
        {
          ...mockTask,
          id: 'task-1',
          project_id: 'project-1',
          project: { ...mockProject, id: 'project-1' },
          assignee: mockAssignee,
          creator: mockUser,
          _count: { comments: 0, tags: 0, children: 0 },
        },
        {
          ...mockTask,
          id: 'task-2',
          project_id: 'project-2',
          project: { ...mockProject, id: 'project-2', name: 'Another Project' },
          assignee: mockAssignee,
          creator: mockUser,
          _count: { comments: 0, tags: 0, children: 0 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockTasks);

      const result = await service.findAllForUser(mockUser.id);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('task-1');
      expect(result[1].id).toBe('task-2');
      expect(result[0].project.id).toBe('project-1');
      expect(result[1].project.id).toBe('project-2');

      // Verify projects query for user membership
      expect(mockProjectFindMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { owner_id: mockUser.id },
            { members: { some: { user_id: mockUser.id } } },
          ],
        },
        select: { id: true },
      });

      // Verify tasks query with project IDs
      expect(mockTaskFindMany).toHaveBeenCalledWith({
        where: {
          project_id: { in: ['project-1', 'project-2'] },
          is_archived: false,
        },
        orderBy: [{ created_at: 'desc' }],
        include: expect.objectContaining({
          project: { select: { id: true, name: true, color: true } },
          assignee: expect.any(Object),
          creator: expect.any(Object),
          _count: { select: { comments: true, tags: true, children: true } },
        }),
      });
    });

    it('should return empty array when user has no accessible projects', async () => {
      mockProjectFindMany.mockResolvedValue([]);

      const result = await service.findAllForUser(mockUser.id);

      expect(result).toEqual([]);
      expect(mockTaskFindMany).not.toHaveBeenCalled();
    });

    it('should include archived tasks when requested', async () => {
      const mockProjects = [{ ...mockProject, id: 'project-1' }];
      mockProjectFindMany.mockResolvedValue(mockProjects);
      mockTaskFindMany.mockResolvedValue([]);

      await service.findAllForUser(mockUser.id, true);

      expect(mockTaskFindMany).toHaveBeenCalledWith({
        where: {
          project_id: { in: ['project-1'] },
        },
        orderBy: [{ created_at: 'desc' }],
        include: expect.any(Object),
      });
    });
  });

  describe('filterTasksForUser', () => {
    let mockProjectFindMany: jest.MockedFunction<
      typeof prismaService.project.findMany
    >;
    let mockTaskCount: jest.MockedFunction<typeof prismaService.task.count>;
    let queryBuilderService: jest.Mocked<TaskQueryBuilderService>;

    beforeEach(() => {
      mockProjectFindMany = prismaService.project
        .findMany as jest.MockedFunction<typeof prismaService.project.findMany>;
      mockTaskCount = prismaService.task.count as jest.MockedFunction<
        typeof prismaService.task.count
      >;
      queryBuilderService = (service as any).queryBuilder;
    });

    it('should filter tasks across all accessible projects', async () => {
      const filters = new TaskFilterDto();
      filters.status = ['TODO', 'IN_PROGRESS'];
      filters.page = 1;
      filters.limit = 10;

      // Mock accessible projects
      const mockProjects = [
        { ...mockProject, id: 'project-1' },
        { ...mockProject, id: 'project-2' },
      ];

      mockProjectFindMany.mockResolvedValue(mockProjects);

      // Mock query builder responses
      queryBuilderService.buildCrossProjectWhereClause.mockReturnValue({
        project_id: { in: ['project-1', 'project-2'] },
        status: { in: ['TODO', 'IN_PROGRESS'] },
        is_archived: false,
      });

      queryBuilderService.buildSortOrder.mockReturnValue([
        { created_at: 'desc' },
      ]);
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue({
        status: ['TODO', 'IN_PROGRESS'],
      });

      // Mock filtered tasks
      const mockFilteredTasks = [
        {
          ...mockTask,
          id: 'task-1',
          status: 'TODO',
          project: { ...mockProject, id: 'project-1' },
          assignee: mockAssignee,
          creator: mockUser,
          _count: { comments: 0, tags: 0, children: 0 },
        },
      ];

      mockTaskFindMany.mockResolvedValue(mockFilteredTasks);
      mockTaskCount.mockResolvedValue(15);

      // Mock the transaction
      const mockTransaction = prismaService.$transaction as jest.MockedFunction<
        typeof prismaService.$transaction
      >;
      mockTransaction.mockResolvedValue([mockFilteredTasks, 15]);

      const result = await service.filterTasksForUser(mockUser.id, filters);

      expect(result.tasks).toHaveLength(1);
      expect(result.tasks[0].status).toBe('TODO');
      expect(result.meta.total).toBe(15);
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(10);
      expect(result.filters_applied).toEqual({
        status: ['TODO', 'IN_PROGRESS'],
      });

      // Verify cross-project access check
      expect(mockProjectFindMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { owner_id: mockUser.id },
            { members: { some: { user_id: mockUser.id } } },
          ],
        },
        select: { id: true },
      });

      // Verify activity logging
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        type: 'TASK_UPDATED',
        userId: mockUser.id,
        projectId: undefined,
        description: 'Filtered tasks across all accessible projects',
        metadata: {
          filters: { status: ['TODO', 'IN_PROGRESS'] },
          resultCount: 1,
          totalCount: 15,
          paginationType: 'offset',
          projectsCount: 2,
        },
      });
    });

    it('should return empty results when user has no accessible projects', async () => {
      const filters = new TaskFilterDto();
      mockProjectFindMany.mockResolvedValue([]);

      const result = await service.filterTasksForUser(mockUser.id, filters);

      expect(result.tasks).toEqual([]);
      expect(result.meta.total).toBe(0);
      expect(mockTaskFindMany).not.toHaveBeenCalled();
      expect(mockTaskCount).not.toHaveBeenCalled();
    });

    it('should handle cursor-based pagination', async () => {
      const filters = new TaskFilterDto();
      filters.cursor = 'some-cursor-value';
      filters.limit = 5;

      const mockProjects = [{ ...mockProject, id: 'project-1' }];
      mockProjectFindMany.mockResolvedValue(mockProjects);

      queryBuilderService.buildCrossProjectCursorQueryOptions.mockReturnValue({
        where: { project_id: { in: ['project-1'] } },
        take: 6, // limit + 1
        orderBy: [{ created_at: 'desc' }],
        include: expect.any(Object),
      });

      queryBuilderService.extractTaskCursor.mockReturnValue('next-cursor');
      queryBuilderService.getAppliedFiltersSummary.mockReturnValue({});

      const mockTasks = Array(5)
        .fill(null)
        .map((_, index) => ({
          ...mockTask,
          id: `task-${index + 1}`,
          project: { ...mockProject, id: 'project-1' },
          assignee: mockAssignee,
          creator: mockUser,
          _count: { comments: 0, tags: 0, children: 0 },
        }));

      mockTaskFindMany.mockResolvedValue([
        ...mockTasks,
        { ...mockTasks[0], id: 'extra-task' },
      ]);

      const result = await service.filterTasksForUser(mockUser.id, filters);

      expect(result.tasks).toHaveLength(5); // Should exclude the extra task
      expect(result.meta.has_next).toBe(true);
      expect(result.meta.has_previous).toBe(true);
    });
  });

  describe('buildSortOrder', () => {
    it('should use DTO defaults when no sort parameters provided', () => {
      const filters = new TaskFilterDto();

      const result = (service as any).buildSortOrder(filters);

      expect(result).toEqual([{ position: 'asc' }]);
    });

    it('should use provided sort_by and sort_order parameters', () => {
      const filters = new TaskFilterDto();
      filters.sort_by = 'created_at' as any;
      filters.sort_order = 'desc' as any;

      const result = (service as any).buildSortOrder(filters);

      expect(result).toEqual([
        { created_at: 'desc' },
        { position: 'asc' }, // Secondary sort
      ]);
    });

    it('should add position as secondary sort when primary is not position', () => {
      const filters = new TaskFilterDto();
      filters.sort_by = 'title' as any;
      filters.sort_order = 'asc' as any;

      const result = (service as any).buildSortOrder(filters);

      expect(result).toEqual([{ title: 'asc' }, { position: 'asc' }]);
    });

    it('should not add secondary sort when primary is position', () => {
      const filters = new TaskFilterDto();
      filters.sort_by = 'position' as any;
      filters.sort_order = 'desc' as any;

      const result = (service as any).buildSortOrder(filters);

      expect(result).toEqual([{ position: 'desc' }]);
    });

    it('should handle all supported sort fields', () => {
      const testCases = [
        { field: 'created_at', order: 'asc' },
        { field: 'updated_at', order: 'desc' },
        { field: 'due_date', order: 'asc' },
        { field: 'priority', order: 'desc' },
        { field: 'title', order: 'asc' },
        { field: 'status', order: 'desc' },
        { field: 'completed_at', order: 'asc' },
      ];

      testCases.forEach(({ field, order }) => {
        const filters = new TaskFilterDto();
        filters.sort_by = field as any;
        filters.sort_order = order as any;

        const result = (service as any).buildSortOrder(filters);

        expect(result[0]).toEqual({ [field]: order });
        expect(result[1]).toEqual({ position: 'asc' }); // Secondary sort
      });
    });

    it('should handle mixed case for consistency', () => {
      const filters = new TaskFilterDto();
      filters.sort_by = 'created_at' as any;
      filters.sort_order = 'DESC' as any; // Mixed case

      const result = (service as any).buildSortOrder(filters);

      expect(result).toEqual([{ created_at: 'DESC' }, { position: 'asc' }]);
    });
  });
});
