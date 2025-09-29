import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TaskFilterDto, TaskSortField, SortOrder } from '../dto';
import {
  CursorUtils,
  CursorDirection,
  CursorData,
} from '@common/pagination/cursor.utils';
import { PaginationType } from '@common/interfaces/pagination.interface';

/**
 * Service for building complex Prisma queries for task filtering
 *
 * Handles the construction of WHERE clauses, sorting, and pagination
 * for advanced task filtering operations.
 */
@Injectable()
export class TaskQueryBuilderService {
  /**
   * Build the WHERE clause for filtering tasks
   *
   * @param projectId - The project ID to filter by
   * @param filters - The filter criteria
   * @returns Prisma WHERE clause
   */
  buildWhereClause(
    projectId: string,
    filters: TaskFilterDto,
  ): Prisma.TaskWhereInput {
    const where: Prisma.TaskWhereInput = {
      project_id: projectId,
    };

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
    } else if (filters.unassigned) {
      where.assignee_id = null;
    }

    // Creator filter
    if (filters.creatorId) {
      where.creator_id = filters.creatorId;
    }

    // Tag filters (tasks must have all specified tags)
    if (filters.tagIds && filters.tagIds.length > 0) {
      where.tags = {
        every: {
          tag_id: { in: filters.tagIds },
        },
      };
    }

    // Created date filters
    if (filters.created_after || filters.created_before) {
      where.created_at = {};
      if (filters.created_after) {
        where.created_at.gte = new Date(filters.created_after);
      }
      if (filters.created_before) {
        where.created_at.lte = new Date(filters.created_before);
      }
    }

    // Due date filters
    if (filters.due_after || filters.due_before) {
      where.due_date = {};
      if (filters.due_after) {
        where.due_date.gte = new Date(filters.due_after);
      }
      if (filters.due_before) {
        where.due_date.lte = new Date(filters.due_before);
      }
    }

    // Completed date filters
    if (filters.completed_after || filters.completed_before) {
      where.completed_at = {};
      if (filters.completed_after) {
        where.completed_at.gte = new Date(filters.completed_after);
      }
      if (filters.completed_before) {
        where.completed_at.lte = new Date(filters.completed_before);
      }
    }

    // Special date filters
    const now = new Date();

    if (filters.overdue) {
      where.AND = [{ due_date: { lt: now } }, { status: { not: 'COMPLETED' } }];
    }

    if (filters.due_today) {
      const startOfDay = new Date(now.setHours(0, 0, 0, 0));
      const endOfDay = new Date(now.setHours(23, 59, 59, 999));
      where.due_date = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    if (filters.due_this_week) {
      const startOfWeek = this.getStartOfWeek(now);
      const endOfWeek = this.getEndOfWeek(now);
      where.due_date = {
        gte: startOfWeek,
        lte: endOfWeek,
      };
    }

    // Recurring pattern filter
    if (filters.recurringPatternId) {
      where.recurring_pattern_id = filters.recurringPatternId;
    }

    // Parent task filter (for subtasks)
    if (filters.parentId) {
      where.parent_id = filters.parentId;
    }

    // Filter for tasks that have subtasks
    if (filters.has_subtasks === true) {
      where.children = {
        some: {},
      };
    }

    // Filter for root tasks only (no parent)
    if (filters.is_root_task === true) {
      where.parent_id = null;
    }

    return where;
  }

  /**
   * Build the ORDER BY clause for sorting tasks
   *
   * @param sortField - The field to sort by
   * @param sortOrder - The sort order (asc/desc)
   * @returns Prisma ORDER BY clause
   */
  buildOrderByClause(
    sortField: TaskSortField = TaskSortField.POSITION,
    sortOrder: SortOrder = SortOrder.ASC,
  ): Prisma.TaskOrderByWithRelationInput {
    const orderBy: Prisma.TaskOrderByWithRelationInput = {};

    switch (sortField) {
      case TaskSortField.CREATED_AT:
        orderBy.created_at = sortOrder;
        break;
      case TaskSortField.UPDATED_AT:
        orderBy.updated_at = sortOrder;
        break;
      case TaskSortField.DUE_DATE:
        orderBy.due_date = sortOrder;
        break;
      case TaskSortField.PRIORITY:
        // Custom priority ordering: URGENT > HIGH > MEDIUM > LOW
        return {
          priority: sortOrder === SortOrder.DESC ? 'desc' : 'asc',
        };
      case TaskSortField.POSITION:
        orderBy.position = sortOrder;
        break;
      case TaskSortField.TITLE:
        orderBy.title = sortOrder;
        break;
      case TaskSortField.STATUS:
        // Custom status ordering: TODO > IN_PROGRESS > IN_REVIEW > COMPLETED
        return {
          status: sortOrder === SortOrder.DESC ? 'desc' : 'asc',
        };
      case TaskSortField.COMPLETED_AT:
        orderBy.completed_at = sortOrder;
        break;
      default:
        orderBy.position = sortOrder;
    }

    return orderBy;
  }

