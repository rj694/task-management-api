import {
  IsString,
  IsOptional,
  IsUUID,
  IsEnum,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Priority, TaskStatus } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';

/**
 * DTO for creating a task from a template
 */
export class CreateTaskFromTemplateDto {
  @ApiProperty({
    description: 'Project ID where the task will be created',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('projectId') })
  projectId!: string;

  @ApiPropertyOptional({
    description: 'Task title (overrides template name if provided)',
    example: 'Sprint Planning - Week 23',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({
    description:
      'Task description (overrides template description if provided)',
    example: 'Planning session for the upcoming sprint',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description:
      'Task priority (case-insensitive, overrides template priority if provided)',
    enum: Priority,
    example: Priority.HIGH,
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
  priority?: Priority;

  @ApiPropertyOptional({
    description: 'Initial task status (case-insensitive)',
    enum: TaskStatus,
    default: TaskStatus.TODO,
    example: TaskStatus.TODO,
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, { message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS })
  status?: TaskStatus;

  @ApiPropertyOptional({
    description: 'Due date for the task',
    example: '2023-06-01T10:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({
    description: 'User ID to assign the task to',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('assigneeId') })
  assigneeId?: string;

  @ApiPropertyOptional({
    description: 'Additional tags to add (merged with template tags)',
    type: [String],
    example: ['urgent', 'week-23'],
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (!value) return undefined;
    if (Array.isArray(value)) return value as Priority[];
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value) as unknown;
        return Array.isArray(parsed) ? (parsed as Priority[]) : [value];
      } catch {
        return [value] as Priority[];
      }
    }
    return undefined;
  })
  additionalTags?: string[];
}
