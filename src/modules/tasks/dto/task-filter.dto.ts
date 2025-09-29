import {
  IsOptional,
  IsEnum,
  IsUUID,
  IsString,
  IsDateString,
  IsBoolean,
  IsArray,
  IsInt,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskStatus, Priority } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriorityArray } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatusArray } from '@common/transformers/task-status.transformer';
import { CursorPaginationDto } from '@common/dto/cursor-pagination.dto';
import { PaginationType } from '@common/interfaces/pagination.interface';
import {
  IsValidTaskSortField,
  IsValidSortOrder,
  IsValidTaskStatusArray,
  IsValidPriorityArray,
} from '@common/decorators/validation.decorator';

/**
 * Sort order enumeration
 */
export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

/**
 * Sortable fields for tasks
 */
export enum TaskSortField {
  CREATED_AT = 'created_at',
  UPDATED_AT = 'updated_at',
  DUE_DATE = 'due_date',
  PRIORITY = 'priority',
  POSITION = 'position',
  TITLE = 'title',
  STATUS = 'status',
  COMPLETED_AT = 'completed_at',
}

/**
 * DTO for filtering tasks with advanced query options
 *
 * Supports multiple filter criteria including status, priority,
 * assignee, dates, tags, and search text. Now includes support
 * for both cursor-based and offset-based pagination.
 *
 * @example
 * // Basic filtering
 * ?status=TODO&priority=HIGH
 *
 * @example
 * // Sorting with filtering
 * ?status=TODO&sort_by=created_at&sort_order=desc
 *
 * @example
 * // Complex filtering with pagination
 * ?status=TODO&priority=HIGH&assigneeId=123&sort_by=priority&sort_order=asc&page=1&limit=10
 *
 * @example
 * // Date range filtering
 * ?created_after=2024-01-01T00:00:00Z&created_before=2024-12-31T23:59:59Z
 *
 * @example
 * // Search with multiple statuses
 * ?search=bug fix&status=TODO&status=IN_PROGRESS
 *
 * Common mistakes to avoid:
 * - Use 'sort_by' not 'sortBy' or 'sort'
 * - Use 'sort_order' not 'sortOrder' or 'order'
 * - Use 'limit' not 'pageSize' or 'perPage'
 * - Use arrays for status/priority: ?status=TODO&status=COMPLETED
 */
