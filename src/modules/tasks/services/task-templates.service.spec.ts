import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { TaskTemplatesService } from './task-templates.service';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { TypedWebSocketEmitterService } from '../../notifications';
import {
  createMockPrismaService,
  type MockPrismaService,
} from '@test/prisma-mock.factory';

import type { Priority, TaskStatus, ProjectRole } from '@prisma/client';

// Type definitions for mock services
interface MockActivityLoggingService {
  logActivity: jest.MockedFunction<ActivityLoggingService['logActivity']>;
}

interface MockTypedWebSocketService {
  emitTaskCreated: jest.MockedFunction<
    TypedWebSocketEmitterService['emitTaskCreated']
  >;
}

describe('TaskTemplatesService', () => {
  let service: TaskTemplatesService;
  let prismaService: MockPrismaService;
  let mockActivityLoggingService: MockActivityLoggingService;
  let mockWebSocketService: MockTypedWebSocketService;

  // Mock data
  const mockUserId = 'user-123';
  const mockProjectId = 'project-123';
  const mockTemplateId = 'template-123';
  const mockOtherUserId = 'user-456';

  const mockUser = {
    id: mockUserId,
    email: 'test@example.com',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
  };

  const mockProject = {
    id: mockProjectId,
    name: 'Test Project',
    color: '#3b82f6',
    owner_id: mockUserId,
  };

  const mockTemplate = {
    id: mockTemplateId,
    name: 'Test Template',
    description: 'A test template',
    priority: 'MEDIUM' as Priority,
    category: 'Development',
    tags: '["frontend", "testing"]',
    estimated_hours: 4,
    checklist: '["Review requirements", "Write tests", "Implement feature"]',
    is_public: false,
    is_active: true,
    usage_count: 5,
    created_at: new Date('2024-01-01T00:00:00Z'),
    updated_at: new Date('2024-01-01T00:00:00Z'),
    project_id: mockProjectId,
    created_by_id: mockUserId,
  };

  const mockTemplateWithIncludes = {
    ...mockTemplate,
    tags: JSON.stringify(['urgent', 'frontend']),
    project: {
      id: mockProjectId,
      name: 'Test Project',
      color: '#3b82f6',
    },
    created_by: mockUser,
  };

  const mockProjectMember = {
    id: 'member-123',
    user_id: mockUserId,
    project_id: mockProjectId,
    role: 'ADMIN' as ProjectRole,
    joined_at: new Date(),
  };

  beforeEach(async () => {
    const mockPrismaServiceInstance = createMockPrismaService();

    // Create mocks for dependencies
    mockActivityLoggingService = {
      logActivity: jest.fn().mockResolvedValue(undefined),
    };

    mockWebSocketService = {
      emitTaskCreated: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskTemplatesService,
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
          useValue: mockWebSocketService,
        },
      ],
    }).compile();

    service = module.get<TaskTemplatesService>(TaskTemplatesService);
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    const createDto = {
      name: 'New Template',
      description: 'A new template',
      priority: 'HIGH' as Priority,
      category: 'Development',
      tags: ['frontend', 'testing'],
      estimated_hours: 6,
      checklist: ['Step 1', 'Step 2', 'Step 3'],
      is_public: false,
      is_active: true,
      project_id: mockProjectId,
    };

    it('should create a template successfully with project access', async () => {
      // Mock project access check - the actual method uses project.findFirst with OR conditions
      prismaService.project.findFirst.mockResolvedValue(mockProject);

      // Mock template creation
      prismaService.taskTemplate.create.mockResolvedValue(
        mockTemplateWithIncludes,
      );

      const result = await service.create(mockUserId, createDto);

      expect(result).toEqual(mockTemplateWithIncludes);
      expect(prismaService.taskTemplate.create).toHaveBeenCalledWith({
        data: {
          name: createDto.name,
          description: createDto.description,
          priority: createDto.priority,
          category: createDto.category,
          tags: JSON.stringify(createDto.tags),
          estimated_hours: createDto.estimated_hours,
          checklist: JSON.stringify(createDto.checklist),
          is_public: createDto.is_public,
          is_active: createDto.is_active,
          project_id: createDto.project_id,
          created_by_id: mockUserId,
        },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          created_by: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });
      expect(mockActivityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should create a template without project (global template)', async () => {
      const dtoWithoutProject = { ...createDto, project_id: undefined };
      const templateWithoutProject = {
        ...mockTemplateWithIncludes,
        project_id: null,
        project: null,
      };

      prismaService.taskTemplate.create.mockResolvedValue(
        templateWithoutProject,
      );

      const result = await service.create(mockUserId, dtoWithoutProject);

      expect(result).toEqual(templateWithoutProject);
      expect(prismaService.projectMember.findFirst).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      prismaService.project.findFirst.mockResolvedValue(null);

      await expect(service.create(mockUserId, createDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should use default values for optional fields', async () => {
      const minimalDto = {
        name: 'Minimal Template',
        project_id: mockProjectId,
      };

      prismaService.project.findFirst.mockResolvedValue(mockProject);
      prismaService.taskTemplate.create.mockResolvedValue(
        mockTemplateWithIncludes,
      );

      await service.create(mockUserId, minimalDto);

      expect(prismaService.taskTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            priority: 'MEDIUM',
            is_public: false,
            is_active: true,
            tags: {},
            checklist: {},
          }),
        }),
      );
    });
  });

  describe('findAll', () => {
    beforeEach(() => {
      prismaService.taskTemplate.findMany.mockResolvedValue([
        mockTemplateWithIncludes,
      ]);
    });

    it('should find all templates for user including own, project, and public templates', async () => {
      // Mock user projects
      prismaService.project.findMany.mockResolvedValue([mockProject]);

      const result = await service.findAll(mockUserId);

      expect(result).toEqual([mockTemplateWithIncludes]);
      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith({
        where: {
          AND: [
            {
              OR: [
                { created_by_id: mockUserId },
                { project_id: { in: [mockProjectId] } },
                { is_public: true },
              ],
            },
            { is_active: true },
          ],
        },
        orderBy: [{ usage_count: 'desc' }, { created_at: new Date('desc') }],
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          created_by: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });
    });

    it('should filter by project ID when provided', async () => {
      prismaService.project.findFirst.mockResolvedValue(mockProject);

      await service.findAll(mockUserId, mockProjectId);

      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { created_by_id: mockUserId },
                  { project_id: mockProjectId },
                  { is_public: true },
                ],
              },
              { is_active: true },
            ],
          },
        }),
      );
    });

    it('should exclude public templates when includePublic is false', async () => {
      prismaService.project.findMany.mockResolvedValue([mockProject]);

      await service.findAll(mockUserId, undefined, false);

      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { created_by_id: mockUserId },
                  { project_id: { in: [mockProjectId] } },
                ],
              },
              { is_active: true },
            ],
          },
        }),
      );
    });

    it('should include inactive templates when onlyActive is false', async () => {
      prismaService.project.findMany.mockResolvedValue([mockProject]);

      await service.findAll(mockUserId, undefined, true, false);

      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { created_by_id: mockUserId },
                  { project_id: { in: [mockProjectId] } },
                  { is_public: true },
                ],
              },
            ],
          },
        }),
      );
    });

    it('should handle user with no project access', async () => {
      prismaService.project.findMany.mockResolvedValue([]);

      await service.findAll(mockUserId);

      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [{ created_by_id: mockUserId }, { is_public: true }],
              },
              { is_active: true },
            ],
          },
        }),
      );
    });
  });

  describe('findById', () => {
    it('should find template by ID when user has access', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(
        mockTemplateWithIncludes,
      );
      // Mock access check - user owns the template
      jest
        .spyOn(
          service as unknown as {
            checkTemplateAccess: jest.MockedFunction<any>;
          },
          'checkTemplateAccess',
        )
        .mockResolvedValue(true);

      const result = await service.findById(mockTemplateId, mockUserId);

      expect(result).toEqual(mockTemplateWithIncludes);
      expect(prismaService.taskTemplate.findUnique).toHaveBeenCalledWith({
        where: { id: mockTemplateId },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          created_by: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });
    });

    it('should throw NotFoundException when template does not exist', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.findById(mockTemplateId, mockUserId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user lacks access', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(
        mockTemplateWithIncludes,
      );
      jest
        .spyOn(service as any, 'checkTemplateAccess')
        .mockResolvedValue(false);

      await expect(
        service.findById(mockTemplateId, mockUserId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    const updateDto = {
      name: 'Updated Template',
      description: 'Updated description',
      priority: 'LOW' as Priority,
      is_active: false,
    };

    beforeEach(() => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(mockTemplate);
      jest
        .spyOn(
          service as unknown as {
            checkTemplateEditPermission: jest.MockedFunction<any>;
          },
          'checkTemplateEditPermission',
        )
        .mockResolvedValue(true);
    });

    it('should update template successfully', async () => {
      const updatedTemplate = { ...mockTemplateWithIncludes, ...updateDto };
      prismaService.taskTemplate.update.mockResolvedValue(updatedTemplate);

      const result = await service.update(
        mockTemplateId,
        mockUserId,
        updateDto,
      );

      expect(result).toEqual(updatedTemplate);
      expect(prismaService.taskTemplate.update).toHaveBeenCalledWith({
        where: { id: mockTemplateId },
        data: {
          name: updateDto.name,
          description: updateDto.description,
          priority: updateDto.priority,
          is_active: updateDto.is_active,
          category: undefined,
          checklist: undefined,
          estimated_hours: undefined,
          is_public: undefined,
          project: undefined,
          tags: undefined,
        },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          created_by: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });
      expect(mockActivityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should throw NotFoundException when template does not exist', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.update(mockTemplateId, mockUserId, updateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user lacks edit permission', async () => {
      jest
        .spyOn(
          service as unknown as {
            checkTemplateEditPermission: jest.MockedFunction<any>;
          },
          'checkTemplateEditPermission',
        )
        .mockResolvedValue(false);

      await expect(
        service.update(mockTemplateId, mockUserId, updateDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should handle partial updates', async () => {
      const partialUpdate = { name: 'Partially Updated' };
      const updatedTemplate = {
        ...mockTemplateWithIncludes,
        name: partialUpdate.name,
      };
      prismaService.taskTemplate.update.mockResolvedValue(updatedTemplate);

      const result = await service.update(
        mockTemplateId,
        mockUserId,
        partialUpdate,
      );

      expect(result).toEqual(updatedTemplate);
      expect(prismaService.taskTemplate.update).toHaveBeenCalledWith({
        where: { id: mockTemplateId },
        data: {
          name: partialUpdate.name,
          description: undefined,
          priority: undefined,
          is_active: undefined,
          category: undefined,
          checklist: undefined,
          estimated_hours: undefined,
          is_public: undefined,
          project: undefined,
          tags: undefined,
        },
        include: expect.any(Object),
      });
    });

    it('should handle array fields correctly', async () => {
      const updateWithArrays = {
        tags: ['new-tag', 'another-tag'],
        checklist: ['New step 1', 'New step 2'],
      };
      const updatedTemplate = {
        ...mockTemplateWithIncludes,
        ...updateWithArrays,
      };
      prismaService.taskTemplate.update.mockResolvedValue(updatedTemplate);

      await service.update(mockTemplateId, mockUserId, updateWithArrays);

      expect(prismaService.taskTemplate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tags: JSON.stringify(updateWithArrays.tags),
            checklist: JSON.stringify(updateWithArrays.checklist),
          }),
        }),
      );
    });
  });

  describe('delete', () => {
    beforeEach(() => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(mockTemplate);
      jest
        .spyOn(
          service as unknown as {
            checkTemplateEditPermission: jest.MockedFunction<any>;
          },
          'checkTemplateEditPermission',
        )
        .mockResolvedValue(true);
    });

    it('should delete template successfully', async () => {
      prismaService.taskTemplate.delete.mockResolvedValue(mockTemplate);

      await service.delete(mockTemplateId, mockUserId);

      expect(prismaService.taskTemplate.delete).toHaveBeenCalledWith({
        where: { id: mockTemplateId },
      });
      expect(mockActivityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should throw NotFoundException when template does not exist', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(null);

      await expect(service.delete(mockTemplateId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user lacks delete permission', async () => {
      jest
        .spyOn(
          service as unknown as {
            checkTemplateEditPermission: jest.MockedFunction<any>;
          },
          'checkTemplateEditPermission',
        )
        .mockResolvedValue(false);

      await expect(service.delete(mockTemplateId, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('createTaskFromTemplate', () => {
    const createTaskDto = {
      projectId: mockProjectId,
      assigneeId: mockOtherUserId,
      dueDate: '2024-12-25T00:00:00Z',
      title: 'Custom Task Title',
      description: 'Custom description',
    };

    const mockTask = {
      id: 'task-123',
      title: 'Custom Task Title',
      description: 'Custom description',
      status: 'TODO' as TaskStatus,
      priority: 'MEDIUM' as Priority,
      position: 1000,
      due_date: createTaskDto.dueDate,
      completed_at: null,
      is_archived: false,
      created_at: new Date(),
      updated_at: new Date(),
      project_id: mockProjectId,
      assignee_id: mockOtherUserId,
      creator_id: mockUserId,
      recurring_pattern_id: null,
    };

    beforeEach(() => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(
        mockTemplateWithIncludes,
      );
      jest
        .spyOn(
          service as unknown as {
            checkTemplateAccess: jest.MockedFunction<any>;
          },
          'checkTemplateAccess',
        )
        .mockResolvedValue(true);
      prismaService.project.findFirst.mockResolvedValue(mockProject);
      prismaService.$transaction.mockImplementation((callback: any) =>
        callback(prismaService),
      );
      prismaService.task.create.mockResolvedValue(mockTask);
      prismaService.task.findFirst.mockResolvedValue({ position: 999 });
      prismaService.taskTemplate.update.mockResolvedValue(mockTemplate);

      // Mock tag operations
      prismaService.tag.upsert.mockResolvedValue({
        id: 'tag-123',
        name: 'urgent',
      });
      prismaService.taskTag.create.mockResolvedValue({
        task_id: 'task-123',
        tag_id: 'tag-123',
      });
    });

    it('should create task from template successfully', async () => {
      const result = await service.createTaskFromTemplate(
        mockTemplateId,
        mockUserId,
        createTaskDto,
      );

      expect(result).toEqual({
        id: mockTask.id,
        title: mockTask.title,
        projectId: mockTask.project_id,
      });
      expect(prismaService.task.create).toHaveBeenCalledWith({
        data: {
          title: createTaskDto.title,
          description: createTaskDto.description,
          priority: mockTemplate.priority,
          due_date: new Date(createTaskDto.dueDate),
          project_id: createTaskDto.projectId,
          assignee_id: createTaskDto.assigneeId,
          creator_id: mockUserId,
          status: 'TODO',
          position: 1000,
        },
        select: {
          id: true,
          title: true,
          project_id: true,
        },
      });
      expect(prismaService.taskTemplate.update).toHaveBeenCalledWith({
        where: { id: mockTemplateId },
        data: { usage_count: { increment: 1 } },
      });
      expect(mockActivityLoggingService.logActivity).toHaveBeenCalled();
    });

    it('should use template title and description when overrides not provided', async () => {
      const dtoWithoutOverrides = {
        projectId: mockProjectId,
        assigneeId: mockOtherUserId,
        dueDate: '2024-12-25T00:00:00Z',
        // No title or description, should use template values
      };

      await service.createTaskFromTemplate(
        mockTemplateId,
        mockUserId,
        dtoWithoutOverrides,
      );

      expect(prismaService.task.create).toHaveBeenCalledWith({
        data: {
          title: mockTemplate.name,
          description: mockTemplate.description,
          priority: mockTemplate.priority,
          due_date: new Date(dtoWithoutOverrides.dueDate),
          project_id: dtoWithoutOverrides.projectId,
          assignee_id: dtoWithoutOverrides.assigneeId,
          creator_id: mockUserId,
          status: 'TODO',
          position: 1000,
        },
        select: {
          id: true,
          title: true,
          project_id: true,
        },
      });
    });

    it('should throw NotFoundException when template does not exist', async () => {
      prismaService.taskTemplate.findUnique.mockResolvedValue(null);

      await expect(
        service.createTaskFromTemplate(
          mockTemplateId,
          mockUserId,
          createTaskDto,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user lacks template access', async () => {
      jest
        .spyOn(service as any, 'checkTemplateAccess')
        .mockResolvedValue(false);

      await expect(
        service.createTaskFromTemplate(
          mockTemplateId,
          mockUserId,
          createTaskDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when user lacks project access', async () => {
      // Override the beforeEach mock for this specific test
      prismaService.project.findFirst.mockResolvedValue(null);

      await expect(
        service.createTaskFromTemplate(
          mockTemplateId,
          mockUserId,
          createTaskDto,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should calculate next position correctly when no tasks exist', async () => {
      prismaService.task.findFirst.mockResolvedValue(null);

      await service.createTaskFromTemplate(
        mockTemplateId,
        mockUserId,
        createTaskDto,
      );

      expect(prismaService.task.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          position: 1,
        }),
        select: expect.any(Object),
      });
    });

    it('should calculate next position correctly when tasks exist', async () => {
      prismaService.task.findFirst.mockResolvedValue({ position: 2000 });

      await service.createTaskFromTemplate(
        mockTemplateId,
        mockUserId,
        createTaskDto,
      );

      expect(prismaService.task.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          position: 2001,
        }),
        select: expect.any(Object),
      });
    });
  });

  describe('getPopularTemplates', () => {
    const popularTemplates = [
      { ...mockTemplateWithIncludes, usage_count: 10 },
      { ...mockTemplateWithIncludes, id: 'template-456', usage_count: 8 },
    ];

    it('should get popular public templates', async () => {
      prismaService.project.findMany.mockResolvedValue([mockProject]);
      prismaService.taskTemplate.findMany.mockResolvedValue(popularTemplates);

      const result = await service.getPopularTemplates(mockUserId, 5);

      expect(result).toEqual(popularTemplates);
      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith({
        where: {
          is_active: true,
          OR: [
            { is_public: true },
            { created_by_id: mockUserId },
            { project_id: { in: [mockProjectId] } },
          ],
        },
        orderBy: {
          usage_count: 'desc',
        },
        take: 5,
        include: {
          project: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          created_by: {
            select: {
              id: true,
              email: true,
              username: true,
              first_name: true,
              last_name: true,
            },
          },
        },
      });
    });

    it('should use default limit when not provided', async () => {
      prismaService.project.findMany.mockResolvedValue([mockProject]);
      prismaService.taskTemplate.findMany.mockResolvedValue(popularTemplates);

      await service.getPopularTemplates(mockUserId);

      expect(prismaService.taskTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 10,
        }),
      );
    });

    it('should return empty array when no popular templates exist', async () => {
      prismaService.project.findMany.mockResolvedValue([mockProject]);
      prismaService.taskTemplate.findMany.mockResolvedValue([]);

      const result = await service.getPopularTemplates(mockUserId, 5);

      expect(result).toEqual([]);
    });
  });

  describe('checkProjectAccess (private method)', () => {
    it('should return true when user is project owner', async () => {
      const mockProjectWithOwner = { ...mockProject, owner_id: mockUserId };
      prismaService.project.findFirst.mockResolvedValue(mockProjectWithOwner);

      const hasAccess = await (service as any).checkProjectAccess(
        mockProjectId,
        mockUserId,
      );

      expect(hasAccess).toBe(true);
    });

    it('should return true when user is project member', async () => {
      prismaService.project.findFirst.mockResolvedValue(mockProject);

      const hasAccess = await (service as any).checkProjectAccess(
        mockProjectId,
        mockUserId,
      );

      expect(hasAccess).toBe(true);
    });

    it('should return false when project does not exist', async () => {
      prismaService.project.findFirst.mockResolvedValue(null);

      const hasAccess = await (service as any).checkProjectAccess(
        mockProjectId,
        mockUserId,
      );

      expect(hasAccess).toBe(false);
    });

    it('should return false when user has no access', async () => {
      prismaService.project.findFirst.mockResolvedValue(null);

      const hasAccess = await (service as any).checkProjectAccess(
        mockProjectId,
        mockOtherUserId,
      );

      expect(hasAccess).toBe(false);
    });
  });

  describe('checkTemplateAccess (private method)', () => {
    it('should return true when user owns the template', async () => {
      const hasAccess = await (service as any).checkTemplateAccess(
        mockTemplateWithIncludes,
        mockUserId,
      );

      expect(hasAccess).toBe(true);
    });

    it('should return true when template is public', async () => {
      const publicTemplate = { ...mockTemplateWithIncludes, is_public: true };

      const hasAccess = await (service as any).checkTemplateAccess(
        publicTemplate,
        mockOtherUserId,
      );

      expect(hasAccess).toBe(true);
    });

    it('should return true when user has project access', async () => {
      jest
        .spyOn(
          service as unknown as {
            checkProjectAccess: jest.MockedFunction<any>;
          },
          'checkProjectAccess',
        )
        .mockResolvedValue(true);

      const hasAccess = await (service as any).checkTemplateAccess(
        mockTemplateWithIncludes,
        mockOtherUserId,
      );

      expect(hasAccess).toBe(true);
    });

    it('should return false when user has no access', async () => {
      jest
        .spyOn(
          service as unknown as {
            checkProjectAccess: jest.MockedFunction<any>;
          },
          'checkProjectAccess',
        )
        .mockResolvedValue(false);

      const hasAccess = await (service as any).checkTemplateAccess(
        mockTemplateWithIncludes,
        mockOtherUserId,
      );

      expect(hasAccess).toBe(false);
    });
  });

  describe('checkTemplateEditPermission (private method)', () => {
    it('should return true when user owns the template', async () => {
      const canEdit = await (
        service as unknown as {
          checkTemplateEditPermission: (
            template: { created_by_id: string; project_id: string | null },
            userId: string,
          ) => Promise<boolean>;
        }
      ).checkTemplateEditPermission(mockTemplate, mockUserId);

      expect(canEdit).toBe(true);
    });

    it('should return true when user is project admin', async () => {
      const adminMember = {
        ...mockProjectMember,
        role: 'ADMIN' as ProjectRole,
      };
      prismaService.projectMember.findFirst.mockResolvedValue(adminMember);

      const canEdit = await (
        service as unknown as {
          checkTemplateEditPermission: (
            template: { created_by_id: string; project_id: string | null },
            userId: string,
          ) => Promise<boolean>;
        }
      ).checkTemplateEditPermission(mockTemplate, mockOtherUserId);

      expect(canEdit).toBe(true);
    });

    it('should return false when user is only project member', async () => {
      // Mock projectMember.findFirst to return null (no admin role)
      prismaService.projectMember.findFirst.mockResolvedValue(null);
      // Mock project.findFirst to return null (not owner)
      prismaService.project.findFirst.mockResolvedValue(null);

      const canEdit = await (
        service as unknown as {
          checkTemplateEditPermission: (
            template: { created_by_id: string; project_id: string | null },
            userId: string,
          ) => Promise<boolean>;
        }
      ).checkTemplateEditPermission(mockTemplate, mockOtherUserId);

      expect(canEdit).toBe(false);
    });

    it('should return false when user has no project access', async () => {
      prismaService.projectMember.findFirst.mockResolvedValue(null);
      prismaService.project.findFirst.mockResolvedValue(null);

      const canEdit = await (
        service as unknown as {
          checkTemplateEditPermission: (
            template: { created_by_id: string; project_id: string | null },
            userId: string,
          ) => Promise<boolean>;
        }
      ).checkTemplateEditPermission(mockTemplate, mockOtherUserId);

      expect(canEdit).toBe(false);
    });

    it('should return false for templates without project association', async () => {
      const globalTemplate = { ...mockTemplate, project_id: null };

      const canEdit = await (
        service as unknown as {
          checkTemplateEditPermission: (
            template: { created_by_id: string; project_id: string | null },
            userId: string,
          ) => Promise<boolean>;
        }
      ).checkTemplateEditPermission(globalTemplate, mockOtherUserId);

      expect(canEdit).toBe(false);
    });
  });
});