  /**
   * Build pagination parameters
   *
   * @param page - Page number (1-based)
   * @param limit - Items per page
   * @returns Prisma pagination parameters
   */
  buildPaginationParams(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    return {
      skip,
      take: limit,
    };
  }

  /**
   * Calculate pagination metadata
   *
   * @param total - Total number of items
   * @param page - Current page
   * @param limit - Items per page
   * @returns Pagination metadata
   */
  calculatePaginationMeta(total: number, page: number, limit: number) {
    const totalPages = Math.ceil(total / limit);
    return {
      page,
      limit,
      total,
      total_pages: totalPages,
      has_next: page < totalPages,
      has_previous: page > 1,
    };
  }

  /**
   * Build the complete Prisma query options
   *
   * @param projectId - The project ID
   * @param filters - Filter criteria
   * @returns Complete Prisma query options
   */
  buildQueryOptions(projectId: string, filters: TaskFilterDto) {
    const where = this.buildWhereClause(projectId, filters);
    const orderBy = this.buildOrderByClause(
      filters.sort_by,
      filters.sort_order,
    );
    const pagination = this.buildPaginationParams(filters.page, filters.limit);

    return {
      where,
      orderBy,
      ...pagination,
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
    };
  }

  /**
   * Get filters applied summary for response
   *
   * @param filters - The applied filters
   * @returns Summary of applied filters
   */
  getAppliedFiltersSummary(filters: TaskFilterDto): Record<string, unknown> {
    const applied: Record<string, unknown> = {};

    if (filters.search) applied.search = filters.search;
    if (filters.status?.length) applied.status = filters.status;
    if (filters.priority?.length) applied.priority = filters.priority;
    if (filters.assigneeId) applied.assigneeId = filters.assigneeId;
    if (filters.creatorId) applied.creatorId = filters.creatorId;
    if (filters.unassigned) applied.unassigned = filters.unassigned;
    if (filters.tagIds?.length) applied.tagIds = filters.tagIds;
    if (filters.created_after) applied.created_after = filters.created_after;
    if (filters.created_before) applied.created_before = filters.created_before;
    if (filters.due_after) applied.due_after = filters.due_after;
    if (filters.due_before) applied.due_before = filters.due_before;
    if (filters.completed_after)
      applied.completed_after = filters.completed_after;
    if (filters.completed_before)
      applied.completed_before = filters.completed_before;
    if (filters.overdue) applied.overdue = filters.overdue;
    if (filters.due_today) applied.due_today = filters.due_today;
    if (filters.due_this_week) applied.due_this_week = filters.due_this_week;
    if (filters.include_archived)
      applied.include_archived = filters.include_archived;
    if (filters.recurringPatternId)
      applied.recurringPatternId = filters.recurringPatternId;

    return applied;
  }

  /**
   * Helper: Get start of the week (Monday)
   */
  private getStartOfWeek(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust for Sunday
    return new Date(d.setDate(diff));
  }

  /**
   * Helper: Get end of the week (Sunday)
   */
  private getEndOfWeek(date: Date): Date {
    const startOfWeek = this.getStartOfWeek(date);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(endOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);
    return endOfWeek;
  }

  /**
   * Build WHERE clause for cursor-based pagination
   *
   * @param cursor - The cursor string
   * @param sortField - Field to sort by
   * @param direction - Pagination direction
   * @returns Prisma WHERE clause for cursor
   */
  buildCursorWhereClause(
    cursor: string,
    sortField: TaskSortField = TaskSortField.POSITION,
    direction: CursorDirection = CursorDirection.FORWARD,
  ): Prisma.TaskWhereInput {
    const cursorData = CursorUtils.decodeCursor(cursor);
    const isForward = direction === CursorDirection.FORWARD;

    // Build condition based on sort field
    switch (sortField) {
      case TaskSortField.CREATED_AT:
        return this.buildTimestampCursorCondition(
          cursorData,
          'created_at',
          isForward,
        );

      case TaskSortField.UPDATED_AT:
        return this.buildTimestampCursorCondition(
          cursorData,
          'updated_at',
          isForward,
        );

      case TaskSortField.DUE_DATE:
        return this.buildTimestampCursorCondition(
          cursorData,
          'due_date',
          isForward,
        );

      case TaskSortField.COMPLETED_AT:
        return this.buildTimestampCursorCondition(
          cursorData,
          'completed_at',
          isForward,
        );

      case TaskSortField.POSITION:
        return this.buildPositionCursorCondition(cursorData, isForward);

      case TaskSortField.TITLE:
        return this.buildStringCursorCondition(cursorData, 'title', isForward);

      case TaskSortField.PRIORITY:
      case TaskSortField.STATUS:
        // For enum fields, use ID-based cursor
        return {
          id: { [isForward ? 'gt' : 'lt']: cursorData.id },
        };

      default:
        // Fallback to ID-based cursor
        return {
          id: { [isForward ? 'gt' : 'lt']: cursorData.id },
        };
    }
  }

