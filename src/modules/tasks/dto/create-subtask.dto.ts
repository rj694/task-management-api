import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  Length,
  IsNumber,
  Min,
} from 'class-validator';
import { Priority, TaskStatus } from '@prisma/client';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';

/**
 * DTO for creating a subtask under a parent task
 *
 * Subtasks inherit the project from their parent and cannot be moved
 * to a different project. Maximum nesting depth is 2 levels.
 */
export class CreateSubtaskDto {
  /**
   * Subtask title
   *
   * Must be between 1 and 200 characters and contain meaningful content.
   */
  @ApiProperty({
    description: 'Subtask title',
    example: 'Write unit tests for authentication',
    minLength: 1,
    maxLength: 200,
  })
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.TITLE })
  @Length(1, 200, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('title', 1, 200),
  })
  title!: string;

  /**
   * Subtask description (optional)
   *
   * Provides additional details about the subtask requirements and context.
   */
  @ApiPropertyOptional({
    description: 'Subtask description',
    example:
      'Create comprehensive unit tests covering all authentication scenarios',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.DESCRIPTION })
  @Length(0, 2000, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('description', 2000),
  })
  description?: string;

  /**
   * Subtask priority level
   *
   * Determines the urgency and importance of the subtask.
   * Accepts priority values in any case (e.g., 'medium', 'MEDIUM', 'Medium')
   * and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Subtask priority level (case-insensitive)',
    enum: Priority,
    example: 'MEDIUM',
    default: 'MEDIUM',
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, {
    message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY,
  })
  priority?: Priority;

  /**
   * Subtask status
   *
   * Determines the current state of the subtask.
   * Accepts status values in any case (e.g., 'todo', 'TODO', 'Todo')
   * and normalises them to uppercase. If not specified, defaults to TODO.
   */
  @ApiPropertyOptional({
    description: 'Subtask status (case-insensitive)',
    enum: TaskStatus,
    example: 'TODO',
    default: 'TODO',
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, {
    message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS,
  })
  status?: TaskStatus;

  /**
   * Subtask due date (optional)
   *
   * ISO 8601 formatted date string indicating when the subtask should be completed.
   * **Note:** This field uses camelCase naming for the API layer and is automatically
   * transformed to snake_case (`due_date`) when stored in the database.
   */
  @ApiPropertyOptional({
    description:
      'Subtask due date in ISO 8601 format (stored as due_date in database)',
    example: '2024-02-15T23:59:59.000Z',
  })
  @IsOptional()
  @IsDateString(
    {},
    {
      message: VALIDATION_MESSAGES.FIELD.DATE('dueDate'),
    },
  )
  dueDate?: string;

  /**
   * Subtask assignee ID (optional)
   *
   * UUID of the user who should be assigned to this subtask.
   * Must be a project member. Can be different from parent task assignee.
   * **Note:** This field uses camelCase naming for the API layer and is automatically
   * transformed to snake_case (`assignee_id`) when stored in the database.
   */
  @ApiPropertyOptional({
    description:
      'UUID of the user to assign this subtask to (stored as assignee_id in database)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4, {
    message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId'),
  })
  assigneeId?: string;

  /**
   * Subtask position for ordering (optional)
   *
   * Used for ordering within the parent task's subtasks.
   * Position is scoped to the parent task.
   */
  @ApiPropertyOptional({
    description: 'Subtask position for ordering within the parent task',
    example: 1.5,
    minimum: 0,
  })
  @IsOptional()
  @IsNumber(
    {},
    {
      message: VALIDATION_MESSAGES.FIELD.NUMBER('position'),
    },
  )
  @Min(0, {
    message: VALIDATION_MESSAGES.FIELD.MIN('position', 0),
  })
  position?: number;
}
