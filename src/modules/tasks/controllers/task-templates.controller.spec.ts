/* eslint-disable @typescript-eslint/no-unused-vars */
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import type { User, Priority } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';

import { TaskTemplatesController } from './task-templates.controller';
import { TaskTemplatesService } from '../services';
import { JwtAuthGuard } from '../../auth/guards';
import { ProjectMembershipGuard } from '@common/shared';
import {
  CreateTaskTemplateDto,
  UpdateTaskTemplateDto,
  TaskTemplateResponseDto,
  CreateTaskFromTemplateDto,
} from '../dto';

// Mock user data
const mockUser: User = {
  id: 'user-123',
  email: 'test@example.com',
  username: 'testuser',
  first_name: 'Test',
  last_name: 'User',
  password: 'hashedpassword',
  avatar_url: null,
  is_verified: true,
  is_active: true,
  created_at: new Date('2024-01-01T00:00:00Z'),
  updated_at: new Date('2024-01-01T00:00:00Z'),
  email_notifications_enabled: true,
  notification_frequency: 'DAILY',
  reminder_hours_before: 24,
  daily_summary_time: '09:00',
  instant_task_assigned: true,
  instant_task_completed: false,
  instant_project_invitation: true,
  instant_task_comment: true,
};

// Mock template data
const mockTaskTemplate = {
  id: 'template-123',
  name: 'Sprint Planning Template',
  description: 'Template for sprint planning meetings',
  priority: 'HIGH' as Priority,
  category: 'Sprint Management',
  tags: '["sprint", "planning", "recurring"]',
  estimated_hours: 4,
  checklist: '["Review backlog", "Set sprint goals", "Assign tasks"]',
  is_public: false,
  is_active: true,
  usage_count: 5,
  created_at: new Date('2024-01-01T10:00:00Z'),
  updated_at: new Date('2024-01-01T10:00:00Z'),
  project_id: 'project-456',
  created_by_id: 'user-123',
  project: {
    id: 'project-456',
    name: 'Test Project',
    color: '#3b82f6',
  },
  created_by: {
    id: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
    first_name: 'Test',
    last_name: 'User',
  },
};

const mockPersonalTemplate = {
  ...mockTaskTemplate,
  id: 'template-456',
  name: 'Personal Task Template',
  project_id: null,
  project: null,
};

const mockTemplateList = [mockTaskTemplate, mockPersonalTemplate];

// Mock DTOs
const mockCreateTemplateDto: CreateTaskTemplateDto = {
  name: 'New Template',
  description: 'A new template',
  priority: 'MEDIUM' as Priority,
  category: 'Development',
  tags: ['development', 'testing'],
  estimatedHours: 2,
  checklist: ['Step 1', 'Step 2'],
  isPublic: false,
  isActive: true,
};

const mockUpdateTemplateDto: UpdateTaskTemplateDto = {
  name: 'Updated Template',
  description: 'An updated template',
};

const mockCreateTaskFromTemplateDto: CreateTaskFromTemplateDto = {
  projectId: 'project-456',
  title: 'Custom Task Title',
  description: 'Custom task description',
  priority: 'HIGH' as Priority,
  assigneeId: 'user-789',
  dueDate: '2024-02-01T10:00:00Z',
};

const mockCreatedTask = {
  id: 'task-789',
  title: 'Custom Task Title',
  projectId: 'project-456',
};