export class TaskFilterDto extends CursorPaginationDto {
  @ApiPropertyOptional({
    description:
      'Search text to match against title and description. Case-insensitive partial matching. ' +
      'Note: Use "search" not "q", "query", "keyword", or "filter".',
    example: 'bug fix',
    examples: {
      simple: {
        summary: 'Simple text search',
        description: 'Search for tasks containing specific words',
        value: 'bug fix',
      },
      phrase: {
        summary: 'Phrase search',
        description: 'Search for exact phrases',
        value: 'authentication error',
      },
      partial: {
        summary: 'Partial word matching',
        description: 'Search works with partial words',
        value: 'auth',
      },
    },
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('search') })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by task status (case-insensitive, can be multiple)',
    enum: TaskStatus,
    isArray: true,
    example: [TaskStatus.TODO, TaskStatus.IN_PROGRESS],
    examples: {
      single: {
        summary: 'Single status',
        description: 'Filter by a single status',
        value: [TaskStatus.TODO],
      },
      multiple: {
        summary: 'Multiple statuses',
        description: 'Filter by multiple statuses',
        value: [TaskStatus.TODO, TaskStatus.IN_PROGRESS],
      },
      aliases: {
        summary: 'Using aliases',
        description: 'You can use "DONE" as an alias for "COMPLETED"',
        value: [TaskStatus.TODO, 'DONE'],
      },
    },
  })
  @IsOptional()
  @IsArray()
  @NormaliseTaskStatusArray()
  @IsEnum(TaskStatus, { each: true })
  status?: TaskStatus[];

  @ApiPropertyOptional({
    description:
      'Filter by priority levels (case-insensitive, can be multiple)',
    enum: Priority,
    isArray: true,
    example: [Priority.HIGH, Priority.URGENT],
    examples: {
      single: {
        summary: 'Single priority',
        description: 'Filter by a single priority level',
        value: [Priority.HIGH],
      },
      multiple: {
        summary: 'Multiple priorities',
        description: 'Filter by multiple priority levels',
        value: [Priority.HIGH, Priority.URGENT],
      },
      aliases: {
        summary: 'Using common aliases',
        description:
          'Common terms like "critical", "important", "normal", "minor" are supported',
        value: [Priority.URGENT, Priority.MEDIUM],
      },
    },
  })
  @IsOptional()
  @IsArray()
  @NormalisePriorityArray()
  @IsEnum(Priority, { each: true })
  priority?: Priority[];

  @ApiPropertyOptional({
    description:
      'Filter by assignee user ID (UUID v4 format). ' +
      'Note: Use "assigneeId" not "assignee", "assigned", "assignedTo", or "assigned_to".',
    example: '550e8400-e29b-41d4-a716-446655440000',
    examples: {
      specific: {
        summary: 'Filter by specific assignee',
        description: 'Show tasks assigned to a specific user',
        value: '550e8400-e29b-41d4-a716-446655440000',
      },
      combined: {
        summary: 'Combine with unassigned filter',
        description: 'Use with "unassigned=true" for tasks with no assignee',
        value: '550e8400-e29b-41d4-a716-446655440000',
      },
    },
  })
  @IsOptional()
  @IsUUID(4)
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Filter by creator user ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4)
  creatorId?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks with no assignee',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  unassigned?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by tag IDs (tasks must have all specified tags)',
    isArray: true,
    example: ['tag-uuid-1', 'tag-uuid-2'],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  @Transform(({ value }: { value: unknown }): unknown[] =>
    Array.isArray(value) ? value : [value],
  )
  tagIds?: string[];

  @ApiPropertyOptional({
    description:
      'Filter tasks created after this date (ISO 8601 format). ' +
      'Note: Use "created_after" not "createdAt", "created", or "createdAfter".',
    example: '2024-01-01T00:00:00Z',
    examples: {
      startOfDay: {
        summary: 'Start of day',
        description: 'Tasks created from beginning of specified date',
        value: '2024-01-01T00:00:00Z',
      },
      lastWeek: {
        summary: 'Last week',
        description: 'Tasks created in the last week',
        value: '2024-01-15T00:00:00Z',
      },
      withBefore: {
        summary: 'Date range',
        description: 'Combine with created_before for date ranges',
        value: '2024-01-01T00:00:00Z',
      },
    },
  })
  @IsOptional()
  @IsDateString()
  created_after?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks created before this date',
    example: '2024-12-31T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  created_before?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks with due date after this date',
    example: '2024-01-01T00:00:00Z',
  })
  @IsOptional()
  @IsDateString()
  due_after?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks with due date before this date',
    example: '2024-12-31T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  due_before?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks completed after this date',
    example: '2024-01-01T00:00:00Z',
  })
  @IsOptional()
  @IsDateString()
  completed_after?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks completed before this date',
    example: '2024-12-31T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  completed_before?: string;

  @ApiPropertyOptional({
    description: 'Filter overdue tasks (due_date < now and not completed)',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  overdue?: boolean;

  @ApiPropertyOptional({
    description: 'Filter tasks due today',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  due_today?: boolean;

  @ApiPropertyOptional({
    description: 'Filter tasks due this week',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  due_this_week?: boolean;

  @ApiPropertyOptional({
    description: 'Include archived tasks',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  include_archived?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by recurring pattern ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4)
  recurringPatternId?: string;

  @ApiPropertyOptional({
    description: 'Filter by parent task ID (for subtasks)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4)
  parentId?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks that have subtasks',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  has_subtasks?: boolean;

  @ApiPropertyOptional({
    description: 'Filter to show only root tasks (no parent)',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  is_root_task?: boolean;

  @ApiPropertyOptional({
    description: 'Include subtasks in the response',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  include_subtasks?: boolean;

  @ApiPropertyOptional({
    description: 'Field to sort by',
    enum: TaskSortField,
    default: TaskSortField.POSITION,
    examples: {
      createdDate: {
        summary: 'Sort by creation date',
        description: 'Sort tasks by when they were created',
        value: TaskSortField.CREATED_AT,
      },
      priority: {
        summary: 'Sort by priority',
        description: 'Sort tasks by priority level',
        value: TaskSortField.PRIORITY,
      },
      dueDate: {
        summary: 'Sort by due date',
        description: 'Sort tasks by due date',
        value: TaskSortField.DUE_DATE,
      },
      title: {
        summary: 'Sort alphabetically',
        description: 'Sort tasks alphabetically by title',
        value: TaskSortField.TITLE,
      },
    },
  })
  @IsOptional()
  @IsEnum(TaskSortField)
  sort_by?: TaskSortField = TaskSortField.POSITION;

  @ApiPropertyOptional({
    description: 'Sort order',
    enum: SortOrder,
    default: SortOrder.ASC,
    examples: {
      ascending: {
        summary: 'Ascending order',
        description: 'Sort from lowest to highest (A-Z, 1-9, oldest to newest)',
        value: SortOrder.ASC,
      },
      descending: {
        summary: 'Descending order',
        description: 'Sort from highest to lowest (Z-A, 9-1, newest to oldest)',
        value: SortOrder.DESC,
      },
    },
  })
  @IsOptional()
  @IsEnum(SortOrder)
  sort_order?: SortOrder = SortOrder.ASC;
}
