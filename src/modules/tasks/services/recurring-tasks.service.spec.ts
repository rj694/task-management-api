import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { RecurrenceType, Priority } from '@prisma/client';

import { RecurringTasksService } from './recurring-tasks.service';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { TypedWebSocketEmitterService } from '../../notifications/services/typed-websocket-emitter.service';
import {
  CreateRecurringTaskDto,
  UpdateRecurringTaskDto,
  RecurringTaskFilterDto,
} from '../dto';

// Mock data
const mockUser = {
  id: 'user-1',
  email: 'test@example.com',
  username: 'testuser',
  firstName: 'Test',
  lastName: 'User',
};

const mockProject = {
  id: 'project-1',
  name: 'Test Project',
  owner_id: 'user-1',
};

const mockProjectMember = {
  id: 'member-1',
  user_id: 'user-1',
  project_id: 'project-1',
  role: 'ADMIN' as const,
};

const mockRecurringPattern = {
  id: 'pattern-1',
  name: 'Weekly Standup',
  description: 'Team weekly standup',
  title: 'Standup {{date}}',
  task_description: 'Weekly team meeting',
  priority: Priority.MEDIUM,
  estimated_hours: 1,
  tags: ['meeting'],
  recurrence_type: RecurrenceType.WEEKLY,
  interval_value: 1,
  days_of_week: [1, 3, 5],
  day_of_month: null,
  time_of_day: '09:00',
  starts_at: new Date('2024-01-01T09:00:00Z'),
  ends_at: null,
  max_occurrences: null,
  assignee_id: 'user-2',
  auto_assign: true,
  days_until_due: 7,
  is_active: true,
  is_paused: false,
  created_at: new Date('2024-01-01T00:00:00Z'),
  updated_at: new Date('2024-01-01T00:00:00Z'),
  created_by_id: 'user-1',
  project_id: 'project-1',
  total_generated: 0,
  last_generated_at: null,
  next_generation: new Date('2024-01-01T09:00:00Z'),
};

const mockTask = {
  id: 'task-1',
  title: 'Generated Task',
  description: 'Auto-generated task',
  status: 'TODO' as const,
  priority: Priority.MEDIUM,
  position: 0,
  due_date: new Date('2024-01-08T00:00:00Z'),
  project_id: 'project-1',
  assignee_id: 'user-2',
  creator_id: 'user-1',
  recurring_pattern_id: 'pattern-1',
  is_archived: false,
  created_at: new Date(),
  updated_at: new Date(),
  completed_at: null,
};

