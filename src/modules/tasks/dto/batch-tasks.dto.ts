import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  IsEnum,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

import { BatchRequestDto, BatchResultDto } from '@common/decorators';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';
import { TaskStatus, Priority } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';

/**
 * DTO for batch task creation
 */
export class BatchCreateTaskItemDto {
  @ApiProperty({
    description: 'Task title',
    example: 'Review documentation',
  })
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.TITLE })
  title!: string;

  @ApiPropertyOptional({
    description: 'Task description',
    example: 'Review the API documentation for accuracy',
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.DESCRIPTION })
  description?: string;

  @ApiPropertyOptional({
    description: 'Task assignee user ID (stored as assignee_id in database)',
    example: '660e8400-e29b-41d4-a716-446655440001',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId') })
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Task status (case-insensitive)',
    enum: TaskStatus,
    example: TaskStatus.TODO,
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, { message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS })
  status?: TaskStatus;

  @ApiPropertyOptional({
    description: 'Task priority (case-insensitive)',
    enum: Priority,
    example: Priority.MEDIUM,
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
  priority?: Priority;

  @ApiPropertyOptional({
    description: 'Due date for the task (stored as due_date in database)',
    example: '2024-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.DATE('dueDate') })
  dueDate?: string;

  @ApiPropertyOptional({
    description:
      'Parent task ID for subtasks (stored as parent_id in database)',
    example: '770e8400-e29b-41d4-a716-446655440002',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('parentId') })
  parentId?: string;
}

/**
 * DTO for batch task creation request
 */
export class BatchCreateTasksDto
  implements BatchRequestDto<BatchCreateTaskItemDto>
{
  @ApiProperty({
    description: 'Array of tasks to create. NOTE: Use "items", not "tasks"',
    type: [BatchCreateTaskItemDto],
    examples: {
      simple: {
        value: [{ title: 'Task 1', priority: 'HIGH' }],
        summary: 'Single task in items array',
      },
      multiple: {
        value: [
          { title: 'Task 1', priority: 'HIGH', status: 'TODO' },
          {
            title: 'Task 2',
            priority: 'MEDIUM',
            assigneeId: '550e8400-e29b-41d4-a716-446655440001',
          },
        ],
        summary: 'Multiple tasks with different properties',
      },
    },
  })
  @IsArray({ message: VALIDATION_MESSAGES.FIELD.ARRAY('items') })
  @ValidateNested({ each: true })
  @Type(() => BatchCreateTaskItemDto)
  items!: BatchCreateTaskItemDto[];

  @ApiPropertyOptional({
    description: 'Batch operation metadata',
    type: 'object',
    properties: {
      batchId: { type: 'string', example: 'batch_1234567890_abc' },
      description: { type: 'string', example: 'Creating tasks for Q1 2024' },
      stopOnError: { type: 'boolean', example: false },
    },
  })
  @IsOptional()
  metadata?: {
    batchId?: string;
    description?: string;
    stopOnError?: boolean;
  };
}

/**
 * DTO for batch task updates
 */
export class BatchUpdateTaskItemDto {
  @ApiProperty({
    description: 'Task ID to update',
    example: '880e8400-e29b-41d4-a716-446655440003',
  })
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('id') })
  id!: string;

  @ApiPropertyOptional({
    description: 'Task title',
    example: 'Updated task title',
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.TITLE })
  title?: string;

  @ApiPropertyOptional({
    description: 'Task description',
    example: 'Updated task description',
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.DESCRIPTION })
  description?: string;

  @ApiPropertyOptional({
    description: 'Task assignee user ID (stored as assignee_id in database)',
    example: '660e8400-e29b-41d4-a716-446655440001',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId') })
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Task status (case-insensitive)',
    enum: TaskStatus,
    example: TaskStatus.IN_PROGRESS,
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, { message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS })
  status?: TaskStatus;

  @ApiPropertyOptional({
    description: 'Task priority (case-insensitive)',
    enum: Priority,
    example: Priority.HIGH,
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
  priority?: Priority;

  @ApiPropertyOptional({
    description: 'Due date for the task (stored as due_date in database)',
    example: '2024-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.DATE('dueDate') })
  dueDate?: string;

  @ApiPropertyOptional({
    description:
      'Whether the task is archived (stored as is_archived in database)',
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('isArchived') })
  isArchived?: boolean;
}

/**
 * DTO for batch task updates request
 */
export class BatchUpdateTasksDto
  implements BatchRequestDto<BatchUpdateTaskItemDto>
{
  @ApiProperty({
    description: 'Array of tasks to update',
    type: [BatchUpdateTaskItemDto],
  })
  @IsArray({ message: VALIDATION_MESSAGES.FIELD.ARRAY('items') })
  @ValidateNested({ each: true })
  @Type(() => BatchUpdateTaskItemDto)
  items!: BatchUpdateTaskItemDto[];

  @ApiPropertyOptional({
    description: 'Batch operation metadata',
  })
  @IsOptional()
  metadata?: {
    batchId?: string;
    description?: string;
    stopOnError?: boolean;
  };
}

/**
 * DTO for batch task deletion
 */
export class BatchDeleteTaskItemDto {
  @ApiProperty({
    description: 'Task ID to delete',
    example: '990e8400-e29b-41d4-a716-446655440004',
  })
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('id') })
  id!: string;

  @ApiPropertyOptional({
    description:
      'Whether to perform hard delete (permanent) or soft delete (archive)',
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('hardDelete') })
  hardDelete?: boolean;
}

/**
 * DTO for batch task deletion request
 */
export class BatchDeleteTasksDto
  implements BatchRequestDto<BatchDeleteTaskItemDto>
{
  @ApiProperty({
    description: 'Array of task IDs to delete',
    type: [BatchDeleteTaskItemDto],
  })
  @IsArray({ message: VALIDATION_MESSAGES.FIELD.ARRAY('items') })
  @ValidateNested({ each: true })
  @Type(() => BatchDeleteTaskItemDto)
  items!: BatchDeleteTaskItemDto[];

  @ApiPropertyOptional({
    description: 'Batch operation metadata',
  })
  @IsOptional()
  metadata?: {
    batchId?: string;
    description?: string;
    stopOnError?: boolean;
  };
}

/**
 * Type aliases for batch result DTOs
 */
export type BatchCreateTasksResultDto = BatchResultDto<
  BatchCreateTaskItemDto,
  Error
>;
export type BatchUpdateTasksResultDto = BatchResultDto<
  BatchUpdateTaskItemDto,
  Error
>;
export type BatchDeleteTasksResultDto = BatchResultDto<
  BatchDeleteTaskItemDto,
  Error
>;
