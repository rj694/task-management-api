import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsDateString,
  IsUUID,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TaskStatus } from '@prisma/client';
import { ExportFormat, EXPORT_FORMATS } from '../constants/export.constants';
import {
  ENTITY_VALIDATION_MESSAGES,
  VALIDATION_MESSAGES,
} from '@common/constants/validation-messages.constants';
import { NormaliseTaskStatusArray } from '@common/transformers/task-status.transformer';

/**
 * Date range filter for exports
 */
export class DateRangeDto {
  @ApiProperty({
    description: 'Start date for the range',
    example: '2024-01-01T00:00:00.000Z',
  })
  @IsDateString()
  start!: string;

  @ApiProperty({
    description: 'End date for the range',
    example: '2024-12-31T23:59:59.999Z',
  })
  @IsDateString()
  end!: string;
}

/**
 * DTO for task export request
 */
export class ExportTasksDto {
  @ApiPropertyOptional({
    description: 'Export format for the task data',
    enum: ExportFormat,
    enumName: 'ExportFormat',
    default: ExportFormat.CSV,
    example: ExportFormat.CSV,
  })
  @IsOptional()
  @IsEnum(ExportFormat, {
    message: `format must be one of the following values: ${EXPORT_FORMATS.join(', ')}`,
  })
  format?: ExportFormat = ExportFormat.CSV;

  @ApiPropertyOptional({
    description: 'Filter by project ID',
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  })
  @IsOptional()
  @IsUUID(4, { message: VALIDATION_MESSAGES.FIELD.UUID('projectId') })
  projectId?: string;

  @ApiPropertyOptional({
    description: 'Filter by task status (case-insensitive)',
    enum: TaskStatus,
    isArray: true,
    example: ['TODO', 'IN_PROGRESS'],
  })
  @IsOptional()
  @IsArray({ message: VALIDATION_MESSAGES.FIELD.ARRAY('status') })
  @NormaliseTaskStatusArray()
  @IsEnum(TaskStatus, {
    each: true,
    message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS,
  })
  status?: TaskStatus[];

  @ApiPropertyOptional({
    description: 'Filter by date range',
    type: DateRangeDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DateRangeDto)
  dateRange?: DateRangeDto;
}

/**
 * DTO for project export request
 */
export class ExportProjectDto {
  @ApiPropertyOptional({
    description: 'Export format for the project data',
    enum: ExportFormat,
    enumName: 'ExportFormat',
    default: ExportFormat.PDF,
    example: ExportFormat.PDF,
  })
  @IsOptional()
  @IsEnum(ExportFormat, {
    message: `format must be one of the following values: ${EXPORT_FORMATS.join(', ')}`,
  })
  format?: ExportFormat = ExportFormat.PDF;
}

/**
 * Export job status response
 */
export class ExportJobStatusDto {
  @ApiProperty({
    description: 'Job ID',
    example: '12345',
  })
  jobId!: string;

  @ApiProperty({
    description: 'Job status',
    enum: ['waiting', 'active', 'completed', 'failed', 'delayed'],
  })
  status!: string;

  @ApiPropertyOptional({
    description: 'Job progress percentage',
    example: 75,
  })
  progress?: number;

  @ApiPropertyOptional({
    description: 'File download URL when completed',
    example: '/api/tasks/export/12345/download',
  })
  downloadUrl?: string;

  @ApiPropertyOptional({
    description: 'Error message if failed',
    example: 'Export failed due to insufficient permissions',
  })
  error?: string;

  @ApiProperty({
    description: 'Job creation timestamp',
    example: '2024-01-01T12:00:00.000Z',
  })
  createdAt!: Date;

  @ApiPropertyOptional({
    description: 'Job completion timestamp',
    example: '2024-01-01T12:01:00.000Z',
  })
  completedAt?: Date;
}

/**
 * Export job creation response
 */
export class ExportJobCreatedDto {
  @ApiProperty({
    description: 'Job ID',
    example: '12345',
  })
  jobId!: string;

  @ApiProperty({
    description: 'Status check URL',
    example: '/api/tasks/export/12345/status',
  })
  statusUrl!: string;

  @ApiProperty({
    description: 'Message',
    example: 'Export job created successfully',
  })
  message!: string;
}

/**
 * Export download response headers
 */
export class ExportDownloadHeaders {
  @ApiProperty({
    description: 'Content type',
    example: 'application/pdf',
  })
  'Content-Type': string;

  @ApiProperty({
    description: 'Content disposition',
    example: 'attachment; filename="tasks-export-2024-01-01.pdf"',
  })
  'Content-Disposition': string;

  @ApiProperty({
    description: 'Content length',
    example: '12345',
  })
  'Content-Length': string;
}
