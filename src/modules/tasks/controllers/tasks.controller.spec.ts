/* eslint-disable @typescript-eslint/no-unnecessary-type-assertion */
/* eslint-disable @typescript-eslint/no-unused-vars */
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import type { User, TaskStatus, Priority } from '@prisma/client';
import type { Queue, Job } from 'bull';
import type { Response } from 'express';

import { TasksController } from './tasks.controller';
import {
  TasksService,
  TaskAttachmentsService,
  TaskDependenciesService,
  ResponseTransformationService,
  type TaskWithDetails,
} from '../services';
import { QueueService } from '../../queues/services';
import { ProjectMembershipGuard } from '@common/shared';
import {
  CreateTaskDto,
  UpdateTaskDto,
  AssignTaskDto,
  TaskResponseDto,
  TaskFilterDto,
  TaskFilterResponseDto,
  ExportTasksDto,
} from '../dto';
import { StreamableFile, NotFoundException } from '@nestjs/common';
import { promises as fs } from 'fs';

// Type definitions for mock objects
interface MockQueue {
  add: jest.MockedFunction<Queue['add']>;
  getJob: jest.MockedFunction<Queue['getJob']>;
}

interface MockResponse {
  set: jest.MockedFunction<Response['set']>;
}

// Helper function to create complete Bull Job mock objects
const createMockJob = (overrides: Partial<Job> = {}): any => {
  const defaultJob: any = {
    id: 'default-job-id',
    data: {},
    opts: {
      priority: 0,
      delay: 0,
      attempts: 1,
      repeat: null as any,
      backoff: 0,
      lifo: false,
      timeout: undefined,
      jobId: undefined,
      removeOnComplete: true,
      removeOnFail: false,
      stackTraceLimit: undefined,
    },
    progress: jest.fn().mockReturnValue(0),
    attemptsMade: 0,
    timestamp: Date.now(),
    processedOn: undefined,
    finishedOn: undefined,
    failedReason: undefined,
    stacktrace: [],
    returnvalue: null,
    queue: {} as any,
    name: 'default-job',
    toJSON: jest.fn(),
    log: jest.fn(),
    getState: jest.fn().mockResolvedValue('waiting'),
    update: jest.fn(),
    remove: jest.fn(),
    retry: jest.fn(),
    discard: jest.fn(),
    promote: jest.fn(),
    moveToCompleted: jest.fn(),
    moveToFailed: jest.fn(),
    isCompleted: jest.fn().mockReturnValue(false),
    isFailed: jest.fn().mockReturnValue(false),
    isDelayed: jest.fn().mockReturnValue(false),
    isActive: jest.fn().mockReturnValue(false),
    isWaiting: jest.fn().mockReturnValue(true),
    isStuck: jest.fn().mockReturnValue(false),
    isPaused: jest.fn().mockReturnValue(false),
    ...overrides,
  };
  return defaultJob as any;
};

// Helper function to create complete Express Response mock objects
const createMockResponse = (overrides: Partial<Response> = {}): Response => {
  const mockResponse = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    get: jest.fn(),
    header: jest.fn().mockReturnThis(),
    sendFile: jest.fn(),
    sendStatus: jest.fn().mockReturnThis(),
    redirect: jest.fn().mockReturnThis(),
    render: jest.fn().mockReturnThis(),
    cookie: jest.fn().mockReturnThis(),
    clearCookie: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
    write: jest.fn().mockReturnThis(),
    ...overrides,
  } as any;
  return mockResponse;
};

