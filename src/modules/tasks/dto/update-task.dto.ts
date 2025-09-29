import { ApiPropertyOptional } from '@nestjs/swagger';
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
import { TaskStatus, Priority } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';

/**
 * DTO for updating an existing task
 *
 * All fields are optional to support partial updates.
 * Validates provided fields with the same rules as creation.
 */
export class UpdateTaskDto {
  /**
   * Task title (optional)
   *
   * Must be between 1 and 200 characters if provided.
   */
  @ApiPropertyOptional({
    description: 'Task title',
    example: 'Implement user authentication system',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.TITLE })
  @Length(1, 200, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('title', 1, 200),
  })
  title?: string;

  /**
   * Task description (optional)
   *
   * Can be updated to provide additional details or modifications.
   */
  @ApiPropertyOptional({
    description: 'Task description',
    example:
      'Create a comprehensive authentication system with JWT tokens, password hashing, and user session management',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.DESCRIPTION })
  @Length(0, 2000, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('description', 0, 2000),
  })
  description?: string;

  /**
   * Task status (optional)
   *
   * Updates the current status of the task in the workflow.
   * Accepts status values in any case (e.g., 'todo', 'TODO', 'Todo')
   * and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Task status (case-insensitive)',
    enum: TaskStatus,
    example: 'IN_PROGRESS',
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, {
    message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS,
  })
  status?: TaskStatus;

  /**
   * Task priority level (optional)
   *
   * Updates the urgency and importance of the task.
   * Accepts priority values in any case (e.g., 'high', 'HIGH', 'High')
   * and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Task priority level (case-insensitive)',
    enum: Priority,
    example: 'HIGH',
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, {
    message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY,
  })
  priority?: Priority;

  /**
   * Task due date (optional)
   *
   * ISO 8601 formatted date string. Can be set to null to remove due date.
   */
  @ApiPropertyOptional({
    description: 'Task due date in ISO 8601 format',
    example: '2024-02-15T23:59:59.000Z',
    nullable: true,
  })
  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  /**
   * Task assignee ID (optional)
   *
   * UUID of the user to assign this task to.
   * Can be set to null to unassign the task.
   */
  @ApiPropertyOptional({
    description: 'UUID of the user to assign this task to',
    example: '550e8400-e29b-41d4-a716-446655440000',
    nullable: true,
  })
  @IsOptional()
  @IsUUID(4, {
    message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId'),
  })
  assigneeId?: string | null;

  /**
   * Task position for ordering (optional)
   *
   * Updates the position for drag-and-drop ordering.
   */
  @ApiPropertyOptional({
    description: 'Task position for ordering within the project',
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
