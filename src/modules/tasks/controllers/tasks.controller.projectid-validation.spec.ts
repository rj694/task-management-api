import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { Queue } from 'bull';

import { TasksController } from './tasks.controller';
import {
  TasksService,
  TaskAttachmentsService,
  TaskDependenciesService,
  ResponseTransformationService,
} from '../services';
import { QueueService } from '../../queues/services';
import { CreateTaskWithProjectDto } from '../dto/create-task-with-project.dto';
import { Priority, TaskStatus } from '@prisma/client';

/**
 * Unit tests for TasksController projectId validation enhancement
 *
 * These tests specifically target the defence-in-depth validation
 * added to the controller to prevent the 500 error issue when projectId
 * is missing from the request body.
 *
 * Test Coverage:
 * - Controller-level validation for missing projectId
 * - Defence-in-depth validation behaviour
 * - Error message consistency
 * - Controller delegation to service when validation passes
 */
describe('TasksController - ProjectId Validation', () => {
  let controller: TasksController;
  let tasksService: jest.Mocked<TasksService>;

  // Mock user for authentication
  const mockUser: User = {
    id: '8855d855-d5d7-469e-b5ff-68c58aa58647',
    email: 'test@example.com',
    password_hash: 'hashed_password',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
    avatar_url: null,
    is_verified: true,
    created_at: new Date(),
    updated_at: new Date(),
  };

  beforeEach(async () => {
    // Create comprehensive mock services following the established pattern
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

    const mockResponseTransformationService = {
      transformFilterResponse: jest.fn().mockImplementation(data => data),
    };

    const mockQueueService = {
      addExportJob: jest.fn(),
      getExportJobStatus: jest.fn(),
      getExportJobResult: jest.fn(),
    };

    const mockExportQueue = {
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
          useValue: mockResponseTransformationService,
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
    }).compile();

    controller = module.get<TasksController>(TasksController);
    tasksService = module.get(TasksService);
  });

  describe('createWithProjectInBody - Defence-in-depth Validation', () => {
    it('should throw BadRequestException when projectId is undefined', async () => {
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        description: 'Test description',
        priority: Priority.HIGH,
        // projectId is undefined
      } as CreateTaskWithProjectDto;

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow('Project ID is required');

      // Ensure service is not called when validation fails
      expect(tasksService.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when projectId is null', async () => {
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        description: 'Test description',
        priority: Priority.HIGH,
        projectId: null as unknown as string, // Explicitly null
      };

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow('Project ID is required');

      expect(tasksService.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when projectId is empty string', async () => {
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        description: 'Test description',
        priority: Priority.HIGH,
        projectId: '', // Empty string
      };

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow('Project ID is required');

      expect(tasksService.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when projectId is whitespace only', async () => {
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        description: 'Test description',
        priority: Priority.HIGH,
        projectId: '   ', // Whitespace only
      };

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(BadRequestException);

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow('Project ID is required');

      expect(tasksService.create).not.toHaveBeenCalled();
    });

    it('should pass validation and call service when projectId is valid', async () => {
      const validProjectId = '550e8400-e29b-41d4-a716-446655440000';
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        description: 'Test description',
        priority: Priority.HIGH,
        status: TaskStatus.TODO,
        projectId: validProjectId,
      };

      // Mock successful task creation
      const mockCreatedTask = {
        id: '123e4567-e89b-42d3-a456-426614174000',
        title: createTaskDto.title,
        description: createTaskDto.description,
        priority: createTaskDto.priority,
        status: createTaskDto.status,
        project_id: validProjectId,
        project: {
          id: validProjectId,
          name: 'Test Project',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      tasksService.create.mockResolvedValue(mockCreatedTask as any);

      const result = await controller.createWithProjectInBody(
        mockUser,
        createTaskDto,
      );

      // Verify controller calls service with correct parameters
      expect(tasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        validProjectId,
        {
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: createTaskDto.priority,
          status: createTaskDto.status,
        },
      );

      expect(tasksService.create).toHaveBeenCalledTimes(1);
      expect(result).toBeDefined();
    });

    it('should handle service errors after validation passes', async () => {
      const validProjectId = '550e8400-e29b-41d4-a716-446655440000';
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        projectId: validProjectId,
      };

      // Mock service to throw an error (e.g., project not found)
      const serviceError = new Error('Project not found');
      tasksService.create.mockRejectedValue(serviceError);

      // Controller validation should pass, but service should throw
      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(serviceError);

      // Verify controller did call service (validation passed)
      expect(tasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        validProjectId,
        {
          title: createTaskDto.title,
        },
      );
    });
  });

  describe('Edge Cases and Boundary Conditions', () => {
    it('should handle projectId with only whitespace characters', async () => {
      const edgeCases = [
        '\t', // Tab character
        '\n', // Newline
        '\r', // Carriage return
        ' \t\n\r ', // Mixed whitespace
      ];

      for (const projectId of edgeCases) {
        const createTaskDto: CreateTaskWithProjectDto = {
          title: 'Test Task',
          projectId,
        };

        await expect(
          controller.createWithProjectInBody(mockUser, createTaskDto),
        ).rejects.toThrow(BadRequestException);

        await expect(
          controller.createWithProjectInBody(mockUser, createTaskDto),
        ).rejects.toThrow('Project ID is required');
      }

      // Ensure service is never called for any edge case
      expect(tasksService.create).not.toHaveBeenCalled();
    });

    it('should pass validation for valid UUID projectId formats', async () => {
      const validUUIDs = [
        '550e8400-e29b-41d4-a716-446655440000',
        '123e4567-e89b-42d3-a456-426614174000',
        'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        '12345678-1234-5678-9012-123456789012',
      ];

      // Mock successful service response for all cases
      tasksService.create.mockResolvedValue({
        id: '999e8400-e29b-41d4-a716-446655440000',
        title: 'Test Task',
        project_id: 'mock-project-id',
      } as any);

      for (const projectId of validUUIDs) {
        const createTaskDto: CreateTaskWithProjectDto = {
          title: 'Test Task',
          projectId,
        };

        // Should not throw validation error
        await expect(
          controller.createWithProjectInBody(mockUser, createTaskDto),
        ).resolves.toBeDefined();
      }

      // Verify service was called for each valid UUID
      expect(tasksService.create).toHaveBeenCalledTimes(validUUIDs.length);
    });

    it('should handle very long projectId strings', async () => {
      const longProjectId = 'a'.repeat(1000); // Very long string
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        projectId: longProjectId,
      };

      // Mock service response (service will handle UUID validation)
      tasksService.create.mockResolvedValue({
        id: '999e8400-e29b-41d4-a716-446655440000',
        title: 'Test Task',
        project_id: longProjectId,
      } as any);

      // Controller validation should pass (only checks for presence)
      // Service will handle UUID format validation
      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).resolves.toBeDefined();

      expect(tasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        longProjectId,
        {
          title: createTaskDto.title,
        },
      );
    });
  });

  describe('Error Message Consistency', () => {
    it('should provide consistent error message for all missing projectId scenarios', async () => {
      const scenarios = [
        { name: 'undefined', projectId: undefined },
        { name: 'null', projectId: null },
        { name: 'empty string', projectId: '' },
        { name: 'whitespace', projectId: '   ' },
      ];

      for (const scenario of scenarios) {
        const createTaskDto: CreateTaskWithProjectDto = {
          title: 'Test Task',
          projectId: scenario.projectId as string,
        };

        await expect(
          controller.createWithProjectInBody(mockUser, createTaskDto),
        ).rejects.toThrow(BadRequestException);

        await expect(
          controller.createWithProjectInBody(mockUser, createTaskDto),
        ).rejects.toThrow('Project ID is required');
      }
    });

    it('should throw BadRequestException with correct error type', async () => {
      const createTaskDto: CreateTaskWithProjectDto = {
        title: 'Test Task',
        projectId: '',
      };

      await expect(
        controller.createWithProjectInBody(mockUser, createTaskDto),
      ).rejects.toThrow(BadRequestException);

      const error = await controller
        .createWithProjectInBody(mockUser, createTaskDto)
        .catch(e => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getStatus()).toBe(400);
      expect(error.message).toBe('Project ID is required');
    });
  });
});