describe('TaskTemplatesController', () => {
  let controller: TaskTemplatesController;
  let taskTemplatesService: jest.Mocked<TaskTemplatesService>;

  beforeEach(async () => {
    const mockTaskTemplatesService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createTaskFromTemplate: jest.fn(),
      getPopularTemplates: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TaskTemplatesController],
      providers: [
        {
          provide: TaskTemplatesService,
          useValue: mockTaskTemplatesService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ProjectMembershipGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<TaskTemplatesController>(TaskTemplatesController);
    taskTemplatesService = module.get(TaskTemplatesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createProjectTemplate', () => {
    it('should create a project template successfully', async () => {
      // Setup
      taskTemplatesService.create.mockResolvedValue(mockTaskTemplate);

      // Execute
      const result = await controller.createProjectTemplate(
        mockUser,
        'project-456',
        mockCreateTemplateDto,
      );

      // Verify
      expect(taskTemplatesService.create).toHaveBeenCalledWith('user-123', {
        ...mockCreateTemplateDto,
        project_id: 'project-456',
      });
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Sprint Planning Template',
          description: 'Template for sprint planning meetings',
          priority: 'HIGH',
          projectId: 'project-456',
        }),
      );
    });

    it('should handle service errors', async () => {
      // Setup
      taskTemplatesService.create.mockRejectedValue(
        new Error('Database error'),
      );

      // Execute & Verify
      await expect(
        controller.createProjectTemplate(
          mockUser,
          'project-456',
          mockCreateTemplateDto,
        ),
      ).rejects.toThrow('Database error');
    });

    it('should transform template response correctly', async () => {
      // Setup
      const templateWithNullProject = {
        ...mockTaskTemplate,
        project: null,
        project_id: null,
      };
      taskTemplatesService.create.mockResolvedValue(templateWithNullProject);

      // Execute
      const result = await controller.createProjectTemplate(
        mockUser,
        'project-456',
        mockCreateTemplateDto,
      );

      // Verify transformation handles null project
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Sprint Planning Template',
          projectId: undefined,
          project: undefined,
        }),
      );
    });
  });

  describe('createPersonalTemplate', () => {
    it('should create a personal template successfully', async () => {
      // Setup
      taskTemplatesService.create.mockResolvedValue(mockPersonalTemplate);

      // Execute
      const result = await controller.createPersonalTemplate(
        mockUser,
        mockCreateTemplateDto,
      );

      // Verify
      expect(taskTemplatesService.create).toHaveBeenCalledWith(
        'user-123',
        mockCreateTemplateDto,
      );
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-456',
          name: 'Personal Task Template',
          projectId: undefined,
        }),
      );
    });

    it('should handle template creation with all optional fields', async () => {
      // Setup
      const minimalDto: CreateTaskTemplateDto = {
        name: 'Minimal Template',
      };
      const minimalTemplate = {
        ...mockPersonalTemplate,
        name: 'Minimal Template',
        description: null,
        tags: null,
        checklist: null,
        category: null,
        estimated_hours: null,
      };
      taskTemplatesService.create.mockResolvedValue(minimalTemplate);

      // Execute
      const result = await controller.createPersonalTemplate(
        mockUser,
        minimalDto,
      );

      // Verify
      expect(result).toEqual(
        expect.objectContaining({
          name: 'Minimal Template',
          description: null,
          tags: undefined,
        }),
      );
    });
  });

  describe('findAll', () => {
    it('should find all templates with default parameters', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue(mockTemplateList);

      // Execute
      const result = await controller.findAll(mockUser);

      // Verify
      expect(taskTemplatesService.findAll).toHaveBeenCalledWith(
        'user-123',
        undefined,
        true, // includePublic default
        true, // onlyActive default
      );
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Sprint Planning Template',
        }),
      );
    });

    it('should find templates with custom filters', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue([mockTaskTemplate]);

      // Execute
      const result = await controller.findAll(
        mockUser,
        'project-456',
        'false',
        'false',
      );

      // Verify
      expect(taskTemplatesService.findAll).toHaveBeenCalledWith(
        'user-123',
        'project-456',
        false, // includePublic = false
        false, // onlyActive = false
      );
      expect(result).toHaveLength(1);
    });

    it('should handle empty results', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue([]);

      // Execute
      const result = await controller.findAll(mockUser);

      // Verify
      expect(result).toEqual([]);
    });

    it('should parse string boolean parameters correctly', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue(mockTemplateList);

      // Execute - test different string values
      await controller.findAll(mockUser, undefined, 'true', 'true');
      await controller.findAll(mockUser, undefined, 'false', 'false');
      await controller.findAll(mockUser, undefined, 'invalid', 'invalid');

      // Verify
      expect(taskTemplatesService.findAll).toHaveBeenNthCalledWith(
        1,
        'user-123',
        undefined,
        true,
        true,
      );
      expect(taskTemplatesService.findAll).toHaveBeenNthCalledWith(
        2,
        'user-123',
        undefined,
        false,
        false,
      );
      expect(taskTemplatesService.findAll).toHaveBeenNthCalledWith(
        3,
        'user-123',
        undefined,
        true, // defaults to true for invalid values
        true,
      );
    });
  });

  describe('getPopularTemplates', () => {
    it('should get popular templates with default limit', async () => {
      // Setup
      const popularTemplates = [mockTaskTemplate];
      taskTemplatesService.getPopularTemplates.mockResolvedValue(
        popularTemplates,
      );

      // Execute
      const result = await controller.getPopularTemplates(mockUser);

      // Verify
      expect(taskTemplatesService.getPopularTemplates).toHaveBeenCalledWith(
        'user-123',
        10, // default limit
      );
      expect(result).toHaveLength(1);
    });

    it('should get popular templates with custom limit', async () => {
      // Setup
      taskTemplatesService.getPopularTemplates.mockResolvedValue([
        mockTaskTemplate,
      ]);

      // Execute
      const result = await controller.getPopularTemplates(mockUser, '5');

      // Verify
      expect(taskTemplatesService.getPopularTemplates).toHaveBeenCalledWith(
        'user-123',
        5,
      );
    });

    it('should handle invalid limit parameter', async () => {
      // Setup
      taskTemplatesService.getPopularTemplates.mockResolvedValue([]);

      // Execute
      const result = await controller.getPopularTemplates(mockUser, 'invalid');

      // Verify - parseInt('invalid', 10) returns NaN, which becomes NaN in the service call
      expect(taskTemplatesService.getPopularTemplates).toHaveBeenCalledWith(
        'user-123',
        NaN,
      );
    });
  });

  describe('findProjectTemplates', () => {
    it('should find templates for a specific project', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue([mockTaskTemplate]);

      // Execute
      const result = await controller.findProjectTemplates(
        mockUser,
        'project-456',
      );

      // Verify
      expect(taskTemplatesService.findAll).toHaveBeenCalledWith(
        'user-123',
        'project-456',
        true, // includePublic
        true, // onlyActive
      );
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(
        expect.objectContaining({
          projectId: 'project-456',
        }),
      );
    });

    it('should handle project with no templates', async () => {
      // Setup
      taskTemplatesService.findAll.mockResolvedValue([]);

      // Execute
      const result = await controller.findProjectTemplates(
        mockUser,
        'project-456',
      );

      // Verify
      expect(result).toEqual([]);
    });
  });

  describe('findOne', () => {
    it('should find a specific template by ID', async () => {
      // Setup
      taskTemplatesService.findById.mockResolvedValue(mockTaskTemplate);

      // Execute
      const result = await controller.findOne(mockUser, 'template-123');

      // Verify
      expect(taskTemplatesService.findById).toHaveBeenCalledWith(
        'template-123',
        'user-123',
      );
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Sprint Planning Template',
        }),
      );
    });

    it('should handle template not found', async () => {
      // Setup
      taskTemplatesService.findById.mockRejectedValue(
        new NotFoundException('Template not found'),
      );

      // Execute & Verify
      await expect(
        controller.findOne(mockUser, 'non-existent'),
      ).rejects.toThrow('Template not found');
    });

    it('should transform template response with complex data', async () => {
      // Setup
      const complexTemplate = {
        ...mockTaskTemplate,
        tags: '["complex", "test", "long-tag-name"]',
        checklist: '["Step 1", "Step 2", "Very detailed step 3"]',
      };
      taskTemplatesService.findById.mockResolvedValue(complexTemplate);

      // Execute
      const result = await controller.findOne(mockUser, 'template-123');

      // Verify
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          tags: ['complex', 'test', 'long-tag-name'],
          checklist: ['Step 1', 'Step 2', 'Very detailed step 3'],
        }),
      );
    });
  });

  describe('update', () => {
    it('should update a template successfully', async () => {
      // Setup
      const updatedTemplate = {
        ...mockTaskTemplate,
        name: 'Updated Template',
        description: 'An updated template',
      };
      taskTemplatesService.update.mockResolvedValue(updatedTemplate);

      // Execute
      const result = await controller.update(
        mockUser,
        'template-123',
        mockUpdateTemplateDto,
      );

      // Verify
      expect(taskTemplatesService.update).toHaveBeenCalledWith(
        'template-123',
        'user-123',
        mockUpdateTemplateDto,
      );
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Updated Template',
          description: 'An updated template',
        }),
      );
    });

    it('should handle update permission errors', async () => {
      // Setup
      taskTemplatesService.update.mockRejectedValue(
        new Error('Permission denied'),
      );

      // Execute & Verify
      await expect(
        controller.update(mockUser, 'template-123', mockUpdateTemplateDto),
      ).rejects.toThrow('Permission denied');
    });

    it('should handle partial updates', async () => {
      // Setup
      const partialDto: UpdateTaskTemplateDto = { name: 'New Name Only' };
      const partiallyUpdatedTemplate = {
        ...mockTaskTemplate,
        name: 'New Name Only',
      };
      taskTemplatesService.update.mockResolvedValue(partiallyUpdatedTemplate);

      // Execute
      const result = await controller.update(
        mockUser,
        'template-123',
        partialDto,
      );

      // Verify
      expect(result).toEqual(
        expect.objectContaining({
          name: 'New Name Only',
          // Other fields should remain unchanged
          description: 'Template for sprint planning meetings',
        }),
      );
    });
  });

  describe('remove', () => {
    it('should delete a template successfully', async () => {
      // Setup
      taskTemplatesService.delete.mockResolvedValue(undefined);

      // Execute
      const result = await controller.remove(mockUser, 'template-123');

      // Verify
      expect(taskTemplatesService.delete).toHaveBeenCalledWith(
        'template-123',
        'user-123',
      );
      expect(result).toBeUndefined();
    });

    it('should handle delete permission errors', async () => {
      // Setup
      taskTemplatesService.delete.mockRejectedValue(
        new Error('Permission denied'),
      );

      // Execute & Verify
      await expect(controller.remove(mockUser, 'template-123')).rejects.toThrow(
        'Permission denied',
      );
    });

    it('should handle template not found on delete', async () => {
      // Setup
      taskTemplatesService.delete.mockRejectedValue(
        new NotFoundException('Template not found'),
      );

      // Execute & Verify
      await expect(controller.remove(mockUser, 'non-existent')).rejects.toThrow(
        'Template not found',
      );
    });
  });

  describe('createTaskFromTemplate', () => {
    it('should create a task from template successfully', async () => {
      // Setup
      taskTemplatesService.createTaskFromTemplate.mockResolvedValue(
        mockCreatedTask,
      );

      // Execute
      const result = await controller.createTaskFromTemplate(
        mockUser,
        'template-123',
        mockCreateTaskFromTemplateDto,
      );

      // Verify
      expect(taskTemplatesService.createTaskFromTemplate).toHaveBeenCalledWith(
        'template-123',
        'user-123',
        mockCreateTaskFromTemplateDto,
      );
      expect(result).toEqual(mockCreatedTask);
    });

    it('should handle template not found for task creation', async () => {
      // Setup
      taskTemplatesService.createTaskFromTemplate.mockRejectedValue(
        new NotFoundException('Template not found'),
      );

      // Execute & Verify
      await expect(
        controller.createTaskFromTemplate(
          mockUser,
          'non-existent',
          mockCreateTaskFromTemplateDto,
        ),
      ).rejects.toThrow('Template not found');
    });

    it('should handle invalid project for task creation', async () => {
      // Setup
      taskTemplatesService.createTaskFromTemplate.mockRejectedValue(
        new Error('Project access denied'),
      );

      // Execute & Verify
      await expect(
        controller.createTaskFromTemplate(
          mockUser,
          'template-123',
          mockCreateTaskFromTemplateDto,
        ),
      ).rejects.toThrow('Project access denied');
    });

    it('should handle task creation with minimal data', async () => {
      // Setup
      const minimalDto: CreateTaskFromTemplateDto = {
        projectId: 'project-456',
      };
      const minimalTask = {
        id: 'task-minimal',
        title: 'Sprint Planning Template', // from template
        projectId: 'project-456',
      };
      taskTemplatesService.createTaskFromTemplate.mockResolvedValue(
        minimalTask,
      );

      // Execute
      const result = await controller.createTaskFromTemplate(
        mockUser,
        'template-123',
        minimalDto,
      );

      // Verify
      expect(result).toEqual(
        expect.objectContaining({
          id: 'task-minimal',
          projectId: 'project-456',
        }),
      );
    });
  });

  describe('response transformation', () => {
    it('should transform template with all fields populated', async () => {
      // Setup
      const fullTemplate = {
        ...mockTaskTemplate,
        tags: '["tag1", "tag2", "tag3"]',
        checklist: '["item1", "item2", "item3"]',
        estimated_hours: 8,
        usage_count: 25,
      };
      taskTemplatesService.findById.mockResolvedValue(fullTemplate);

      // Execute
      const result = await controller.findOne(mockUser, 'template-123');

      // Verify all fields are transformed correctly
      expect(result).toEqual(
        expect.objectContaining({
          id: 'template-123',
          name: 'Sprint Planning Template',
          description: 'Template for sprint planning meetings',
          priority: 'HIGH',
          category: 'Sprint Management',
          tags: ['tag1', 'tag2', 'tag3'],
          estimatedHours: 8,
          checklist: ['item1', 'item2', 'item3'],
          isPublic: false,
          isActive: true,
          usageCount: 25,
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          projectId: 'project-456',
          createdById: 'user-123',
          project: expect.objectContaining({
            id: 'project-456',
            name: 'Test Project',
            color: '#3b82f6',
          }),
          createdBy: expect.objectContaining({
            id: 'user-123',
            email: 'test@example.com',
            username: 'testuser',
            first_name: 'Test',
            last_name: 'User',
          }),
        }),
      );
    });

    it('should handle template transformation with null values', async () => {
      // Setup
      const templateWithNulls = {
        ...mockTaskTemplate,
        description: null,
        category: null,
        tags: null,
        estimated_hours: null,
        checklist: null,
        project: null,
        project_id: null,
        created_by: {
          ...mockTaskTemplate.created_by,
          username: null,
          first_name: null,
          last_name: null,
        },
      };
      taskTemplatesService.findById.mockResolvedValue(templateWithNulls);

      // Execute
      const result = await controller.findOne(mockUser, 'template-123');

      // Verify null handling
      expect(result).toEqual(
        expect.objectContaining({
          description: null,
          category: null,
          tags: undefined,
          estimatedHours: undefined,
          checklist: undefined,
          project: undefined,
          projectId: undefined,
          createdBy: expect.objectContaining({
            username: null,
            first_name: null,
            last_name: null,
          }),
        }),
      );
    });
  });
});
