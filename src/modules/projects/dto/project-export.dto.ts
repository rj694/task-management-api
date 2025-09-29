import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';

/**
 * DTO for project export request
 */
export class ProjectExportDto {
  @ApiPropertyOptional({
    description: 'Export format',
    enum: ['csv', 'pdf'],
    default: 'pdf',
  })
  @IsOptional()
  @IsEnum(['csv', 'pdf'], {
    message: VALIDATION_MESSAGES.ENUM.CUSTOM('format', ['csv', 'pdf']),
  })
  format?: 'csv' | 'pdf' = 'pdf';
}

/**
 * Project export job creation response
 */
export class ProjectExportJobCreatedDto {
  @ApiProperty({
    description: 'Job ID',
    example: '12345',
  })
  jobId!: string;

  @ApiProperty({
    description: 'Status check URL',
    example:
      '/api/projects/550e8400-e29b-41d4-a716-446655440000/export/12345/status',
  })
  statusUrl!: string;

  @ApiProperty({
    description: 'Message',
    example: 'Project export job created successfully. Format: PDF',
  })
  message!: string;
}
