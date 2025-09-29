import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { DatabaseSeedService } from './database-seed.service';
import * as argon2 from 'argon2';

// Mock the PrismaService module completely
const mockPrismaService = {
  user: {
    count: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  project: {
    count: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  task: {
    count: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  taskComment: {
    createMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  recurringTaskPattern: {
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  tag: {
    createMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  activity: {
    createMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  taskTag: {
    deleteMany: jest.fn(),
  },
  taskTemplate: {
    deleteMany: jest.fn(),
  },
  projectMember: {
    deleteMany: jest.fn(),
  },
  refreshToken: {
    deleteMany: jest.fn(),
  },
  oAuthAccount: {
    deleteMany: jest.fn(),
  },
};

// Mock the database module completely to avoid dependency resolution issues
jest.mock('../../database', () => ({
  PrismaService: jest.fn(() => mockPrismaService),
}));

// Mock argon2 hash function
jest.mock('argon2', () => ({
  hash: jest.fn(),
}));

// Import after mocking
import { PrismaService } from '../../database';

describe('DatabaseSeedService', () => {
  let service: DatabaseSeedService;
  let prismaService: any;
  let originalNodeEnv: string | undefined;

  const mockArgon2 = argon2 as jest.Mocked<typeof argon2>;

  const createMockUser = (id: string, email: string) => ({
    id,
    email,
    username: email.split('@')[0],
    first_name: 'Test',
    last_name: 'User',
    password: 'hashed-password',
    avatar_url: null,
    is_verified: true,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
    email_notifications_enabled: true,
    notification_frequency: 'DAILY' as const,
    reminder_hours_before: 24,
    daily_summary_time: '09:00',
    instant_task_assigned: true,
    instant_task_completed: false,
    instant_project_invitation: true,
    instant_task_comment: true,
  });

  const createMockProject = (id: string, name: string, ownerId: string) => ({
    id,
    name,
    description: `Description for ${name}`,
    color: '#3b82f6',
    owner_id: ownerId,
    is_archived: false,
    created_at: new Date(),
    updated_at: new Date(),
    members: [],
  });

  const createMockTask = (id: string, title: string, projectId: string) => ({
    id,
    title,
    description: `Description for ${title}`,
    status: 'TODO' as const,
    priority: 'MEDIUM' as const,
    position: 1,
    project_id: projectId,
    creator_id: 'user-1',
    assignee_id: null,
    due_date: null,
    completed_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  });

  beforeEach(async () => {
    // Store original NODE_ENV
    originalNodeEnv = process.env.NODE_ENV;

    // Clear all mocks
    jest.clearAllMocks();

    // Mock the Logger to prevent noisy test output
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    // Mock argon2.hash
    mockArgon2.hash.mockResolvedValue('hashed-password');

    // Reset mock functions
    Object.values(mockPrismaService).forEach((model: any) => {
      Object.values(model).forEach((method: any) => {
        if (jest.isMockFunction(method)) {
          method.mockClear();
        }
      });
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DatabaseSeedService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<DatabaseSeedService>(DatabaseSeedService);
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    // Restore NODE_ENV
    if (originalNodeEnv !== undefined) {
      process.env.NODE_ENV = originalNodeEnv;
    } else {
      delete process.env.NODE_ENV;
    }

    // Restore all mocks
    jest.restoreAllMocks();
  });

  describe('checkSeedingStatus', () => {
    it('should return seeding needed when user count is zero', async () => {
      prismaService.user.count.mockResolvedValue(0);
      prismaService.project.count.mockResolvedValue(0);
      prismaService.task.count.mockResolvedValue(0);

      const result = await service.checkSeedingStatus();

      expect(result).toEqual({
        isNeeded: true,
        userCount: 0,
        projectCount: 0,
        taskCount: 0,
        environment: 'test',
      });
    });

    it('should return seeding not needed when users exist', async () => {
      prismaService.user.count.mockResolvedValue(5);
      prismaService.project.count.mockResolvedValue(3);
      prismaService.task.count.mockResolvedValue(10);

      const result = await service.checkSeedingStatus();

      expect(result).toEqual({
        isNeeded: false,
        userCount: 5,
        projectCount: 3,
        taskCount: 10,
        environment: 'test',
      });
    });

    it('should handle database errors gracefully', async () => {
      prismaService.user.count.mockRejectedValue(
        new Error('Database connection failed'),
      );

      await expect(service.checkSeedingStatus()).rejects.toThrow(
        'Unable to determine seeding status',
      );
    });
  });

  describe('seedIfNeeded', () => {
    it('should skip seeding in production environment', async () => {
      process.env.NODE_ENV = 'production';

      const result = await service.seedIfNeeded();

      expect(result).toEqual({
        success: true,
        usersCreated: 0,
        projectsCreated: 0,
        tasksCreated: 0,
        duration: 0,
      });

      expect(prismaService.user.count).not.toHaveBeenCalled();
    });

    it('should skip seeding when database already contains data', async () => {
      process.env.NODE_ENV = 'development';

      prismaService.user.count.mockResolvedValue(5);
      prismaService.project.count.mockResolvedValue(3);
      prismaService.task.count.mockResolvedValue(10);

      const result = await service.seedIfNeeded();

      expect(result.success).toBe(true);
      expect(result.usersCreated).toBe(0);
      expect(result.projectsCreated).toBe(0);
      expect(result.tasksCreated).toBe(0);
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });

    it('should perform seeding when database is empty', async () => {
      process.env.NODE_ENV = 'development';

      // Mock empty database
      prismaService.user.count.mockResolvedValue(0);
      prismaService.project.count.mockResolvedValue(0);
      prismaService.task.count.mockResolvedValue(0);

      // Mock successful user creation
      const mockUsers = [
        createMockUser('user-1', 'admin@taskmanager.com'),
        createMockUser('user-2', 'john.doe@example.com'),
        createMockUser('user-3', 'jane.smith@example.com'),
        createMockUser('user-4', 'bob.wilson@example.com'),
        createMockUser('user-5', 'newuser@example.com'),
      ];

      prismaService.user.create
        .mockResolvedValueOnce(mockUsers[0])
        .mockResolvedValueOnce(mockUsers[1])
        .mockResolvedValueOnce(mockUsers[2])
        .mockResolvedValueOnce(mockUsers[3])
        .mockResolvedValueOnce(mockUsers[4]);

      // Mock successful project creation
      const mockProjects = [
        createMockProject('project-1', 'Company Website Redesign', 'user-1'),
        createMockProject('project-2', 'Personal Task Tracker', 'user-2'),
        createMockProject('project-3', 'Mobile App Development', 'user-3'),
        createMockProject('project-4', 'Legacy System Migration', 'user-1'),
      ];

      prismaService.project.create
        .mockResolvedValueOnce(mockProjects[0])
        .mockResolvedValueOnce(mockProjects[1])
        .mockResolvedValueOnce(mockProjects[2])
        .mockResolvedValueOnce(mockProjects[3]);

      // Mock successful task creation
      const mockTasks = Array.from({ length: 11 }, (_, i) =>
        createMockTask(`task-${i + 1}`, `Task ${i + 1}`, 'project-1'),
      );

      // Setup task creation mocks
      mockTasks.forEach(task => {
        prismaService.task.create.mockResolvedValueOnce(task);
      });

      // Mock other seeding operations
      prismaService.taskComment.createMany.mockResolvedValue({ count: 3 });
      prismaService.recurringTaskPattern.create
        .mockResolvedValueOnce({ id: 'pattern-1' } as any)
        .mockResolvedValueOnce({ id: 'pattern-2' } as any)
        .mockResolvedValueOnce({ id: 'pattern-3' } as any);
      prismaService.tag.createMany.mockResolvedValue({ count: 10 });
      prismaService.activity.createMany.mockResolvedValue({ count: 8 });

      const result = await service.seedIfNeeded();

      expect(result.success).toBe(true);
      expect(result.usersCreated).toBe(6);
      expect(result.projectsCreated).toBe(4);
      expect(result.tasksCreated).toBe(11);
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });

    it('should handle seeding errors gracefully', async () => {
      process.env.NODE_ENV = 'development';

      prismaService.user.count.mockResolvedValue(0);
      prismaService.project.count.mockResolvedValue(0);
      prismaService.task.count.mockResolvedValue(0);

      // Mock user creation failure
      prismaService.user.create.mockRejectedValue(
        new Error('Database connection failed'),
      );

      const result = await service.seedIfNeeded();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
      expect(result.usersCreated).toBe(0);
      expect(result.projectsCreated).toBe(0);
      expect(result.tasksCreated).toBe(0);
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('forceSeed', () => {
    it('should throw error in production environment', async () => {
      process.env.NODE_ENV = 'production';

      await expect(service.forceSeed()).rejects.toThrow(
        'Force seeding is not allowed in production environment',
      );
    });

    it('should clean database and perform seeding in development', async () => {
      process.env.NODE_ENV = 'development';

      // Mock successful cleanup
      prismaService.activity.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.taskTag.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.tag.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.taskComment.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.task.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.recurringTaskPattern.deleteMany.mockResolvedValue({
        count: 0,
      });
      prismaService.taskTemplate.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.projectMember.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.project.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.refreshToken.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.oAuthAccount.deleteMany.mockResolvedValue({ count: 0 });
      prismaService.user.deleteMany.mockResolvedValue({ count: 0 });

      // Mock successful seeding
      const mockUsers = [createMockUser('user-1', 'admin@taskmanager.com')];
      const mockProjects = [
        createMockProject('project-1', 'Test Project', 'user-1'),
      ];
      const mockTasks = [createMockTask('task-1', 'Test Task', 'project-1')];

      prismaService.user.create.mockResolvedValue(mockUsers[0]);
      prismaService.project.create.mockResolvedValue(mockProjects[0]);
      prismaService.task.create.mockResolvedValue(mockTasks[0]);
      prismaService.taskComment.createMany.mockResolvedValue({ count: 1 });
      prismaService.recurringTaskPattern.create.mockResolvedValue({
        id: 'pattern-1',
      } as any);
      prismaService.tag.createMany.mockResolvedValue({ count: 10 });
      prismaService.activity.createMany.mockResolvedValue({ count: 8 });

      const result = await service.forceSeed();

      expect(result.success).toBe(true);
      expect(result.duration).toBeGreaterThanOrEqual(0);

      // Verify cleanup was called
      expect(prismaService.user.deleteMany).toHaveBeenCalled();
      expect(prismaService.project.deleteMany).toHaveBeenCalled();
      expect(prismaService.task.deleteMany).toHaveBeenCalled();
    });

    it('should handle force seeding errors gracefully', async () => {
      process.env.NODE_ENV = 'development';

      // Mock cleanup failure
      prismaService.activity.deleteMany.mockRejectedValue(
        new Error('Database cleanup failed'),
      );

      const result = await service.forceSeed();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database cleanup failed');
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('environment safety', () => {
    it('should respect production environment protection in seedIfNeeded', async () => {
      process.env.NODE_ENV = 'production';

      const result = await service.seedIfNeeded();

      expect(result.success).toBe(true);
      expect(result.usersCreated).toBe(0);
      expect(prismaService.user.count).not.toHaveBeenCalled();
    });

    it('should respect production environment protection in forceSeed', async () => {
      process.env.NODE_ENV = 'production';

      await expect(service.forceSeed()).rejects.toThrow(
        'Force seeding is not allowed in production environment',
      );
    });
  });

  describe('seeding data integrity', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'development';

      // Setup basic mocks for seeding
      prismaService.user.count.mockResolvedValue(0);
      prismaService.project.count.mockResolvedValue(0);
      prismaService.task.count.mockResolvedValue(0);
    });

    it('should create users with proper password hashing', async () => {
      const mockUsers = [
        createMockUser('user-1', 'admin@taskmanager.com'),
        createMockUser('user-2', 'john.doe@example.com'),
      ];

      prismaService.user.create
        .mockResolvedValueOnce(mockUsers[0])
        .mockResolvedValueOnce(mockUsers[1]);

      // Mock other operations to allow seeding to complete
      prismaService.project.create.mockResolvedValue(
        createMockProject('project-1', 'Test Project', 'user-1'),
      );
      prismaService.task.create.mockResolvedValue(
        createMockTask('task-1', 'Test Task', 'project-1'),
      );
      prismaService.taskComment.createMany.mockResolvedValue({ count: 0 });
      prismaService.recurringTaskPattern.create.mockResolvedValue({
        id: 'pattern-1',
      } as any);
      prismaService.tag.createMany.mockResolvedValue({ count: 10 });
      prismaService.activity.createMany.mockResolvedValue({ count: 8 });

      await service.seedIfNeeded();

      // Verify argon2.hash was called
      expect(mockArgon2.hash).toHaveBeenCalledWith('SecurePassword123!');

      // Verify users were created with hashed password
      expect(prismaService.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'admin@taskmanager.com',
            password: 'hashed-password',
          }),
        }),
      );
    });
  });

  describe('error handling', () => {
    it('should provide detailed error information', async () => {
      process.env.NODE_ENV = 'development';

      prismaService.user.count.mockRejectedValue(
        new Error('Connection timeout'),
      );

      await expect(service.checkSeedingStatus()).rejects.toThrow(
        'Unable to determine seeding status',
      );
    });
  });
});
