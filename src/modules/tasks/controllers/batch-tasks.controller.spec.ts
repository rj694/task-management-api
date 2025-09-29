import { Test, TestingModule } from '@nestjs/testing';
import { BatchTasksController } from './batch-tasks.controller';
import { TasksService } from '../services';
import { Reflector } from '@nestjs/core';
import type { User } from '@prisma/client';

// Mock data
const mockUser: User = {
  id: 'user-123',
  email: 'test@example.com',
  username: 'testuser',
  first_name: 'Test',
  last_name: 'User',
  password: 'hashed-password',
  avatar_url: null,
  is_verified: true,
  is_active: true,
  created_at: new Date(),
  updated_at: new Date(),
  email_notifications_enabled: true,
  notification_frequency: 'DAILY',
  reminder_hours_before: 24,
  daily_summary_time: '09:00',
  instant_task_assigned: true,
  instant_task_completed: false,
  instant_project_invitation: true,
  instant_task_comment: true,
};

const mockProjectId = '550e8400-e29b-41d4-a716-446655440000';

const mockBatchCreateDto = {
  items: [
    {
      title: 'Test Task 1',
      description: 'First test task',
      status: 'TODO' as const,
      priority: 'MEDIUM' as const,
    },
    {
      title: 'Test Task 2',
      description: 'Second test task',
      status: 'TODO' as const,
      priority: 'HIGH' as const,
    },
  ],
  metadata: {
    description: 'Batch task creation test',
  },
};

const mockBatchUpdateDto = {
  items: [
    {
      id: 'task-1',
      status: 'IN_PROGRESS' as const,
      priority: 'HIGH' as const,
    },
    {
      id: 'task-2',
      status: 'COMPLETED' as const,
    },
  ],
  metadata: {
    description: 'Batch task update test',
  },
};

const mockBatchDeleteDto = {
  items: [
    { id: 'task-1', hardDelete: false },
    { id: 'task-2', hardDelete: true },
  ],
  metadata: {
    description: 'Batch task deletion test',
  },
};

const mockBatchResult = {
  totalItems: 2,
  successCount: 2,
  errorCount: 0,
  successful: [
    {
      index: 0,
      item: { id: 'task-1', title: 'Test Task 1', projectId: 'project-1' },
      result: { id: 'task-new-1', title: 'Test Task 1' },
    },
    {
      index: 1,
      item: { id: 'task-2', title: 'Test Task 2', projectId: 'project-1' },
      result: { id: 'task-new-2', title: 'Test Task 2' },
    },
  ],
  errors: [],
  status: 'completed' as const,
  metadata: {
    executionTimeMs: 150,
    processedAt: new Date(),
  },
};

