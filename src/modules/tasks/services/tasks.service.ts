import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '@database';
import { ActivityLoggingService } from '@common/services';
import {
  TypedWebSocketEmitterService,
  TransactionalWebSocketEmitterService,
} from '../../notifications';
import type { EventUser } from '../../notifications';
import { createUUID } from '../../notifications/interfaces/events.interface';
import type {
  Task,
  Prisma,
  TaskStatus,
  Priority,
  ActivityType,
} from '@prisma/client';
import { TaskQueryBuilderService } from './task-query-builder.service';
import { TaskDependenciesService } from './task-dependencies.service';
import { TaskFilterDto, TaskSortField, SortOrder } from '../dto';
import { CursorUtils } from '@common/pagination/cursor.utils';
import { PaginationType } from '@common/interfaces/pagination.interface';

/**
 * Type for task with includes from Prisma queries
 */
type TaskWithIncludes = Task & {
  project: {
    id: string;
    name: string;
    color: string | null;
  };
  assignee: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  } | null;
  creator: {
    id: string;
    email: string;
    username: string | null;
    first_name: string | null;
    last_name: string | null;
  };
  _count?: {
    comments: number;
    tags: number;
    children?: number;
  };
};
import type {
  CreateTaskDto,
  CreateSubtaskDto,
  UpdateTaskDto,
  AssignTaskDto,
  BulkTaskUpdateDto,
  BulkTaskUpdateResponseDto,
  BulkTaskUpdateResultItem,
  BulkTaskDeleteDto,
  BulkTaskDeleteResponseDto,
  BulkTaskDeleteResultItem,
  DuplicateTaskDto,
  BatchCreateTasksDto,
  BatchCreateTasksResultDto,
  BatchCreateTaskItemDto,
  BatchUpdateTasksDto,
  BatchUpdateTasksResultDto,
  BatchUpdateTaskItemDto,
  BatchDeleteTasksDto,
  BatchDeleteTasksResultDto,
  TaskFilterServiceResponse,
  BatchDeleteTaskItemDto,
  TaskResponseDto,
} from '../dto';
import { BatchUtils } from '@common/decorators';

/**
 * Type for user summary in task responses
 */
export interface TaskUserSummary {
  id: string;
  email: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
}

/**
 * Type for project summary in task responses
 */
export interface TaskProjectSummary {
  id: string;
  name: string;
  color: string | null;
}

/**
 * Type for task with all related data
 */
export interface TaskWithDetails extends Task {
  project: TaskProjectSummary;
  assignee: TaskUserSummary | null;
  creator: TaskUserSummary;
  commentCount: number;
  tagCount: number;
  subtaskCount?: number;
}

