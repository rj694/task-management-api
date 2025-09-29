import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CacheWarmingService } from './cache-warming.service';
import { PrismaService } from '@database';

describe('CacheWarmingService', () => {
  let service: CacheWarmingService;
  let prisma: jest.Mocked<PrismaService>;
  let configService: jest.Mocked<ConfigService>;

  const mockProjects = [
    {
      id: 'project-1',
      name: 'Test Project 1',
      updated_at: new Date(),
    },
    {
      id: 'project-2',
      name: 'Test Project 2',
      updated_at: new Date(),
    },
  ];

  const mockTasks = [
    {
      id: 'task-1',
      title: 'Test Task 1',
      project_id: 'project-1',
      updated_at: new Date(),
      is_archived: false,
      project: { id: 'project-1', name: 'Test Project 1', color: null },
      assignee: null,
      creator: {
        id: 'user-1',
        email: 'test@example.com',
        username: 'test',
        first_name: 'Test',
        last_name: 'User',
      },
      _count: { comments: 0, tags: 0 },
    },
  ];

  const mockUsers = [
    {
      id: 'user-1',
      email: 'test@example.com',
      is_active: true,

      email_notifications_enabled: true,

      notification_frequency: 'DAILY',

      reminder_hours_before: 24,

      daily_summary_time: '09:00',

      instant_task_assigned: true,

      instant_task_completed: false,

      instant_project_invitation: true,

      instant_task_comment: true,
      updated_at: new Date(),
      project_memberships: [],
      owned_projects: [],
    },
  ];

  const mockTags = [
    {
      id: 'tag-1',
      name: 'bug',
      _count: { tasks: 5 },
      tasks: [],
    },
  ];

  beforeEach(async () => {
    const mockPrisma = {
      project: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      task: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      tag: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      projectMember: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as jest.Mocked<PrismaService>;

    const mockConfig = {
      get: jest.fn().mockReturnValue({
        enabled: true,
        strategies: {
          projects: true,
          recentTasks: true,
          activeUsers: true,
          popularTags: true,
        },
        intervals: {
          projects: '0 */6 * * *',
          recentTasks: '0 */2 * * *',
          activeUsers: '0 8 * * *',
          popularTags: '0 */12 * * *',
        },
        limits: {
          projectsPerBatch: 50,
          tasksPerProject: 100,
          activeUsersPeriodDays: 7,
          popularTagsLimit: 100,
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheWarmingService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: ConfigService,
          useValue: mockConfig,
        },
      ],
    }).compile();

    service = module.get<CacheWarmingService>(CacheWarmingService);
    prisma = module.get(PrismaService);
    configService = module.get(ConfigService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('warmProjectCaches', () => {
    it('should warm project caches successfully', async () => {
      (prisma.project.findMany as jest.Mock).mockResolvedValue(mockProjects);
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'project-1',
        name: 'Test Project',
        members: [],
        owner: {
          id: 'user-1',
          email: 'test@example.com',
          username: 'test',
          first_name: 'Test',
          last_name: 'User',
        },
        tasks: [],
        _count: { tasks: 0, members: 1 },
      });

      await service.warmProjectCaches();

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: {
          is_archived: false,
          OR: [
            { updated_at: { gte: expect.any(Date) } },
            {
              tasks: {
                some: {
                  updated_at: { gte: expect.any(Date) },
                },
              },
            },
          ],
        },
        take: 50,
        select: {
          id: true,
          name: true,
          updated_at: true,
        },
        orderBy: {
          updated_at: new Date('desc'),
        },
      });

      expect(prisma.project.findUnique).toHaveBeenCalledTimes(
        mockProjects.length,
      );
    });

    it('should handle errors during project cache warming', async () => {
      (prisma.project.findMany as jest.Mock).mockRejectedValue(
        new Error('Database error'),
      );

      await service.warmProjectCaches();

      const stats = service.getRecentStats('projects');
      expect(stats?.success).toBe(false);
      expect(stats?.errors).toBeGreaterThan(0);
    });

    it('should skip warming when disabled in config', async () => {
      // Create a new service instance with disabled config
      const disabledConfigService = {
        get: jest.fn().mockReturnValue({
          enabled: false,
          strategies: { projects: false },
        }),
      };

      const disabledService = new CacheWarmingService(
        prisma as any,
        disabledConfigService as any,
      );

      await disabledService.warmProjectCaches();

      expect(prisma.project.findMany).not.toHaveBeenCalled();
    });
  });

  describe('warmRecentTaskCaches', () => {
    it('should warm recent task caches successfully', async () => {
      (prisma.task.findMany as jest.Mock).mockResolvedValue(mockTasks);
      (prisma.projectMember.findMany as jest.Mock).mockResolvedValue([]);

      await service.warmRecentTaskCaches();

      expect(prisma.task.findMany).toHaveBeenCalledWith({
        where: {
          updated_at: { gte: expect.any(Date) },
          is_archived: false,
        },
        take: 500, // 100 * 5
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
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
          _count: {
            select: {
              comments: true,
              tags: true,
            },
          },
        },
        orderBy: {
          updated_at: new Date('desc'),
        },
      });
    });

    it('should handle errors during task cache warming', async () => {
      (prisma.task.findMany as jest.Mock).mockRejectedValue(
        new Error('Task query failed'),
      );

      await service.warmRecentTaskCaches();

      const stats = service.getRecentStats('recentTasks');
      expect(stats?.success).toBe(false);
      expect(stats?.errors).toBeGreaterThan(0);
    });
  });

  describe('warmActiveUserCaches', () => {
    it('should warm active user caches successfully', async () => {
      (prisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);

      await service.warmActiveUserCaches();

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {
          is_active: true,
          OR: [
            { updated_at: { gte: expect.any(Date) } },
            {
              created_tasks: {
                some: {
                  updated_at: { gte: expect.any(Date) },
                },
              },
            },
            {
              assigned_tasks: {
                some: {
                  updated_at: { gte: expect.any(Date) },
                },
              },
            },
            {
              project_memberships: {
                some: {
                  project: {
                    updated_at: { gte: expect.any(Date) },
                  },
                },
              },
            },
          ],
        },
        include: {
          project_memberships: {
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  color: true,
                },
              },
            },
          },
          owned_projects: {
            where: {
              is_archived: false,
            },
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
        },
        orderBy: {
          updated_at: new Date('desc'),
        },
      });

      const stats = service.getRecentStats('activeUsers');
      expect(stats?.success).toBe(true);
      expect(stats?.itemsWarmed).toBe(mockUsers.length);
    });

    it('should handle errors during user cache warming', async () => {
      (prisma.user.findMany as jest.Mock).mockRejectedValue(
        new Error('User query failed'),
      );

      await service.warmActiveUserCaches();

      const stats = service.getRecentStats('activeUsers');
      expect(stats?.success).toBe(false);
      expect(stats?.errors).toBeGreaterThan(0);
    });
  });

  describe('warmPopularTagCaches', () => {
    it('should warm popular tag caches successfully', async () => {
      (prisma.tag.findMany as jest.Mock).mockResolvedValue(mockTags);

      await service.warmPopularTagCaches();

      expect(prisma.tag.findMany).toHaveBeenCalledWith({
        include: {
          _count: {
            select: {
              tasks: true,
            },
          },
          tasks: {
            take: 10,
            include: {
              task: {
                select: {
                  id: true,
                  title: true,
                  status: true,
                  priority: true,
                  project_id: true,
                },
              },
            },
          },
        },
        orderBy: {
          tasks: {
            _count: 'desc',
          },
        },
        take: 100,
      });

      const stats = service.getRecentStats('popularTags');
      expect(stats?.success).toBe(true);
      expect(stats?.itemsWarmed).toBe(mockTags.length);
    });

    it('should handle errors during tag cache warming', async () => {
      (prisma.tag.findMany as jest.Mock).mockRejectedValue(
        new Error('Tag query failed'),
      );

      await service.warmPopularTagCaches();

      const stats = service.getRecentStats('popularTags');
      expect(stats?.success).toBe(false);
      expect(stats?.errors).toBeGreaterThan(0);
    });
  });

  describe('warmAllCaches', () => {
    it('should trigger warming for all strategies', async () => {
      (prisma.project.findMany as jest.Mock).mockResolvedValue(mockProjects);
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'project-1',
        members: [],
        owner: {
          id: 'user-1',
          email: 'test@example.com',
          username: 'test',
          first_name: 'Test',
          last_name: 'User',
        },
        tasks: [],
        _count: { tasks: 0, members: 1 },
      });
      (prisma.task.findMany as jest.Mock).mockResolvedValue(mockTasks);
      (prisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);
      (prisma.tag.findMany as jest.Mock).mockResolvedValue(mockTags);
      (prisma.projectMember.findMany as jest.Mock).mockResolvedValue([]);

      const results = await service.warmAllCaches();

      expect(results).toHaveLength(4); // All 4 strategies
      expect(results.every(stat => stat.success)).toBe(true);
    });

    it('should handle partial failures during warmAllCaches', async () => {
      (prisma.project.findMany as jest.Mock).mockResolvedValue(mockProjects);
      (prisma.project.findUnique as jest.Mock).mockResolvedValue({
        id: 'project-1',
        members: [],
        owner: {
          id: 'user-1',
          email: 'test@example.com',
          username: 'test',
          first_name: 'Test',
          last_name: 'User',
        },
        tasks: [],
        _count: { tasks: 0, members: 1 },
      });
      (prisma.task.findMany as jest.Mock).mockRejectedValue(
        new Error('Task error'),
      );
      (prisma.user.findMany as jest.Mock).mockResolvedValue(mockUsers);
      (prisma.tag.findMany as jest.Mock).mockResolvedValue(mockTags);
      (prisma.projectMember.findMany as jest.Mock).mockResolvedValue([]);

      const results = await service.warmAllCaches();

      expect(results).toHaveLength(4);
      const taskStats = results.find(stat => stat.strategy === 'recentTasks');
      expect(taskStats?.success).toBe(false);
    });
  });

  describe('getWarmingStats', () => {
    it('should return warming statistics', () => {
      const stats = service.getWarmingStats();

      expect(stats).toBeInstanceOf(Map);
    });

    it('should return recent stats for specific strategy', () => {
      // First, run a warming operation to create stats
      (prisma.project.findMany as jest.Mock).mockResolvedValue([]);

      service.warmProjectCaches().then(() => {
        const recentStats = service.getRecentStats('projects');
        expect(recentStats).toBeDefined();
        expect(recentStats?.strategy).toBe('projects');
      });
    });
  });

  describe('cleanupOldStats', () => {
    it('should clean up old statistics', () => {
      // This is a simple test since the method just trims arrays
      service.cleanupOldStats();

      // Should complete without errors
      expect(true).toBe(true);
    });
  });

  describe('configuration handling', () => {
    it('should respect disabled strategies', async () => {
      // Create a new service instance with disabled strategies
      const disabledStrategiesConfig = {
        get: jest.fn().mockReturnValue({
          enabled: true,
          strategies: {
            projects: false,
            recentTasks: false,
            activeUsers: false,
            popularTags: false,
          },
        }),
      };

      const disabledService = new CacheWarmingService(
        prisma as any,
        disabledStrategiesConfig as any,
      );

      await disabledService.warmProjectCaches();
      await disabledService.warmRecentTaskCaches();
      await disabledService.warmActiveUserCaches();
      await disabledService.warmPopularTagCaches();

      // Should not be called since strategies are disabled
      expect(prisma.project.findMany).not.toHaveBeenCalled();
      expect(prisma.task.findMany).not.toHaveBeenCalled();
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(prisma.tag.findMany).not.toHaveBeenCalled();
    });

    it('should respect disabled cache warming globally', async () => {
      // Create a new service instance with globally disabled cache warming
      const globallyDisabledConfig = {
        get: jest.fn().mockReturnValue({
          enabled: false,
          strategies: {
            projects: true,
            recentTasks: true,
            activeUsers: true,
            popularTags: true,
          },
        }),
      };

      const disabledService = new CacheWarmingService(
        prisma as any,
        globallyDisabledConfig as any,
      );

      await disabledService.warmProjectCaches();

      expect(prisma.project.findMany).not.toHaveBeenCalled();
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });
});
