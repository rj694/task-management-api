import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import { TypedWebSocketEmitterService } from '../../notifications';
import { createUUID } from '../../notifications/interfaces/events.interface';
import type { TaskTemplate, Priority, TaskStatus } from '@prisma/client';
import { Prisma } from '@prisma/client';
import type {
  CreateTaskTemplateDto,
  UpdateTaskTemplateDto,
  CreateTaskFromTemplateDto,
} from '../dto';

/**
 * Type for task template with related data
 */
type TaskTemplateWithIncludes = TaskTemplate & {
  project: {
    id: string;
    name: string;
    color: string | null;
  } | null;
  created_by: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  };
};

/**
 * Service handling task template operations
 *
 * Provides functionality for creating, managing, and using task templates
 * to create tasks with predefined settings.
 */
@Injectable()
export class TaskTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLoggingService: ActivityLoggingService,
    private readonly typedWebSocketEmitter: TypedWebSocketEmitterService,
  ) {}

  /**
   * Create a new task template
   *
   * @param userId - The ID of the user creating the template
   * @param dto - Template creation data
   * @returns The created template with details
   * @throws ForbiddenException if user doesn't have access to the project
   */
  async create(
    userId: string,
    dto: CreateTaskTemplateDto,
  ): Promise<TaskTemplateWithIncludes> {
    // If project is specified, check user has access
    if (dto.projectId) {
      const projectAccess = await this.checkProjectAccess(
        dto.projectId,
        userId,
      );
      if (!projectAccess) {
        throw new ForbiddenException('You do not have access to this project');
      }
    }

    // Create the template
    const template = await this.prisma.taskTemplate.create({
      data: {
        name: dto.name,
        description: dto.description,
        priority: dto.priority || 'MEDIUM',
        category: dto.category,
        tags: dto.tags ? JSON.stringify(dto.tags) : Prisma.JsonNull,
        estimated_hours: dto.estimatedHours,
        checklist: dto.checklist
          ? JSON.stringify(dto.checklist)
          : Prisma.JsonNull,
        is_public: dto.isPublic ?? false,
        is_active: dto.isActive ?? true,
        project_id: dto.projectId || null,
        created_by_id: userId,
        // Default task creation fields
        default_title: dto.defaultTitle,
        default_description: dto.defaultDescription,
        default_status: dto.defaultStatus || 'TODO',
      },
      include: {
        project: dto.projectId
          ? {
              select: {
                id: true,
                name: true,
                color: true,
              },
            }
          : false,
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

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_CREATED',
      description: `Created task template "${template.name}"`,
      userId,
      projectId: template.project_id || undefined,
      metadata: {
        templateId: template.id,
        templateName: template.name,
        isPublic: template.is_public,
      },
    });

    return template as TaskTemplateWithIncludes;
  }

  /**
   * Find all templates accessible to a user
   *
   * @param userId - The ID of the requesting user
   * @param projectId - Optional project ID to filter templates
   * @param includePublic - Whether to include public templates
   * @param onlyActive - Whether to only return active templates
   * @returns Array of templates with details
   */
  async findAll(
    userId: string,
    projectId?: string,
    includePublic = true,
    onlyActive = true,
  ): Promise<TaskTemplateWithIncludes[]> {
    // Build query conditions
    const whereConditions: Prisma.TaskTemplateWhereInput[] = [];

    // User's own templates
    whereConditions.push({ created_by_id: userId });

    // Project templates (if user has access)
    if (projectId) {
      const projectAccess = await this.checkProjectAccess(projectId, userId);
      if (projectAccess) {
        whereConditions.push({ project_id: projectId });
      }
    } else {
      // Include templates from all projects the user has access to
      const userProjects = await this.prisma.project.findMany({
        where: {
          OR: [
            { owner_id: userId },
            {
              members: {
                some: {
                  user_id: userId,
                },
              },
            },
          ],
        },
        select: { id: true },
      });

      if (userProjects.length > 0) {
        whereConditions.push({
          project_id: { in: userProjects.map(p => p.id) },
        });
      }
    }

    // Public templates
    if (includePublic) {
      whereConditions.push({ is_public: true });
    }

    // Fetch templates
    const templates = await this.prisma.taskTemplate.findMany({
      where: {
        AND: [
          { OR: whereConditions },
          ...(onlyActive ? [{ is_active: true }] : []),
        ],
      },
      orderBy: [{ usage_count: 'desc' }, { created_at: 'desc' }],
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

    return templates;
  }

  /**
   * Find a template by ID
   *
   * @param id - The template ID
   * @param userId - The ID of the requesting user
   * @returns The template with details
   * @throws NotFoundException if template not found
   * @throws ForbiddenException if user doesn't have access
   */
  async findById(
    id: string,
    userId: string,
  ): Promise<TaskTemplateWithIncludes> {
    const template = await this.prisma.taskTemplate.findUnique({
      where: { id },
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

    if (!template) {
      throw new NotFoundException('Template not found');
    }

    // Check access permissions
    const hasAccess = await this.checkTemplateAccess(template, userId);
    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this template');
    }

    return template;
  }

  /**
   * Update a template
   *
   * @param id - The template ID
   * @param userId - The ID of the requesting user
   * @param dto - Update data
   * @returns The updated template with details
   * @throws NotFoundException if template not found
   * @throws ForbiddenException if user doesn't have permission
   */
  async update(
    id: string,
    userId: string,
    dto: UpdateTaskTemplateDto,
  ): Promise<TaskTemplateWithIncludes> {
    // Get the template and check it exists
    const existingTemplate = await this.prisma.taskTemplate.findUnique({
      where: { id },
      select: {
        id: true,
        created_by_id: true,
        project_id: true,
        name: true,
      },
    });

    if (!existingTemplate) {
      throw new NotFoundException('Template not found');
    }

    // Check if user can edit (must be creator or project admin)
    const canEdit = await this.checkTemplateEditPermission(
      existingTemplate,
      userId,
    );
    if (!canEdit) {
      throw new ForbiddenException(
        'You do not have permission to edit this template',
      );
    }

    // If changing project, check access to new project
    if (
      dto.projectId !== undefined &&
      dto.projectId !== existingTemplate.project_id
    ) {
      if (dto.projectId) {
        const projectAccess = await this.checkProjectAccess(
          dto.projectId,
          userId,
        );
        if (!projectAccess) {
          throw new ForbiddenException(
            'You do not have access to the target project',
          );
        }
      }
    }

    // Prepare update data
    const updateData: Prisma.TaskTemplateUpdateInput = {
      name: dto.name,
      description: dto.description,
      priority: dto.priority as Priority,
      category: dto.category,
      tags:
        dto.tags !== undefined
          ? dto.tags
            ? JSON.stringify(dto.tags)
            : Prisma.JsonNull
          : undefined,
      estimated_hours: dto.estimatedHours,
      checklist:
        dto.checklist !== undefined
          ? dto.checklist
            ? JSON.stringify(dto.checklist)
            : Prisma.JsonNull
          : undefined,
      is_public: dto.isPublic,
      is_active: dto.isActive,
      project:
        dto.projectId !== undefined
          ? dto.projectId === null
            ? { disconnect: true }
            : { connect: { id: dto.projectId } }
          : undefined,
    };

    // Update the template
    const template = await this.prisma.taskTemplate.update({
      where: { id },
      data: updateData,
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

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_UPDATED',
      description: `Updated task template "${template.name}"`,
      userId,
      projectId: template.project_id || undefined,
      metadata: {
        templateId: template.id,
        templateName: template.name,
        changes: dto,
      },
    });

    return template;
  }

  /**
   * Delete a template
   *
   * @param id - The template ID
   * @param userId - The ID of the requesting user
   * @throws NotFoundException if template not found
   * @throws ForbiddenException if user doesn't have permission
   */
  async delete(id: string, userId: string): Promise<void> {
    // Get the template and check it exists
    const existingTemplate = await this.prisma.taskTemplate.findUnique({
      where: { id },
      select: {
        id: true,
        created_by_id: true,
        project_id: true,
        name: true,
      },
    });

    if (!existingTemplate) {
      throw new NotFoundException('Template not found');
    }

    // Check if user can delete (must be creator or project admin)
    const canDelete = await this.checkTemplateEditPermission(
      existingTemplate,
      userId,
    );
    if (!canDelete) {
      throw new ForbiddenException(
        'You do not have permission to delete this template',
      );
    }

    // Delete the template
    await this.prisma.taskTemplate.delete({
      where: { id },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_DELETED',
      description: `Deleted task template "${existingTemplate.name}"`,
      userId,
      projectId: existingTemplate.project_id || undefined,
      metadata: {
        templateId: existingTemplate.id,
        templateName: existingTemplate.name,
      },
    });
  }

  /**
   * Create a task from a template
   *
   * @param templateId - The template ID
   * @param userId - The ID of the user creating the task
   * @param dto - Task creation overrides
   * @returns The created task
   * @throws NotFoundException if template not found
   * @throws ForbiddenException if user doesn't have access
   * @throws BadRequestException if assignee is not a project member
   */
  async createTaskFromTemplate(
    templateId: string,
    userId: string,
    dto: CreateTaskFromTemplateDto,
  ): Promise<{ id: string; title: string; projectId: string }> {
    // Get the template
    const template = await this.prisma.taskTemplate.findUnique({
      where: { id: templateId },
      select: {
        id: true,
        name: true,
        description: true,
        priority: true,
        tags: true,
        checklist: true,
        estimated_hours: true,
        is_public: true,
        is_active: true,
        created_by_id: true,
        project_id: true,
        usage_count: true,
        // Include new default task fields
        default_title: true,
        default_description: true,
        default_status: true,
      },
    });

    if (!template) {
      throw new NotFoundException('Template not found');
    }

    if (!template.is_active) {
      throw new BadRequestException('Template is not active');
    }

    // Check access to template
    const hasTemplateAccess = await this.checkTemplateAccess(template, userId);
    if (!hasTemplateAccess) {
      throw new ForbiddenException('You do not have access to this template');
    }

    // Check access to target project
    const projectAccess = await this.checkProjectAccess(dto.projectId, userId);
    if (!projectAccess) {
      throw new ForbiddenException(
        'You do not have access to the target project',
      );
    }

    // If assignee is specified, check they are a project member
    if (dto.assigneeId) {
      const assigneeAccess = await this.checkProjectAccess(
        dto.projectId,
        dto.assigneeId,
      );
      if (!assigneeAccess) {
        throw new BadRequestException('Assignee must be a project member');
      }
    }

    // Merge tags from template and DTO
    let taskTags: string[] | undefined;
    if (template.tags || dto.additionalTags) {
      const templateTags = template.tags
        ? (JSON.parse(template.tags as string) as string[])
        : [];
      const additionalTags = dto.additionalTags || [];
      taskTags = [...new Set([...templateTags, ...additionalTags])];
    }

    // Get the highest position in the project for new task positioning
    const highestPosition = await this.prisma.task.findFirst({
      where: {
        project_id: dto.projectId,
        is_archived: false,
      },
      orderBy: {
        position: 'desc',
      },
      select: {
        position: true,
      },
    });

    const newPosition = (highestPosition?.position ?? 0) + 1;

    // Create the task within a transaction to update usage count
    const result = await this.prisma.$transaction(async tx => {
      // Create the task
      const task = await tx.task.create({
        data: {
          title: dto.title || template.default_title || template.name,
          description:
            dto.description ||
            template.default_description ||
            template.description,
          status:
            dto.status || template.default_status || ('TODO' as TaskStatus),
          priority: dto.priority || template.priority,
          position: newPosition,
          due_date: dto.dueDate ? new Date(dto.dueDate) : null,
          project_id: dto.projectId,
          assignee_id: dto.assigneeId || null,
          creator_id: userId,
        },
        select: {
          id: true,
          title: true,
          project_id: true,
        },
      });

      // Create tags if any
      if (taskTags && taskTags.length > 0) {
        for (const tagName of taskTags) {
          // Find or create tag
          const tag = await tx.tag.upsert({
            where: { name: tagName },
            create: { name: tagName },
            update: {},
          });

          // Link tag to task
          await tx.taskTag.create({
            data: {
              task_id: task.id,
              tag_id: tag.id,
            },
          });
        }
      }

      // Update template usage count
      await tx.taskTemplate.update({
        where: { id: templateId },
        data: {
          usage_count: { increment: 1 },
        },
      });

      return task;
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_CREATED',
      description: `Created task "${result.title}" from template "${template.name}"`,
      userId,
      projectId: result.project_id,
      taskId: result.id,
      metadata: {
        templateId: template.id,
        templateName: template.name,
        taskTitle: result.title,
      },
    });

    // Emit WebSocket event for real-time updates
    this.typedWebSocketEmitter.emitTaskCreated({
      projectId: result.project_id,
      userId,
      task: {
        id: result.id,
        title: result.title,
        description: dto.description || template.description || undefined,
        status: dto.status || ('TODO' as TaskStatus),
        priority: dto.priority || template.priority,
        position: newPosition,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        assigneeId: dto.assigneeId || null,
        creatorId: userId,
        createdAt: new Date(),
      },
      assignee: dto.assigneeId
        ? {
            id: createUUID(dto.assigneeId),
            email: 'user@example.com',
            firstName: undefined,
            lastName: undefined,
          }
        : undefined,
      creator: {
        id: createUUID(userId),
        email: 'user@example.com',
        firstName: undefined,
        lastName: undefined,
      },
    });

    return {
      id: result.id,
      title: result.title,
      projectId: result.project_id,
    };
  }

  /**
   * Get popular templates (most used)
   *
   * @param userId - The ID of the requesting user
   * @param limit - Maximum number of templates to return
   * @returns Array of popular templates
   */
  async getPopularTemplates(
    userId: string,
    limit = 10,
  ): Promise<TaskTemplateWithIncludes[]> {
    // Get user's accessible projects
    const userProjects = await this.prisma.project.findMany({
      where: {
        OR: [
          { owner_id: userId },
          {
            members: {
              some: {
                user_id: userId,
              },
            },
          },
        ],
      },
      select: { id: true },
    });

    const projectIds = userProjects.map(p => p.id);

    // Fetch popular templates
    const templates = await this.prisma.taskTemplate.findMany({
      where: {
        is_active: true,
        OR: [
          { is_public: true },
          { created_by_id: userId },
          ...(projectIds.length > 0
            ? [{ project_id: { in: projectIds } }]
            : []),
        ],
      },
      orderBy: {
        usage_count: 'desc',
      },
      take: limit,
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

    return templates;
  }

  /**
   * Check if a user has access to a project
   *
   * @param projectId - The project ID
   * @param userId - The user ID
   * @returns True if user has access
   */
  private async checkProjectAccess(
    projectId: string,
    userId: string,
  ): Promise<boolean> {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [
          { owner_id: userId },
          {
            members: {
              some: {
                user_id: userId,
              },
            },
          },
        ],
      },
    });

    return !!project;
  }

  /**
   * Check if a user has access to a template
   *
   * @param template - The template to check
   * @param userId - The user ID
   * @returns True if user has access
   */
  private async checkTemplateAccess(
    template: {
      is_public: boolean;
      created_by_id: string;
      project_id: string | null;
    },
    userId: string,
  ): Promise<boolean> {
    // Public templates are accessible to all
    if (template.is_public) {
      return true;
    }

    // Creator always has access
    if (template.created_by_id === userId) {
      return true;
    }

    // Check project access if template belongs to a project
    if (template.project_id) {
      return this.checkProjectAccess(template.project_id, userId);
    }

    return false;
  }

  /**
   * Check if a user can edit/delete a template
   *
   * @param template - The template to check
   * @param userId - The user ID
   * @returns True if user can edit/delete
   */
  private async checkTemplateEditPermission(
    template: {
      created_by_id: string;
      project_id: string | null;
    },
    userId: string,
  ): Promise<boolean> {
    // Creator can always edit/delete
    if (template.created_by_id === userId) {
      return true;
    }

    // Project admins can edit/delete project templates
    if (template.project_id) {
      const projectMember = await this.prisma.projectMember.findFirst({
        where: {
          project_id: template.project_id,
          user_id: userId,
          role: 'ADMIN',
        },
      });

      if (projectMember) {
        return true;
      }

      // Project owner can edit/delete
      const project = await this.prisma.project.findFirst({
        where: {
          id: template.project_id,
          owner_id: userId,
        },
      });

      return !!project;
    }

    return false;
  }
}