/**
 * Service handling all task-related business logic
 *
 * Provides comprehensive task management functionality including
 * creation, updates, assignment, and authorization checks.
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLoggingService: ActivityLoggingService,
    private readonly typedWebSocketEmitter: TypedWebSocketEmitterService,
    private readonly transactionalWebSocketEmitter: TransactionalWebSocketEmitterService,
    private readonly queryBuilder: TaskQueryBuilderService,
    private readonly taskDependenciesService: TaskDependenciesService,
  ) {}

  /**
   * Create a new task within a project
   *
   * @param userId - The ID of the user creating the task
   * @param projectId - The ID of the project
   * @param dto - Task creation data
   * @returns The created task with details
   * @throws ForbiddenException if user doesn't have access
   * @throws BadRequestException if assignee is not a project member
   */
  async create(
    userId: string,
    projectId: string,
    dto: CreateTaskDto,
  ): Promise<TaskWithDetails> {
    // Check if user has access to the project (read-only, outside transaction)
    const projectAccess = await this.checkProjectAccess(projectId, userId);
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    // If assignee is specified, check they are a project member (read-only, outside transaction)
    if (dto.assigneeId) {
      const assigneeAccess = await this.checkProjectAccess(
        projectId,
        dto.assigneeId,
      );
      if (!assigneeAccess) {
        throw new BadRequestException('Assignee must be a project member');
      }
    }

    // Execute task creation with transactional WebSocket event emission
    const task = await this.transactionalWebSocketEmitter.executeWithEvents(
      async (prisma, eventQueue) => {
        // Get the highest position in the project for new task positioning
        const highestPosition = await prisma.task.findFirst({
          where: {
            project_id: projectId,
            is_archived: false,
          },
          orderBy: {
            position: 'desc',
          },
          select: {
            position: true,
          },
        });

        const newPosition =
          dto.position ?? (highestPosition?.position ?? 0) + 1;

        // Create the task
        const createdTask = await prisma.task.create({
          data: {
            title: dto.title,
            description: dto.description,
            priority: dto.priority || 'MEDIUM',
            status: dto.status || 'TODO',
            due_date: dto.dueDate ? new Date(dto.dueDate) : null,
            position: newPosition,
            project_id: projectId,
            creator_id: userId,
            assignee_id: dto.assigneeId || null,
          },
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
        });

        // Queue WebSocket event for emission after transaction commit
        eventQueue.queueTaskCreated({
          projectId,
          userId,
          task: {
            id: createdTask.id,
            title: createdTask.title,
            description: createdTask.description || undefined,
            status: createdTask.status,
            priority: createdTask.priority,
            position: createdTask.position,
            dueDate: createdTask.due_date,
            assigneeId: createdTask.assignee_id,
            creatorId: createdTask.creator_id,
            createdAt: createdTask.created_at,
          },
          assignee: createdTask.assignee
            ? this.formatEventUser(createdTask.assignee)
            : undefined,
          creator: this.formatEventUser(createdTask.creator),
        });

        return createdTask;
      },
    );

    // Add dependencies if specified (outside transaction - these services don't support transaction clients yet)
    if (dto.dependencyIds && dto.dependencyIds.length > 0) {
      await this.taskDependenciesService.addDependencies(
        task.id,
        dto.dependencyIds,
        userId,
      );
    }

    // Log activity (outside transaction - service doesn't support transaction client yet)
    await this.activityLoggingService.logActivity({
      type: 'TASK_CREATED' as ActivityType,
      description: `Created task "${task.title}"`,
      userId,
      projectId,
      taskId: task.id,
      metadata: {
        taskTitle: task.title,
        assigneeId: task.assignee_id,
      },
    });

    return this.formatTaskWithDetails(task);
  }

  /**
   * Find all tasks in a project
   *
   * @param projectId - The ID of the project
   * @param userId - The ID of the requesting user
   * @param includeArchived - Whether to include archived tasks
   * @returns Array of tasks with details
   * @throws ForbiddenException if user doesn't have access
   */
  async findAllByProject(
    projectId: string,
    userId: string,
    includeArchived = false,
  ): Promise<TaskWithDetails[]> {
    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(projectId, userId);
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    const tasks = await this.prisma.task.findMany({
      where: {
        project_id: projectId,
        ...(includeArchived ? {} : { is_archived: false }),
      },
      orderBy: [{ position: 'asc' }, { created_at: 'asc' }],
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
    });

    return tasks.map(task => this.formatTaskWithDetails(task));
  }

  /**
   * Find all tasks accessible to a user across all projects
   *
   * @param userId - The ID of the requesting user
   * @param includeArchived - Whether to include archived tasks
   * @returns Array of tasks with details from all accessible projects
   */
  async findAllForUser(
    userId: string,
    includeArchived = false,
  ): Promise<TaskWithDetails[]> {
    // Get all project IDs the user has access to
    const accessibleProjectIds = await this.getAccessibleProjectIds(userId);

    if (accessibleProjectIds.length === 0) {
      return [];
    }

    const tasks = await this.prisma.task.findMany({
      where: {
        project_id: { in: accessibleProjectIds },
        ...(includeArchived ? {} : { is_archived: false }),
      },
      orderBy: [{ created_at: 'desc' }], // Order by creation date for cross-project view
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
            children: true,
          },
        },
      },
    });

    return tasks.map(task => this.formatTaskWithDetails(task));
  }

  /**
   * Filter tasks for a user across all accessible projects
   *
   * @param userId - The ID of the requesting user
   * @param filters - Filter criteria
   * @returns Filtered tasks with pagination metadata
   */
  async filterTasksForUser(
    userId: string,
    filters: TaskFilterDto,
  ): Promise<TaskFilterServiceResponse> {
    // Get all project IDs the user has access to
    const accessibleProjectIds = await this.getAccessibleProjectIds(userId);

    if (accessibleProjectIds.length === 0) {
      return {
        tasks: [],
        meta: {
          page: 1,
          limit: filters.limit || 20,
          total: 0,
          total_pages: 0,
          has_next: false,
          has_previous: false,
        },
        filters_applied: {},
      };
    }

    // Build cross-project WHERE clause
    const baseWhere: Prisma.TaskWhereInput = {
      project_id: { in: accessibleProjectIds },
    };

    // Apply filters using a modified query builder approach
    const where = this.buildCrossProjectWhereClause(baseWhere, filters);

    // Determine pagination type
    const paginationType = filters.getEffectivePaginationType();
    const isCursorPagination = paginationType === PaginationType.CURSOR;

    let tasks: TaskWithIncludes[];
    let totalCount: number | undefined;
    let hasMore = false;

    if (isCursorPagination) {
      // For cursor pagination, we'll use a simplified approach for now
      const limit = filters.limit || 20;

      // Build cursor-based query (simplified implementation)
      const cursorWhere = { ...where };
      if (filters.cursor) {
        try {
          const cursorData = CursorUtils.decodeCursor(filters.cursor);
          if (cursorData && cursorData.id) {
            cursorWhere.id = { gt: cursorData.id };
          }
        } catch {
          // Invalid cursor, ignore and start from beginning
        }
      }

      tasks = await this.prisma.task.findMany({
        where: cursorWhere,
        orderBy: this.buildSortOrder(filters),
        take: limit + 1, // Get one extra to check if there are more
        include: this.getTaskIncludeOptions(),
      });

      hasMore = tasks.length > limit;
      if (hasMore) {
        tasks = tasks.slice(0, limit);
      }

      // Generate next cursor if there are more results
      if (hasMore && tasks.length > 0) {
        const lastTask = tasks[tasks.length - 1];
        if (lastTask) {
          // For simplified cursor implementation, we're not using nextCursor in response yet
          CursorUtils.encodeCursor({
            id: lastTask.id,
            timestamp: lastTask.created_at.toISOString(),
          });
        }
      }
    } else {
      // Offset-based pagination
      const limit = filters.limit || 20;
      const page = filters.page || 1;
      const offset = (page - 1) * limit;

      const [taskResults, total] = await this.prisma.$transaction([
        this.prisma.task.findMany({
          where,
          orderBy: this.buildSortOrder(filters),
          take: limit,
          skip: offset,
          include: this.getTaskIncludeOptions(),
        }),
        this.prisma.task.count({ where }),
      ]);

      tasks = taskResults;
      totalCount = total;
    }

    const formattedTasks = tasks.map(task => this.formatTaskWithDetails(task));

    return {
      tasks: formattedTasks,
      meta: isCursorPagination
        ? {
            page: 1, // Cursor pagination doesn't use pages
            limit: filters.limit || 20,
            total: 0, // Not calculated for cursor pagination
            total_pages: 0,
            has_next: hasMore,
            has_previous: !!filters.cursor,
          }
        : {
            page: filters.page || 1,
            limit: filters.limit || 20,
            total: totalCount!,
            total_pages: Math.ceil(totalCount! / (filters.limit || 20)),
            has_next: (filters.page || 1) * (filters.limit || 20) < totalCount!,
            has_previous: (filters.page || 1) > 1,
          },
      filters_applied: {
        search: filters.search,
        status: filters.status,
        priority: filters.priority,
        assigneeId: filters.assigneeId,
        creatorId: filters.creatorId,
      },
    };
  }

  /**
   * Get all project IDs that a user has access to
   *
   * @param userId - The user ID
   * @returns Array of project IDs the user can access
   */
  private async getAccessibleProjectIds(userId: string): Promise<string[]> {
    const projects = await this.prisma.project.findMany({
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
      select: {
        id: true,
      },
    });

    return projects.map(project => project.id);
  }

  /**
   * Build WHERE clause for cross-project task filtering
   *
   * @param baseWhere - Base WHERE clause with project restrictions
   * @param filters - Filter criteria
   * @returns Enhanced WHERE clause
   */
  private buildCrossProjectWhereClause(
    baseWhere: Prisma.TaskWhereInput,
    filters: TaskFilterDto,
  ): Prisma.TaskWhereInput {
    const where: Prisma.TaskWhereInput = { ...baseWhere };

    // Handle archived filter
    if (!filters.include_archived) {
      where.is_archived = false;
    }

    // Text search across title and description
    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    // Status filter (multiple values)
    if (filters.status && filters.status.length > 0) {
      where.status = { in: filters.status };
    }

    // Priority filter (multiple values)
    if (filters.priority && filters.priority.length > 0) {
      where.priority = { in: filters.priority };
    }

    // Assignee filter
    if (filters.assigneeId) {
      where.assignee_id = filters.assigneeId;
    }

    // Creator filter
    if (filters.creatorId) {
      where.creator_id = filters.creatorId;
    }

    // Unassigned filter
    if (filters.unassigned) {
      where.assignee_id = null;
    }

    // Date filters
    if (filters.created_after || filters.created_before) {
      where.created_at = {};
      if (filters.created_after) {
        where.created_at.gte = new Date(filters.created_after);
      }
      if (filters.created_before) {
        where.created_at.lte = new Date(filters.created_before);
      }
    }

    if (filters.due_after || filters.due_before) {
      where.due_date = {};
      if (filters.due_after) {
        where.due_date.gte = new Date(filters.due_after);
      }
      if (filters.due_before) {
        where.due_date.lte = new Date(filters.due_before);
      }
    }

    // Tag filters
    if (filters.tagIds && filters.tagIds.length > 0) {
      where.tags = {
        some: {
          tag_id: { in: filters.tagIds },
        },
      };
    }

    return where;
  }

  /**
   * Build sort order for queries
   *
   * Uses DTO defaults to ensure consistency between DTO and service layers.
   * Default sort is by position (ascending) to match UI drag-and-drop expectations.
   *
   * @param filters - Filter criteria containing sort options
   * @returns Prisma order by clause
   */
  private buildSortOrder(
    filters: TaskFilterDto,
  ): Prisma.TaskOrderByWithRelationInput[] {
    // Use DTO defaults to ensure consistency between DTO and service layers
    const sortField = filters.sort_by || TaskSortField.POSITION;
    const sortOrder = filters.sort_order || SortOrder.ASC;

    const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
      { [sortField]: sortOrder },
    ];

    // Add secondary sort to ensure consistent ordering
    // Use position as secondary sort when primary is not position (for UI drag-and-drop consistency)
    if (sortField !== TaskSortField.POSITION) {
      orderBy.push({ position: 'asc' });
    }

    return orderBy;
  }

  /**
   * Get standard include options for task queries
   *
   * @returns Prisma include options
   */
  private getTaskIncludeOptions(): Prisma.TaskInclude {
    return {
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
          children: true,
        },
      },
    };
  }

  /**
   * Find a task by ID
   *
   * @param id - The task ID
   * @param userId - The ID of the requesting user
   * @returns The task with details
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   */
  async findById(id: string, userId: string): Promise<TaskWithDetails> {
    const task = await this.prisma.task.findUnique({
      where: { id },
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
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      task.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    return this.formatTaskWithDetails(task);
  }

  /**
   * Update a task
   *
   * @param id - The task ID
   * @param userId - The ID of the requesting user
   * @param dto - Update data
   * @returns The updated task with details
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   * @throws BadRequestException if assignee is not a project member
   */
  async update(
    id: string,
    userId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskWithDetails> {
    // Get the task and check it exists
    const existingTask = await this.prisma.task.findUnique({
      where: { id },
      select: {
        id: true,
        project_id: true,
        status: true,
        title: true,
        description: true,
        priority: true,
        due_date: true,
        position: true,
        assignee_id: true,
      },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      existingTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    // If assignee is being changed, check they are a project member
    if (dto.assigneeId !== undefined) {
      if (dto.assigneeId !== null) {
        const assigneeAccess = await this.checkProjectAccess(
          existingTask.project_id,
          dto.assigneeId,
        );
        if (!assigneeAccess) {
          throw new BadRequestException('Assignee must be a project member');
        }
      }
    }

    // Prepare update data
    const updateData: Prisma.TaskUpdateInput = {
      title: dto.title,
      description: dto.description,
      priority: dto.priority,
      due_date: dto.dueDate ? new Date(dto.dueDate) : undefined,
      position: dto.position,
      assignee:
        dto.assigneeId !== undefined
          ? dto.assigneeId === null
            ? { disconnect: true }
            : { connect: { id: dto.assigneeId } }
          : undefined,
    };

    // Handle status change
    if (dto.status) {
      // Validate dependencies before allowing completion
      if (dto.status === 'COMPLETED' && existingTask.status !== 'COMPLETED') {
        await this.taskDependenciesService.validateDependenciesForStatusChange(
          id,
          dto.status,
        );
        updateData.completed_at = new Date();
      } else if (dto.status !== 'COMPLETED') {
        updateData.completed_at = null;
      }

      updateData.status = dto.status;
    }

    // Update the task
    const task = await this.prisma.task.update({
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
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_UPDATED' as ActivityType,
      description: `Updated task "${task.title}"`,
      userId,
      projectId: task.project_id,
      taskId: task.id,
      metadata: {
        taskTitle: task.title,
        changes: dto,
      },
    });

    // Track changes for WebSocket event
    const changes: Array<{
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }> = [];

    if (dto.title !== undefined && dto.title !== existingTask.title) {
      changes.push({
        field: 'title',
        oldValue: existingTask.title,
        newValue: dto.title,
      });
    }
    if (
      dto.description !== undefined &&
      dto.description !== existingTask.description
    ) {
      changes.push({
        field: 'description',
        oldValue: existingTask.description,
        newValue: dto.description,
      });
    }
    if (dto.priority !== undefined && dto.priority !== existingTask.priority) {
      changes.push({
        field: 'priority',
        oldValue: existingTask.priority,
        newValue: dto.priority,
      });
    }
    if (dto.dueDate !== undefined) {
      const newDueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      const existingDueDate = existingTask.due_date;
      if (newDueDate?.getTime() !== existingDueDate?.getTime()) {
        changes.push({
          field: 'due_date',
          oldValue: existingDueDate,
          newValue: newDueDate,
        });
      }
    }
    if (dto.position !== undefined && dto.position !== existingTask.position) {
      changes.push({
        field: 'position',
        oldValue: existingTask.position,
        newValue: dto.position,
      });
    }
    if (
      dto.assigneeId !== undefined &&
      dto.assigneeId !== existingTask.assignee_id
    ) {
      changes.push({
        field: 'assignee_id',
        oldValue: existingTask.assignee_id,
        newValue: dto.assigneeId,
      });
    }

    // Get user information for WebSocket event
    const updatedBy = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket events
    if (changes.length > 0) {
      // General task updated event
      this.typedWebSocketEmitter.emitTaskUpdated({
        projectId: task.project_id,
        userId,
        task: {
          id: task.id,
          title: task.title,
          description: task.description || undefined,
          status: task.status,
          priority: task.priority,
          position: task.position,
          dueDate: task.due_date,
          assigneeId: task.assignee_id,
          updatedAt: task.updated_at,
        },
        assignee: task.assignee
          ? this.formatEventUser(task.assignee)
          : undefined,
        updatedBy: this.formatEventUser(updatedBy!),
        changes,
      });

      // Specific status change event
      if (dto.status && dto.status !== existingTask.status) {
        this.typedWebSocketEmitter.emitTaskStatusChanged({
          projectId: task.project_id,
          taskId: task.id,
          taskTitle: task.title,
          oldStatus: existingTask.status,
          newStatus: dto.status,
          changedBy: this.formatEventUser(updatedBy!),
          completedAt: task.completed_at,
        });
      }

      // Specific assignment change event
      if (
        dto.assigneeId !== undefined &&
        dto.assigneeId !== existingTask.assignee_id
      ) {
        // Get previous assignee information if there was one
        const previousAssignee = existingTask.assignee_id
          ? await this.prisma.user.findUnique({
              where: { id: existingTask.assignee_id },
              select: {
                id: true,
                email: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            })
          : null;

        if (dto.assigneeId && task.assignee) {
          this.typedWebSocketEmitter.emitTaskAssigned({
            projectId: task.project_id,
            taskId: task.id,
            taskTitle: task.title,
            assignee: this.formatEventUser(task.assignee),
            assignedBy: this.formatEventUser(updatedBy!),
            previousAssignee: previousAssignee
              ? this.formatEventUser(previousAssignee)
              : undefined,
          });
        }
      }
    }

    return this.formatTaskWithDetails(task);
  }

  /**
   * Assign or unassign a task
   *
   * @param id - The task ID
   * @param userId - The ID of the requesting user
   * @param dto - Assignment data
   * @returns The updated task with details
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   * @throws BadRequestException if assignee is not a project member
   */
  async assign(
    id: string,
    userId: string,
    dto: AssignTaskDto,
  ): Promise<TaskWithDetails> {
    // Get the task and check it exists
    const existingTask = await this.prisma.task.findUnique({
      where: { id },
      select: {
        id: true,
        project_id: true,
        title: true,
      },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      existingTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    // If assigning to someone, check they are a project member
    if (dto.assigneeId !== null && dto.assigneeId !== undefined) {
      const assigneeAccess = await this.checkProjectAccess(
        existingTask.project_id,
        dto.assigneeId,
      );
      if (!assigneeAccess) {
        throw new BadRequestException('Assignee must be a project member');
      }
    }

    // Update the task assignment
    const task = await this.prisma.task.update({
      where: { id },
      data: {
        assignee:
          dto.assigneeId === null
            ? { disconnect: true }
            : { connect: { id: dto.assigneeId } },
      },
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
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_ASSIGNED' as ActivityType,
      description: dto.assigneeId
        ? `Assigned task "${existingTask.title}" to user`
        : `Unassigned task "${existingTask.title}"`,
      userId,
      projectId: task.project_id,
      taskId: task.id,
      metadata: {
        taskTitle: existingTask.title,
        assigneeId: dto.assigneeId,
      },
    });

    // Get user information for WebSocket event
    const assignedBy = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket event for task assignment
    if (dto.assigneeId && task.assignee) {
      this.typedWebSocketEmitter.emitTaskAssigned({
        projectId: task.project_id,
        taskId: task.id,
        taskTitle: existingTask.title,
        assignee: this.formatEventUser(task.assignee),
        assignedBy: this.formatEventUser(assignedBy!),
        previousAssignee: undefined, // We don't track this in the assign method
      });
    }

    return this.formatTaskWithDetails(task);
  }

  /**
   * Archive a task (soft delete)
   *
   * @param id - The task ID
   * @param userId - The ID of the requesting user
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   */
  async archive(id: string, userId: string): Promise<void> {
    // Get the task and check it exists
    const existingTask = await this.prisma.task.findUnique({
      where: { id },
      select: {
        id: true,
        project_id: true,
        title: true,
      },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      existingTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    // Archive the task
    await this.prisma.task.update({
      where: { id },
      data: {
        is_archived: true,
        status: 'COMPLETED' as TaskStatus,
        completed_at: new Date(),
      },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_DELETED' as ActivityType,
      description: `Archived task "${existingTask.title}"`,
      userId,
      projectId: existingTask.project_id,
      taskId: existingTask.id,
      metadata: {
        taskTitle: existingTask.title,
      },
    });

    // Get user information for WebSocket event
    const deletedBy = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        first_name: true,
        last_name: true,
      },
    });

    // Emit WebSocket event for task deletion (archiving)
    this.typedWebSocketEmitter.emitTaskDeleted({
      projectId: existingTask.project_id,
      taskId: existingTask.id,
      deletedBy: this.formatEventUser(deletedBy!),
    });
  }

  /**
   * Permanently delete a task
   *
   * @param id - The task ID
   * @param userId - The ID of the requesting user
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   */
  async hardDelete(id: string, userId: string): Promise<void> {
    // Get the task and check it exists
    const existingTask = await this.prisma.task.findUnique({
      where: { id },
      select: {
        id: true,
        project_id: true,
        title: true,
      },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      existingTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    // Get user information for WebSocket event before deletion
    const deletedBy = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        first_name: true,
        last_name: true,
      },
    });

    // Delete the task (cascade will handle related data)
    await this.prisma.task.delete({
      where: { id },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_DELETED' as ActivityType,
      description: `Permanently deleted task "${existingTask.title}"`,
      userId,
      projectId: existingTask.project_id,
      taskId: undefined, // Task no longer exists
      metadata: {
        taskTitle: existingTask.title,
        hardDelete: true,
      },
    });

    // Emit WebSocket event for task deletion
    this.typedWebSocketEmitter.emitTaskDeleted({
      projectId: existingTask.project_id,
      taskId: existingTask.id,
      deletedBy: this.formatEventUser(deletedBy!),
    });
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
   * Format task data with computed fields
   *
   * @param task - Raw task data from database
   * @returns Formatted task with details
   */
  private formatTaskWithDetails(task: TaskWithIncludes): TaskWithDetails {
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      position: task.position,
      due_date: task.due_date,
      completed_at: task.completed_at,
      is_archived: task.is_archived,
      created_at: task.created_at,
      updated_at: task.updated_at,
      project_id: task.project_id,
      assignee_id: task.assignee_id,
      creator_id: task.creator_id,
      parent_id: task.parent_id,
      recurring_pattern_id: task.recurring_pattern_id,
      project: task.project,
      assignee: task.assignee,
      creator: task.creator,
      commentCount: task._count?.comments || 0,
      tagCount: task._count?.tags || 0,
      subtaskCount: task._count?.children || 0,
    };
  }

  /**
   * Format user data for WebSocket events
   *
   * @param user - User data from database query
   * @returns Formatted user for WebSocket events
   */
  private formatEventUser(user: TaskUserSummary): EventUser {
    return {
      id: createUUID(user.id),
      email: user.email,
      firstName: user.first_name || undefined,
      lastName: user.last_name || undefined,
    };
  }

  /**
   * Convert TaskWithIncludes to TaskResponseDto
   *
   * @param task - Raw task data with includes
   * @returns TaskResponseDto formatted for API responses
   */
  private convertToTaskResponseDto(task: TaskWithIncludes): TaskResponseDto {
    return {
      id: task.id,
      title: task.title,
      description: task.description ?? undefined,
      status: task.status,
      priority: task.priority,
      position: task.position,
      dueDate: task.due_date ?? undefined,
      completedAt: task.completed_at ?? undefined,
      isArchived: task.is_archived,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      parentId: task.parent_id ?? undefined,
      project: {
        id: task.project.id,
        name: task.project.name,
        color: task.project.color ?? '',
      },
      assignee: task.assignee
        ? {
            id: task.assignee.id,
            email: task.assignee.email,
            username: task.assignee.username ?? undefined,
            firstName: task.assignee.first_name ?? undefined,
            lastName: task.assignee.last_name ?? undefined,
          }
        : undefined,
      creator: {
        id: task.creator.id,
        email: task.creator.email,
        username: task.creator.username ?? undefined,
        firstName: task.creator.first_name ?? undefined,
        lastName: task.creator.last_name ?? undefined,
      },
      commentCount: task._count?.comments || 0,
      tagCount: task._count?.tags || 0,
      subtaskCount: task._count?.children || 0,
    };
  }

  /**
   * Filter and search tasks with advanced query options
   *
   * @param userId - The ID of the user requesting the tasks
   * @param projectId - The ID of the project
   * @param filters - Filter criteria
   * @returns Filtered tasks with pagination metadata
   * @throws ForbiddenException if user doesn't have access to the project
   */
  async filterTasks(
    userId: string,
    projectId: string,
    filters: TaskFilterDto,
  ): Promise<TaskFilterServiceResponse> {
    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(projectId, userId);
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    // Determine pagination type
    const paginationType = filters.getEffectivePaginationType();
    const isCursorPagination = paginationType === PaginationType.CURSOR;

    let tasks: TaskWithIncludes[];
    let totalCount: number | undefined;
    let hasMore = false;
    let previousCursor: string | undefined;

    if (isCursorPagination) {
      // Use cursor-based pagination
      const queryOptions = this.queryBuilder.buildCursorQueryOptions(
        projectId,
        filters,
      );

      // Execute the query
      tasks = await this.prisma.task.findMany(queryOptions);

      // Determine if there are more results
      const limit = filters.limit || 20;
      hasMore = tasks.length > limit;

      // Remove the extra item if we have more results
      if (hasMore) {
        tasks = tasks.slice(0, limit);
      }

      // Extract cursors for navigation
      if (tasks.length > 0) {
        previousCursor = filters.cursor
          ? this.queryBuilder.extractTaskCursor(tasks[0], filters.sort_by)
          : undefined;
      }

      // Get total count if requested
      if (filters.includeTotalCount) {
        const baseWhere = this.queryBuilder.buildWhereClause(
          projectId,
          filters,
        );
        totalCount = await this.prisma.task.count({ where: baseWhere });
      }
    } else {
      // Use offset-based pagination
      const queryOptions = this.queryBuilder.buildQueryOptions(
        projectId,
        filters,
      );

      // Execute the query with count for pagination
      const [taskResults, total] = await Promise.all([
        this.prisma.task.findMany(queryOptions),
        this.prisma.task.count({ where: queryOptions.where }),
      ]);

      tasks = taskResults;
      totalCount = total;
    }

    // Get summary of applied filters
    const filtersApplied = this.queryBuilder.getAppliedFiltersSummary(filters);

    // Log the filter activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_UPDATED',
      userId,
      projectId,
      description: `Filtered tasks in project`,
      metadata: {
        filters: filtersApplied,
        resultCount: tasks.length,
        totalCount,
        paginationType,
      },
    });

    // Convert tasks to TaskWithDetails format
    const convertedTasks: TaskWithDetails[] = tasks.map(task => ({
      ...task,
      project: {
        id: task.project.id,
        name: task.project.name,
        color: task.project.color,
      },
      assignee: task.assignee
        ? {
            id: task.assignee.id,
            email: task.assignee.email,
            username: task.assignee.username,
            first_name: task.assignee.first_name,
            last_name: task.assignee.last_name,
          }
        : null,
      creator: {
        id: task.creator.id,
        email: task.creator.email,
        username: task.creator.username,
        first_name: task.creator.first_name,
        last_name: task.creator.last_name,
      },
      commentCount: task._count?.comments || 0,
      tagCount: task._count?.tags || 0,
      subtaskCount: task._count?.children || 0,
    }));

    // Create response based on pagination type
    if (isCursorPagination) {
      // For cursor pagination, we need to approximate page-based metadata
      const limit = filters.limit || 20;
      const page = 1; // Cursor pagination doesn't have traditional pages
      const total = totalCount || tasks.length;
      const totalPages = totalCount ? Math.ceil(totalCount / limit) : 1;

      return {
        tasks: convertedTasks,
        meta: {
          page,
          limit,
          total,
          total_pages: totalPages,
          has_next: hasMore,
          has_previous: !!previousCursor,
        },
        filters_applied: filtersApplied,
      };
    } else {
      // For offset pagination
      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const total = totalCount!;
      const totalPages = Math.ceil(total / limit);

      return {
        tasks: convertedTasks,
        meta: {
          page,
          limit,
          total,
          total_pages: totalPages,
          has_next: page < totalPages,
          has_previous: page > 1,
        },
        filters_applied: filtersApplied,
      };
    }
  }

  /**
   * Bulk update multiple tasks
   *
   * @param userId - ID of the user performing the updates
   * @param projectId - Project ID to verify access
   * @param bulkUpdateDto - Bulk update data
   * @returns Results of bulk update operation
   */
  async bulkUpdate(
    userId: string,
    projectId: string,
    bulkUpdateDto: BulkTaskUpdateDto,
  ): Promise<BulkTaskUpdateResponseDto> {
    // Check project access
    const hasAccess = await this.checkProjectAccess(projectId, userId);
    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    const results: BulkTaskUpdateResultItem[] = [];
    let successCount = 0;
    let failureCount = 0;

    // Process each task update
    for (const updateItem of bulkUpdateDto.updates) {
      try {
        // Verify task belongs to the project
        const task = await this.prisma.task.findFirst({
          where: {
            id: updateItem.taskId,
            project_id: projectId,
            is_archived: false,
          },
        });

        if (!task) {
          results.push({
            taskId: updateItem.taskId,
            success: false,
            error: 'Task not found or not accessible',
          });
          failureCount++;
          continue;
        }

        // Verify assignee access if being assigned
        if (updateItem.updateData.assigneeId) {
          const assigneeAccess = await this.checkProjectAccess(
            projectId,
            updateItem.updateData.assigneeId,
          );
          if (!assigneeAccess) {
            results.push({
              taskId: updateItem.taskId,
              success: false,
              error: 'Assignee is not a project member',
            });
            failureCount++;
            continue;
          }
        }

        // Perform the update using the existing update method
        await this.update(updateItem.taskId, userId, updateItem.updateData);

        results.push({
          taskId: updateItem.taskId,
          success: true,
        });
        successCount++;
      } catch (error) {
        results.push({
          taskId: updateItem.taskId,
          success: false,
          error:
            error instanceof Error ? error.message : 'Unknown error occurred',
        });
        failureCount++;
      }
    }

    // Log bulk update activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_UPDATED',
      userId,
      projectId,
      description: `Bulk updated ${successCount} tasks`,
      metadata: {
        bulkUpdate: true,
        totalProcessed: bulkUpdateDto.updates.length,
        successCount,
        failureCount,
      },
    });

    return {
      totalProcessed: bulkUpdateDto.updates.length,
      successCount,
      failureCount,
      results,
    };
  }

  /**
   * Bulk delete multiple tasks
   *
   * @param userId - ID of the user performing the deletions
   * @param projectId - Project ID to verify access
   * @param bulkDeleteDto - Bulk delete data
   * @returns Results of bulk delete operation
   */
  async bulkDelete(
    userId: string,
    projectId: string,
    bulkDeleteDto: BulkTaskDeleteDto,
  ): Promise<BulkTaskDeleteResponseDto> {
    // Check project access
    const hasAccess = await this.checkProjectAccess(projectId, userId);
    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    const results: BulkTaskDeleteResultItem[] = [];
    let successCount = 0;
    let failureCount = 0;

    // Process each task deletion
    for (const taskId of bulkDeleteDto.taskIds) {
      try {
        // Verify task belongs to the project
        const task = await this.prisma.task.findFirst({
          where: {
            id: taskId,
            project_id: projectId,
          },
          select: {
            id: true,
            title: true,
          },
        });

        if (!task) {
          results.push({
            taskId,
            success: false,
            error: 'Task not found or not accessible',
          });
          failureCount++;
          continue;
        }

        // Perform the deletion using the existing hardDelete method
        await this.hardDelete(taskId, userId);

        results.push({
          taskId,
          success: true,
        });
        successCount++;
      } catch (error) {
        results.push({
          taskId,
          success: false,
          error:
            error instanceof Error ? error.message : 'Unknown error occurred',
        });
        failureCount++;
      }
    }

    // Log bulk delete activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_DELETED',
      userId,
      projectId,
      description: `Bulk deleted ${successCount} tasks`,
      metadata: {
        bulkDelete: true,
        totalProcessed: bulkDeleteDto.taskIds.length,
        successCount,
        failureCount,
      },
    });

    return {
      totalProcessed: bulkDeleteDto.taskIds.length,
      successCount,
      failureCount,
      results,
    };
  }

  /**
   * Duplicate an existing task
   *
   * @param taskId - ID of the task to duplicate
   * @param userId - ID of the user performing the duplication
   * @param duplicateDto - Duplication options
   * @returns The duplicated task
   */
  async duplicate(
    taskId: string,
    userId: string,
    duplicateDto: DuplicateTaskDto,
  ): Promise<TaskWithDetails> {
    // Find the original task
    const originalTask = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
        tags: true,
        comments: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                first_name: true,
                last_name: true,
              },
            },
          },
        },
      },
    });

    if (!originalTask) {
      throw new NotFoundException('Task not found');
    }

    // Check project access
    const hasAccess = await this.checkProjectAccess(
      originalTask.project_id,
      userId,
    );
    if (!hasAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    // Verify assignee access if specified
    if (duplicateDto.assigneeId) {
      const assigneeAccess = await this.checkProjectAccess(
        originalTask.project_id,
        duplicateDto.assigneeId,
      );
      if (!assigneeAccess) {
        throw new BadRequestException('Assignee must be a project member');
      }
    }

    // Determine position for duplicated task
    let { position } = duplicateDto;
    if (!position) {
      // Position after the original task
      position = originalTask.position + 0.1;
    }

    // Create the duplicated task
    const duplicatedTask = await this.prisma.$transaction(async tx => {
      // Create the new task
      const newTask = await tx.task.create({
        data: {
          title: duplicateDto.title || `${originalTask.title} (Copy)`,
          description: duplicateDto.description ?? originalTask.description,
          priority: originalTask.priority,
          status: 'TODO', // Reset status to TODO for new task
          due_date: null, // Reset due date for duplicated task
          position,
          project_id: originalTask.project_id,
          creator_id: userId,
          assignee_id: duplicateDto.assigneeId ?? null,
        },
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
      });

      // Copy tags if requested
      if (duplicateDto.copyTags !== false && originalTask.tags.length > 0) {
        await tx.taskTag.createMany({
          data: originalTask.tags.map(tag => ({
            task_id: newTask.id,
            tag_id: tag.tag_id,
          })),
        });
      }

      // Copy comments if requested
      if (
        duplicateDto.copyComments === true &&
        originalTask.comments.length > 0
      ) {
        await tx.taskComment.createMany({
          data: originalTask.comments.map(comment => ({
            task_id: newTask.id,
            user_id: comment.user_id,
            content: comment.content,
          })),
        });
      }

      return newTask;
    });

    // Log duplication activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_CREATED',
      userId,
      projectId: originalTask.project_id,
      taskId: duplicatedTask.id,
      description: `Duplicated task "${originalTask.title}" as "${duplicatedTask.title}"`,
      metadata: {
        originalTaskId: taskId,
        originalTaskTitle: originalTask.title,
        duplicatedTaskId: duplicatedTask.id,
        duplicatedTaskTitle: duplicatedTask.title,
        copyTags: duplicateDto.copyTags !== false,
        copyComments: duplicateDto.copyComments === true,
      },
    });

    // Emit WebSocket event for task creation
    this.typedWebSocketEmitter.emitTaskCreated({
      projectId: duplicatedTask.project_id,
      userId,
      task: {
        id: duplicatedTask.id,
        title: duplicatedTask.title,
        description: duplicatedTask.description || undefined,
        status: duplicatedTask.status,
        priority: duplicatedTask.priority,
        position: duplicatedTask.position,
        dueDate: duplicatedTask.due_date || undefined,
        assigneeId: duplicatedTask.assignee_id,
        creatorId: duplicatedTask.creator_id,
        createdAt: duplicatedTask.created_at,
      },
      assignee: duplicatedTask.assignee
        ? this.formatEventUser(duplicatedTask.assignee)
        : undefined,
      creator: this.formatEventUser(duplicatedTask.creator),
    });

    return this.formatTaskWithDetails(duplicatedTask);
  }

  /**
   * Create a subtask under a parent task
   *
   * @param parentId - The parent task ID
   * @param userId - The ID of the user creating the subtask
   * @param dto - Subtask creation data
   * @returns The created subtask with details
   * @throws NotFoundException if parent task not found
   * @throws ForbiddenException if user doesn't have access
   * @throws BadRequestException if nesting depth exceeds limit
   */
  async createSubtask(
    parentId: string,
    userId: string,
    dto: CreateSubtaskDto,
  ): Promise<TaskWithDetails> {
    // Get parent task and validate access
    const parentTask = await this.prisma.task.findUnique({
      where: { id: parentId },
      include: {
        project: true,
        parent: true, // Check if parent already has a parent (depth validation)
      },
    });

    if (!parentTask) {
      throw new NotFoundException('Parent task not found');
    }

    // Prevent deep nesting (max 2 levels: task -> subtask)
    if (parentTask.parent_id) {
      throw new BadRequestException(
        'Cannot create subtasks under a subtask. Maximum nesting depth is 2 levels.',
      );
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      parentTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this project');
    }

    // If assignee is specified, check they are a project member
    if (dto.assigneeId) {
      const assigneeAccess = await this.checkProjectAccess(
        parentTask.project_id,
        dto.assigneeId,
      );
      if (!assigneeAccess) {
        throw new BadRequestException('Assignee must be a project member');
      }
    }

    // Get the highest position among sibling subtasks
    const highestPosition = await this.prisma.task.findFirst({
      where: {
        parent_id: parentId,
        is_archived: false,
      },
      orderBy: {
        position: 'desc',
      },
      select: {
        position: true,
      },
    });

    const newPosition = dto.position ?? (highestPosition?.position ?? 0) + 1;

    // Create the subtask
    const subtask = await this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
        priority: dto.priority ?? 'MEDIUM',
        status: dto.status || 'TODO',
        position: newPosition,
        due_date: dto.dueDate ? new Date(dto.dueDate) : undefined,
        project_id: parentTask.project_id, // Inherit from parent
        parent_id: parentId,
        assignee_id: dto.assigneeId,
        creator_id: userId,
      },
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
            children: true,
          },
        },
      },
    });

    // Log activity
    await this.activityLoggingService.logActivity({
      type: 'TASK_CREATED' as ActivityType,
      description: `Created subtask "${subtask.title}" under "${parentTask.title}"`,
      userId,
      projectId: subtask.project_id,
      taskId: subtask.id,
      metadata: {
        parentTaskId: parentId,
        parentTaskTitle: parentTask.title,
      },
    });

    // Emit WebSocket event for subtask creation
    this.typedWebSocketEmitter.emitTaskCreated({
      projectId: subtask.project_id,
      userId,
      task: {
        id: subtask.id,
        title: subtask.title,
        description: subtask.description || undefined,
        status: subtask.status,
        priority: subtask.priority,
        position: subtask.position,
        dueDate: subtask.due_date || undefined,
        assigneeId: subtask.assignee_id,
        creatorId: subtask.creator_id,
        createdAt: subtask.created_at,
      },
      assignee: subtask.assignee
        ? this.formatEventUser(subtask.assignee)
        : undefined,
      creator: this.formatEventUser(subtask.creator),
    });

    return {
      ...subtask,
      project: subtask.project,
      assignee: subtask.assignee,
      creator: subtask.creator,
      commentCount: subtask._count.comments,
      tagCount: subtask._count.tags,
      subtaskCount: subtask._count.children,
    };
  }

  /**
   * Get all subtasks of a parent task
   *
   * @param parentId - The parent task ID
   * @param userId - The ID of the requesting user
   * @param includeArchived - Whether to include archived subtasks
   * @returns Array of subtasks
   * @throws NotFoundException if parent task not found
   * @throws ForbiddenException if user doesn't have access
   */
  async getSubtasks(
    parentId: string,
    userId: string,
    includeArchived = false,
  ): Promise<TaskWithDetails[]> {
    // Validate parent task exists and user has access
    const parentTask = await this.prisma.task.findUnique({
      where: { id: parentId },
      select: {
        id: true,
        project_id: true,
      },
    });

    if (!parentTask) {
      throw new NotFoundException('Parent task not found');
    }

    // Check if user has access to the project
    const projectAccess = await this.checkProjectAccess(
      parentTask.project_id,
      userId,
    );
    if (!projectAccess) {
      throw new ForbiddenException('You do not have access to this task');
    }

    // Fetch subtasks
    const subtasks = await this.prisma.task.findMany({
      where: {
        parent_id: parentId,
        ...(includeArchived ? {} : { is_archived: false }),
      },
      orderBy: {
        position: 'asc',
      },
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
            children: true,
          },
        },
      },
    });

    return subtasks.map(subtask => ({
      ...subtask,
      project: subtask.project,
      assignee: subtask.assignee,
      creator: subtask.creator,
      commentCount: subtask._count.comments,
      tagCount: subtask._count.tags,
      subtaskCount: subtask._count.children,
    }));
  }

  /**
   * Get a task with its subtasks
   *
   * @param taskId - The task ID
   * @param userId - The ID of the requesting user
   * @param depth - How many levels of subtasks to include (max 1 for now)
   * @returns Task with subtasks included
   * @throws NotFoundException if task not found
   * @throws ForbiddenException if user doesn't have access
   */
  async getTaskWithSubtasks(
    taskId: string,
    userId: string,
  ): Promise<TaskWithDetails & { children?: TaskWithDetails[] }> {
    const task = await this.findById(taskId, userId);

    // Get subtasks if this is a parent task
    const subtasks = await this.prisma.task.findMany({
      where: {
        parent_id: taskId,
        is_archived: false,
      },
      orderBy: {
        position: 'asc',
      },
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
            children: true,
          },
        },
      },
    });

    const formattedSubtasks = subtasks.map(subtask => ({
      ...subtask,
      project: subtask.project,
      assignee: subtask.assignee,
      creator: subtask.creator,
      commentCount: subtask._count.comments,
      tagCount: subtask._count.tags,
      subtaskCount: subtask._count.children,
    }));

    return {
      ...task,
      children: formattedSubtasks.length > 0 ? formattedSubtasks : undefined,
    };
  }

  /**
   * Validate that a task can have subtasks created under it
   *
   * @param taskId - The task ID to validate
   * @returns True if subtasks can be created, throws otherwise
   * @throws BadRequestException if task already has a parent (is a subtask)
   */
  private async validateSubtaskCreation(taskId: string): Promise<boolean> {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: {
        parent_id: true,
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.parent_id) {
      throw new BadRequestException(
        'Cannot create subtasks under a subtask. Maximum nesting depth is 2 levels.',
      );
    }

    return true;
  }

  /**
   * Get the next position value for a new task in a project
   *
   * @param projectId - The project ID
   * @returns The next position value
   */
  private async getNextPosition(projectId: string): Promise<number> {
    const lastTask = await this.prisma.task.findFirst({
      where: { project_id: projectId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    return lastTask ? lastTask.position + 1 : 0;
  }

  /**
   * Batch create multiple tasks in a single transaction
   *
   * @param userId - The ID of the user creating the tasks
   * @param projectId - The ID of the project to create tasks in
   * @param batchDto - The batch creation DTO containing tasks to create
   * @returns Result of the batch operation with created tasks
   */
  async batchCreateTasks(
    userId: string,
    projectId: string,
    batchDto: BatchCreateTasksDto,
  ): Promise<BatchCreateTasksResultDto> {
    const startTime = Date.now();
    const successful: Array<{
      index: number;
      item: BatchCreateTaskItemDto;
      result: TaskWithIncludes;
    }> = [];
    const errors: Array<{
      index: number;
      item: BatchCreateTaskItemDto;
      error: Error;
      message: string;
    }> = [];

    // Use a transaction to ensure atomicity if requested
    const operation = async () => {
      for (let index = 0; index < batchDto.items.length; index++) {
        const item = batchDto.items[index];
        if (!item) continue;

        try {
          // Create the task - authorisation handled by guard
          const task = await this.prisma.task.create({
            data: {
              title: item.title,
              description: item.description,
              project_id: projectId, // Use the validated projectId from route
              creator_id: userId,
              assignee_id: item.assigneeId,
              status: item.status || 'TODO',
              priority: item.priority || 'MEDIUM',
              due_date: item.dueDate ? new Date(item.dueDate) : undefined,
              parent_id: item.parentId,
              position: await this.getNextPosition(projectId),
            },
            include: {
              assignee: true,
              creator: true,
              project: true,
            },
          });

          successful.push({ index, item, result: task });
        } catch (error: unknown) {
          const errorInstance =
            error instanceof Error ? error : new Error('Failed to create task');
          errors.push({
            index,
            item,
            error: errorInstance,
            message: errorInstance.message,
          });

          if (batchDto.metadata?.stopOnError) {
            break;
          }
        }
      }
    };

    if (batchDto.metadata?.stopOnError) {
      await this.prisma.$transaction(async () => {
        await operation();
        if (errors.length > 0) {
          throw new BadRequestException(
            'Batch operation failed due to errors in one or more tasks',
          );
        }
      });
    } else {
      await operation();
    }

    const executionTimeMs = Date.now() - startTime;
    return BatchUtils.createBatchResult(
      batchDto.items.length,
      successful,
      errors,
      {
        batchId: batchDto.metadata?.batchId,
        executionTimeMs,
        processedAt: new Date(),
      },
    );
  }

  /**
   * Batch update multiple tasks in a single operation
   *
   * @param userId - The ID of the user updating the tasks
   * @param projectId - The ID of the project containing the tasks
   * @param batchDto - The batch update DTO containing updates
   * @returns Result of the batch operation with updated tasks
   */
  async batchUpdateTasks(
    userId: string,
    projectId: string,
    batchDto: BatchUpdateTasksDto,
  ): Promise<BatchUpdateTasksResultDto> {
    const startTime = Date.now();
    const successful: Array<{
      index: number;
      item: BatchUpdateTaskItemDto;
      result: TaskWithIncludes;
    }> = [];
    const errors: Array<{
      index: number;
      item: BatchUpdateTaskItemDto;
      error: Error;
      message: string;
    }> = [];

    const operation = async () => {
      for (let index = 0; index < batchDto.items.length; index++) {
        const item = batchDto.items[index];
        if (!item) continue;

        try {
          // Verify task exists in the specified project - authorisation handled by guard
          const existingTask = await this.prisma.task.findFirst({
            where: {
              id: item.id,
              project_id: projectId, // Ensure task belongs to the validated project
            },
          });

          if (!existingTask) {
            const error = new Error('Task not found in the specified project');
            errors.push({
              index,
              item,
              error,
              message: error.message,
            });
            continue;
          }

          // Build update data object
          const updateData: Partial<{
            title: string;
            description: string;
            assignee_id: string;
            status: TaskStatus;
            priority: Priority;
            due_date: Date | undefined;
            is_archived: boolean;
          }> = {};
          if (item.title !== undefined) updateData.title = item.title;
          if (item.description !== undefined)
            updateData.description = item.description;
          if (item.status !== undefined) updateData.status = item.status;
          if (item.priority !== undefined) updateData.priority = item.priority;
          if (item.assigneeId !== undefined)
            updateData.assignee_id = item.assigneeId;
          if (item.dueDate !== undefined) {
            updateData.due_date = item.dueDate
              ? new Date(item.dueDate)
              : undefined;
          }

          // Update the task
          const task = await this.prisma.task.update({
            where: { id: item.id },
            data: updateData,
            include: {
              assignee: true,
              creator: true,
              project: true,
            },
          });

          successful.push({ index, item, result: task });
        } catch (error: unknown) {
          const errorInstance =
            error instanceof Error ? error : new Error('Failed to update task');
          errors.push({
            index,
            item,
            error: errorInstance,
            message: errorInstance.message,
          });

          if (batchDto.metadata?.stopOnError) {
            break;
          }
        }
      }
    };

    if (batchDto.metadata?.stopOnError) {
      await this.prisma.$transaction(async () => {
        await operation();
        if (errors.length > 0) {
          throw new BadRequestException(
            'Batch operation failed due to errors in one or more tasks',
          );
        }
      });
    } else {
      await operation();
    }

    const executionTimeMs = Date.now() - startTime;
    return BatchUtils.createBatchResult(
      batchDto.items.length,
      successful,
      errors,
      {
        batchId: batchDto.metadata?.batchId,
        executionTimeMs,
        processedAt: new Date(),
      },
    );
  }

  /**
   * Batch delete multiple tasks in a single operation
   *
   * @param userId - The ID of the user deleting the tasks
   * @param projectId - The ID of the project containing the tasks
   * @param batchDto - The batch delete DTO containing task IDs
   * @returns Result of the batch operation
   */
  async batchDeleteTasks(
    userId: string,
    projectId: string,
    batchDto: BatchDeleteTasksDto,
  ): Promise<BatchDeleteTasksResultDto> {
    const startTime = Date.now();
    const successful: Array<{
      index: number;
      item: BatchDeleteTaskItemDto;
      result: string; // Deleted task ID
    }> = [];
    const errors: Array<{
      index: number;
      item: BatchDeleteTaskItemDto;
      error: Error;
      message: string;
    }> = [];

    const operation = async () => {
      for (let index = 0; index < batchDto.items.length; index++) {
        const item = batchDto.items[index];
        if (!item) continue;

        try {
          // Verify task exists in the specified project - authorisation handled by guard
          const existingTask = await this.prisma.task.findFirst({
            where: {
              id: item.id,
              project_id: projectId, // Ensure task belongs to the validated project
            },
          });

          if (!existingTask) {
            const error = new Error('Task not found in the specified project');
            errors.push({
              index,
              item,
              error,
              message: error.message,
            });
            continue;
          }

          // Delete the task (cascades to subtasks, comments, etc.)
          await this.prisma.task.delete({
            where: { id: item.id },
          });

          successful.push({ index, item, result: item.id });
        } catch (error: unknown) {
          const errorInstance =
            error instanceof Error ? error : new Error('Failed to delete task');
          errors.push({
            index,
            item,
            error: errorInstance,
            message: errorInstance.message,
          });

          if (batchDto.metadata?.stopOnError) {
            break;
          }
        }
      }
    };

    if (batchDto.metadata?.stopOnError) {
      await this.prisma.$transaction(async () => {
        await operation();
        if (errors.length > 0) {
          throw new BadRequestException(
            'Batch operation failed due to errors in one or more tasks',
          );
        }
      });
    } else {
      await operation();
    }

    const executionTimeMs = Date.now() - startTime;
    return BatchUtils.createBatchResult(
      batchDto.items.length,
      successful,
      errors,
      {
        batchId: batchDto.metadata?.batchId,
        executionTimeMs,
        processedAt: new Date(),
      },
    );
  }
}
