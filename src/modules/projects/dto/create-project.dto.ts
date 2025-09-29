import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  Length,
} from 'class-validator';
import { Priority, ProjectStatus } from '@prisma/client';
import {
  AcceptsBothColorSpellings,
  IsSafeText,
} from '../../../common/decorators/validation.decorator';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormalisePriority } from '@common/transformers/priority.transformer';
import { NormaliseProjectStatus } from '@common/transformers/project-status.transformer';

/**
 * DTO for creating a new project
 *
 * Validates all required fields for project creation with comprehensive
 * validation rules following industry best practices.
 */
export class CreateProjectDto {
  /**
   * Project name
   *
   * Must be between 1 and 100 characters and contain meaningful content.
   */
  @ApiProperty({
    description: 'Project name',
    example: 'Website Redesign Project',
    minLength: 1,
    maxLength: 100,
  })
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.PROJECT.NAME })
  @Length(1, 100, {
    message: 'Project name must be between 1 and 100 characters',
  })
  @IsSafeText({
    message: 'Project name contains potentially unsafe content',
  })
  name!: string;

  /**
   * Project description (optional)
   *
   * Provides additional context about the project goals and scope.
   */
  @ApiProperty({
    description: 'Project description',
    example:
      'Complete redesign of company website with modern UI/UX principles',
    required: false,
    maxLength: 500,
  })
  @IsOptional()
  @IsString({ message: ENTITY_VALIDATION_MESSAGES.PROJECT.DESCRIPTION })
  @Length(0, 500, {
    message: 'Project description must not exceed 500 characters',
  })
  @IsSafeText({
    message: 'Project description contains potentially unsafe content',
  })
  description?: string;

  /**
   * Project colour (optional) - American spelling
   *
   * Hex colour code for project identification and theming.
   * Must be a valid hex colour code format.
   * Note: Either 'color' or 'colour' can be provided, but not both.
   */
  @ApiPropertyOptional({
    description: 'Project colour as hex code (American spelling)',
    example: '#3b82f6',
    pattern: '^#[0-9a-fA-F]{6}$',
  })
  @IsOptional()
  @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('color') })
  color?: string;

  /**
   * Project colour (optional) - British spelling
   *
   * Hex colour code for project identification and theming.
   * Must be a valid hex colour code format.
   * Note: Either 'color' or 'colour' can be provided, but not both.
   */
  @ApiPropertyOptional({
    description: 'Project colour as hex code (British spelling)',
    example: '#3b82f6',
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
   * Project start date (optional)
   *
   * ISO 8601 formatted date string indicating when the project should begin.
   * Used for project timeline planning and scheduling.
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
   * Project end date (optional)
   *
   * ISO 8601 formatted date string indicating when the project should be completed.
   * Used for project timeline planning and deadline tracking.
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
   * Project priority level (optional)
   *
   * Determines the importance and resource allocation priority of the project.
   * Accepts priority values in any case (e.g., 'medium', 'MEDIUM', 'Medium')
   * and normalises them to uppercase. Defaults to MEDIUM if not specified.
   */
  @ApiPropertyOptional({
    description: 'Project priority level (case-insensitive)',
    enum: Priority,
    example: 'HIGH',
    default: 'MEDIUM',
  })
  @IsOptional()
  @NormalisePriority()
  @IsEnum(Priority, {
    message: ENTITY_VALIDATION_MESSAGES.PROJECT.PRIORITY,
  })
  priority?: Priority;

  /**
   * Project status (optional)
   *
   * Determines the current lifecycle state of the project.
   * Accepts status values in any case (e.g., 'active', 'ACTIVE', 'Active')
   * and normalises them to uppercase. Defaults to PLANNING if not specified.
   */
  @ApiPropertyOptional({
    description: 'Project status (case-insensitive)',
    enum: ProjectStatus,
    example: 'ACTIVE',
    default: 'PLANNING',
  })
  @IsOptional()
  @NormaliseProjectStatus()
  @IsEnum(ProjectStatus, {
    message: ENTITY_VALIDATION_MESSAGES.PROJECT.STATUS,
  })
  status?: ProjectStatus;
}
