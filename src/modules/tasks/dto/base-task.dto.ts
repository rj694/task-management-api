import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  Length,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  IsNumber,
  Min,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';
import { Priority, TaskStatus } from '@prisma/client';
import {
  VALIDATION_MESSAGES,
  ENTITY_VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';
import { IsSafeText } from '../../../common/decorators/validation.decorator';

/**
 * Base Data Transfer Object for task creation
 *
 * **🎯 Purpose:** This base DTO contains all common fields shared between
 * different task creation scenarios, excluding project-specific validation logic.
 *
 * **🏗️ Architecture:** This class serves as the foundation for:
 * - {@link CreateTaskDto} - for project-scoped endpoints (projectId in URL)
 * - {@link CreateTaskWithProjectDto} - for flat endpoints (projectId in body)
 *
 * **✨ Key Features:**
 * - Contains all common task fields with proper validation
 * - Supports case-insensitive priority and status values
 * - Comprehensive field validation with helpful error messages
 * - TypeScript strict mode compatible
 *
 * **🔧 Design Pattern:** This follows the composition over inheritance principle,
 * allowing child classes to add their specific projectId validation requirements
 * without decorator conflicts.
 *
 * @see {@link CreateTaskDto} for project-scoped task creation
 * @see {@link CreateTaskWithProjectDto} for flat endpoint task creation
 */
export abstract class BaseTaskDto {
  /**
   * Task title
   *
   * Must be between 1 and 200 characters and contain meaningful content.
   */
  @ApiProperty({
    description: 'Task title',
    example: 'Implement user authentication system',
    minLength: 1,
    maxLength: 200,
  })
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TASK.TITLE })
  @Length(1, 200, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('title', 1, 200),
  })
  @IsSafeText({
    message: 'Task title contains potentially unsafe content',
  })
  title!: string;

  /**
   * Task description (optional)
   *
   * Provides additional details about the task requirements and context.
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
  @IsSafeText({
    message: 'Task description contains potentially unsafe content',
  })
  description?: string;

  /**
   * Task priority level
   *
   * Determines the urgency and importance of the task. Accepts priority values
   * in any case (e.g., 'high', 'HIGH', 'High') and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Task priority level (case-insensitive)',
    enum: Priority,
    example: 'HIGH',
    default: 'MEDIUM',
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, {
    message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY,
  })
  priority?: Priority;

  /**
   * Task status
   *
   * Determines the current state of the task. Accepts status values
   * in any case (e.g., 'todo', 'TODO', 'Todo') and normalises them to uppercase.
   * If not specified, defaults to TODO.
   */
  @ApiPropertyOptional({
    description: 'Task status (case-insensitive)',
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
   * Task due date (optional)
   *
   * ISO 8601 formatted date string indicating when the task should be completed.
   * **Note:** This field uses camelCase naming for the API layer and is automatically
   * transformed to snake_case (`due_date`) when stored in the database.
   */
  @ApiPropertyOptional({
    description:
      'Task due date in ISO 8601 format (stored as due_date in database)',
    example: '2024-02-15T23:59:59.000Z',
  })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  /**
   * Task assignee ID (optional)
   *
   * UUID of the user who should be assigned to this task.
   * Must be a project member.
   * **Note:** This field uses camelCase naming for the API layer and is automatically
   * transformed to snake_case (`assignee_id`) when stored in the database.
   */
  @ApiPropertyOptional({
    description:
      'UUID of the user to assign this task to (stored as assignee_id in database)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4, {
    message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId'),
  })
  assigneeId?: string;

  /**
   * Task position for ordering (optional)
   *
   * Used for drag-and-drop ordering within the project.
   * Defaults to 0 if not specified.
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

  /**
   * Task dependency IDs (optional)
   *
   * Array of task IDs that must be completed before this task can be completed.
   * All dependencies must be in the same project.
   */
  @ApiPropertyOptional({
    description: 'Array of task IDs that this task depends on',
    example: [
      '550e8400-e29b-41d4-a716-446655440001',
      '550e8400-e29b-41d4-a716-446655440002',
    ],
    type: [String],
  })
  @IsOptional()
  @IsArray({ message: VALIDATION_MESSAGES.FIELD.ARRAY('dependencyIds') })
  @ArrayMaxSize(50, {
    message: VALIDATION_MESSAGES.FIELD.ARRAY_MAX_SIZE('dependencyIds', 50),
  })
  @IsUUID(4, {
    each: true,
    message: VALIDATION_MESSAGES.FIELD.UUID('dependency ID'),
  })
  dependencyIds?: string[];
}