  /**
   * Build cursor condition for timestamp fields
   */
  private buildTimestampCursorCondition(
    cursorData: CursorData,
    field: string,
    isForward: boolean,
  ): Prisma.TaskWhereInput {
    const operator = isForward ? 'gt' : 'lt';

    if (!cursorData.timestamp) {
      // Fallback to ID-based cursor
      return { id: { [operator]: cursorData.id } };
    }

    // Composite cursor for stable ordering
    return {
      OR: [
        {
          [field]: {
            [operator]: new Date(cursorData.timestamp),
          },
        },
        {
          [field]: new Date(cursorData.timestamp),
          id: { [operator]: cursorData.id },
        },
      ],
    };
  }

  /**
   * Build cursor condition for position field
   */
  private buildPositionCursorCondition(
    cursorData: CursorData,
    isForward: boolean,
  ): Prisma.TaskWhereInput {
    const operator = isForward ? 'gt' : 'lt';

    // Position is stored as additional metadata in cursor
    const { position } = cursorData as any;

    if (position !== undefined) {
      return {
        OR: [
          {
            position: { [operator]: position },
          },
          {
            position,
            id: { [operator]: cursorData.id },
          },
        ],
      };
    }

    // Fallback to ID-based cursor
    return { id: { [operator]: cursorData.id } };
  }

  /**
   * Build cursor condition for string fields
   */
  private buildStringCursorCondition(
    cursorData: CursorData,
    field: string,
    isForward: boolean,
  ): Prisma.TaskWhereInput {
    const operator = isForward ? 'gt' : 'lt';

    // String value is stored as additional metadata in cursor
    const value = (cursorData as any)[field];

    if (value !== undefined) {
      return {
        OR: [
          {
            [field]: { [operator]: value },
          },
          {
            [field]: value,
            id: { [operator]: cursorData.id },
          },
        ],
      };
    }

    // Fallback to ID-based cursor
    return { id: { [operator]: cursorData.id } };
  }

  /**
   * Build pagination parameters for cursor-based pagination
   *
   * @param limit - Number of items to fetch
   * @param direction - Pagination direction
   * @returns Prisma pagination parameters
   */
  buildCursorPaginationParams(
    limit: number = 20,
    direction: CursorDirection = CursorDirection.FORWARD,
  ) {
    // Fetch one extra to determine if there are more pages
    const take =
      direction === CursorDirection.FORWARD ? limit + 1 : -(limit + 1);

    return {
      take,
    };
  }

  /**
   * Extract cursor from a task for pagination
   *
   * @param task - The task to extract cursor from
   * @param sortField - Field being sorted by
   * @returns Encoded cursor string
   */
  extractTaskCursor(
    task: any,
    sortField: TaskSortField = TaskSortField.POSITION,
  ): string {
    const cursorData: any = {
      id: task.id,
    };

    // Add field-specific data to cursor
    switch (sortField) {
      case TaskSortField.CREATED_AT:
        cursorData.timestamp = task.created_at?.toISOString();
        break;

      case TaskSortField.UPDATED_AT:
        cursorData.timestamp = task.updated_at?.toISOString();
        break;

      case TaskSortField.DUE_DATE:
        cursorData.timestamp = task.due_date?.toISOString();
        break;

      case TaskSortField.COMPLETED_AT:
        cursorData.timestamp = task.completed_at?.toISOString();
        break;

      case TaskSortField.POSITION:
        cursorData.position = task.position;
        break;

      case TaskSortField.TITLE:
        cursorData.title = task.title;
        break;

      default:
        // For other fields, just use ID
        break;
    }

    cursorData.sortField = sortField;
    cursorData.sortOrder = 'asc'; // Default, can be made configurable

    return CursorUtils.encodeCursor(cursorData);
  }

  /**
   * Build complete query options with cursor pagination
   *
   * @param projectId - The project ID
   * @param filters - Filter criteria including cursor
   * @returns Complete Prisma query options
   */
  buildCursorQueryOptions(projectId: string, filters: TaskFilterDto) {
    const baseWhere = this.buildWhereClause(projectId, filters);
    let where = baseWhere;

    // Add cursor condition if provided
    if (filters.cursor) {
      const cursorWhere = this.buildCursorWhereClause(
        filters.cursor,
        filters.sort_by,
        CursorDirection.FORWARD,
      );

      // Merge cursor condition with base filters
      where = {
        AND: [baseWhere, cursorWhere],
      };
    }

    const orderBy = this.buildOrderByClause(
      filters.sort_by,
      filters.sort_order,
    );

    const pagination = filters.cursor
      ? this.buildCursorPaginationParams(filters.limit)
      : this.buildPaginationParams(filters.page, filters.limit);

    return {
      where,
      orderBy,
      ...pagination,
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
    };
  }
}