describe('TasksController', () => {
  let controller: TasksController;
  let tasksService: jest.Mocked<TasksService>;
  let mockExportQueue: jest.Mocked<Queue>;

  // Mock user data
  const mockUser: User = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    password: 'hashedpassword',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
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
    id: '550e8400-e29b-41d4-a716-446655440001',
    email: 'assignee@example.com',
    username: 'assigneeuser',
    first_name: 'Assignee',
    last_name: 'User',
    password: 'hashedpassword',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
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

  // Mock task data
  const mockTask = {
    id: '550e8400-e29b-41d4-a716-446655440002',
    title: 'Test Task',
    description: 'A test task description',
    status: 'TODO' as TaskStatus,
    priority: 'MEDIUM' as Priority,
    position: 1.0,
    due_date: new Date('2023-12-31T23:59:59.000Z'),
    completed_at: null,
    is_archived: false,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
    project_id: '550e8400-e29b-41d4-a716-446655440003',
    assignee_id: mockAssignee.id,
    creator_id: mockUser.id,
    recurring_pattern_id: null,
    parent_id: null,
    project: {
      id: '550e8400-e29b-41d4-a716-446655440003',
      name: 'Test Project',
      color: '#3b82f6',
    },
    assignee: {
      id: mockAssignee.id,
      email: mockAssignee.email,
      username: mockAssignee.username,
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
    commentCount: 2,
    tagCount: 1,
    _count: {
      comments: 2,
      tags: 1,
    },
  };

  const mockTasks = [mockTask];

  beforeEach(async () => {
    const mockTasksService = {
      create: jest.fn(),
      findAllByProject: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      assign: jest.fn(),
      archive: jest.fn(),
      hardDelete: jest.fn(),
      filterTasks: jest.fn(),
      findAllForUser: jest.fn(),
      filterTasksForUser: jest.fn(),
    };

    const mockQueueService = {
      addExportJob: jest.fn(),
      getExportJobStatus: jest.fn(),
      getExportJobResult: jest.fn(),
    };

    const mockTaskAttachmentsService = {
      upload: jest.fn(),
      findAllByTask: jest.fn(),
      findById: jest.fn(),
      delete: jest.fn(),
      getAttachmentStats: jest.fn(),
      filterAttachments: jest.fn(),
    };

    const mockTaskDependenciesService = {
      addDependencies: jest.fn(),
      removeDependencies: jest.fn(),
      validateDependencies: jest.fn(),
      getDependencyCounts: jest.fn(),
      findDependenciesByTaskId: jest.fn(),
    };

    mockExportQueue = {
      add: jest.fn(),
      getJob: jest.fn(),
      getJobs: jest.fn(),
      clean: jest.fn(),
    } as unknown as jest.Mocked<Queue>;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [
        {
          provide: TasksService,
          useValue: mockTasksService,
        },
        {
          provide: TaskAttachmentsService,
          useValue: mockTaskAttachmentsService,
        },
        {
          provide: TaskDependenciesService,
          useValue: mockTaskDependenciesService,
        },
        {
          provide: ResponseTransformationService,
          useValue: {
            transformFilterResponse: jest.fn().mockImplementation(data => data),
          },
        },
        {
          provide: QueueService,
          useValue: mockQueueService,
        },
        {
          provide: 'BullQueue_export',
          useValue: mockExportQueue,
        },
      ],
    })
      .overrideGuard(ProjectMembershipGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<TasksController>(TasksController);
    tasksService = module.get(TasksService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should create a new task successfully', async () => {
      const projectId = mockTask.project_id;
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
        description: 'A new test task',
        priority: 'HIGH',
        assigneeId: mockAssignee.id,
        dueDate: '2023-12-25T00:00:00.000Z',
      };

      tasksService.create.mockResolvedValue(mockTask);

      const result = await controller.create(
        mockUser,
        projectId,
        createTaskDto,
      );

      expect(tasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        projectId,
        createTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during creation', async () => {
      const projectId = mockTask.project_id;
      const createTaskDto: CreateTaskDto = {
        title: 'New Task',
      };

      const error = new Error('Database error');
      tasksService.create.mockRejectedValue(error);

      await expect(
        controller.create(mockUser, projectId, createTaskDto),
      ).rejects.toThrow(error);
    });
  });

  describe('findAllByProject', () => {
    it('should return all tasks for project with default parameters', async () => {
      const projectId = mockTask.project_id;
      tasksService.findAllByProject.mockResolvedValue(mockTasks);

      const result = await controller.findAllByProject(mockUser, projectId);

      expect(tasksService.findAllByProject).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
        false,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTasks, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should include archived tasks when requested', async () => {
      const projectId = mockTask.project_id;
      tasksService.findAllByProject.mockResolvedValue(mockTasks);

      const result = await controller.findAllByProject(
        mockUser,
        projectId,
        true,
      );

      expect(tasksService.findAllByProject).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
        true,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTasks, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should exclude archived tasks when explicitly false', async () => {
      const projectId = mockTask.project_id;
      tasksService.findAllByProject.mockResolvedValue(mockTasks);

      const result = await controller.findAllByProject(
        mockUser,
        projectId,
        false,
      );

      expect(tasksService.findAllByProject).toHaveBeenCalledWith(
        projectId,
        mockUser.id,
        false,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTasks, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during task retrieval', async () => {
      const projectId = mockTask.project_id;
      const error = new Error('Database error');
      tasksService.findAllByProject.mockRejectedValue(error);

      await expect(
        controller.findAllByProject(mockUser, projectId),
      ).rejects.toThrow(error);
    });
  });

  describe('findOne', () => {
    it('should return a specific task by ID', async () => {
      const taskId = mockTask.id;
      tasksService.findById.mockResolvedValue(mockTask);

      const result = await controller.findOne(mockUser, taskId);

      expect(tasksService.findById).toHaveBeenCalledWith(taskId, mockUser.id);
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors when task not found', async () => {
      const taskId = 'non-existent-id';
      const error = new Error('Task not found');
      tasksService.findById.mockRejectedValue(error);

      await expect(controller.findOne(mockUser, taskId)).rejects.toThrow(error);
    });
  });

  describe('update', () => {
    it('should update a task successfully', async () => {
      const taskId = mockTask.id;
      const updateTaskDto: UpdateTaskDto = {
        title: 'Updated Task Title',
        description: 'Updated description',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
      };

      const updatedTask = { ...mockTask, ...updateTaskDto } as TaskWithDetails;
      tasksService.update.mockResolvedValue(updatedTask);

      const result = await controller.update(mockUser, taskId, updateTaskDto);

      expect(tasksService.update).toHaveBeenCalledWith(
        taskId,
        mockUser.id,
        updateTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, updatedTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle empty update data', async () => {
      const taskId = mockTask.id;
      const updateTaskDto: UpdateTaskDto = {};

      tasksService.update.mockResolvedValue(mockTask);

      const result = await controller.update(mockUser, taskId, updateTaskDto);

      expect(tasksService.update).toHaveBeenCalledWith(
        taskId,
        mockUser.id,
        updateTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, mockTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle due date updates', async () => {
      const taskId = mockTask.id;
      const newDueDateString = '2023-12-31T23:59:59.000Z';
      const newDueDate = new Date(newDueDateString);
      const updateTaskDto: UpdateTaskDto = {
        dueDate: newDueDateString,
      };

      const updatedTask = { ...mockTask, due_date: newDueDate };
      tasksService.update.mockResolvedValue(updatedTask);

      const result = await controller.update(mockUser, taskId, updateTaskDto);

      expect(tasksService.update).toHaveBeenCalledWith(
        taskId,
        mockUser.id,
        updateTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, updatedTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during update', async () => {
      const taskId = mockTask.id;
      const updateTaskDto: UpdateTaskDto = {
        title: 'Updated Title',
      };

      const error = new Error('Update failed');
      tasksService.update.mockRejectedValue(error);

      await expect(
        controller.update(mockUser, taskId, updateTaskDto),
      ).rejects.toThrow(error);
    });
  });

  describe('assign', () => {
    it('should assign a task successfully', async () => {
      const taskId = mockTask.id;
      const assignTaskDto: AssignTaskDto = {
        assigneeId: mockAssignee.id,
      };

      const assignedTask = { ...mockTask, assignee_id: mockAssignee.id };
      tasksService.assign.mockResolvedValue(assignedTask);

      const result = await controller.assign(mockUser, taskId, assignTaskDto);

      expect(tasksService.assign).toHaveBeenCalledWith(
        taskId,
        mockUser.id,
        assignTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, assignedTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should unassign a task successfully', async () => {
      const taskId = mockTask.id;
      const assignTaskDto: AssignTaskDto = {
        assigneeId: null,
      };

      const unassignedTask = { ...mockTask, assignee_id: null, assignee: null };
      tasksService.assign.mockResolvedValue(unassignedTask);

      const result = await controller.assign(mockUser, taskId, assignTaskDto);

      expect(tasksService.assign).toHaveBeenCalledWith(
        taskId,
        mockUser.id,
        assignTaskDto,
      );
      expect(result).toEqual(
        plainToInstance(TaskResponseDto, unassignedTask, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should handle service errors during assignment', async () => {
      const taskId = mockTask.id;
      const assignTaskDto: AssignTaskDto = {
        assigneeId: mockAssignee.id,
      };

      const error = new Error('Assignment failed');
      tasksService.assign.mockRejectedValue(error);

      await expect(
        controller.assign(mockUser, taskId, assignTaskDto),
      ).rejects.toThrow(error);
    });
  });

  describe('archive', () => {
    it('should archive a task successfully', async () => {
      const taskId = mockTask.id;

      tasksService.archive.mockResolvedValue(undefined);

      await controller.archive(mockUser, taskId);

      expect(tasksService.archive).toHaveBeenCalledWith(taskId, mockUser.id);
    });

    it('should handle service errors during archiving', async () => {
      const taskId = mockTask.id;
      const error = new Error('Archive failed');
      tasksService.archive.mockRejectedValue(error);

      await expect(controller.archive(mockUser, taskId)).rejects.toThrow(error);
    });
  });

  describe('remove', () => {
    it('should delete a task successfully', async () => {
      const taskId = mockTask.id;

      tasksService.hardDelete.mockResolvedValue(undefined);

      await controller.remove(mockUser, taskId);

      expect(tasksService.hardDelete).toHaveBeenCalledWith(taskId, mockUser.id);
    });

    it('should handle service errors during deletion', async () => {
      const taskId = mockTask.id;
      const error = new Error('Delete failed');
      tasksService.hardDelete.mockRejectedValue(error);

      await expect(controller.remove(mockUser, taskId)).rejects.toThrow(error);
    });
  });

  describe('filterTasks', () => {
    it('should return filtered tasks successfully', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440002';
      const filterDto = plainToInstance(TaskFilterDto, {
        status: 'TODO',
        priority: 'HIGH',
        assigneeId: mockAssignee.id,
        dueDateFrom: '2023-01-01',
        dueDateTo: '2023-12-31',
        search: 'test',
        tags: ['urgent'],
        sortBy: 'priority',
        sortOrder: 'asc',
        page: 1,
        limit: 10,
      });

      const mockServiceResponse: any = {
        tasks: [mockTask],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        },
        filtersApplied: {
          status: 'TODO',
        },
      };

      const expectedTransformedResult = {
        tasks: [
          {
            id: '550e8400-e29b-41d4-a716-446655440002',
            title: 'Test Task',
            description: 'A test task description',
            status: 'TODO',
            priority: 'MEDIUM',
            position: 1,
            dueDate: new Date('2023-12-31T23:59:59.000Z'),
            completedAt: null,
            isArchived: false,
            createdAt: new Date('2023-01-01T00:00:00.000Z'),
            updatedAt: new Date('2023-01-01T00:00:00.000Z'),
            parentId: null,
            assignee: {
              id: '550e8400-e29b-41d4-a716-446655440001',
              email: 'assignee@example.com',
              username: 'assigneeuser',
              first_name: 'Assignee',
              last_name: 'User',
            },
            creator: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              email: 'test@example.com',
              username: 'testuser',
              first_name: 'Test',
              last_name: 'User',
            },
            project: {
              id: '550e8400-e29b-41d4-a716-446655440003',
              name: 'Test Project',
              color: '#3b82f6',
            },
            commentCount: 2,
            tagCount: 1,
          },
        ],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        },
        filtersApplied: {
          status: 'TODO',
        },
      };

      tasksService.filterTasks.mockResolvedValue(mockServiceResponse);

      const result = await controller.filterTasks(
        mockUser,
        projectId,
        filterDto,
      );

      expect(result).toEqual(expectedTransformedResult);
      expect(tasksService.filterTasks).toHaveBeenCalledWith(
        mockUser.id,
        projectId,
        filterDto,
      );
    });

    it('should handle service errors during filtering', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440002';
      const filterDto = plainToInstance(TaskFilterDto, {
        status: 'TODO',
      });
      const error = new Error('Filter failed');

      tasksService.filterTasks.mockRejectedValue(error);

      await expect(
        controller.filterTasks(mockUser, projectId, filterDto),
      ).rejects.toThrow(error);
    });

    it('should handle empty filter results', async () => {
      const projectId = '550e8400-e29b-41d4-a716-446655440002';
      const filterDto = plainToInstance(TaskFilterDto, {
        status: 'COMPLETED',
      });

      const mockEmptyServiceResponse: any = {
        tasks: [],
        meta: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
          hasNext: false,
          hasPrevious: false,
        },
        filtersApplied: {
          status: 'COMPLETED',
        },
      };

      const expectedEmptyTransformedResult = {
        tasks: [],
        meta: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
          hasNext: false,
          hasPrevious: false,
        },
        filtersApplied: {
          status: 'COMPLETED',
        },
      };

      tasksService.filterTasks.mockResolvedValue(mockEmptyServiceResponse);

      const result = await controller.filterTasks(
        mockUser,
        projectId,
        filterDto,
      );

      expect(result).toEqual(expectedEmptyTransformedResult);
      expect(result.tasks).toHaveLength(0);
    });
  });

  describe('exportTasks', () => {
    it('should initiate task export successfully', async () => {
      const exportDto = plainToInstance(ExportTasksDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        format: 'csv',
        status: ['TODO', 'IN_PROGRESS'],
        dateRange: {
          start: '2023-01-01',
          end: '2023-12-31',
        },
      });

      const mockJobResult = {
        jobId: 'job-123',
        message: 'Export job created successfully. Format: CSV',
        statusUrl: '/api/tasks/export/job-123/status',
      };

      mockExportQueue.add.mockResolvedValue({ id: 'job-123' } as any);

      // Use the already mocked queue

      const result = await controller.exportTasks(mockUser, exportDto);

      expect(result).toEqual(mockJobResult);
      expect(mockExportQueue.add).toHaveBeenCalledWith(
        'export-tasks-csv',
        {
          userId: mockUser.id,
          filters: {
            projectId: exportDto.projectId,
            status: exportDto.status,
            dateRange: {
              start: new Date(exportDto.dateRange!.start),
              end: new Date(exportDto.dateRange!.end),
            },
          },
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      );
    });

    it('should handle export initiation errors', async () => {
      const exportDto = plainToInstance(ExportTasksDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        format: 'PDF',
      });

      const error = new Error('Export failed to initialise');
      mockExportQueue.add.mockRejectedValue(error);

      await expect(controller.exportTasks(mockUser, exportDto)).rejects.toThrow(
        error,
      );
    });

    it('should handle different export formats', async () => {
      const pdfExportDto = plainToInstance(ExportTasksDto, {
        projectId: '550e8400-e29b-41d4-a716-446655440002',
        format: 'pdf',
        priority: ['HIGH', 'URGENT'],
      });

      const mockJobResult = {
        jobId: 'job-456',
        message: 'Export job created successfully. Format: PDF',
        statusUrl: '/api/tasks/export/job-456/status',
      };

      mockExportQueue.add.mockResolvedValue({ id: 'job-456' } as any);

      const result = await controller.exportTasks(mockUser, pdfExportDto);

      expect(result).toEqual(mockJobResult);
      expect(mockExportQueue.add).toHaveBeenCalledWith(
        'export-tasks-pdf',
        expect.objectContaining({
          userId: mockUser.id,
          filters: expect.objectContaining({
            projectId: pdfExportDto.projectId,
            priority: ['HIGH', 'URGENT'],
          }) as Record<string, unknown>,
        }),
        expect.any(Object),
      );
    });
  });

  describe('getExportStatus', () => {
    it('should return export job status for queued job', async () => {
      const jobId = 'job-123';
      const mockJob = createMockJob({
        id: jobId,
        timestamp: Date.now(),
        data: { userId: mockUser.id },
        opts: {
          attempts: 3,
          priority: 0,
          delay: 0,
          repeat: null as any,
          backoff: 0,
          lifo: false,
          timeout: undefined,
          jobId: undefined,
          removeOnComplete: true,
          removeOnFail: false,
          stackTraceLimit: undefined,
        },
        processedOn: undefined,
        finishedOn: undefined,
        failedReason: undefined,
        returnvalue: null,
        getState: jest.fn().mockResolvedValue('waiting'),
        progress: jest.fn().mockReturnValue(0),
        isActive: jest.fn().mockReturnValue(false),
        isCompleted: jest.fn().mockReturnValue(false),
        isFailed: jest.fn().mockReturnValue(false),
        isWaiting: jest.fn().mockReturnValue(true),
      });

      mockExportQueue.getJob.mockResolvedValue(mockJob);

      const result = await controller.getExportStatus(mockUser, jobId);

      expect(result).toEqual({
        jobId,
        status: 'waiting',
        progress: 0,
        createdAt: expect.any(Date) as Date,
      });
    });

    it('should return export job status for completed job', async () => {
      const jobId = 'job-123';
      const mockJob = createMockJob({
        id: jobId,
        timestamp: Date.now() - 30000,
        data: { userId: mockUser.id },
        opts: {
          attempts: 3,
          priority: 0,
          delay: 0,
          repeat: null as any,
          backoff: 0,
          lifo: false,
          timeout: undefined,
          jobId: undefined,
          removeOnComplete: true,
          removeOnFail: false,
          stackTraceLimit: undefined,
        },
        processedOn: Date.now() - 10000,
        finishedOn: Date.now(),
        failedReason: undefined,
        returnvalue: {
          downloadUrl: '/tasks/export/job-123/download',
          filename: 'tasks-export.csv',
        },
        getState: jest.fn().mockResolvedValue('completed'),
        progress: jest.fn().mockReturnValue(100),
        isActive: jest.fn().mockReturnValue(false),
        isCompleted: jest.fn().mockReturnValue(true),
        isFailed: jest.fn().mockReturnValue(false),
        isWaiting: jest.fn().mockReturnValue(false),
      });

      mockExportQueue.getJob.mockResolvedValue(mockJob);

      const result = await controller.getExportStatus(mockUser, jobId);

      expect(result).toEqual({
        jobId,
        status: 'completed',
        progress: 100,
        createdAt: expect.any(Date) as Date,
        completedAt: expect.any(Date) as Date,
        downloadUrl: `/api/tasks/export/${jobId}/download`,
      });
    });

    it('should return export job status for failed job', async () => {
      const jobId = 'job-123';
      const mockJob = createMockJob({
        id: jobId,
        timestamp: Date.now() - 30000,
        data: { userId: mockUser.id },
        opts: {
          attempts: 3,
          priority: 0,
          delay: 0,
          repeat: null as any,
          backoff: 0,
          lifo: false,
          timeout: undefined,
          jobId: undefined,
          removeOnComplete: true,
          removeOnFail: false,
          stackTraceLimit: undefined,
        },
        processedOn: Date.now() - 5000,
        finishedOn: Date.now(),
        failedReason: 'Database connection failed',
        returnvalue: null,
        getState: jest.fn().mockResolvedValue('failed'),
        progress: jest.fn().mockReturnValue(0),
        isActive: jest.fn().mockReturnValue(false),
        isCompleted: jest.fn().mockReturnValue(false),
        isFailed: jest.fn().mockReturnValue(true),
        isWaiting: jest.fn().mockReturnValue(false),
      });

      mockExportQueue.getJob.mockResolvedValue(mockJob);

      const result = await controller.getExportStatus(mockUser, jobId);

      expect(result).toEqual({
        jobId,
        status: 'failed',
        progress: 0,
        createdAt: expect.any(Date) as Date,
        error: 'Database connection failed',
      });
    });

    it('should throw NotFoundException when job not found', async () => {
      const jobId = 'nonexistent-job';
      mockExportQueue.getJob.mockResolvedValue(null);

      await expect(controller.getExportStatus(mockUser, jobId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should handle queue errors during status check', async () => {
      const jobId = 'job-123';
      const error = new Error('Queue connection failed');
      mockExportQueue.getJob.mockRejectedValue(error);

      await expect(controller.getExportStatus(mockUser, jobId)).rejects.toThrow(
        error,
      );
    });
  });

  describe('downloadExport', () => {
    it('should download completed export file successfully', async () => {
      const jobId = 'job-123';
      const mockFilePath = '/exports/tasks-export-job-123.csv';
      const mockFileBuffer = Buffer.from('task,status\nTask 1,TODO\n');

      const mockJob = createMockJob({
        id: jobId,
        data: { userId: mockUser.id },
        isCompleted: jest.fn().mockReturnValue(true),
        getState: jest.fn().mockResolvedValue('completed'),
        returnvalue: {
          data: {
            filepath: mockFilePath,
            filename: 'tasks-export.csv',
            format: 'csv',
          },
        },
      });

      const mockQueue = {
        getJob: jest.fn().mockResolvedValue(mockJob),
      } as jest.Mocked<Partial<Queue>>;

      const mockResponse = createMockResponse({
        set: jest.fn(),
      });

      Object.defineProperty(controller, 'exportQueue', {
        value: mockQueue,
        writable: true,
      });

      // Mock fs.access to succeed and fs.readFile
      jest.spyOn(fs, 'access').mockResolvedValue(undefined);
      jest.spyOn(fs, 'readFile').mockResolvedValue(mockFileBuffer);

      const result = await controller.downloadExport(
        mockUser,
        jobId,
        mockResponse as Response,
      );

      expect(result).toBeInstanceOf(StreamableFile);
      expect(mockResponse.set).toHaveBeenCalledWith({
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="tasks-export.csv"',
        'Content-Length': '24',
      });
      expect(fs.readFile).toHaveBeenCalledWith(mockFilePath);
    });

    it('should throw NotFoundException when job not found', async () => {
      const jobId = 'nonexistent-job';
      const mockQueue = {
        getJob: jest.fn().mockResolvedValue(null),
      } as jest.Mocked<Partial<Queue>>;
      const mockResponse = createMockResponse();

      Object.defineProperty(controller, 'exportQueue', {
        value: mockQueue,
        writable: true,
      });

      await expect(
        controller.downloadExport(mockUser, jobId, mockResponse),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when job is not completed', async () => {
      const jobId = 'job-123';
      const mockJob = createMockJob({
        id: jobId,
        data: { userId: mockUser.id },
        isCompleted: jest.fn().mockReturnValue(false),
        getState: jest.fn().mockResolvedValue('active'),
        isActive: jest.fn().mockReturnValue(true),
      });

      const mockQueue = {
        getJob: jest.fn().mockResolvedValue(mockJob),
      } as jest.Mocked<Partial<Queue>>;
      const mockResponse = createMockResponse();

      Object.defineProperty(controller, 'exportQueue', {
        value: mockQueue,
        writable: true,
      });

      await expect(
        controller.downloadExport(mockUser, jobId, mockResponse),
      ).rejects.toThrow(NotFoundException);
    });

    it('should handle file read errors', async () => {
      const jobId = 'job-123';
      const mockFilePath = '/exports/missing-file.csv';

      const mockJob = createMockJob({
        id: jobId,
        data: { userId: mockUser.id },
        isCompleted: jest.fn().mockReturnValue(true),
        getState: jest.fn().mockResolvedValue('completed'),
        returnvalue: {
          data: {
            filepath: mockFilePath,
            filename: 'tasks-export.csv',
            format: 'csv',
          },
        },
      });

      const mockQueue = {
        getJob: jest.fn().mockResolvedValue(mockJob),
      } as jest.Mocked<Partial<Queue>>;
      const mockResponse = createMockResponse();

      Object.defineProperty(controller, 'exportQueue', {
        value: mockQueue,
        writable: true,
      });

      const fileError = new Error('File not found');
      // Mock fs.access to succeed so we reach fs.readFile
      jest.spyOn(fs, 'access').mockResolvedValue(undefined);
      jest.spyOn(fs, 'readFile').mockRejectedValue(fileError);

      await expect(
        controller.downloadExport(mockUser, jobId, mockResponse),
      ).rejects.toThrow(fileError);
    });

    it('should handle PDF export downloads', async () => {
      const jobId = 'job-456';
      const mockFilePath = '/exports/tasks-export-job-456.pdf';
      const mockFileBuffer = Buffer.from('PDF content');

      const mockJob = createMockJob({
        id: jobId,
        data: { userId: mockUser.id },
        isCompleted: jest.fn().mockReturnValue(true),
        getState: jest.fn().mockResolvedValue('completed'),
        returnvalue: {
          data: {
            filepath: mockFilePath,
            filename: 'tasks-export.pdf',
            format: 'pdf',
          },
        },
      });

      const mockQueue: MockQueue = {
        add: jest.fn().mockResolvedValue({ id: 'job-123' }),
        getJob: jest.fn().mockResolvedValue(mockJob),
      };

      const mockResponse = createMockResponse({
        set: jest.fn(),
      });

      Object.defineProperty(controller, 'exportQueue', {
        value: mockQueue,
        writable: true,
      });

      // Mock fs.access to succeed and fs.readFile
      jest.spyOn(fs, 'access').mockResolvedValue(undefined);
      jest.spyOn(fs, 'readFile').mockResolvedValue(mockFileBuffer);

      const result = await controller.downloadExport(
        mockUser,
        jobId,
        mockResponse as Response,
      );

      expect(result).toBeInstanceOf(StreamableFile);
      expect(mockResponse.set).toHaveBeenCalledWith({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="tasks-export.pdf"',
        'Content-Length': '11',
      });
    });
  });

  describe('findAllForUser', () => {
    it('should return all user tasks with default parameters', async () => {
      const mockFilterResponse: TaskFilterResponseDto = {
        tasks: mockTasks,
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
        filters_applied: {},
      };

      tasksService.filterTasksForUser.mockResolvedValue(mockFilterResponse);

      const result = await controller.findAllForUser(
        mockUser,
        new TaskFilterDto(),
      );

      expect(tasksService.filterTasksForUser).toHaveBeenCalledWith(
        mockUser.id,
        expect.any(TaskFilterDto),
      );
      expect(result).toEqual(mockFilterResponse);
    });

    it('should return filtered tasks with specified parameters', async () => {
      const filters = new TaskFilterDto();
      filters.status = ['TODO', 'IN_PROGRESS'];
      filters.page = 2;
      filters.limit = 10;

      const mockFilterResponse: TaskFilterResponseDto = {
        tasks: mockTasks,
        meta: {
          page: 2,
          limit: 10,
          total: 15,
          total_pages: 2,
          has_next: false,
          has_previous: true,
        },
        filters_applied: {
          status: ['TODO', 'IN_PROGRESS'],
        },
      };

      tasksService.filterTasksForUser.mockResolvedValue(mockFilterResponse);

      const result = await controller.findAllForUser(mockUser, filters);

      expect(tasksService.filterTasksForUser).toHaveBeenCalledWith(
        mockUser.id,
        filters,
      );
      expect(result).toEqual(mockFilterResponse);
    });

    it('should return empty result when user has no accessible tasks', async () => {
      const mockEmptyResponse: TaskFilterResponseDto = {
        tasks: [],
        meta: {
          page: 1,
          limit: 20,
          total: 0,
          total_pages: 0,
          has_next: false,
          has_previous: false,
        },
        filters_applied: {},
      };

      tasksService.filterTasksForUser.mockResolvedValue(mockEmptyResponse);

      const result = await controller.findAllForUser(
        mockUser,
        new TaskFilterDto(),
      );

      expect(result).toEqual(mockEmptyResponse);
      expect(result.tasks).toHaveLength(0);
    });

    it('should handle complex filtering with search and status', async () => {
      const filters = new TaskFilterDto();
      filters.search = 'important';
      filters.status = ['TODO'];
      filters.priority = ['HIGH'];

      const mockFilterResponse: TaskFilterResponseDto = {
        tasks: [mockTask],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          total_pages: 1,
          has_next: false,
          has_previous: false,
        },
        filters_applied: {
          search: 'important',
          status: ['TODO'],
          priority: ['HIGH'],
        },
      };

      tasksService.filterTasksForUser.mockResolvedValue(mockFilterResponse);

      const result = await controller.findAllForUser(mockUser, filters);

      expect(tasksService.filterTasksForUser).toHaveBeenCalledWith(
        mockUser.id,
        filters,
      );
      expect(result).toEqual(mockFilterResponse);
      expect(result.filters_applied).toEqual({
        search: 'important',
        status: ['TODO'],
        priority: ['HIGH'],
      });
    });
  });
});