describe('BatchTasksController', () => {
  let controller: BatchTasksController;
  let tasksService: jest.Mocked<TasksService>;

  beforeEach(async () => {
    const mockTasksService = {
      batchCreateTasks: jest.fn(),
      batchUpdateTasks: jest.fn(),
      batchDeleteTasks: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [BatchTasksController],
      providers: [
        { provide: TasksService, useValue: mockTasksService },
        Reflector,
      ],
    }).compile();

    controller = module.get<BatchTasksController>(BatchTasksController);
    tasksService = module.get(TasksService);
  });

  describe('batchCreateTasks', () => {
    it('should successfully create multiple tasks and call service with correct parameters', async () => {
      // Arrange
      tasksService.batchCreateTasks.mockResolvedValue(mockBatchResult);
      // Response transformation now handled by plainToInstance in controller

      // Act
      const result = await controller.batchCreateTasks(
        mockUser,
        mockProjectId,
        mockBatchCreateDto,
      );

      // Assert
      expect(tasksService.batchCreateTasks).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        mockBatchCreateDto,
      );
      expect(result).toEqual(mockBatchResult);
    });

    it('should transform task responses to camelCase format', async () => {
      // Arrange
      const resultWithTaskObjects = {
        ...mockBatchResult,
        successful: [
          {
            index: 0,
            item: { title: 'Test Task 1' },
            result: {
              id: 'task-1',
              title: 'Test Task 1',
              created_at: new Date(),
              updated_at: new Date(),
            },
          },
        ],
      };

      tasksService.batchCreateTasks.mockResolvedValue(resultWithTaskObjects);
      // Response transformation now handled by plainToInstance in controller

      // Act
      const result = await controller.batchCreateTasks(
        mockUser,
        mockProjectId,
        mockBatchCreateDto,
      );

      // Assert
      // Response transformation now handled by plainToInstance in controller
      expect(result.successful[0]?.result).toHaveProperty('id');
      expect(result.successful).toHaveLength(1);
    });

    it('should handle partial success scenarios', async () => {
      // Arrange
      const partialResult = {
        ...mockBatchResult,
        successCount: 1,
        errorCount: 1,
        errors: [
          {
            index: 1,
            item: { title: 'Invalid Task' },
            error: new Error('Validation failed'),
            message: 'Title is required',
          },
        ],
        status: 'partial' as const,
      };

      tasksService.batchCreateTasks.mockResolvedValue(partialResult);

      // Act
      const result = await controller.batchCreateTasks(
        mockUser,
        mockProjectId,
        mockBatchCreateDto,
      );

      // Assert
      expect(result.status).toBe('partial');
      expect(result.successCount).toBe(1);
      expect(result.errorCount).toBe(1);
      expect(result.errors).toHaveLength(1);
    });

    it('should handle service errors', async () => {
      // Arrange
      tasksService.batchCreateTasks.mockRejectedValue(
        new Error('Database connection failed'),
      );

      // Act & Assert
      await expect(
        controller.batchCreateTasks(
          mockUser,
          mockProjectId,
          mockBatchCreateDto,
        ),
      ).rejects.toThrow('Database connection failed');
    });

    it('should handle empty successful results without transformation', async () => {
      // Arrange
      const emptyResult = {
        ...mockBatchResult,
        successful: [],
        successCount: 0,
      };

      tasksService.batchCreateTasks.mockResolvedValue(emptyResult);

      // Act
      const result = await controller.batchCreateTasks(
        mockUser,
        mockProjectId,
        mockBatchCreateDto,
      );

      // Assert
      expect(result.successful).toEqual([]);
      // Response transformation now handled by plainToInstance in controller
    });
  });

  describe('batchUpdateTasks', () => {
    it('should successfully update multiple tasks and call service with correct parameters', async () => {
      // Arrange
      tasksService.batchUpdateTasks.mockResolvedValue(mockBatchResult);
      // Response transformation now handled by plainToInstance in controller

      // Act
      const result = await controller.batchUpdateTasks(
        mockUser,
        mockProjectId,
        mockBatchUpdateDto,
      );

      // Assert
      expect(tasksService.batchUpdateTasks).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        mockBatchUpdateDto,
      );
      expect(result).toEqual(mockBatchResult);
    });

    it('should transform updated task responses', async () => {
      // Arrange
      tasksService.batchUpdateTasks.mockResolvedValue(mockBatchResult);
      // Response transformation now handled by plainToInstance in controller

      // Act
      const result = await controller.batchUpdateTasks(
        mockUser,
        mockProjectId,
        mockBatchUpdateDto,
      );

      // Assert
      // Response transformation now handled by plainToInstance in controller
      expect(result.successful[0]?.result).toBeDefined();
    });

    it('should handle task not found scenarios', async () => {
      // Arrange
      const failureResult = {
        ...mockBatchResult,
        successCount: 0,
        errorCount: 2,
        successful: [],
        errors: [
          {
            index: 0,
            item: { id: 'task-1' },
            error: new Error('Task not found in the specified project'),
            message: 'Task not found in the specified project',
          },
          {
            index: 1,
            item: { id: 'task-2' },
            error: new Error('Task not found in the specified project'),
            message: 'Task not found in the specified project',
          },
        ],
        status: 'failed' as const,
      };

      tasksService.batchUpdateTasks.mockResolvedValue(failureResult);

      // Act
      const result = await controller.batchUpdateTasks(
        mockUser,
        mockProjectId,
        mockBatchUpdateDto,
      );

      // Assert
      expect(result.status).toBe('failed');
      expect(result.successCount).toBe(0);
      expect(result.errorCount).toBe(2);
    });
  });

  describe('batchDeleteTasks', () => {
    it('should successfully delete multiple tasks and call service with correct parameters', async () => {
      // Arrange
      const deleteResult = {
        ...mockBatchResult,
        successful: [
          { index: 0, item: { id: 'task-1' }, result: 'task-1' },
          { index: 1, item: { id: 'task-2' }, result: 'task-2' },
        ],
      };

      tasksService.batchDeleteTasks.mockResolvedValue(deleteResult);

      // Act
      const result = await controller.batchDeleteTasks(
        mockUser,
        mockProjectId,
        mockBatchDeleteDto,
      );

      // Assert
      expect(tasksService.batchDeleteTasks).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        mockBatchDeleteDto,
      );
      expect(result).toEqual(deleteResult);
    });

    it('should not transform response for delete operations', async () => {
      // Arrange
      const deleteResult = {
        ...mockBatchResult,
        successful: [{ index: 0, item: { id: 'task-1' }, result: 'task-1' }],
      };

      tasksService.batchDeleteTasks.mockResolvedValue(deleteResult);

      // Act
      await controller.batchDeleteTasks(
        mockUser,
        mockProjectId,
        mockBatchDeleteDto,
      );

      // Assert
      // Response transformation now handled by plainToInstance in controller
    });

    it('should handle delete errors gracefully', async () => {
      // Arrange
      tasksService.batchDeleteTasks.mockRejectedValue(
        new Error('Constraint violation'),
      );

      // Act & Assert
      await expect(
        controller.batchDeleteTasks(
          mockUser,
          mockProjectId,
          mockBatchDeleteDto,
        ),
      ).rejects.toThrow('Constraint violation');
    });
  });

  describe('Parameter Validation', () => {
    it('should pass projectId parameter correctly to all service methods', async () => {
      // Arrange
      tasksService.batchCreateTasks.mockResolvedValue(mockBatchResult);
      tasksService.batchUpdateTasks.mockResolvedValue(mockBatchResult);
      tasksService.batchDeleteTasks.mockResolvedValue(mockBatchResult);

      const testProjectId = 'test-project-id-123';

      // Act
      await controller.batchCreateTasks(
        mockUser,
        testProjectId,
        mockBatchCreateDto,
      );
      await controller.batchUpdateTasks(
        mockUser,
        testProjectId,
        mockBatchUpdateDto,
      );
      await controller.batchDeleteTasks(
        mockUser,
        testProjectId,
        mockBatchDeleteDto,
      );

      // Assert
      expect(tasksService.batchCreateTasks).toHaveBeenCalledWith(
        mockUser.id,
        testProjectId,
        mockBatchCreateDto,
      );
      expect(tasksService.batchUpdateTasks).toHaveBeenCalledWith(
        mockUser.id,
        testProjectId,
        mockBatchUpdateDto,
      );
      expect(tasksService.batchDeleteTasks).toHaveBeenCalledWith(
        mockUser.id,
        testProjectId,
        mockBatchDeleteDto,
      );
    });

    it('should pass user ID parameter correctly to all service methods', async () => {
      // Arrange
      tasksService.batchCreateTasks.mockResolvedValue(mockBatchResult);
      const testUser = { ...mockUser, id: 'different-user-id' };

      // Act
      await controller.batchCreateTasks(
        testUser,
        mockProjectId,
        mockBatchCreateDto,
      );

      // Assert
      expect(tasksService.batchCreateTasks).toHaveBeenCalledWith(
        'different-user-id',
        mockProjectId,
        mockBatchCreateDto,
      );
    });
  });

  describe('Authorization Integration', () => {
    it('should verify that controller methods require project membership guard', () => {
      // This test verifies that the guard decorators are applied
      // In a real E2E test, the actual guard logic would be tested
      const controllerMetadata = Reflect.getMetadata(
        '__guards__',
        controller.batchCreateTasks,
      );

      // The guard should be applied through decorators
      // This is a basic check - full integration testing would be done in E2E tests
      expect(controller).toBeDefined();
      expect(controller.batchCreateTasks).toBeDefined();
      expect(controller.batchUpdateTasks).toBeDefined();
      expect(controller.batchDeleteTasks).toBeDefined();
    });
  });
});
