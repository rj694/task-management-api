import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  IsBoolean,
  Length,
} from 'class-validator';
import { Priority, ProjectStatus } from '@prisma/client';
import {
  AcceptsBothColorSpellings,
  IsSafeText,
} from '../../../common/decorators/validation.decorator';
import { CreateProjectDto } from './create-project.dto';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseProjectStatus } from '@common/transformers/project-status.transformer';

/**
 * DTO for updating an existing project
 *
 * All fields are optional to support partial updates.
 * Inherits validation rules from CreateProjectDto for consistency.
 */
export class UpdateProjectDto extends PartialType(CreateProjectDto) {
  /**
   * Project name (optional for updates)
   */
  @ApiPropertyOptional({
    description: 'Project name',
    example: 'Updated Website Redesign Project',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.PROJECT.NAME })
  @Length(1, 100, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('name', 1, 100),
  })
  @IsSafeText({
    message: 'Project name contains potentially unsafe content',
  })
  name?: string;

  /**
   * Project description (optional for updates)
   */
  @ApiPropertyOptional({
    description: 'Project description',
    example: 'Updated project description with new requirements',
    maxLength: 500,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.PROJECT.DESCRIPTION })
  @Length(0, 500, {
    message: VALIDATION_MESSAGES.FIELD.LENGTH('description', 0, 500),
  })
  @IsSafeText({
    message: 'Project description contains potentially unsafe content',
  })
  description?: string;

  /**
   * Project colour (optional for updates) - American spelling
   *
   * Hex colour code for project identification and theming.
   * Must be a valid hex colour code format.
   * Note: Either 'color' or 'colour' can be provided, but not both.
   */
  @ApiPropertyOptional({
    description: 'Project colour as hex code (American spelling)',
    example: '#10b981',
    pattern: '^#[0-9a-fA-F]{6}$',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('color') })
  color?: string;

  /**
   * Project colour (optional for updates) - British spelling
   *
   * Hex colour code for project identification and theming.
   * Must be a valid hex colour code format.
   * Note: Either 'color' or 'colour' can be provided, but not both.
   */
  @ApiPropertyOptional({
    description: 'Project colour as hex code (British spelling)',
    example: '#10b981',
    pattern: '^#[0-9a-fA-F]{6}$',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('colour') })
  @AcceptsBothColorSpellings({
    message:
      'Colour must be a valid hex code (e.g. #3b82f6) and only one spelling can be provided',
  })
  colour?: string;

  /**
   * Archive status (optional for updates)
   *
   * Allows soft deletion by archiving projects instead of hard deletion.
   */
  @ApiPropertyOptional({
    description:
      'Whether the project is archived (stored as is_archived in database)',
    example: false,
  })
  @IsOptional()
  @IsBoolean({ message: VALIDATION_MESSAGES.FIELD.BOOLEAN('isArchived') })
  isArchived?: boolean;

  /**
   * Project start date (optional for updates)
   *
   * ISO 8601 formatted date string indicating when the project should begin.
   */
  @ApiPropertyOptional({
    description:
      'Project start date in ISO 8601 format (stored as start_date in database)',
    example: '2025-01-01T09:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  /**
   * Project end date (optional for updates)
   *
   * ISO 8601 formatted date string indicating when the project should be completed.
   */
  @ApiPropertyOptional({
    description:
      'Project end date in ISO 8601 format (stored as end_date in database)',
    example: '2025-12-31T17:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  /**
   * Project priority level (optional for updates)
   *
   * Determines the importance and resource allocation priority of the project.
   * Accepts priority values in any case and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Project priority level (case-insensitive)',
    enum: Priority,
    example: 'HIGH',
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, {
    message: ENTITY_VALIDATION_MESSAGES.PROJECT.PRIORITY,
  })
  priority?: Priority;

  /**
   * Project status (optional for updates)
   *
   * Determines the current lifecycle state of the project.
   * Accepts status values in any case and normalises them to uppercase.
   */
  @ApiPropertyOptional({
    description: 'Project status (case-insensitive)',
    enum: ProjectStatus,
    example: 'ACTIVE',
  })
  @IsOptional()
  @NormaliseProjectStatus()
  @IsEnum(ProjectStatus, {
    message: ENTITY_VALIDATION_MESSAGES.PROJECT.STATUS,
  })
  status?: ProjectStatus;
}
