import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import type { User, RecurringTaskPattern } from '@prisma/client';

import { RecurringTasksController } from './recurring-tasks.controller';
import { RecurringTasksService } from '../services';
import { ProjectMembershipGuard } from '@common/shared';
import {
  CreateRecurringTaskDto,
  UpdateRecurringTaskDto,
  RecurringTaskResponseDto,
  RecurringTaskFilterDto,
} from '../dto';

describe('RecurringTasksController', () => {
  let controller: RecurringTasksController;
  let recurringTasksService: jest.Mocked<RecurringTasksService>;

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
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  };

  const mockProjectId = '550e8400-e29b-41d4-a716-446655440001';
  const mockPatternId = '550e8400-e29b-41d4-a716-446655440002';

  // Mock recurring task pattern with relations
  const mockRecurringTaskPattern: any = {
    id: mockPatternId,
    name: 'Daily Standup Preparation',
    description: 'Prepare for daily standup meeting',
    title: 'Daily Standup: {{date}}',
    task_description: 'Prepare talking points for standup',
    priority: 'MEDIUM' as const,
    estimated_hours: 1,
    tags: ['standup', 'meeting'],
    recurrence_type: 'DAILY' as const,
    interval_value: 1,
    days_of_week: null,
    day_of_month: null,
    time_of_day: '09:00',
    starts_at: new Date('2023-01-01T09:00:00.000Z'),
    ends_at: null,
    max_occurrences: null,
    assignee_id: mockUser.id,
    auto_assign: true,
    days_until_due: 1,
    is_active: true,
    is_paused: false,
    created_at: new Date('2023-01-01T00:00:00.000Z'),
    updated_at: new Date('2023-01-01T00:00:00.000Z'),
    created_by_id: mockUser.id,
    project_id: mockProjectId,
    total_generated: 5,
    last_generated_at: new Date('2023-01-05T09:00:00.000Z'),
    next_generation: new Date('2023-01-06T09:00:00.000Z'),
    // Add required relations
    created_by: mockUser,
    assignee: null,
  };

  // Mock service response for findAll
  const mockFindAllResponse = {
    data: [mockRecurringTaskPattern],
    total: 1,
    page: 1,
    limit: 10,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };

  beforeEach(async () => {
    const mockRecurringTasksService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
      pause: jest.fn(),
      resume: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecurringTasksController],
      providers: [
        {
          provide: RecurringTasksService,
          useValue: mockRecurringTasksService,
        },
      ],
    })
      .overrideGuard(ProjectMembershipGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<RecurringTasksController>(RecurringTasksController);
    recurringTasksService = module.get(RecurringTasksService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    const createDto: CreateRecurringTaskDto = {
      name: 'Daily Standup Preparation',
      description: 'Prepare for daily standup meeting',
      title: 'Daily Standup: {{date}}',
      taskDescription: 'Prepare talking points for standup',
      priority: 'MEDIUM' as const,
      estimatedHours: 1,
      tags: ['standup', 'meeting'],
      recurrenceType: 'DAILY' as const,
      intervalValue: 1,
      timeOfDay: '09:00',
      startsAt: '2023-01-01T09:00:00.000Z',
      assigneeId: mockUser.id,
      autoAssign: true,
      daysUntilDue: 1,
    };

    it('should create a recurring task pattern successfully', async () => {
      // Arrange
      recurringTasksService.create.mockResolvedValue(mockRecurringTaskPattern);

      // Act
      const result = await controller.create(
        mockUser,
        mockProjectId,
        createDto,
      );

      // Assert
      expect(recurringTasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        createDto,
      );
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.id).toBe(mockRecurringTaskPattern.id);
      expect(result.name).toBe(mockRecurringTaskPattern.name);
    });

    it('should handle service errors when creating pattern', async () => {
      // Arrange
      const error = new Error('Service error');
      recurringTasksService.create.mockRejectedValue(error);

      // Act & Assert
      await expect(
        controller.create(mockUser, mockProjectId, createDto),
      ).rejects.toThrow('Service error');

      expect(recurringTasksService.create).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        createDto,
      );
    });
  });

  describe('findAll', () => {
    const filterDto: RecurringTaskFilterDto = {
      page: 1,
      limit: 10,
    };

    it('should return paginated recurring task patterns', async () => {
      // Arrange
      recurringTasksService.findAll.mockResolvedValue(mockFindAllResponse);

      // Act
      const result = await controller.findAll(
        mockUser,
        mockProjectId,
        filterDto,
      );

      // Assert
      expect(recurringTasksService.findAll).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        filterDto,
      );
      expect(result).toEqual({
        ...mockFindAllResponse,
        data: expect.arrayContaining([
          expect.objectContaining({
            id: mockRecurringTaskPattern.id,
            name: mockRecurringTaskPattern.name,
          }),
        ]) as RecurringTaskResponseDto[],
      });
      expect(result.data[0]).toBeInstanceOf(RecurringTaskResponseDto);
    });

    it('should handle service errors when finding all patterns', async () => {
      // Arrange
      const error = new Error('Database error');
      recurringTasksService.findAll.mockRejectedValue(error);

      // Act & Assert
      await expect(
        controller.findAll(mockUser, mockProjectId, filterDto),
      ).rejects.toThrow('Database error');

      expect(recurringTasksService.findAll).toHaveBeenCalledWith(
        mockUser.id,
        mockProjectId,
        filterDto,
      );
    });
  });

  describe('findOne', () => {
    it('should return a single recurring task pattern', async () => {
      // Arrange
      recurringTasksService.findOne.mockResolvedValue(mockRecurringTaskPattern);

      // Act
      const result = await controller.findOne(mockUser, mockPatternId);

      // Assert
      expect(recurringTasksService.findOne).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.id).toBe(mockRecurringTaskPattern.id);
      expect(result.name).toBe(mockRecurringTaskPattern.name);
    });

    it('should handle service errors when finding one pattern', async () => {
      // Arrange
      const error = new Error('Pattern not found');
      recurringTasksService.findOne.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.findOne(mockUser, mockPatternId)).rejects.toThrow(
        'Pattern not found',
      );

      expect(recurringTasksService.findOne).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
    });
  });

  describe('update', () => {
    const updateDto: UpdateRecurringTaskDto = {
      name: 'Updated Daily Standup Preparation',
      description: 'Updated description',
    };

    it('should update a recurring task pattern successfully', async () => {
      // Arrange
      const updatedPattern = {
        ...mockRecurringTaskPattern,
        name: updateDto.name!,
        description: updateDto.description!,
      };
      recurringTasksService.update.mockResolvedValue(updatedPattern);

      // Act
      const result = await controller.update(
        mockUser,
        mockPatternId,
        updateDto,
      );

      // Assert
      expect(recurringTasksService.update).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
        updateDto,
      );
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.id).toBe(mockPatternId);
      expect(result.name).toBe(updateDto.name);
    });

    it('should handle service errors when updating pattern', async () => {
      // Arrange
      const error = new Error('Update failed');
      recurringTasksService.update.mockRejectedValue(error);

      // Act & Assert
      await expect(
        controller.update(mockUser, mockPatternId, updateDto),
      ).rejects.toThrow('Update failed');

      expect(recurringTasksService.update).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
        updateDto,
      );
    });
  });

  describe('remove', () => {
    it('should delete a recurring task pattern successfully', async () => {
      // Arrange
      recurringTasksService.remove.mockResolvedValue(undefined);

      // Act
      const result = await controller.remove(mockUser, mockPatternId);

      // Assert
      expect(recurringTasksService.remove).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
      expect(result).toBeUndefined();
    });

    it('should handle service errors when removing pattern', async () => {
      // Arrange
      const error = new Error('Delete failed');
      recurringTasksService.remove.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.remove(mockUser, mockPatternId)).rejects.toThrow(
        'Delete failed',
      );

      expect(recurringTasksService.remove).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
    });
  });

  describe('pause', () => {
    it('should pause a recurring task pattern successfully', async () => {
      // Arrange
      const pausedPattern = {
        ...mockRecurringTaskPattern,
        is_paused: true,
      };
      recurringTasksService.pause.mockResolvedValue(pausedPattern);

      // Act
      const result = await controller.pause(mockUser, mockPatternId);

      // Assert
      expect(recurringTasksService.pause).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.id).toBe(mockPatternId);
      expect(result.isPaused).toBe(true);
    });

    it('should handle service errors when pausing pattern', async () => {
      // Arrange
      const error = new Error('Pause failed');
      recurringTasksService.pause.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.pause(mockUser, mockPatternId)).rejects.toThrow(
        'Pause failed',
      );

      expect(recurringTasksService.pause).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
    });
  });

  describe('resume', () => {
    it('should resume a recurring task pattern successfully', async () => {
      // Arrange
      const resumedPattern = {
        ...mockRecurringTaskPattern,
        is_paused: false,
      };
      recurringTasksService.resume.mockResolvedValue(resumedPattern);

      // Act
      const result = await controller.resume(mockUser, mockPatternId);

      // Assert
      expect(recurringTasksService.resume).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.id).toBe(mockPatternId);
      expect(result.isPaused).toBe(false);
    });

    it('should handle service errors when resuming pattern', async () => {
      // Arrange
      const error = new Error('Resume failed');
      recurringTasksService.resume.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.resume(mockUser, mockPatternId)).rejects.toThrow(
        'Resume failed',
      );

      expect(recurringTasksService.resume).toHaveBeenCalledWith(
        mockUser.id,
        mockPatternId,
      );
    });
  });

  describe('response transformation', () => {
    it('should properly transform responses to DTOs using plainToInstance', async () => {
      // Arrange
      recurringTasksService.create.mockResolvedValue(mockRecurringTaskPattern);
      const createDto: CreateRecurringTaskDto = {
        name: 'Test Pattern',
        title: 'Test Task',
        recurrenceType: 'DAILY' as const,
        intervalValue: 1,
        startsAt: '2023-01-01T09:00:00.000Z',
      };

      // Act
      const result = await controller.create(
        mockUser,
        mockProjectId,
        createDto,
      );

      // Assert
      expect(result).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result).toEqual(
        plainToInstance(RecurringTaskResponseDto, mockRecurringTaskPattern, {
          excludeExtraneousValues: true,
        }),
      );
    });

    it('should transform findAll response data array to DTOs', async () => {
      // Arrange
      recurringTasksService.findAll.mockResolvedValue(mockFindAllResponse);

      // Act
      const result = await controller.findAll(mockUser, mockProjectId, {
        page: 1,
        limit: 10,
      });

      // Assert
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toBeInstanceOf(RecurringTaskResponseDto);
      expect(result.data[0]).toEqual(
        plainToInstance(RecurringTaskResponseDto, mockRecurringTaskPattern, {
          excludeExtraneousValues: true,
        }),
      );
    });
  });
});