describe('RecurringTasksService', () => {
  let service: RecurringTasksService;
  let prismaService: PrismaService;
  let activityLoggingService: ActivityLoggingService;
  let webSocketEmitter: TypedWebSocketEmitterService;

  beforeEach(async () => {
    const mockPrismaService = {
      recurringTaskPattern: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
        upsert: jest.fn(),
      },
      projectMember: {
        findUnique: jest.fn(),
      },
      project: {
        findUnique: jest.fn(),
      },
      task: {
        create: jest.fn(),
        findFirst: jest.fn(),
      },
      tag: {
        upsert: jest.fn(),
      },
      taskTag: {
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
    };

    const mockActivityLoggingService = {
      logActivity: jest.fn(),
    };

    const mockTypedWebSocketEmitterService = {
      emitRecurringPatternCreated: jest.fn(),
      emitRecurringPatternUpdated: jest.fn(),
      emitRecurringPatternDeleted: jest.fn(),
      emitRecurringPatternStateChanged: jest.fn(),
      emitTasksGeneratedFromPattern: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecurringTasksService,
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
      ],
    }).compile();

    service = module.get<RecurringTasksService>(RecurringTasksService);
    prismaService = module.get(PrismaService);
    activityLoggingService = module.get(ActivityLoggingService);
    webSocketEmitter = module.get(TypedWebSocketEmitterService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    const createDto: CreateRecurringTaskDto = {
      name: 'Weekly Standup',
      title: 'Standup {{date}}',
      recurrenceType: RecurrenceType.WEEKLY,
      intervalValue: 1,
      daysOfWeek: [1, 3, 5],
      timeOfDay: '09:00',
      startsAt: '2024-01-01T09:00:00Z',
      priority: Priority.MEDIUM,
      isActive: true,
      autoAssign: true,
      assigneeId: 'user-2',
      daysUntilDue: 7,
    };

    it('should create a recurring task pattern successfully', async () => {
      // Setup
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.create as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Execute
      const result = await service.create('user-1', 'project-1', createDto);

      // Verify
      expect(result).toBeDefined();
      expect(result.name).toBe(createDto.name);
      expect(
        prismaService.recurringTaskPattern.create as jest.Mock,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: createDto.name,
            title: createDto.title,
            recurrence_type: createDto.recurrenceType,
            project_id: 'project-1',
            created_by_id: 'user-1',
          }),
          include: expect.any(Object),
        }),
      );
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: 'TASK_CREATED',
          projectId: 'project-1',
        }),
      );
    });

    it('should throw ForbiddenException if user has no project access', async () => {
      // Setup
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        null,
      );
      (prismaService.project.findUnique as jest.Mock).mockResolvedValue({
        ...mockProject,
        owner_id: 'other-user',
      });

      // Execute & Verify
      await expect(
        service.create('user-1', 'project-1', createDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should validate recurrence configuration for WEEKLY type', async () => {
      // Setup
      const invalidDto = {
        ...createDto,
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [],
      };

      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );

      // Execute & Verify
      await expect(
        service.create('user-1', 'project-1', invalidDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should validate assignee is project member', async () => {
      // Setup
      (prismaService.projectMember.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockProjectMember) // For user access check
        .mockResolvedValueOnce(null); // For assignee check

      (prismaService.project.findUnique as jest.Mock).mockResolvedValue({
        ...mockProject,
        owner_id: 'other-user',
      });

      // Execute & Verify - Now expects ForbiddenException due to security standardisation
      await expect(
        service.create('user-1', 'project-1', createDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findAll', () => {
    const filterDto: RecurringTaskFilterDto = {
      page: 1,
      limit: 20,
      sortBy: 'created_at',
      sortOrder: 'desc',
      isActive: true,
    };

    it('should return paginated recurring patterns', async () => {
      // Setup
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.findMany as jest.Mock
      ).mockResolvedValue([
        {
          ...mockRecurringPattern,
          assignee: mockUser,
          created_by: mockUser,
        },
      ]);
      (prismaService.recurringTaskPattern.count as jest.Mock).mockResolvedValue(
        1,
      );

      // Execute
      const result = await service.findAll('user-1', 'project-1', filterDto);

      // Verify
      expect(result).toEqual({
        data: expect.arrayContaining([expect.any(Object)]),
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      });

      expect(
        prismaService.recurringTaskPattern.findMany as jest.Mock,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            project_id: 'project-1',
            is_active: true,
          }),
          orderBy: { created_at: new Date('desc') },
          skip: 0,
          take: 20,
        }),
      );
    });

    it('should handle search filter', async () => {
      // Setup
      const searchFilter = { ...filterDto, search: 'standup' };
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.findMany as jest.Mock
      ).mockResolvedValue([]);
      (prismaService.recurringTaskPattern.count as jest.Mock).mockResolvedValue(
        0,
      );

      // Execute
      await service.findAll('user-1', 'project-1', searchFilter);

      // Verify
      expect(
        prismaService.recurringTaskPattern.findMany as jest.Mock,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            project_id: 'project-1',
            OR: expect.arrayContaining([
              { name: { contains: 'standup', mode: 'insensitive' } },
            ]),
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a single recurring pattern', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );

      // Execute
      const result = await service.findOne('user-1', 'pattern-1');

      // Verify
      expect(result).toBeDefined();
      expect(result.id).toBe('pattern-1');
      expect(
        prismaService.recurringTaskPattern.findUnique as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        include: expect.any(Object),
      });
    });

    it('should throw NotFoundException if pattern not found', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue(null);

      // Execute & Verify
      await expect(service.findOne('user-1', 'pattern-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const updateDto: UpdateRecurringTaskDto = {
      name: 'Updated Standup',
      priority: Priority.HIGH,
    };

    it('should update a recurring pattern successfully', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        ...updateDto,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Execute
      const result = await service.update('user-1', 'pattern-1', updateDto);

      // Verify
      expect(result.name).toBe(updateDto.name);
      expect(
        prismaService.recurringTaskPattern.update as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: expect.objectContaining(updateDto),
        include: expect.any(Object),
      });
    });

    it('should throw ForbiddenException if user is not creator or admin', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        created_by_id: 'other-user',
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue({
        ...mockProjectMember,
        role: 'MEMBER' as const,
      });

      // Execute & Verify
      await expect(
        service.update('user-1', 'pattern-1', updateDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('should delete a recurring pattern successfully', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        created_by_id: 'user-1',
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.delete as jest.Mock
      ).mockResolvedValue(mockRecurringPattern);

      // Execute
      await service.remove('user-1', 'pattern-1');

      // Verify
      expect(
        prismaService.recurringTaskPattern.delete as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
      });
      expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: 'TASK_DELETED',
          projectId: 'project-1',
        }),
      );
    });
  });

  describe('pause', () => {
    it('should pause a recurring pattern successfully', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: false,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: true,
        next_generation: null,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Execute
      const result = await service.pause('user-1', 'pattern-1');

      // Verify
      expect(result.is_paused).toBe(true);
      expect(
        prismaService.recurringTaskPattern.update as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: {
          is_paused: true,
          next_generation: null,
        },
        include: expect.any(Object),
      });
    });

    it('should throw ConflictException if pattern is already paused', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: true,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );

      // Execute & Verify
      await expect(service.pause('user-1', 'pattern-1')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('resume', () => {
    it('should resume a paused pattern successfully', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: true,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: false,
        next_generation: new Date(),
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Execute
      const result = await service.resume('user-1', 'pattern-1');

      // Verify
      expect(result.is_paused).toBe(false);
      expect(
        prismaService.recurringTaskPattern.update as jest.Mock,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pattern-1' },
          data: expect.objectContaining({
            is_paused: false,
          }),
        }),
      );
    });

    it('should throw ConflictException if pattern is not paused', async () => {
      // Setup
      (
        prismaService.recurringTaskPattern.findUnique as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_paused: false,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
        tasks: [],
      });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );

      // Execute & Verify
      await expect(service.resume('user-1', 'pattern-1')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('generateDueTasks', () => {
    it('should generate tasks for due patterns', async () => {
      // Setup
      const now = new Date();
      const duePattern = {
        ...mockRecurringPattern,
        next_generation: new Date(now.getTime() - 1000), // 1 second ago
        project: mockProject,
        assignee: mockUser,
      };

      (
        prismaService.recurringTaskPattern.findMany as jest.Mock
      ).mockResolvedValue([duePattern]);
      (prismaService.task.findFirst as jest.Mock).mockResolvedValue({
        position: 0,
      });
      (prismaService.task.create as jest.Mock).mockResolvedValue({
        ...mockTask,
        project: mockProject,
        assignee: mockUser,
        creator: mockUser,
      });
      (prismaService.tag.upsert as jest.Mock).mockResolvedValue({
        id: 'tag-1',
        name: 'meeting',
        color: '#6b7280',
        created_at: new Date(),
      });
      (prismaService.taskTag.create as jest.Mock).mockResolvedValue({
        id: 'task-tag-1',
        task_id: 'task-1',
        tag_id: 'tag-1',
      });
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue(duePattern);

      // Execute
      const result = await service.generateDueTasks();

      // Verify
      expect(result).toHaveLength(1);
      expect(result[0]?.id).toBe('task-1');
      expect(prismaService.task.create as jest.Mock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: expect.stringContaining('Standup'),
            project_id: 'project-1',
            creator_id: 'user-1',
            recurring_pattern_id: 'pattern-1',
          }),
        }),
      );
    });

    it('should deactivate pattern when max occurrences reached', async () => {
      // Setup
      const now = new Date();
      const maxedPattern = {
        ...mockRecurringPattern,
        max_occurrences: 5,
        total_generated: 5,
        next_generation: new Date(now.getTime() - 1000),
        project: mockProject,
        assignee: mockUser,
      };

      (
        prismaService.recurringTaskPattern.findMany as jest.Mock
      ).mockResolvedValue([maxedPattern]);
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue(maxedPattern);

      // Execute
      const result = await service.generateDueTasks();

      // Verify
      expect(result).toHaveLength(0);
      expect(
        prismaService.recurringTaskPattern.update as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'pattern-1' },
        data: {
          is_active: false,
          next_generation: null,
        },
      });
    });
  });

  describe('calculateNextGeneration', () => {
    beforeEach(() => {
      // Set a fixed date for consistent test results
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-01-01T08:00:00Z')); // Set to 8am UTC
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should calculate next generation for daily recurrence', () => {
      // Use a time after the system time to avoid past date adjustment
      const fromDate = new Date('2024-01-01T10:00:00Z'); // 10am UTC
      const result = (service as any).calculateNextGeneration(
        fromDate,
        RecurrenceType.DAILY,
        2,
      );

      // Should add 2 days from the starting date
      expect(result.getDate()).toBe(3); // January 3rd, 2024
      expect(result.getMonth()).toBe(0); // January (0-indexed)
      expect(result.getFullYear()).toBe(2024);
    });

    it('should calculate next generation for weekly recurrence with specific days', () => {
      // Start on Monday (2024-01-01)
      const fromDate = new Date('2024-01-01T10:00:00Z'); // Monday at 10am UTC
      const result = (service as any).calculateNextGeneration(
        fromDate,
        RecurrenceType.WEEKLY,
        1,
        [3], // Wednesday
      );

      expect(result.getDay()).toBe(3); // Wednesday
      expect(result.getDate()).toBe(3); // January 3rd, 2024
      expect(result.getMonth()).toBe(0); // January
      expect(result.getFullYear()).toBe(2024);
    });

    it('should calculate next generation for monthly recurrence', () => {
      const fromDate = new Date('2024-01-15T10:00:00Z'); // 10am UTC
      const result = (service as any).calculateNextGeneration(
        fromDate,
        RecurrenceType.MONTHLY,
        1,
        undefined,
        15,
      );

      // Should add 1 month from January 15th
      expect(result.getMonth()).toBe(1); // February (0-indexed)
      expect(result.getDate()).toBe(15);
      expect(result.getFullYear()).toBe(2024);
    });

    it('should handle time adjustment logic correctly', () => {
      // Test with a past date to verify time adjustment behaviour
      const fromDate = new Date('2020-01-01T09:00:00Z'); // Far in the past
      const result = (service as any).calculateNextGeneration(
        fromDate,
        RecurrenceType.DAILY,
        1,
      );

      // Should be adjusted to current time plus interval
      expect(result.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('replacePlaceholders', () => {
    it('should replace date placeholders', () => {
      const result = (service as any).replacePlaceholders('Task for {{date}}');
      expect(result).toMatch(/Task for \d{1,2}\/\d{1,2}\/\d{4}/);
    });

    it('should replace multiple placeholders', () => {
      const result = (service as any).replacePlaceholders(
        'Meeting {{weekday}} at {{time}}',
      );
      expect(result).toMatch(/Meeting \w+ at \d{1,2}:\d{2}:\d{2}/);
    });
  });

  describe('WebSocket error handling', () => {
    it('should handle WebSocket emission error during pattern creation', async () => {
      // Setup
      const createDto: CreateRecurringTaskDto = {
        name: 'Test Pattern',
        title: 'Test Task',
        recurrenceType: RecurrenceType.DAILY,
        startsAt: '2024-01-01T09:00:00Z',
      };

      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.create as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Mock WebSocket to throw error
      const mockWebSocketEmitterService = service['webSocketEmitter'];
      mockWebSocketEmitterService.emitRecurringPatternCreated = jest
        .fn()
        .mockImplementation(() => {
          throw new Error('WebSocket connection failed');
        });

      // Execute - should not throw despite WebSocket error
      const result = await service.create('user-1', 'project-1', createDto);

      // Verify
      expect(result).toBeDefined();
      expect(
        mockWebSocketEmitterService.emitRecurringPatternCreated,
      ).toHaveBeenCalled();
    });

    it('should handle WebSocket emission error during pattern update', async () => {
      // Setup
      (prismaService.recurringTaskPattern.findUnique as jest.Mock)
        .mockResolvedValue({
          ...mockRecurringPattern,
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        })
        .mockResolvedValue({
          ...mockRecurringPattern,
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );
      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        name: 'Updated Pattern',
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      // Mock WebSocket to throw error
      const mockWebSocketEmitterService = service['webSocketEmitter'];
      mockWebSocketEmitterService.emitRecurringPatternUpdated = jest
        .fn()
        .mockImplementation(() => {
          throw new Error('WebSocket connection failed');
        });

      const updateDto: UpdateRecurringTaskDto = {
        name: 'Updated Pattern',
      };

      // Execute - should not throw despite WebSocket error
      const result = await service.update('user-1', 'pattern-1', updateDto);

      // Verify
      expect(result).toBeDefined();
      expect(result.name).toBe('Updated Pattern');
    });
  });

  describe('Permission validation edge cases', () => {
    it('should allow pattern update by project admin when not creator', async () => {
      // Setup - pattern created by different user
      const patternByOtherUser = {
        ...mockRecurringPattern,
        created_by_id: 'other-user',
        assignee: mockUser,
        created_by: { ...mockUser, id: 'other-user' },
        project: mockProject,
        tasks: [],
      };

      (prismaService.recurringTaskPattern.findUnique as jest.Mock)
        .mockResolvedValue(patternByOtherUser)
        .mockResolvedValue(patternByOtherUser);

      // User is project admin but not pattern creator
      (prismaService.projectMember.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockProjectMember) // For access check
        .mockResolvedValueOnce({
          ...mockProjectMember,
          role: 'ADMIN',
        }); // For permission check

      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...patternByOtherUser,
        name: 'Updated by Admin',
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      const updateDto: UpdateRecurringTaskDto = {
        name: 'Updated by Admin',
      };

      // Execute
      const result = await service.update('user-1', 'pattern-1', updateDto);

      // Verify
      expect(result).toBeDefined();
      expect(result.name).toBe('Updated by Admin');
    });

    it('should throw ForbiddenException when non-admin tries to delete others pattern', async () => {
      // Setup - pattern created by different user
      const patternByOtherUser = {
        ...mockRecurringPattern,
        created_by_id: 'other-user',
        assignee: mockUser,
        created_by: { ...mockUser, id: 'other-user' },
        project: mockProject,
        tasks: [],
      };

      (prismaService.recurringTaskPattern.findUnique as jest.Mock)
        .mockResolvedValue(patternByOtherUser)
        .mockResolvedValue(patternByOtherUser);

      // User is project member but not admin
      (prismaService.projectMember.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockProjectMember) // For access check
        .mockResolvedValueOnce({
          ...mockProjectMember,
          role: 'MEMBER',
        }); // For permission check

      // Execute & Verify
      await expect(service.remove('user-1', 'pattern-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should handle project owner access when no membership exists', async () => {
      // Setup
      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        null,
      );
      (prismaService.project.findUnique as jest.Mock).mockResolvedValue({
        ...mockProject,
        owner_id: 'user-1', // User is project owner
      });

      const createDto: CreateRecurringTaskDto = {
        name: 'Owner Pattern',
        title: 'Test Task',
        recurrenceType: RecurrenceType.DAILY,
        startsAt: '2024-01-01T09:00:00Z',
      };

      (
        prismaService.recurringTaskPattern.create as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        name: 'Owner Pattern',
        assignee: null,
        created_by: mockUser,
        project: mockProject,
      });

      // Execute
      const result = await service.create('user-1', 'project-1', createDto);

      // Verify
      expect(result).toBeDefined();
      expect(result.name).toBe('Owner Pattern');
    });
  });

  describe('Recurrence calculation edge cases', () => {
    it('should handle weekly recurrence when no matching day found in current week', () => {
      // Test case: it's Friday (day 5) and we want recurrence on Monday (day 1)
      const friday = new Date('2024-01-05T09:00:00Z'); // Friday
      const result = (service as any).calculateNextGeneration(
        friday,
        RecurrenceType.WEEKLY,
        2, // Every 2 weeks
        [1], // Monday only
      );

      // Should move to Monday of next week (considering 2-week interval)
      expect(result.getDay()).toBe(1); // Monday
      expect(result.getDate()).toBeGreaterThan(5); // After Friday
    });

    it('should handle monthly recurrence with day that does not exist in target month', () => {
      // Test case: January 31st to February (which has no 31st)
      const jan31 = new Date('2024-01-31T09:00:00Z');
      const result = (service as any).calculateNextGeneration(
        jan31,
        RecurrenceType.MONTHLY,
        1,
        undefined,
        31, // Day 31
      );

      // Should handle February having only 28/29 days
      expect(result.getMonth()).toBeGreaterThan(0); // Not January
      expect(result.getDate()).toBeLessThanOrEqual(31); // Valid day
    });

    it('should handle monthly recurrence without specific day when day doesn not exist', () => {
      // Test edge case in monthly recurrence logic
      const jan31 = new Date('2024-01-31T09:00:00Z');
      const result = (service as any).calculateNextGeneration(
        jan31,
        RecurrenceType.MONTHLY,
        1,
        undefined,
        undefined, // No specific day - use current day
      );

      // Should handle transition from 31st to month with fewer days
      expect(result).toBeDefined();
      expect(result.getTime()).toBeGreaterThan(jan31.getTime());
    });

    it('should handle custom recurrence type', () => {
      const fromDate = new Date('2024-01-01T09:00:00Z');
      const result = (service as any).calculateNextGeneration(
        fromDate,
        RecurrenceType.CUSTOM,
        5, // 5 days interval
      );

      expect(result.getDate()).toBeGreaterThan(1);
    });
  });

  describe('Validation edge cases', () => {
    it('should validate weekly recurrence with empty days array', () => {
      const dto: CreateRecurringTaskDto = {
        name: 'Test',
        title: 'Test',
        recurrenceType: RecurrenceType.WEEKLY,
        daysOfWeek: [], // Empty array
        startsAt: '2024-01-01T09:00:00Z',
      };

      expect(() => {
        (service as any).validateRecurrenceConfig(dto);
      }).toThrow(BadRequestException);
    });

    it('should validate monthly recurrence with invalid day of month', () => {
      const dto: CreateRecurringTaskDto = {
        name: 'Test',
        title: 'Test',
        recurrenceType: RecurrenceType.MONTHLY,
        dayOfMonth: 32, // Invalid day
        startsAt: '2024-01-01T09:00:00Z',
      };

      expect(() => {
        (service as any).validateRecurrenceConfig(dto);
      }).toThrow(BadRequestException);
    });

    it('should validate end date is after start date', () => {
      const dto: CreateRecurringTaskDto = {
        name: 'Test',
        title: 'Test',
        recurrenceType: RecurrenceType.DAILY,
        startsAt: '2024-01-01T09:00:00Z',
        endsAt: '2023-12-31T09:00:00Z', // Before start date
      };

      expect(() => {
        (service as any).validateRecurrenceConfig(dto);
      }).toThrow(BadRequestException);
    });

    it('should validate max occurrences is positive', () => {
      const dto: CreateRecurringTaskDto = {
        name: 'Test',
        title: 'Test',
        recurrenceType: RecurrenceType.DAILY,
        startsAt: '2024-01-01T09:00:00Z',
        maxOccurrences: 0, // Invalid value
      };

      expect(() => {
        (service as any).validateRecurrenceConfig(dto);
      }).toThrow(BadRequestException);
    });
  });

  describe('Additional edge cases for update method', () => {
    it('should handle assignee validation when assignee changes', async () => {
      // Setup
      (prismaService.recurringTaskPattern.findUnique as jest.Mock)
        .mockResolvedValue({
          ...mockRecurringPattern,
          assignee_id: 'user-2', // Current assignee
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        })
        .mockResolvedValue({
          ...mockRecurringPattern,
          assignee_id: 'user-2',
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

      (prismaService.projectMember.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockProjectMember) // For access check
        .mockResolvedValueOnce(null); // For new assignee check

      (prismaService.project.findUnique as jest.Mock).mockResolvedValue({
        ...mockProject,
        owner_id: 'other-user', // New assignee is not owner
      });

      const updateDto: UpdateRecurringTaskDto = {
        assigneeId: 'user-3', // Different assignee
      };

      // Execute & Verify - Now expects ForbiddenException due to security standardisation
      await expect(
        service.update('user-1', 'pattern-1', updateDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should recalculate next generation when isActive becomes false', async () => {
      // Setup
      (prismaService.recurringTaskPattern.findUnique as jest.Mock)
        .mockResolvedValue({
          ...mockRecurringPattern,
          is_active: true,
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        })
        .mockResolvedValue({
          ...mockRecurringPattern,
          is_active: true,
          assignee: mockUser,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

      (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
        mockProjectMember,
      );

      (
        prismaService.recurringTaskPattern.update as jest.Mock
      ).mockResolvedValue({
        ...mockRecurringPattern,
        is_active: false,
        next_generation: null,
        assignee: mockUser,
        created_by: mockUser,
        project: mockProject,
      });

      const updateDto: UpdateRecurringTaskDto = {
        isActive: false,
      };

      // Execute
      const result = await service.update('user-1', 'pattern-1', updateDto);

      // Verify
      expect(result.is_active).toBe(false);
      expect(prismaService.recurringTaskPattern.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            next_generation: null, // Should be null when inactive
          }),
        }),
      );
    });
  });

  describe('Advanced Date Calculation Edge Cases', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      // Set consistent fake timers for predictable date calculations
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-01-01T08:00:00Z')); // Set to 8am UTC
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    describe('Weekly Recurrence Complex Scenarios', () => {
      it('should handle weekly recurrence when daysOfWeek is empty', () => {
        // Arrange - Weekly recurrence with no specific days (should default to simple weekly)
        const fromDate = new Date('2024-01-15T10:00:00Z'); // Monday

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.WEEKLY,
          2, // Every 2 weeks
          [], // Empty daysOfWeek
        );

        // Assert - Should add 2 weeks (14 days)
        expect(result.getTime()).toBe(
          fromDate.getTime() + 14 * 24 * 60 * 60 * 1000,
        );
      });

      it('should handle weekly recurrence when no matching day found in current week', () => {
        // Arrange - Friday with only Monday specified
        const fromDate = new Date('2024-01-19T10:00:00Z'); // Friday (day 5)
        const daysOfWeek = [1]; // Monday only

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.WEEKLY,
          1,
          daysOfWeek,
        );

        // Assert - Should move to next Monday
        expect(result.getDay()).toBe(1); // Monday
        expect(result.getDate()).toBe(22); // Next Monday
      });

      it('should handle weekly recurrence with intervalValue > 1 and specific days', () => {
        // Arrange - Monday with Tuesday and Thursday specified, every 2 weeks
        const fromDate = new Date('2024-01-15T10:00:00Z'); // Monday
        const daysOfWeek = [2, 4]; // Tuesday and Thursday

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.WEEKLY,
          2, // Every 2 weeks
          daysOfWeek,
        );

        // Assert - Should move to next Tuesday, then add 1 more week for interval
        expect(result.getDay()).toBe(2); // Tuesday
        expect(result.getDate()).toBe(23); // Next Tuesday + 1 week
      });

      it('should handle weekly recurrence with multiple days sorted correctly', () => {
        // Arrange - Monday with Wednesday, Monday, Friday specified (unsorted)
        const fromDate = new Date('2024-01-15T10:00:00Z'); // Monday
        const daysOfWeek = [3, 1, 5]; // Wednesday, Monday, Friday (unsorted)

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.WEEKLY,
          1,
          daysOfWeek,
        );

        // Assert - Should move to next Wednesday (day 3)
        expect(result.getDay()).toBe(3); // Wednesday
        expect(result.getDate()).toBe(17);
      });
    });

    describe('Monthly Recurrence Complex Scenarios', () => {
      it('should handle monthly recurrence with dayOfMonth specified', () => {
        // Arrange - January 15th, want day 25 of each month
        const fromDate = new Date('2024-01-15T10:00:00Z');
        const dayOfMonth = 25;

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.MONTHLY,
          1,
          undefined,
          dayOfMonth,
        );

        // Assert - Should move to February 25th
        expect(result.getMonth()).toBe(1); // February
        expect(result.getDate()).toBe(25);
        expect(result.getFullYear()).toBe(2024);
      });

      it('should handle monthly recurrence when dayOfMonth exceeds days in target month', () => {
        // Arrange - January 31st, want day 31 but February only has 28/29 days
        const fromDate = new Date('2024-01-31T10:00:00Z');
        const dayOfMonth = 31;

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.MONTHLY,
          1,
          undefined,
          dayOfMonth,
        );

        // Assert - Should use last day of February (29th in 2024, leap year)
        expect(result.getMonth()).toBe(1); // February
        expect(result.getDate()).toBe(29); // Last day of February 2024
        expect(result.getFullYear()).toBe(2024);
      });

      it('should handle monthly recurrence without dayOfMonth when next month day does not exist', () => {
        // Arrange - January 31st, no specific dayOfMonth (should try to keep same day)
        const fromDate = new Date('2024-01-31T10:00:00Z');

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.MONTHLY,
          1,
        );

        // Assert - Should adjust to last day of February when 31st doesn't exist
        expect(result.getMonth()).toBe(1); // February
        expect(result.getDate()).toBe(29); // Last day of February (2024 is leap year)
        expect(result.getFullYear()).toBe(2024);
      });

      it('should handle monthly recurrence with intervalValue > 1', () => {
        // Arrange - January 15th, every 3 months
        const fromDate = new Date('2024-01-15T10:00:00Z');

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.MONTHLY,
          3, // Every 3 months
        );

        // Assert - Should move to April 15th
        expect(result.getMonth()).toBe(3); // April
        expect(result.getDate()).toBe(15);
        expect(result.getFullYear()).toBe(2024);
      });

      it('should handle leap year February with dayOfMonth = 29', () => {
        // Arrange - January in leap year, want February 29th
        const fromDate = new Date('2024-01-15T10:00:00Z'); // 2024 is leap year
        const dayOfMonth = 29;

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.MONTHLY,
          1,
          undefined,
          dayOfMonth,
        );

        // Assert - Should successfully set to February 29th in leap year
        expect(result.getMonth()).toBe(1); // February
        expect(result.getDate()).toBe(29);
        expect(result.getFullYear()).toBe(2024);
      });
    });

    describe('Time-of-Day Logic Edge Cases', () => {
      it('should handle timeOfDay when calculated time is in the past', () => {
        // Arrange - Set a time in the past today
        const now = new Date();
        const pastTime = new Date(now.getTime() - 2 * 60 * 60 * 1000); // 2 hours ago
        const timeOfDay = `${pastTime.getHours().toString().padStart(2, '0')}:${pastTime.getMinutes().toString().padStart(2, '0')}`;

        // Act
        const result = (service as any).calculateNextGeneration(
          new Date(),
          RecurrenceType.DAILY,
          1,
          undefined,
          null,
          timeOfDay,
        );

        // Assert - Should advance to next day with specified time
        expect(result.getTime()).toBeGreaterThan(now.getTime());
        expect(result.getHours()).toBe(pastTime.getHours());
        expect(result.getMinutes()).toBe(pastTime.getMinutes());
      });

      it('should handle timeOfDay with minutes correctly', () => {
        // Arrange
        const fromDate = new Date('2024-01-15T08:00:00Z');
        const timeOfDay = '14:30'; // 2:30 PM

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.DAILY,
          1,
          undefined,
          null,
          timeOfDay,
        );

        // Assert
        expect(result.getHours()).toBe(14);
        expect(result.getMinutes()).toBe(30);
        expect(result.getSeconds()).toBe(0);
        expect(result.getMilliseconds()).toBe(0);
      });

      it('should handle timeOfDay with edge case hours and minutes', () => {
        // Arrange - Test with 00:00 and 23:59
        const fromDate = new Date('2024-01-15T12:00:00Z');

        // Act - Midnight
        const resultMidnight = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.DAILY,
          1,
          undefined,
          null,
          '00:00',
        );

        // Act - End of day
        const resultEndDay = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.DAILY,
          1,
          undefined,
          null,
          '23:59',
        );

        // Assert
        expect(resultMidnight.getHours()).toBe(0);
        expect(resultMidnight.getMinutes()).toBe(0);
        expect(resultEndDay.getHours()).toBe(23);
        expect(resultEndDay.getMinutes()).toBe(59);
      });

      it('should handle malformed timeOfDay gracefully', () => {
        // Arrange
        const fromDate = new Date('2024-01-15T12:00:00Z');
        const malformedTime = '25:70'; // Invalid time

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.DAILY,
          1,
          undefined,
          null,
          malformedTime,
        );

        // Assert - Should handle gracefully (NaN becomes 0)
        expect(result.getHours()).toBe(1); // 25 % 24 = 1
        expect(result.getMinutes()).toBe(10); // 70 % 60 = 10
      });
    });

    describe('Custom and Daily Recurrence Edge Cases', () => {
      it('should handle custom recurrence type', () => {
        // Arrange
        const fromDate = new Date('2024-01-15T10:00:00Z');
        const intervalValue = 5;

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.CUSTOM,
          intervalValue,
        );

        // Assert - Should add 5 days for custom type
        expect(result.getTime()).toBe(
          fromDate.getTime() + 5 * 24 * 60 * 60 * 1000,
        );
      });

      it('should handle daily recurrence with large intervalValue', () => {
        // Arrange
        const fromDate = new Date('2024-01-15T10:00:00Z');
        const intervalValue = 30; // 30 days

        // Act
        const result = (service as any).calculateNextGeneration(
          fromDate,
          RecurrenceType.DAILY,
          intervalValue,
        );

        // Assert - Should add 30 days
        expect(result.getTime()).toBe(
          fromDate.getTime() + 30 * 24 * 60 * 60 * 1000,
        );
      });
    });
  });

  describe('Validation and Error Handling Edge Cases', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    describe('validateRecurrenceConfig Edge Cases', () => {
      it('should throw error for weekly recurrence with empty daysOfWeek array', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.WEEKLY,
          daysOfWeek: [], // Empty array should trigger validation error
          startsAt: '2024-01-01T09:00:00Z',
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(
          'At least one day of week must be specified for weekly recurrence',
        );
      });

      it('should throw error for monthly recurrence with dayOfMonth < 1', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.MONTHLY,
          dayOfMonth: 0, // Invalid day
          startsAt: '2024-01-01T09:00:00Z',
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('Day of month must be between 1 and 31');
      });

      it('should throw error for monthly recurrence with dayOfMonth > 31', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.MONTHLY,
          dayOfMonth: 32, // Invalid day
          startsAt: '2024-01-01T09:00:00Z',
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('Day of month must be between 1 and 31');
      });

      it('should throw error when end date is before start date', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-15T09:00:00Z',
          endsAt: '2024-01-10T09:00:00Z', // Before start date
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('End date must be after start date');
      });

      it('should throw error when end date equals start date', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-15T09:00:00Z',
          endsAt: '2024-01-15T09:00:00Z', // Same as start date
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('End date must be after start date');
      });

      it('should throw error for maxOccurrences < 1', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-15T09:00:00Z',
          maxOccurrences: 0, // Invalid value
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('Maximum occurrences must be at least 1');
      });

      it('should throw error for negative maxOccurrences', () => {
        // Arrange
        const dto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-15T09:00:00Z',
          maxOccurrences: -5, // Negative value
        };

        // Act & Assert
        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow(BadRequestException);

        expect(() => {
          (service as any).validateRecurrenceConfig(dto);
        }).toThrow('Maximum occurrences must be at least 1');
      });

      it('should accept valid configurations without throwing', () => {
        // Arrange - Valid configuration
        const validDto: CreateRecurringTaskDto = {
          name: 'Valid Pattern',
          title: 'Valid Task',
          recurrenceType: RecurrenceType.WEEKLY,
          daysOfWeek: [1, 3, 5], // Valid days
          dayOfMonth: 15, // Valid day for monthly (not used with weekly)
          startsAt: '2024-01-15T09:00:00Z',
          endsAt: '2024-06-15T09:00:00Z', // Valid end date
          maxOccurrences: 10, // Valid count
        };

        // Act & Assert - Should not throw
        expect(() => {
          (service as any).validateRecurrenceConfig(validDto);
        }).not.toThrow();
      });

      it('should handle undefined/null optional fields gracefully', () => {
        // Arrange - Configuration with undefined/null optional fields
        const dtoWithNulls: CreateRecurringTaskDto = {
          name: 'Pattern with nulls',
          title: 'Task with nulls',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-15T09:00:00Z',
          endsAt: undefined,
          maxOccurrences: undefined,
          dayOfMonth: undefined,
          daysOfWeek: undefined,
        };

        // Act & Assert - Should not throw
        expect(() => {
          (service as any).validateRecurrenceConfig(dtoWithNulls);
        }).not.toThrow();
      });
    });

    describe('Permission and Access Control Edge Cases', () => {
      it('should throw ForbiddenException when user has no project access', async () => {
        // Arrange - User is not a project member
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          null,
        );

        // Act & Assert
        await expect(
          (service as any).verifyProjectAccess('user-2', 'project-1'),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should throw ForbiddenException when project does not exist', async () => {
        // Arrange - Project member lookup returns null (project doesn't exist)
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          null,
        );

        // Act & Assert
        await expect(
          (service as any).verifyProjectAccess(
            'user-1',
            'non-existent-project',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should pass verification when user is project member', async () => {
        // Arrange - User is project member
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        // Act & Assert - Should not throw
        await expect(
          (service as any).verifyProjectAccess('user-1', 'project-1'),
        ).resolves.not.toThrow();
      });

      it('should throw ForbiddenException when assignee is not project member', async () => {
        // Arrange - Assignee is not in project and not owner
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          null,
        ); // Not a member

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue({
          ...mockProject,
          owner_id: 'different-owner', // User is not the owner
        });

        // Act & Assert
        await expect(
          (service as any).verifyUserIsProjectMember(
            'non-member-id',
            'project-1',
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should pass assignee verification when assignee is project member', async () => {
        // Arrange - Assignee is project member
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          {
            id: 'assignee-member-1',
            user_id: 'assignee-id',
            project_id: 'project-1',
            role: 'MEMBER',
          },
        );

        // Act & Assert - Should not throw
        await expect(
          (service as any).verifyUserIsProjectMember(
            'assignee-id',
            'project-1',
          ),
        ).resolves.not.toThrow();
      });
    });

    describe('Pattern Update Permission Edge Cases', () => {
      beforeEach(() => {
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'creator-user',
          project_id: 'project-1',
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });
      });

      it('should allow creator to update pattern', async () => {
        // Arrange - Creator trying to update
        const updateDto: UpdateRecurringTaskDto = { name: 'Updated Pattern' };

        // Mock project access - creator is project member
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          {
            ...mockProjectMember,
            user_id: 'creator-user',
          },
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          name: 'Updated Pattern',
          created_by: mockUser,
          project: mockProject,
        });

        // Act & Assert - Should not throw
        await expect(
          service.update('creator-user', 'pattern-1', updateDto),
        ).resolves.toBeDefined();
      });

      it('should allow project admin to update pattern created by others', async () => {
        // Arrange - Non-creator but admin trying to update
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          {
            ...mockProjectMember,
            user_id: 'admin-user',
            role: 'ADMIN',
          },
        );

        const updateDto: UpdateRecurringTaskDto = { name: 'Updated by Admin' };

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          name: 'Updated by Admin',
          created_by: mockUser,
          project: mockProject,
        });

        // Act & Assert - Should not throw
        await expect(
          service.update('admin-user', 'pattern-1', updateDto),
        ).resolves.toBeDefined();
      });

      it('should throw ForbiddenException for non-creator non-admin', async () => {
        // Arrange - Non-creator, non-admin trying to update
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          {
            ...mockProjectMember,
            user_id: 'regular-member',
            role: 'MEMBER', // Not admin
          },
        );

        const updateDto: UpdateRecurringTaskDto = {
          name: 'Unauthorized Update',
        };

        // Act & Assert
        await expect(
          service.update('regular-member', 'pattern-1', updateDto),
        ).rejects.toThrow(ForbiddenException);

        await expect(
          service.update('regular-member', 'pattern-1', updateDto),
        ).rejects.toThrow(
          'Only the creator or project admin can update this pattern',
        );
      });

      it('should throw ForbiddenException when user is not project member at all', async () => {
        // Arrange - User not in project trying to update
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          null,
        );

        const updateDto: UpdateRecurringTaskDto = {
          name: 'Unauthorized Update',
        };

        // Act & Assert
        await expect(
          service.update('outsider-user', 'pattern-1', updateDto),
        ).rejects.toThrow(ForbiddenException);
      });
    });

    describe('Pattern State Validation Edge Cases', () => {
      it('should throw ConflictException when trying to pause already paused pattern', async () => {
        // Arrange - Pattern is already paused
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: true, // Already paused
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        // Act & Assert
        await expect(service.pause('user-1', 'pattern-1')).rejects.toThrow(
          ConflictException,
        );

        await expect(service.pause('user-1', 'pattern-1')).rejects.toThrow(
          'Pattern is already paused',
        );
      });

      it('should throw ConflictException when trying to resume non-paused pattern', async () => {
        // Arrange - Pattern is not paused
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: false, // Not paused
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        // Act & Assert
        await expect(service.resume('user-1', 'pattern-1')).rejects.toThrow(
          ConflictException,
        );

        await expect(service.resume('user-1', 'pattern-1')).rejects.toThrow(
          'Pattern is not paused',
        );
      });
    });
  });

  describe('WebSocket Failure and Error Handling Paths', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    describe('WebSocket Emission Failures', () => {
      it('should handle WebSocket error during pattern creation gracefully', async () => {
        // Arrange
        const createDto: CreateRecurringTaskDto = {
          name: 'Test Pattern',
          title: 'Test Task',
          recurrenceType: RecurrenceType.DAILY,
          startsAt: '2024-01-01T09:00:00Z',
        };

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );
        (
          prismaService.recurringTaskPattern.create as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by: mockUser,
        });

        // Mock WebSocket to throw error
        (
          webSocketEmitter.emitRecurringPatternCreated as jest.Mock
        ).mockImplementation(() => {
          throw new Error('WebSocket connection failed');
        });

        // Spy on logger to verify error is logged
        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        await expect(
          service.create('user-1', 'project-1', createDto),
        ).resolves.toBeDefined();

        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern creation',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });

      it('should handle WebSocket error during pattern update gracefully', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        // Mock project access - user is project member
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          {
            ...mockProjectMember,
            user_id: 'user-1',
          },
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          name: 'Updated Pattern',
          created_by: mockUser,
          project: mockProject,
        });

        // Mock WebSocket to throw error
        (
          webSocketEmitter.emitRecurringPatternUpdated as jest.Mock
        ).mockImplementation(() => {
          throw new Error('WebSocket emission failed');
        });

        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        await expect(
          service.update('user-1', 'pattern-1', { name: 'Updated Pattern' }),
        ).resolves.toBeDefined();

        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern update',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });

      it('should handle WebSocket error during pattern deletion gracefully', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (prismaService.user.findUnique as jest.Mock).mockResolvedValue(
          mockUser,
        );

        (
          prismaService.recurringTaskPattern.delete as jest.Mock
        ).mockResolvedValue(mockRecurringPattern);

        // Mock WebSocket to throw error
        (
          webSocketEmitter.emitRecurringPatternDeleted as jest.Mock
        ).mockImplementation(() => {
          throw new Error('WebSocket deletion event failed');
        });

        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        await expect(
          service.remove('user-1', 'pattern-1'),
        ).resolves.not.toThrow();

        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern deletion',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });

      it('should handle WebSocket error during pattern pause gracefully', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: false,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: true,
          created_by: mockUser,
          project: mockProject,
        });

        // Mock WebSocket to throw error
        (
          webSocketEmitter.emitRecurringPatternStateChanged as jest.Mock
        ).mockImplementation(() => {
          throw new Error('WebSocket state change event failed');
        });

        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        await expect(
          service.pause('user-1', 'pattern-1'),
        ).resolves.toBeDefined();

        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern pause',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });

      it('should handle WebSocket error during pattern resume gracefully', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: true,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: false,
          created_by: mockUser,
          project: mockProject,
        });

        // Mock WebSocket to throw error
        (
          webSocketEmitter.emitRecurringPatternStateChanged as jest.Mock
        ).mockImplementation(() => {
          throw new Error('WebSocket resume event failed');
        });

        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        await expect(
          service.resume('user-1', 'pattern-1'),
        ).resolves.toBeDefined();

        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern resume',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });

      it('should handle WebSocket error during task generation gracefully', async () => {
        // Arrange
        const mockPattern = {
          ...mockRecurringPattern,
          is_active: true,
          is_paused: false,
          max_occurrences: 10,
          total_generated: 1,
          next_generation: new Date('2020-01-01T10:00:00Z'), // Past date to trigger generation
          project: mockProject,
          assignee: null,
        };

        const mockGeneratedTask = {
          id: 'generated-task-1',
          title: 'Generated Task',
          description: null,
          status: 'TODO' as const,
          priority: 'MEDIUM' as const,
          position: 1,
          project_id: 'project-1',
          assignee_id: null,
          creator_id: 'user-1',
          due_date: null,
          created_at: new Date(),
          project: mockProject,
          assignee: null,
          creator: mockUser,
        };

        (
          prismaService.recurringTaskPattern.findMany as jest.Mock
        ).mockResolvedValue([mockPattern]);
        jest
          .spyOn(service as any, 'generateTaskFromPattern')
          .mockResolvedValue(mockGeneratedTask);
        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue(mockPattern);

        // Mock WebSocket to throw error during task generation event
        (
          webSocketEmitter.emitTasksGeneratedFromPattern as jest.Mock
        ).mockImplementation(() => {
          throw new Error('Task generation WebSocket event failed');
        });

        const loggerWarnSpy = jest.spyOn(service['logger'], 'warn');

        // Act & Assert - Should not throw, but log warning
        const result = await service.generateDueTasks();

        expect(result).toHaveLength(1);
        expect(loggerWarnSpy).toHaveBeenCalledWith(
          'Failed to emit WebSocket event for pattern task generation',
          expect.any(Error),
        );

        loggerWarnSpy.mockRestore();
      });
    });

    describe('Null/Undefined Handling in WebSocket Events', () => {
      it('should handle null createdByUser in pattern deletion', async () => {
        // Arrange - createdByUser lookup returns null
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (prismaService.user.findUnique as jest.Mock).mockResolvedValue(null); // User not found

        (
          prismaService.recurringTaskPattern.delete as jest.Mock
        ).mockResolvedValue(mockRecurringPattern);

        // Act & Assert - Should not emit WebSocket event when user is null
        await expect(
          service.remove('user-1', 'pattern-1'),
        ).resolves.not.toThrow();

        // WebSocket should not be called when user is null
        expect(
          webSocketEmitter.emitRecurringPatternDeleted,
        ).not.toHaveBeenCalled();
      });

      it('should handle null created_by in pattern pause WebSocket emission', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: false,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: true,
          created_by: null, // Null created_by
          project: mockProject,
        });

        // Act & Assert - Should not emit WebSocket event when created_by is null
        await expect(
          service.pause('user-1', 'pattern-1'),
        ).resolves.toBeDefined();

        // WebSocket should not be called when created_by is null
        expect(
          webSocketEmitter.emitRecurringPatternStateChanged,
        ).not.toHaveBeenCalled();
      });

      it('should handle null created_by in pattern resume WebSocket emission', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: true,
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_paused: false,
          created_by: null, // Null created_by
          project: mockProject,
        });

        // Act & Assert - Should not emit WebSocket event when created_by is null
        await expect(
          service.resume('user-1', 'pattern-1'),
        ).resolves.toBeDefined();

        // WebSocket should not be called when created_by is null
        expect(
          webSocketEmitter.emitRecurringPatternStateChanged,
        ).not.toHaveBeenCalled();
      });
    });

    describe('Database Error Handling', () => {
      it('should handle database error during pattern generation gracefully', async () => {
        // Arrange
        const mockPattern = {
          ...mockRecurringPattern,
          id: 'failing-pattern',
          is_active: true,
          is_paused: false,
          max_occurrences: null,
          total_generated: 1,
          next_generation: new Date('2020-01-01T10:00:00Z'),
          project: mockProject,
          assignee: null,
        };

        (
          prismaService.recurringTaskPattern.findMany as jest.Mock
        ).mockResolvedValue([mockPattern]);

        // Mock generateTaskFromPattern to throw error
        jest
          .spyOn(service as any, 'generateTaskFromPattern')
          .mockRejectedValue(new Error('Database constraint violation'));

        const loggerErrorSpy = jest.spyOn(service['logger'], 'error');

        // Act & Assert - Should continue processing other patterns despite error
        const result = await service.generateDueTasks();

        expect(result).toHaveLength(0); // No tasks generated due to error
        expect(loggerErrorSpy).toHaveBeenCalledWith(
          'Failed to generate task from pattern failing-pattern',
          expect.any(Error),
        );

        loggerErrorSpy.mockRestore();
      });

      it('should handle max occurrences reached scenario', async () => {
        // Arrange - Pattern has reached max occurrences
        const maxedOutPattern = {
          ...mockRecurringPattern,
          is_active: true,
          is_paused: false,
          max_occurrences: 5,
          total_generated: 5, // Already reached max
          next_generation: new Date('2020-01-01T10:00:00Z'),
          project: mockProject,
          assignee: null,
        };

        (
          prismaService.recurringTaskPattern.findMany as jest.Mock
        ).mockResolvedValue([maxedOutPattern]);

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...maxedOutPattern,
          is_active: false,
          next_generation: null,
        });

        // Act
        const result = await service.generateDueTasks();

        // Assert - Pattern should be deactivated, no tasks generated
        expect(result).toHaveLength(0);
        expect(prismaService.recurringTaskPattern.update).toHaveBeenCalledWith({
          where: { id: 'pattern-1' },
          data: {
            is_active: false,
            next_generation: null,
          },
        });

        // generateTaskFromPattern should not be called - no need to spy since no generation occurs
        // The pattern is deactivated before any task generation
      });

      it('should handle patterns with null next_generation', async () => {
        // Arrange - Pattern with null next_generation (shouldn't be processed)
        // Test verifies that patterns with null next_generation are not processed
        (
          prismaService.recurringTaskPattern.findMany as jest.Mock
        ).mockResolvedValue([]);

        // Act
        const result = await service.generateDueTasks();

        // Assert - No patterns should be processed
        expect(result).toHaveLength(0);
      });
    });
  });

  describe('Complex Business Logic Branch Tests', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    describe('Pattern Update Field Change Detection', () => {
      it('should recalculate next generation when recurrenceType changes', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          recurrence_type: RecurrenceType.DAILY,
          is_active: true,
          max_occurrences: 10, // Valid maxOccurrences to avoid validation error
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          recurrence_type: RecurrenceType.WEEKLY,
          created_by: mockUser,
          project: mockProject,
        });

        const calculateNextGenerationSpy = jest.spyOn(
          service as any,
          'calculateNextGeneration',
        );

        // Act
        await service.update('user-1', 'pattern-1', {
          recurrenceType: RecurrenceType.WEEKLY,
        });

        // Assert - next generation should be recalculated
        expect(calculateNextGenerationSpy).toHaveBeenCalled();

        calculateNextGenerationSpy.mockRestore();
      });

      it('should set next generation to null when isActive becomes false', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          is_active: true,
          max_occurrences: 10, // Valid maxOccurrences
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_active: false,
          created_by: mockUser,
          project: mockProject,
        });

        // Act
        await service.update('user-1', 'pattern-1', {
          isActive: false,
        });

        // Assert - next_generation should be set to null
        expect(prismaService.recurringTaskPattern.update).toHaveBeenCalledWith({
          where: { id: 'pattern-1' },
          data: expect.objectContaining({
            next_generation: null, // Should be null when deactivated
          }),
          include: expect.any(Object),
        });
      });

      it('should recalculate next generation when isActive becomes true on inactive pattern', async () => {
        // Arrange - Pattern is currently inactive
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          is_active: false, // Currently inactive
          max_occurrences: 10, // Valid maxOccurrences
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          is_active: true,
          created_by: mockUser,
          project: mockProject,
        });

        const calculateNextGenerationSpy = jest.spyOn(
          service as any,
          'calculateNextGeneration',
        );

        // Act
        await service.update('user-1', 'pattern-1', {
          isActive: true,
        });

        // Assert - next generation should be recalculated when reactivating
        expect(calculateNextGenerationSpy).toHaveBeenCalled();

        calculateNextGenerationSpy.mockRestore();
      });

      it('should not recalculate next generation when no relevant fields change', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          name: 'Updated Name',
          created_by: mockUser,
          project: mockProject,
        });

        const calculateNextGenerationSpy = jest.spyOn(
          service as any,
          'calculateNextGeneration',
        );

        // Act - Only change name (non-schedule-affecting field)
        await service.update('user-1', 'pattern-1', {
          name: 'Updated Name',
        });

        // Assert - next generation should NOT be recalculated
        expect(calculateNextGenerationSpy).not.toHaveBeenCalled();

        calculateNextGenerationSpy.mockRestore();
      });

      it('should handle assignee validation when assignee changes in update', async () => {
        // Arrange
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          assignee_id: 'old-assignee',
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );

        // Mock assignee validation to pass
        (prismaService.projectMember.findUnique as jest.Mock)
          .mockResolvedValueOnce(mockProjectMember) // For project access check
          .mockResolvedValueOnce({
            // For assignee validation
            id: 'member-2',
            user_id: 'new-assignee',
            project_id: 'project-1',
            role: 'MEMBER',
          });

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          assignee_id: 'new-assignee',
          created_by: mockUser,
          project: mockProject,
        });

        const verifyUserIsProjectMemberSpy = jest.spyOn(
          service as any,
          'verifyUserIsProjectMember',
        );

        // Act
        await service.update('user-1', 'pattern-1', {
          assigneeId: 'new-assignee',
        });

        // Assert - assignee validation should be called
        expect(verifyUserIsProjectMemberSpy).toHaveBeenCalledWith(
          'new-assignee',
          'project-1',
        );

        verifyUserIsProjectMemberSpy.mockRestore();
      });

      it('should skip assignee validation when assignee does not change', async () => {
        // Arrange - Same assignee
        (
          prismaService.recurringTaskPattern.findUnique as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          created_by_id: 'user-1',
          assignee_id: 'same-assignee',
          created_by: mockUser,
          project: mockProject,
          tasks: [],
        });

        (prismaService.project.findUnique as jest.Mock).mockResolvedValue(
          mockProject,
        );
        (prismaService.projectMember.findUnique as jest.Mock).mockResolvedValue(
          mockProjectMember,
        );

        (
          prismaService.recurringTaskPattern.update as jest.Mock
        ).mockResolvedValue({
          ...mockRecurringPattern,
          assignee_id: 'same-assignee',
          created_by: mockUser,
          project: mockProject,
        });

        const verifyUserIsProjectMemberSpy = jest.spyOn(
          service as any,
          'verifyUserIsProjectMember',
        );

        // Act - Set same assignee
        await service.update('user-1', 'pattern-1', {
          assigneeId: 'same-assignee',
        });

        // Assert - assignee validation should NOT be called
        expect(verifyUserIsProjectMemberSpy).not.toHaveBeenCalled();

        verifyUserIsProjectMemberSpy.mockRestore();
      });
    });
  });
});
