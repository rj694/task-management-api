import { Test, TestingModule } from '@nestjs/testing';
import { ProjectMember, ProjectRole } from '@prisma/client';
import { PrismaService } from '@database';
import { ProjectMembershipDataLoader } from './project-membership.dataloader';

describe('ProjectMembershipDataLoader', () => {
  let dataLoader: ProjectMembershipDataLoader;
  let prismaService: jest.Mocked<PrismaService>;

  const mockMemberships: ProjectMember[] = [
    {
      id: 'membership-1',
      project_id: 'project-1',
      user_id: 'user-1',
      role: ProjectRole.ADMIN,
      joined_at: new Date('2024-01-01'),
    },
    {
      id: 'membership-2',
      project_id: 'project-1',
      user_id: 'user-2',
      role: ProjectRole.MEMBER,
      joined_at: new Date('2024-01-02'),
    },
    {
      id: 'membership-3',
      project_id: 'project-2',
      user_id: 'user-1',
      role: ProjectRole.ADMIN,
      joined_at: new Date('2024-01-03'),
    },
  ];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectMembershipDataLoader,
        {
          provide: PrismaService,
          useValue: {
            projectMember: {
              findMany: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    dataLoader = module.get<ProjectMembershipDataLoader>(
      ProjectMembershipDataLoader,
    );
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('composite key operations', () => {
    it('should create and parse composite keys correctly', () => {
      const key = ProjectMembershipDataLoader.createKey('project-1', 'user-1');
      expect(key).toBe('project-1:user-1');

      const parsed = ProjectMembershipDataLoader.parseKey(key);
      expect(parsed).toEqual({
        projectId: 'project-1',
        userId: 'user-1',
      });
    });
  });

  describe('load', () => {
    it('should batch load memberships by composite keys', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[0], mockMemberships[1]]);

      const key1 = ProjectMembershipDataLoader.createKey('project-1', 'user-1');
      const key2 = ProjectMembershipDataLoader.createKey('project-1', 'user-2');

      const [membership1, membership2] = await Promise.all([
        dataLoader.load(key1),
        dataLoader.load(key2),
      ]);

      expect(membership1).toEqual(mockMemberships[0]);
      expect(membership2).toEqual(mockMemberships[1]);

      // Should batch into single query
      expect(prismaService.projectMember.findMany).toHaveBeenCalledTimes(1);
      expect(prismaService.projectMember.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { project_id: 'project-1', user_id: 'user-1' },
            { project_id: 'project-1', user_id: 'user-2' },
          ],
        },
      });
    });

    it('should return null for non-existent memberships', async () => {
      prismaService.projectMember.findMany = jest.fn().mockResolvedValue([]);

      const key = ProjectMembershipDataLoader.createKey(
        'project-1',
        'non-existent-user',
      );
      const result = await dataLoader.load(key);

      expect(result).toBeNull();
    });

    it('should handle database errors gracefully', async () => {
      const dbError = new Error('Database connection failed');
      prismaService.projectMember.findMany = jest
        .fn()
        .mockRejectedValue(dbError);

      const key = ProjectMembershipDataLoader.createKey('project-1', 'user-1');
      const result = await dataLoader.load(key);

      expect(result).toBe(dbError);
    });
  });

  describe('hasAccess', () => {
    it('should return true when user has membership', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[0]]);

      const hasAccess = await dataLoader.hasAccess('project-1', 'user-1');

      expect(hasAccess).toBe(true);
    });

    it('should return false when user has no membership', async () => {
      prismaService.projectMember.findMany = jest.fn().mockResolvedValue([]);

      const hasAccess = await dataLoader.hasAccess('project-1', 'non-member');

      expect(hasAccess).toBe(false);
    });

    it('should return false on error', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockRejectedValue(new Error('DB error'));

      const hasAccess = await dataLoader.hasAccess('project-1', 'user-1');

      expect(hasAccess).toBe(false);
    });
  });

  describe('getUserRole', () => {
    it('should return user role when membership exists', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[0]]);

      const role = await dataLoader.getUserRole('project-1', 'user-1');

      expect(role).toBe(ProjectRole.ADMIN);
    });

    it('should return null when membership does not exist', async () => {
      prismaService.projectMember.findMany = jest.fn().mockResolvedValue([]);

      const role = await dataLoader.getUserRole('project-1', 'non-member');

      expect(role).toBeNull();
    });

    it('should return null on error', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockRejectedValue(new Error('DB error'));

      const role = await dataLoader.getUserRole('project-1', 'user-1');

      expect(role).toBeNull();
    });
  });

  describe('isAdmin', () => {
    it('should return true for ADMIN role', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[0]]);

      const isAdmin = await dataLoader.isAdmin('project-1', 'user-1');

      expect(isAdmin).toBe(true);
    });

    it('should return true for ADMIN role in different project', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[2]]);

      const isAdmin = await dataLoader.isAdmin('project-2', 'user-1');

      expect(isAdmin).toBe(true);
    });

    it('should return false for MEMBER role', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([mockMemberships[1]]);

      const isAdmin = await dataLoader.isAdmin('project-1', 'user-2');

      expect(isAdmin).toBe(false);
    });

    it('should return false for VIEWER role', async () => {
      const viewerMembership: ProjectMember = {
        id: 'membership-4',
        project_id: 'project-1',
        user_id: 'user-3',
        role: ProjectRole.VIEWER,
        joined_at: new Date(),
      };
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue([viewerMembership]);

      const isAdmin = await dataLoader.isAdmin('project-1', 'user-3');

      expect(isAdmin).toBe(false);
    });

    it('should return false when membership does not exist', async () => {
      prismaService.projectMember.findMany = jest.fn().mockResolvedValue([]);

      const isAdmin = await dataLoader.isAdmin('project-1', 'non-member');

      expect(isAdmin).toBe(false);
    });
  });

  describe('loadUserMemberships', () => {
    it('should load all memberships for a user', async () => {
      const userMemberships = [mockMemberships[0], mockMemberships[2]];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue(userMemberships);

      const result = await dataLoader.loadUserMemberships('user-1');

      expect(result).toEqual(userMemberships);
      expect(prismaService.projectMember.findMany).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
    });

    it('should prime cache with loaded memberships', async () => {
      const userMemberships = [mockMemberships[0], mockMemberships[2]];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValueOnce(userMemberships) // For loadUserMemberships
        .mockResolvedValueOnce([]); // Should not be called if cache is primed

      await dataLoader.loadUserMemberships('user-1');

      // These should use cached values
      const key1 = ProjectMembershipDataLoader.createKey('project-1', 'user-1');
      const key2 = ProjectMembershipDataLoader.createKey('project-2', 'user-1');

      const [membership1, membership2] = await Promise.all([
        dataLoader.load(key1),
        dataLoader.load(key2),
      ]);

      expect(membership1).toEqual(mockMemberships[0]);
      expect(membership2).toEqual(mockMemberships[2]);
      // Should only call findMany once (for loadUserMemberships)
      expect(prismaService.projectMember.findMany).toHaveBeenCalledTimes(1);
    });

    it('should return empty array on error', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockRejectedValue(new Error('DB error'));

      const result = await dataLoader.loadUserMemberships('user-1');

      expect(result).toEqual([]);
    });
  });

  describe('loadProjectMemberships', () => {
    it('should load all memberships for a project', async () => {
      const projectMemberships = [mockMemberships[0], mockMemberships[1]];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue(projectMemberships);

      const result = await dataLoader.loadProjectMemberships('project-1');

      expect(result).toEqual(projectMemberships);
      expect(prismaService.projectMember.findMany).toHaveBeenCalledWith({
        where: { project_id: 'project-1' },
      });
    });

    it('should prime cache with loaded memberships', async () => {
      const projectMemberships = [mockMemberships[0], mockMemberships[1]];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValueOnce(projectMemberships) // For loadProjectMemberships
        .mockResolvedValueOnce([]); // Should not be called if cache is primed

      await dataLoader.loadProjectMemberships('project-1');

      // These should use cached values
      const key1 = ProjectMembershipDataLoader.createKey('project-1', 'user-1');
      const key2 = ProjectMembershipDataLoader.createKey('project-1', 'user-2');

      const [membership1, membership2] = await Promise.all([
        dataLoader.load(key1),
        dataLoader.load(key2),
      ]);

      expect(membership1).toEqual(mockMemberships[0]);
      expect(membership2).toEqual(mockMemberships[1]);
      // Should only call findMany once (for loadProjectMemberships)
      expect(prismaService.projectMember.findMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('cache management', () => {
    it('should clear specific membership cache', async () => {
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValueOnce([mockMemberships[0]])
        .mockResolvedValueOnce([mockMemberships[0]]);

      const key = ProjectMembershipDataLoader.createKey('project-1', 'user-1');

      // Load first time
      await dataLoader.load(key);

      // Clear cache
      dataLoader.clearMembership('project-1', 'user-1');

      // Load again - should trigger new database call
      await dataLoader.load(key);

      expect(prismaService.projectMember.findMany).toHaveBeenCalledTimes(2);
    });

    it('should clear all user memberships from cache', async () => {
      const userMemberships = [
        { project_id: 'project-1' },
        { project_id: 'project-2' },
      ];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue(userMemberships);

      await dataLoader.clearUserMemberships('user-1');

      expect(prismaService.projectMember.findMany).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        select: { project_id: true },
      });
    });

    it('should clear all project memberships from cache', async () => {
      const projectMemberships = [{ user_id: 'user-1' }, { user_id: 'user-2' }];
      prismaService.projectMember.findMany = jest
        .fn()
        .mockResolvedValue(projectMemberships);

      await dataLoader.clearProjectMemberships('project-1');

      expect(prismaService.projectMember.findMany).toHaveBeenCalledWith({
        where: { project_id: 'project-1' },
        select: { user_id: true },
      });
    });
  });
});
