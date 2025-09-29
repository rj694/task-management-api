import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '@database';
import {
  ActivityLoggingService,
  CacheService,
  CacheWarmingService,
} from '@common/services';
import {
  TypedWebSocketEmitterService,
  WebSocketEventService,
} from '../../notifications';
import { ProjectsService, type ProjectWithDetails } from './projects.service';
import type { CreateProjectDto, UpdateProjectDto } from '../dto';
import type { Project, User } from '@prisma/client';
import {
  createMockPrismaService,
  createMockActivityLoggingService,
  createMockWebSocketEmitterService,
  createMockWebSocketEventService,
  createMockCacheService,
  createMockCacheWarmingService,
} from '@test/mock-factories';

describe('ProjectsService', () => {
  let service: ProjectsService;
  let prismaService: jest.Mocked<PrismaService>;
  let activityLoggingService: jest.Mocked<ActivityLoggingService>;
  let typedWebSocketEmitterService: jest.Mocked<TypedWebSocketEmitterService>;

  // Extract mock functions to avoid unbound method warnings
  let mockProjectCreate: jest.MockedFunction<
    typeof prismaService.project.create
  >;
  let mockProjectFindMany: jest.MockedFunction<
    typeof prismaService.project.findMany
  >;
  let mockProjectFindUnique: jest.MockedFunction<
    typeof prismaService.project.findUnique
  >;
  let mockProjectUpdate: jest.MockedFunction<
    typeof prismaService.project.update
  >;
  let mockProjectDelete: jest.MockedFunction<
    typeof prismaService.project.delete
  >;

  // Mock project data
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

  const mockOtherUser: User = {
    ...mockUser,
    id: 'user-2',
    email: 'other@example.com',
    username: 'otheruser',
  };

  const mockProject: Project = {
    id: 'project-1',
    name: 'Test Project',
    description: 'A test project',
    color: '#3b82f6',
    start_date: null,
    end_date: null,
    priority: 'MEDIUM',
    status: 'PLANNING',
    is_archived: false,
    created_at: new Date('2024-01-01T00:00:00Z'),
    updated_at: new Date('2024-01-01T00:00:00Z'),
    owner_id: 'user-1',
  };

  const mockProjectWithDetails: ProjectWithDetails = {
    ...mockProject,
    owner: mockUser,
    taskCount: 5,
    memberCount: 2,
  };

  // Mock activity object for testing
  const mockActivity = {
    id: 'activity-1',
    type: 'PROJECT_CREATED' as any,
    description: 'Test activity',
    user_id: 'user-1',
    project_id: 'project-1',
    task_id: null,
    metadata: {},
    created_at: new Date(),
  };

  beforeEach(async () => {
    // Create mock implementations using centralised factories
    const mockPrismaService = createMockPrismaService();
    const mockActivityLoggingService = createMockActivityLoggingService();
    const mockTypedWebSocketEmitterService =
      createMockWebSocketEmitterService();
    const mockWebSocketEventService = createMockWebSocketEventService();
    const mockCacheService = createMockCacheService();
    const mockCacheWarmingService = createMockCacheWarmingService();

    // Add projectMember methods that aren't in the base mock
    (mockPrismaService as any).projectMember = {
      create: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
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
          provide: WebSocketEventService,
          useValue: mockWebSocketEventService,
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
    activityLoggingService = module.get(ActivityLoggingService);
    typedWebSocketEmitterService = module.get(TypedWebSocketEmitterService);

    // Bind mock functions
    mockProjectCreate = prismaService.project.create as jest.MockedFunction<
      typeof prismaService.project.create
    >;
    mockProjectFindMany = prismaService.project.findMany as jest.MockedFunction<
      typeof prismaService.project.findMany
    >;
    mockProjectFindUnique = prismaService.project
      .findUnique as jest.MockedFunction<
      typeof prismaService.project.findUnique
    >;
    mockProjectUpdate = prismaService.project.update as jest.MockedFunction<
      typeof prismaService.project.update
    >;
    mockProjectDelete = prismaService.project.delete as jest.MockedFunction<
      typeof prismaService.project.delete
    >;

    // Set default user.findUnique mock to return mockUser
    (prismaService.user.findUnique as jest.Mock).mockResolvedValue(mockUser);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a new project successfully', async () => {
      const createProjectDto: CreateProjectDto = {
        name: 'New Project',
        description: 'A new test project',
        color: '#10b981',
      };

      const mockCreatedProject = {
        ...mockProject,
        ...createProjectDto,
        owner: mockUser,
        _count: { tasks: 0, members: 1 },
      };

      mockProjectCreate.mockResolvedValue(mockCreatedProject);
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.create('user-1', createProjectDto);

      expect(prismaService.project.create as jest.Mock).toHaveBeenCalledWith({
        data: {
          name: createProjectDto.name,
          description: createProjectDto.description,
          color: createProjectDto.color ?? null,
          owner_id: 'user-1',
        },
        include: {
          owner: {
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
              tasks: true,
              members: true,
            },
          },
        },
      });

      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        userId: 'user-1',
        type: 'PROJECT_CREATED',
        description: `Created project "${createProjectDto.name}"`,
        projectId: mockProject.id,
        metadata: {
          projectName: createProjectDto.name,
          projectDescription: createProjectDto.description,
        },
      });

      expect(result).toEqual({
        ...mockCreatedProject,
        taskCount: 0,
        memberCount: 1,
      });
    });

    it('should create a project with default color when not provided', async () => {
      const createProjectDto: CreateProjectDto = {
        name: 'New Project',
        description: 'A new test project',
      };

      mockProjectCreate.mockResolvedValue({
        ...mockProject,
        ...createProjectDto,
        color: '#3b82f6',
        owner: mockUser,
        _count: { tasks: 0, members: 1 },
      } as any);

      await service.create('user-1', createProjectDto);

      expect(prismaService.project.create as jest.Mock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            color: '#3b82f6',
          }),
        }),
      );
    });
  });

  describe('findAllForUser', () => {
    it('should return all projects for a user (owned and member)', async () => {
      const mockProjects = [
        {
          ...mockProject,
          owner: mockUser,
          _count: { tasks: 5, members: 2 },
        },
      ];

      mockProjectFindMany.mockResolvedValue(mockProjects as any);

      const result = await service.findAllForUser('user-1');

      expect(prismaService.project.findMany as jest.Mock).toHaveBeenCalledWith({
        where: {
          AND: [
            {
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
            { is_archived: false },
          ],
        },
        include: {
          owner: {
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
              tasks: true,
              members: true,
            },
          },
        },
        orderBy: {
          updated_at: new Date('desc'),
        },
      });

      expect(result).toEqual([
        {
          ...mockProject,
          owner: mockUser,
          _count: { tasks: 5, members: 2 },
          taskCount: 5,
          memberCount: 2,
        },
      ]);
    });

    it('should include archived projects when requested', async () => {
      mockProjectFindMany.mockResolvedValue([]);

      await service.findAllForUser('user-1', true);

      expect(prismaService.project.findMany as jest.Mock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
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
            ],
          },
        }),
      );
    });
  });

  describe('findById', () => {
    it('should return a project when user has access', async () => {
      const mockProjectData = {
        ...mockProject,
        owner: mockUser,
        members: [],
        _count: { tasks: 5, members: 2 },
      };

      mockProjectFindUnique.mockResolvedValue(mockProjectData as any);

      const result = await service.findById('project-1', 'user-1');

      expect(
        prismaService.project.findUnique as jest.Mock,
      ).toHaveBeenCalledWith({
        where: { id: 'project-1' },
        include: {
          owner: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
          members: {
            select: {
              user_id: true,
            },
          },
          _count: {
            select: {
              tasks: true,
              members: true,
            },
          },
        },
      });

      expect(result).toEqual({
        ...mockProjectData,
        taskCount: 5,
        memberCount: 2,
      });
    });

    it('should throw NotFoundException when project does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue(null);

      await expect(service.findById('non-existent', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user lacks access', async () => {
      const mockProjectData = {
        ...mockProject,
        owner_id: 'user-2', // Different owner
        owner: mockOtherUser,
        members: [], // User is not a member
        _count: { tasks: 5, members: 2 },
      };

      mockProjectFindUnique.mockResolvedValue(mockProjectData as any);

      await expect(service.findById('project-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow access when user is a project member', async () => {
      const mockProjectData = {
        ...mockProject,
        owner: mockOtherUser,
        members: [{ user_id: 'user-1' }], // User is a member
        _count: { tasks: 5, members: 2 },
      };

      mockProjectFindUnique.mockResolvedValue(mockProjectData as any);

      const result = await service.findById('project-1', 'user-1');

      expect(result).toEqual({
        ...mockProjectData,
        taskCount: 5,
        memberCount: 2,
      });
    });
  });

  describe('update', () => {
    it('should update a project when user is owner', async () => {
      const updateDto: UpdateProjectDto = {
        name: 'Updated Project',
        description: 'Updated description',
      };

      // Mock findById call
      jest.spyOn(service, 'findById').mockResolvedValue(mockProjectWithDetails);

      const mockUpdatedProject = {
        ...mockProject,
        ...updateDto,
        owner: mockUser,
        _count: { tasks: 5, members: 2 },
      };

      mockProjectUpdate.mockResolvedValue(mockUpdatedProject as any);
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      const result = await service.update('project-1', 'user-1', updateDto);

      expect(prismaService.project.update as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'project-1' },
        data: {
          name: updateDto.name,
          description: updateDto.description,
        },
        include: {
          owner: {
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
              tasks: true,
              members: true,
            },
          },
        },
      });

      expect(result).toEqual({
        ...mockUpdatedProject,
        taskCount: 5,
        memberCount: 2,
      });
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const updateDto: UpdateProjectDto = {
        name: 'Updated Project',
      };

      const nonOwnerProject = {
        ...mockProjectWithDetails,
        owner_id: 'other-user',
      };

      jest.spyOn(service, 'findById').mockResolvedValue(nonOwnerProject);

      await expect(
        service.update('project-1', 'user-1', updateDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('archive', () => {
    it('should archive a project', async () => {
      const mockArchivedProject = {
        ...mockProjectWithDetails,
        is_archived: true,
      };

      jest.spyOn(service, 'update').mockResolvedValue(mockArchivedProject);

      const result = await service.archive('project-1', 'user-1');

      expect(service.update).toHaveBeenCalledWith('project-1', 'user-1', {
        is_archived: true,
      });
      expect(result).toEqual(mockArchivedProject);
    });
  });

  describe('unarchive', () => {
    it('should unarchive a project', async () => {
      const mockUnarchivedProject = {
        ...mockProjectWithDetails,
        is_archived: false,
      };

      jest.spyOn(service, 'update').mockResolvedValue(mockUnarchivedProject);

      const result = await service.unarchive('project-1', 'user-1');

      expect(service.update).toHaveBeenCalledWith('project-1', 'user-1', {
        is_archived: false,
      });
      expect(result).toEqual(mockUnarchivedProject);
    });
  });

  describe('hardDelete', () => {
    it('should delete a project when user is owner', async () => {
      jest.spyOn(service, 'findById').mockResolvedValue(mockProjectWithDetails);
      mockProjectDelete.mockResolvedValue(mockProject);
      activityLoggingService.logActivity.mockResolvedValue(mockActivity);

      await service.hardDelete('project-1', 'user-1');

      expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
        userId: 'user-1',
        type: 'PROJECT_DELETED',
        description: `Deleted project "${mockProject.name}"`,
        projectId: 'project-1',
        metadata: {
          projectName: mockProject.name,
          taskCount: 5,
          memberCount: 2,
        },
      });

      expect(prismaService.project.delete as jest.Mock).toHaveBeenCalledWith({
        where: { id: 'project-1' },
      });
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const nonOwnerProject = {
        ...mockProjectWithDetails,
        owner_id: 'other-user',
      };

      jest.spyOn(service, 'findById').mockResolvedValue(nonOwnerProject);

      await expect(service.hardDelete('project-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('isOwner', () => {
    it('should return true when user is owner', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'user-1',
      } as Project);

      const result = await service.isOwner('project-1', 'user-1');

      expect(result).toBe(true);
    });

    it('should return false when user is not owner', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'other-user',
      } as Project);

      const result = await service.isOwner('project-1', 'user-1');

      expect(result).toBe(false);
    });

    it('should return false when project does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue(null);

      const result = await service.isOwner('non-existent', 'user-1');

      expect(result).toBe(false);
    });
  });

  describe('hasAccess', () => {
    it('should return true when user is owner', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'user-1',
        members: [],
      } as any);

      const result = await service.hasAccess('project-1', 'user-1');

      expect(result).toBe(true);
    });

    it('should return true when user is member', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'other-user',
        members: [{ user_id: 'user-1' }],
      } as any);

      const result = await service.hasAccess('project-1', 'user-1');

      expect(result).toBe(true);
    });

    it('should return false when user has no access', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'other-user',
        members: [],
      } as any);

      const result = await service.hasAccess('project-1', 'user-1');

      expect(result).toBe(false);
    });

    it('should return false when project does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue(null);

      const result = await service.hasAccess('non-existent', 'user-1');

      expect(result).toBe(false);
    });
  });

  describe('addMember', () => {
    let mockProjectMemberCreate: jest.MockedFunction<
      typeof prismaService.projectMember.create
    >;
    let mockProjectMemberFindUnique: jest.MockedFunction<
      typeof prismaService.projectMember.findUnique
    >;
    let mockUserFindUnique: jest.MockedFunction<
      typeof prismaService.user.findUnique
    >;

    beforeEach(() => {
      mockProjectMemberCreate = jest.fn();
      mockProjectMemberFindUnique = jest.fn();
      mockUserFindUnique = jest.fn();
      prismaService.projectMember.create = mockProjectMemberCreate;
      prismaService.projectMember.findUnique = mockProjectMemberFindUnique;
      prismaService.user.findUnique = mockUserFindUnique;
    });

    it('should add member by email successfully', async () => {
      const addMemberDto = {
        email: 'newmember@example.com',
        role: 'MEMBER' as const,
      };

      // Mock project exists and user has permission
      mockProjectFindUnique.mockResolvedValue({
        id: 'project-1',
        owner_id: 'user-1', // Requesting user is owner
        members: [],
      } as any);

      // Mock user to add exists (return different users based on query)
      mockUserFindUnique.mockImplementation(((query: {
        where: { email?: string; id?: string };
      }) => {
        if (query.where.email === 'newmember@example.com') {
          return Promise.resolve(mockOtherUser);
        }
        if (query.where.id === 'user-1') {
          return Promise.resolve(mockUser);
        }
        return Promise.resolve(null);
      }) as any);

      // Mock member doesn't exist yet
      mockProjectMemberFindUnique.mockResolvedValue(null);

      // Mock member creation
      const mockCreatedMember = {
        id: 'member-1',
        user_id: mockOtherUser.id,
        project_id: 'project-1',
        role: 'MEMBER',
        joined_at: new Date(),
        user: mockOtherUser,
      };
      mockProjectMemberCreate.mockResolvedValue(mockCreatedMember as any);

      const result = await service.addMember(
        'project-1',
        addMemberDto,
        'user-1',
      );

      expect(mockUserFindUnique).toHaveBeenCalledWith({
        where: { email: 'newmember@example.com' },
      });
      expect(mockProjectMemberCreate).toHaveBeenCalledWith({
        data: {
          user_id: mockOtherUser.id,
          project_id: 'project-1',
          role: 'MEMBER',
        },
        include: {
          user: true,
        },
      });
      expect(result.userId).toBe(mockOtherUser.id);
      expect(result.role).toBe('MEMBER');

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitProjectMemberAdded,
      ).toHaveBeenCalledTimes(1);
      expect(
        typedWebSocketEmitterService.emitProjectMemberAdded,
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        member: expect.objectContaining({
          id: mockOtherUser.id,
          email: mockOtherUser.email,
          first_name: mockOtherUser.first_name,
          last_name: mockOtherUser.last_name,
        }),
        role: 'MEMBER',
        addedBy: expect.objectContaining({
          id: mockUser.id,
          email: mockUser.email,
          first_name: mockUser.first_name,
          last_name: mockUser.last_name,
        }),
        joinedAt: expect.any(Date),
      });
    });

    it('should throw NotFoundException when project does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue(null);

      await expect(
        service.addMember(
          'non-existent',
          { email: 'test@example.com' },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user lacks permission', async () => {
      mockProjectFindUnique.mockResolvedValue({
        id: 'project-1',
        owner_id: 'other-user', // Requesting user is not owner
        members: [{ role: 'MEMBER' }], // And not admin
      } as any);

      await expect(
        service.addMember('project-1', { email: 'test@example.com' }, 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when user to add does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue({
        id: 'project-1',
        owner_id: 'user-1',
        members: [],
      } as any);

      mockUserFindUnique.mockResolvedValue(null);

      await expect(
        service.addMember(
          'project-1',
          { email: 'nonexistent@example.com' },
          'user-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when user is already a member', async () => {
      mockProjectFindUnique.mockResolvedValue({
        id: 'project-1',
        owner_id: 'user-1',
        members: [],
      } as any);

      mockUserFindUnique.mockResolvedValue(mockOtherUser);
      mockProjectMemberFindUnique.mockResolvedValue({
        id: 'existing-member',
      } as any);

      await expect(
        service.addMember('project-1', { email: 'test@example.com' }, 'user-1'),
      ).rejects.toThrow();
    });
  });

  describe('removeMember', () => {
    let mockProjectMemberDelete: jest.MockedFunction<
      typeof prismaService.projectMember.delete
    >;

    beforeEach(() => {
      mockProjectMemberDelete = jest.fn();
      prismaService.projectMember.delete = mockProjectMemberDelete;
    });

    it('should remove member successfully when user is owner', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'user-1', // Requesting user is owner
        members: [
          { user_id: 'user-1', role: 'ADMIN' },
          { user_id: 'user-2', role: 'MEMBER' },
        ],
      } as any);

      mockProjectMemberDelete.mockResolvedValue({} as any);

      await service.removeMember('project-1', 'user-2', 'user-1');

      expect(mockProjectMemberDelete).toHaveBeenCalledWith({
        where: {
          user_id_project_id: {
            user_id: 'user-2',
            project_id: 'project-1',
          },
        },
      });

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitProjectMemberRemoved,
      ).toHaveBeenCalledTimes(1);
      expect(
        typedWebSocketEmitterService.emitProjectMemberRemoved,
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        memberId: 'user-2',
        memberEmail: expect.any(String),
        removedBy: expect.objectContaining({
          id: mockUser.id,
          email: mockUser.email,
          first_name: mockUser.first_name,
          last_name: mockUser.last_name,
        }),
      });
    });

    it('should allow self-removal', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'other-user',
        members: [{ user_id: 'user-1', role: 'MEMBER' }],
      } as any);

      mockProjectMemberDelete.mockResolvedValue({} as any);

      await service.removeMember('project-1', 'user-1', 'user-1');

      expect(mockProjectMemberDelete).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when trying to remove owner', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'user-1',
        members: [],
      } as any);

      await expect(
        service.removeMember('project-1', 'user-1', 'user-2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when member does not exist', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'owner',
        members: [], // No members
      } as any);

      await expect(
        service.removeMember('project-1', 'user-1', 'owner'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateMemberRole', () => {
    let mockProjectMemberUpdate: jest.MockedFunction<
      typeof prismaService.projectMember.update
    >;

    beforeEach(() => {
      mockProjectMemberUpdate = jest.fn();
      prismaService.projectMember.update = mockProjectMemberUpdate;
    });

    it('should update member role successfully when user is owner', async () => {
      const mockProject = {
        owner_id: 'user-1',
        members: [
          { user_id: 'user-1', role: 'ADMIN' },
          { user_id: 'user-2', role: 'MEMBER' },
        ],
      };
      mockProjectFindUnique.mockResolvedValue(mockProject as any);

      const updatedMember = {
        id: 'member-1',
        user_id: 'user-2',
        role: 'ADMIN',
        joined_at: new Date(),
        user: mockOtherUser,
      };
      mockProjectMemberUpdate.mockResolvedValue(updatedMember as any);

      const result = await service.updateMemberRole(
        'project-1',
        'user-2',
        { role: 'ADMIN' },
        'user-1',
      );

      expect(mockProjectMemberUpdate).toHaveBeenCalledWith({
        where: {
          user_id_project_id: {
            user_id: 'user-2',
            project_id: 'project-1',
          },
        },
        data: { role: 'ADMIN' },
        include: { user: true },
      });
      expect(result.role).toBe('ADMIN');

      // Verify WebSocket event emission
      expect(
        typedWebSocketEmitterService.emitProjectMemberRoleUpdated,
      ).toHaveBeenCalledTimes(1);
      expect(
        typedWebSocketEmitterService.emitProjectMemberRoleUpdated,
      ).toHaveBeenCalledWith({
        projectId: 'project-1',
        member: expect.objectContaining({
          id: mockOtherUser.id,
          email: mockOtherUser.email,
          first_name: mockOtherUser.first_name,
          last_name: mockOtherUser.last_name,
        }),
        oldRole: 'MEMBER',
        newRole: 'ADMIN',
        updatedBy: expect.objectContaining({
          id: mockUser.id,
          email: mockUser.email,
          first_name: mockUser.first_name,
          last_name: mockUser.last_name,
        }),
      });
    });

    it('should throw ForbiddenException when trying to update owner role', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'user-1',
        members: [],
      } as any);

      await expect(
        service.updateMemberRole(
          'project-1',
          'user-1',
          { role: 'MEMBER' },
          'user-2',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when non-owner tries to grant admin', async () => {
      mockProjectFindUnique.mockResolvedValue({
        owner_id: 'other-user',
        members: [
          { user_id: 'user-1', role: 'ADMIN' },
          { user_id: 'user-2', role: 'MEMBER' },
        ],
      } as any);

      await expect(
        service.updateMemberRole(
          'project-1',
          'user-2',
          { role: 'ADMIN' },
          'user-1',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getMembers', () => {
    it('should return all members including owner', async () => {
      // Mock hasAccess to return true
      jest.spyOn(service, 'hasAccess').mockResolvedValue(true);

      const mockProject = {
        owner_id: 'user-1',
        owner: mockUser,
        members: [
          {
            id: 'member-1',
            user_id: 'user-2',
            role: 'MEMBER',
            joined_at: new Date(),
            user: mockOtherUser,
          },
        ],
      };
      mockProjectFindUnique.mockResolvedValue(mockProject as any);

      const result = await service.getMembers('project-1', 'user-1');

      expect(result).toHaveLength(2); // Owner + 1 member
      expect(result[0]?.isOwner).toBe(true);
      expect(result[0]?.userId).toBe('user-1');
      expect(result[1]?.isOwner).toBe(false);
      expect(result[1]?.userId).toBe('user-2');
    });

    it('should throw ForbiddenException when user lacks access', async () => {
      jest.spyOn(service, 'hasAccess').mockResolvedValue(false);
      mockProjectFindUnique.mockResolvedValue({ id: 'project-1' } as any);

      await expect(service.getMembers('project-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('edge cases and complex scenarios', () => {
    describe('project queries with edge cases', () => {
      it('should handle projects with no tasks or members', async () => {
        // Arrange
        const emptyProject = {
          ...mockProject,
          owner: mockUser,
          _count: { tasks: 0, members: 0 },
        };

        mockProjectFindMany.mockResolvedValue([emptyProject as any]);

        // Act
        const result = await service.findAllForUser('user-1');

        // Assert
        expect(result).toHaveLength(1);
        expect(result[0]?.taskCount).toBe(0);
        expect(result[0]?.memberCount).toBe(0);
      });

      it('should handle pagination with large datasets', async () => {
        // Arrange - Create multiple projects to test ordering
        const projects = Array.from({ length: 10 }, (_, i) => ({
          ...mockProject,
          id: `project-${i}`,
          name: `Project ${i}`,
          updated_at: new Date(Date.now() - i * 1000),
          owner: mockUser,
          _count: { tasks: i * 2, members: i + 1 },
        }));

        mockProjectFindMany.mockResolvedValue(projects as any);

        // Act
        const result = await service.findAllForUser('user-1');

        // Assert
        expect(result).toHaveLength(10);
        expect(prismaService.project.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            orderBy: { updated_at: new Date('desc') },
          }),
        );
      });

      it('should handle projects with maximum member count', async () => {
        // Arrange
        const projectWithManyMembers = {
          ...mockProject,
          owner: mockUser,
          _count: { tasks: 5, members: 100 }, // High member count
        };

        mockProjectFindMany.mockResolvedValue([projectWithManyMembers as any]);

        // Act
        const result = await service.findAllForUser('user-1');

        // Assert
        expect(result[0]?.memberCount).toBe(100);
      });
    });

    describe('authorisation edge cases', () => {
      it('should handle user with both ownership and membership', async () => {
        // Arrange - User is both owner and member (edge case scenario)
        const projectData = {
          ...mockProject,
          owner: mockUser,
          members: [{ user_id: 'user-1' }], // Same user as owner
          _count: { tasks: 5, members: 2 },
        };

        mockProjectFindUnique.mockResolvedValue(projectData as any);

        // Act
        const hasAccess = await service.hasAccess('project-1', 'user-1');

        // Assert
        expect(hasAccess).toBe(true);
      });

      it('should handle empty member list correctly', async () => {
        // Arrange
        const projectWithNoMembers = {
          ...mockProject,
          owner: mockUser,
          members: [], // No additional members
          _count: { tasks: 0, members: 0 },
        };

        mockProjectFindUnique.mockResolvedValue(projectWithNoMembers as any);

        // Act
        const hasAccess = await service.hasAccess('project-1', 'user-1');

        // Assert
        expect(hasAccess).toBe(true); // Should still have access as owner
      });

      it('should handle project with archived status in access check', async () => {
        // Arrange
        const archivedProject = {
          ...mockProject,
          is_archived: true,
          owner: mockUser,
          members: [],
          _count: { tasks: 0, members: 0 },
        };

        mockProjectFindUnique.mockResolvedValue(archivedProject as any);

        // Act
        const hasAccess = await service.hasAccess('project-1', 'user-1');

        // Assert
        expect(hasAccess).toBe(true); // Owner should still have access to archived projects
      });
    });

    describe('database error handling', () => {
      it('should handle database timeout during project creation', async () => {
        // Arrange
        const createProjectDto: CreateProjectDto = {
          name: 'New Project',
          description: 'Description',
          color: '#ff0000',
        };

        mockProjectCreate.mockRejectedValue(new Error('Database timeout'));

        // Act & Assert
        await expect(
          service.create('user-1', createProjectDto),
        ).rejects.toThrow('Database timeout');
      });

      it('should handle unique constraint violations during project creation', async () => {
        // Arrange
        const createProjectDto: CreateProjectDto = {
          name: 'Duplicate Project',
          description: 'Description',
        };

        const uniqueConstraintError = new Error('Unique constraint failed');

        (uniqueConstraintError as any).code = 'P2002';
        mockProjectCreate.mockRejectedValue(uniqueConstraintError);

        // Act & Assert
        await expect(
          service.create('user-1', createProjectDto),
        ).rejects.toThrow('Unique constraint failed');
      });

      it('should handle database errors during project retrieval', async () => {
        // Arrange
        mockProjectFindUnique.mockRejectedValue(new Error('Connection lost'));

        // Act & Assert
        await expect(service.findById('project-1', 'user-1')).rejects.toThrow(
          'Connection lost',
        );
      });

      it('should handle transaction failures during project updates', async () => {
        // Arrange
        const updateDto: UpdateProjectDto = {
          name: 'Updated Project',
          description: 'Updated Description',
        };

        mockProjectUpdate.mockRejectedValue(new Error('Transaction failed'));

        // Act & Assert
        await expect(
          service.update('project-1', 'user-1', updateDto),
        ).rejects.toThrow('Transaction failed');
      });
    });

    describe('cascading operations', () => {
      it('should handle projects with many related entities during deletion', async () => {
        // Arrange
        const projectWithRelations = {
          ...mockProject,
          owner: mockUser,
          members: [{ user_id: 'user-2' }],
          _count: { tasks: 50, members: 10 }, // Many related entities
        };

        mockProjectFindUnique.mockResolvedValue(projectWithRelations as any);
        mockProjectDelete.mockResolvedValue(mockProject);

        // Act

        await service.hardDelete('project-1', 'user-1');

        // Assert
        expect(mockProjectDelete).toHaveBeenCalledWith({
          where: { id: 'project-1' },
        });
        expect(activityLoggingService.logActivity).toHaveBeenCalledWith({
          type: 'PROJECT_DELETED',
          description: `Project "${mockProject.name}" was deleted`,
          userId: 'user-1',
          projectId: 'project-1',
          metadata: {
            projectName: mockProject.name,
            taskCount: 50,
            memberCount: 10,
          },
        });
      });

      it('should handle member removal with role transitions', async () => {
        // Arrange - Member to be removed is an admin
        const projectWithAdminMember = {
          ...mockProject,
          owner: mockUser,
          members: [
            {
              id: 'member-1',
              user_id: 'user-2',
              role: 'ADMIN',
              user: mockOtherUser,
            },
          ],
          _count: { tasks: 5, members: 2 },
        };

        mockProjectFindUnique.mockResolvedValue(projectWithAdminMember as any);
        (prismaService.$transaction as jest.Mock).mockImplementation(
          // eslint-disable-next-line @typescript-eslint/require-await
          async (callback: any) => {
            return callback({
              projectMember: {
                delete: jest.fn().mockResolvedValue({
                  id: 'member-1',
                  user_id: 'user-2',
                  project_id: 'project-1',
                  role: 'ADMIN',
                }),
              },
            });
          },
        );

        // Act
        await service.removeMember('project-1', 'user-2', 'user-1');

        // Assert
        expect(prismaService.$transaction).toHaveBeenCalled();
        expect(activityLoggingService.logActivity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'PROJECT_MEMBER_REMOVED',
            metadata: expect.objectContaining({
              removedRole: 'ADMIN',
            }),
          }),
        );
      });
    });

    describe('data consistency checks', () => {
      it('should handle color validation edge cases', async () => {
        // Arrange
        const createProjectDto: CreateProjectDto = {
          name: 'Color Test Project',
          description: 'Testing color validation',
          color: '#FFFFFF', // Valid hex color in uppercase
        };

        mockProjectCreate.mockResolvedValue({
          ...mockProject,
          name: createProjectDto.name,
          color: createProjectDto.color ?? null,
        });

        // Act
        const result = await service.create('user-1', createProjectDto);

        // Assert
        expect(result.color).toBe('#FFFFFF');
        expect(mockProjectCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              color: '#FFFFFF',
            }),
          }),
        );
      });

      it('should handle null descriptions gracefully', async () => {
        // Arrange
        const createProjectDto: CreateProjectDto = {
          name: 'No Description Project',
          // description intentionally omitted
        };

        mockProjectCreate.mockResolvedValue({
          ...mockProject,
          name: createProjectDto.name,
          description: null,
        });

        // Act
        const result = await service.create('user-1', createProjectDto);

        // Assert
        expect(result.description).toBe(null);
      });
    });

    describe('WebSocket notification edge cases', () => {
      it('should handle WebSocket errors gracefully during project creation', async () => {
        // Arrange
        const createProjectDto: CreateProjectDto = {
          name: 'WebSocket Test Project',
          description: 'Testing WebSocket error handling',
        };

        mockProjectCreate.mockResolvedValue(mockProject);

        typedWebSocketEmitterService.emitProjectCreated.mockImplementation(
          () => {
            throw new Error('WebSocket connection failed');
          },
        );

        // Act - Should not throw despite WebSocket error
        const result = await service.create('user-1', createProjectDto);

        // Assert
        expect(result).toBeDefined();
        expect(
          typedWebSocketEmitterService.emitProjectCreated,
        ).toHaveBeenCalled();
      });
    });
  });
});
