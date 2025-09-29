import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsUUID,
  Length,
  IsNumber,
  Min,
  IsBoolean,
} from 'class-validator';

/**
 * DTO for duplicating a task
 *
 * Allows customising certain fields when duplicating a task
 * while preserving most of the original task's properties.
 */
export class DuplicateTaskDto {
  /**
   * Optional custom title for the duplicated task
   *
   * If not provided, will use original title with " (Copy)" suffix.
   */
  @ApiPropertyOptional({
    description: 'Custom title for the duplicated task',
    example: 'Implement user authentication system (Copy)',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @Length(1, 200, {
    message: 'Task title must be between 1 and 200 characters',
  })
  title?: string;

  /**
   * Optional custom description for the duplicated task
   *
   * If not provided, will copy the original task's description.
   */
  @ApiPropertyOptional({
    description: 'Custom description for the duplicated task',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @Length(0, 2000, {
    message: 'Task description must not exceed 2000 characters',
  })
  description?: string;

  /**
   * Optional different assignee for the duplicated task
   *
   * If not provided, the duplicated task will be unassigned.
   */
  @ApiPropertyOptional({
    description: 'UUID of the user to assign the duplicated task to',
    example: '550e8400-e29b-41d4-a716-446655440000',
    nullable: true,
  })
  @IsOptional()
  @IsUUID(4, {
    message: 'Assignee ID must be a valid UUID',
  })
  assigneeId?: string | null;

  /**
   * Optional position for the duplicated task
   *
   * If not provided, will position after the original task.
   */
  @ApiPropertyOptional({
    description: 'Position for the duplicated task within the project',
    example: 1.5,
    minimum: 0,
  })
  @IsOptional()
  @IsNumber(
    {},
    {
      message: 'Position must be a number',
    },
  )
  @Min(0, {
    message: 'Position must be a positive number',
  })
  position?: number;

  /**
   * Whether to copy task tags
   *
   * Defaults to true if not specified.
   */
  @ApiPropertyOptional({
    description: 'Whether to copy task tags from the original',
    example: true,
    default: true,
  })
  @IsOptional()
  @IsBoolean({
    message: 'Copy tags must be a boolean value',
  })
  copyTags?: boolean;

  /**
   * Whether to copy task comments
   *
   * Defaults to false if not specified for privacy reasons.
   */
  @ApiPropertyOptional({
    description: 'Whether to copy task comments from the original',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean({
    message: 'Copy comments must be a boolean value',
  })
  copyComments?: boolean;
}
