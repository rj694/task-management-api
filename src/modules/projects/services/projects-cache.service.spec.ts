import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '@database';
import { ProjectsService } from './projects.service';
import {
  ActivityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';
import { TypedWebSocketEmitterService } from '../../notifications';
import type { Project, User } from '@prisma/client';
import {
  createMockPrismaService,
  createMockUser,
  type MockPrismaService,
} from '@test/prisma-mock.factory';

describe('ProjectsService - Cache Functionality', () => {
  let service: ProjectsService;
  let prismaService: MockPrismaService;

  // Test data
  const mockUser: User = createMockUser({
    id: 'user-id-123',
    email: 'test@example.com',
    username: 'testuser',
  });

  const mockProject: Project = {
    id: 'project-id-123',
    name: 'Test Project',
    description: 'Test Description',
    color: '#000000',
    start_date: null,
    end_date: null,
    priority: 'MEDIUM',
    status: 'PLANNING',
    owner_id: 'user-id-123',
    is_archived: false,
    created_at: new Date(),
    updated_at: new Date(),
  };

  const mockCacheService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    getOrSet: jest.fn(),
    delByPattern: jest.fn(),
    reset: jest.fn(),
    generateKey: jest.fn(),
    generateListKey: jest.fn(),
  };

  const mockCacheWarmingService = {
    registerStrategy: jest.fn(),
    registerStrategies: jest.fn(),
    unregisterStrategy: jest.fn(),
    warmCache: jest.fn(),
    warmKeys: jest.fn(),
    warmAfterInvalidation: jest.fn(),
    isCurrentlyWarming: jest.fn(),
    getRegisteredStrategies: jest.fn(),
    onApplicationBootstrap: jest.fn(),
  };

  const mockActivityLoggingService = {
    logActivity: jest.fn(),
  };

  const mockTypedWebSocketEmitter = {
    emitProjectCreated: jest.fn(),
    emitProjectUpdated: jest.fn(),
    emitProjectMemberAdded: jest.fn(),
    emitProjectMemberRemoved: jest.fn(),
  };

  beforeEach(async () => {
    const mockPrismaServiceInstance = createMockPrismaService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        {
          provide: PrismaService,
          useValue: mockPrismaServiceInstance,
        },
        {
          provide: ActivityLoggingService,
          useValue: mockActivityLoggingService,
        },
        {
          provide: TypedWebSocketEmitterService,
          useValue: mockTypedWebSocketEmitter,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: CacheWarmingService,
          useValue: mockCacheWarmingService,
        },
      ],
    }).compile();

    service = module.get<ProjectsService>(ProjectsService);
    prismaService = module.get(PrismaService);

    // Setup static method mocks
    mockCacheService.generateKey.mockImplementation(
      (entityType: string, id: string, suffix?: string) =>
        `${entityType}:${id}${suffix ? `:${suffix}` : ''}`,
    );

    mockCacheService.generateListKey.mockImplementation(
      (entityType: string, params: Record<string, unknown>) =>
        `${entityType}:${JSON.stringify(params)}`,
    );

    // Reset all mocks
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('hasAccess (cached)', () => {
    it('should use cache for access checks', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      const result = await service.hasAccess('project-id-123', 'user-id-123');

      expect(result).toBe(true);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'project:project-id-123:access:user-id-123',
        expect.any(Function),
        300, // 5 minutes TTL
      );
    });

    it('should cache access result on database query', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        ...mockProject,
        owner_id: 'user-id-123',
        members: [],
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.hasAccess('project-id-123', 'user-id-123');

      expect(result).toBe(true);
      expect(prismaService.project.findUnique).toHaveBeenCalledWith({
        where: { id: 'project-id-123' },
        select: {
          owner_id: true,
          members: {
            select: {
              user_id: true,
            },
          },
        },
      });
    });

    it('should return false for non-existent project', async () => {
      prismaService.project.findUnique.mockResolvedValue(null);

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.hasAccess('non-existent-id', 'user-id-123');

      expect(result).toBe(false);
    });

    it('should return true for project members', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        ...mockProject,
        owner_id: 'different-owner-id',
        members: [{ user_id: 'user-id-123' }],
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.hasAccess('project-id-123', 'user-id-123');

      expect(result).toBe(true);
    });
  });

  describe('isOwner (cached)', () => {
    it('should use cache for ownership checks', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      const result = await service.isOwner('project-id-123', 'user-id-123');

      expect(result).toBe(true);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'project:project-id-123:owner:user-id-123',
        expect.any(Function),
        900, // 15 minutes TTL
      );
    });

    it('should return true for project owner', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        owner_id: 'user-id-123',
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.isOwner('project-id-123', 'user-id-123');

      expect(result).toBe(true);
    });

    it('should return false for non-owner', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        owner_id: 'different-user-id',
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.isOwner('project-id-123', 'user-id-123');

      expect(result).toBe(false);
    });
  });

  describe('exists (cached)', () => {
    it('should use cache for existence checks', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      const result = await service.exists('project-id-123');

      expect(result).toBe(true);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'project:project-id-123:exists',
        expect.any(Function),
        600, // 10 minutes TTL
      );
    });

    it('should return true for existing project', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        id: 'project-id-123',
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.exists('project-id-123');

      expect(result).toBe(true);
    });

    it('should return false for non-existent project', async () => {
      prismaService.project.findUnique.mockResolvedValue(null);

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      const result = await service.exists('non-existent-id');

      expect(result).toBe(false);
    });
  });

  describe('findAllForUser (cached)', () => {
    it('should use cache for user project listings', async () => {
      mockCacheService.getOrSet.mockResolvedValue([
        {
          ...mockProject,
          owner: mockUser,
          taskCount: 5,
          memberCount: 3,
        },
      ]);

      const result = await service.findAllForUser('user-id-123', false);

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('taskCount', 5);
      expect(result[0]).toHaveProperty('memberCount', 3);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'projects:user:{"userId":"user-id-123","archived":false}',
        expect.any(Function),
        300, // 5 minutes TTL
      );
    });

    it('should cache different results for archived vs non-archived', async () => {
      mockCacheService.getOrSet.mockResolvedValue([]);

      await service.findAllForUser('user-id-123', false);
      await service.findAllForUser('user-id-123', true);

      expect(mockCacheService.getOrSet).toHaveBeenCalledTimes(2);

      const firstCallKey = mockCacheService.getOrSet.mock.calls[0][0];
      const secondCallKey = mockCacheService.getOrSet.mock.calls[1][0];

      expect(firstCallKey).toContain('"archived":false');
      expect(secondCallKey).toContain('"archived":true');
    });
  });

  describe('findById (cached)', () => {
    it('should use cache for project details', async () => {
      const mockProjectWithDetails = {
        ...mockProject,
        owner: mockUser,
        taskCount: 5,
        memberCount: 3,
      };

      mockCacheService.getOrSet.mockResolvedValue(mockProjectWithDetails);

      const result = await service.findById('project-id-123', 'user-id-123');

      expect(result).toEqual(mockProjectWithDetails);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'project:project-id-123:details:user-id-123',
        expect.any(Function),
        300, // 5 minutes TTL
      );
    });

    it('should throw NotFoundException for non-existent project', async () => {
      prismaService.project.findUnique.mockResolvedValue(null);

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      await expect(
        service.findById('non-existent-id', 'user-id-123'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException for unauthorized access', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        ...mockProject,
        owner_id: 'different-owner-id',
        members: [],
        _count: { tasks: 0, members: 0 },
        owner: mockUser,
      });

      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        return await factory();
      });

      await expect(
        service.findById('project-id-123', 'unauthorized-user'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getMembers (cached)', () => {
    beforeEach(() => {
      // Mock hasAccess to return true for authorized access
      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        if (key.includes('access:')) {
          return true;
        }
        return await factory();
      });
    });

    it('should use cache for member listings', async () => {
      const mockMembers = [
        {
          id: 'user-id-123',
          userId: 'user-id-123',
          email: 'test@example.com',
          username: 'testuser',
          first_name: null,
          last_name: null,
          avatar_url: null,
          role: 'ADMIN',
          joinedAt: new Date(),
          isOwner: true,
        },
      ];

      mockCacheService.getOrSet
        .mockResolvedValueOnce(true) // hasAccess
        .mockResolvedValueOnce(mockMembers); // getMembers

      const result = await service.getMembers('project-id-123', 'user-id-123');

      expect(result).toEqual(mockMembers);
      expect(mockCacheService.getOrSet).toHaveBeenCalledWith(
        'project:project-id-123:members:user-id-123',
        expect.any(Function),
        600, // 10 minutes TTL
      );
    });

    it('should use cached access check within getMembers', async () => {
      prismaService.project.findUnique.mockResolvedValue({
        owner_id: 'user-id-123',
        owner: mockUser,
        members: [],
      });

      mockCacheService.getOrSet
        .mockResolvedValueOnce(true) // hasAccess (cached)
        .mockImplementationOnce(async (key, factory) => await factory()); // getMembers

      await service.getMembers('project-id-123', 'user-id-123');

      // Should call hasAccess (which uses cache) and getMembers
      expect(mockCacheService.getOrSet).toHaveBeenCalledTimes(2);

      // First call should be hasAccess
      expect(mockCacheService.getOrSet.mock.calls[0][0]).toContain('access:');
    });

    it('should use cached exists check for unauthorized users', async () => {
      mockCacheService.getOrSet
        .mockResolvedValueOnce(false) // hasAccess
        .mockResolvedValueOnce(true); // exists

      await expect(
        service.getMembers('project-id-123', 'unauthorized-user'),
      ).rejects.toThrow(ForbiddenException);

      expect(mockCacheService.getOrSet).toHaveBeenCalledTimes(2);
      expect(mockCacheService.getOrSet.mock.calls[1][0]).toContain('exists');
    });
  });

  describe('Cache invalidation after updates', () => {
    beforeEach(() => {
      // Mock successful database operations
      prismaService.project.findUnique.mockResolvedValue({
        ...mockProject,
        owner: mockUser,
        members: [],
        _count: { tasks: 0, members: 0 },
      });

      prismaService.project.update.mockResolvedValue({
        ...mockProject,
        name: 'Updated Project',
        owner: mockUser,
        _count: { tasks: 0, members: 0 },
      });

      // Mock findById to return project
      mockCacheService.getOrSet.mockImplementation(async (key, factory) => {
        if (key.includes('details:')) {
          return {
            ...mockProject,
            owner: mockUser,
            taskCount: 0,
            memberCount: 0,
          };
        }
        return await factory();
      });

      mockActivityLoggingService.logActivity.mockResolvedValue(undefined);
    });

    it('should invalidate caches after project update', async () => {
      const updateDto = { name: 'Updated Project' };

      mockCacheService.del.mockResolvedValue(undefined);
      mockCacheWarmingService.warmAfterInvalidation.mockResolvedValue(
        undefined,
      );

      await service.update('project-id-123', 'user-id-123', updateDto);

      // Should invalidate multiple cache keys
      expect(mockCacheService.del).toHaveBeenCalledTimes(6); // Number of keys to invalidate

      // Should trigger cache re-warming
      expect(
        mockCacheWarmingService.warmAfterInvalidation,
      ).toHaveBeenCalledWith(
        'project:project-id-123:exists',
        expect.arrayContaining([
          'project:project-id-123:exists',
          'project:project-id-123:details:user-id-123',
          expect.stringContaining('projects:user'),
        ]),
      );
    });

    it('should handle cache invalidation errors gracefully', async () => {
      const updateDto = { name: 'Updated Project' };

      // Mock cache operations to fail
      mockCacheService.del.mockRejectedValue(new Error('Cache error'));
      mockCacheWarmingService.warmAfterInvalidation.mockRejectedValue(
        new Error('Re-warming failed'),
      );

      // Update should still succeed despite cache errors
      const result = await service.update(
        'project-id-123',
        'user-id-123',
        updateDto,
      );

      expect(result).toBeDefined();
      expect(result.name).toBe('Updated Project');
    });

    it('should invalidate user-specific cache keys', async () => {
      const updateDto = { name: 'Updated Project' };

      mockCacheService.del.mockResolvedValue(undefined);

      await service.update('project-id-123', 'user-id-123', updateDto);

      const deletedKeys = mockCacheService.del.mock.calls.map(call => call[0]);

      expect(deletedKeys).toContain('project:project-id-123:exists');
      expect(deletedKeys).toContain(
        'project:project-id-123:details:user-id-123',
      );
      expect(deletedKeys).toContain(
        'project:project-id-123:access:user-id-123',
      );
      expect(deletedKeys).toContain('project:project-id-123:owner:user-id-123');
      expect(deletedKeys).toContain(
        'project:project-id-123:members:user-id-123',
      );
      expect(deletedKeys.some(key => key.includes('projects:user'))).toBe(true);
    });
  });

  describe('Performance benefits', () => {
    it('should skip database queries on cache hits', async () => {
      // Mock all cache hits
      mockCacheService.getOrSet
        .mockResolvedValueOnce(true) // hasAccess
        .mockResolvedValueOnce(true) // isOwner
        .mockResolvedValueOnce(true); // exists

      await service.hasAccess('project-id-123', 'user-id-123');
      await service.isOwner('project-id-123', 'user-id-123');
      await service.exists('project-id-123');

      // No database queries should be made
      expect(prismaService.project.findUnique).not.toHaveBeenCalled();
    });

    it('should use different TTLs for different types of data', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      await service.hasAccess('project-id-123', 'user-id-123');
      await service.isOwner('project-id-123', 'user-id-123');
      await service.exists('project-id-123');

      const ttls = mockCacheService.getOrSet.mock.calls.map(call => call[2]);

      expect(ttls).toContain(300); // hasAccess: 5 minutes
      expect(ttls).toContain(900); // isOwner: 15 minutes
      expect(ttls).toContain(600); // exists: 10 minutes
    });

    it('should generate consistent cache keys for same parameters', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      await service.hasAccess('project-id-123', 'user-id-123');
      await service.hasAccess('project-id-123', 'user-id-123');

      const keys = mockCacheService.getOrSet.mock.calls.map(call => call[0]);
      expect(keys[0]).toBe(keys[1]);
    });

    it('should generate different cache keys for different users', async () => {
      mockCacheService.getOrSet.mockResolvedValue(true);

      await service.hasAccess('project-id-123', 'user-1');
      await service.hasAccess('project-id-123', 'user-2');

      const keys = mockCacheService.getOrSet.mock.calls.map(call => call[0]);
      expect(keys[0]).not.toBe(keys[1]);
    });
  });
});
