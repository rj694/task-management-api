import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsArray,
  MaxLength,
  Min,
  Max,
  IsUUID,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Priority, TaskStatus } from '@prisma/client';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseTaskStatus } from '@common/transformers/task-status.transformer';

/**
 * DTO for creating a new task template
 */
export class CreateTaskTemplateDto {
  @ApiProperty({
    description:
      'Template name. NOTE: Use "name", not "title" for the template name',
    example: 'Weekly Sprint Planning',
    maxLength: 100,
    examples: {
      sprint: {
        value: 'Sprint Planning Template',
        summary: 'Sprint planning template',
      },
      review: {
        value: 'Code Review Template',
        summary: 'Code review checklist template',
      },
      daily: {
        value: 'Daily Standup Template',
        summary: 'Daily standup meeting template',
      },
    },
  })
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.NAME })
  @MaxLength(100, { message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.NAME_LENGTH })
  name!: string;

  @ApiPropertyOptional({
    description: 'Template description',
    example: 'Template for sprint planning meetings',
    maxLength: 500,
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('description') })
  @MaxLength(500, {
    message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('description', 500),
  })
  description?: string;

  @ApiPropertyOptional({
    description:
      'Default priority for tasks created from this template (case-insensitive)',
    enum: Priority,
    default: Priority.MEDIUM,
    example: Priority.HIGH,
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
  priority?: Priority;

  @ApiPropertyOptional({
    description: 'Template category for organisation',
    example: 'Sprint Management',
    maxLength: 50,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.CATEGORY })
  @MaxLength(50, {
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.CATEGORY_LENGTH,
  })
  category?: string;

  @ApiPropertyOptional({
    description: 'Tags to be applied to tasks created from this template',
    type: [String],
    example: ['sprint', 'planning', 'recurring'],
  })
  @IsOptional()
  @IsArray({ message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.TAGS })
  @IsString({ each: true, message: VALIDATION_MESSAGES.FIELD.STRING('tag') })
  @MaxLength(30, {
    each: true,
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.TAG_LENGTH,
  })
  @Transform(({ value }) => {
    if (!value) return undefined;
    if (Array.isArray(value)) return value as string[];
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value) as unknown;
        return Array.isArray(parsed) ? (parsed as string[]) : [value];
      } catch {
        return [value] as string[];
      }
    }
    return undefined;
  })
  tags?: string[];

  @ApiPropertyOptional({
    description:
      'Estimated hours for task completion (stored as estimated_hours in database)',
    example: 4,
    minimum: 0,
    maximum: 1000,
  })
  @IsOptional()
  @IsNumber({}, { message: VALIDATION_MESSAGES.FIELD.NUMBER('estimatedHours') })
  @Type(() => Number)
  @Min(0, { message: VALIDATION_MESSAGES.FIELD.MIN('estimatedHours', 0) })
  @Max(1000, { message: VALIDATION_MESSAGES.FIELD.MAX('estimatedHours', 1000) })
  estimatedHours?: number;

  @ApiPropertyOptional({
    description: 'Checklist items for the task template',
    type: [String],
    example: ['Review previous sprint', 'Update backlog', 'Plan sprint goals'],
  })
  @IsOptional()
  @IsArray({ message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.CHECKLIST })
  @IsString({
    each: true,
    message: VALIDATION_MESSAGES.FIELD.STRING('checklist item'),
  })
  @MaxLength(200, {
    each: true,
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.CHECKLIST_ITEM_LENGTH,
  })
  @Transform(({ value }) => {
    if (!value) return undefined;
    if (Array.isArray(value)) return value as string[];
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value) as unknown;
        return Array.isArray(parsed) ? (parsed as string[]) : [value];
      } catch {
        return [value] as string[];
      }
    }
    return undefined;
  })
  checklist?: string[];

  @ApiPropertyOptional({
    description:
      'Whether this template is publicly available to all users (stored as is_public in database)',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('isPublic') })
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value as boolean;
  })
  isPublic?: boolean;

  @ApiPropertyOptional({
    description:
      'Whether this template is active and available for use (stored as is_active in database)',
    default: true,
    example: true,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('isActive') })
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value as boolean;
  })
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Default title for tasks created from this template',
    example: 'Sprint Planning Task',
    maxLength: 200,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.DEFAULT_TITLE })
  @MaxLength(200, {
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.DEFAULT_TITLE_LENGTH,
  })
  defaultTitle?: string;

  @ApiPropertyOptional({
    description: 'Default description for tasks created from this template',
    example:
      'Complete the sprint planning activities as outlined in the template',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString({
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.DEFAULT_DESCRIPTION,
  })
  @MaxLength(2000, {
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.DEFAULT_DESCRIPTION_LENGTH,
  })
  defaultDescription?: string;

  @ApiPropertyOptional({
    description:
      'Default status for tasks created from this template (case-insensitive)',
    enum: TaskStatus,
    default: TaskStatus.TODO,
    example: TaskStatus.TODO,
  })
  @IsOptional()
  @NormaliseTaskStatus()
  @IsEnum(TaskStatus, {
    message: ENTITY_VALIDATION_MESSAGES.TEMPLATE.DEFAULT_STATUS,
  })
  defaultStatus?: TaskStatus;

  @ApiPropertyOptional({
    description:
      'Project ID to associate this template with (null for personal templates)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('projectId') })
  projectId?: string;
}
