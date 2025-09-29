import { IsOptional, IsString, IsInt, Min, Max, IsEnum } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * File type filter options
 */
export enum FileTypeFilter {
  ALL = 'all',
  IMAGES = 'images',
  DOCUMENTS = 'documents',
  OFFICE = 'office',
  PDF = 'pdf',
  TEXT = 'text',
}

/**
 * Task attachment filter DTO for querying attachments
 */
export class TaskAttachmentFilterDto {
  @ApiPropertyOptional({
    description: 'Filter by MIME type',
    example: 'image/jpeg',
  })
  @IsOptional()
  @IsString()
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  @Transform(({ value }) => value?.trim())
  mimeType?: string;

  @ApiPropertyOptional({
    description: 'Filter by file type category',
    enum: FileTypeFilter,
    default: FileTypeFilter.ALL,
  })
  @IsOptional()
  @IsEnum(FileTypeFilter)
  fileType?: FileTypeFilter = FileTypeFilter.ALL;

  @ApiPropertyOptional({
    description: 'Filter by uploader user ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsString()
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  @Transform(({ value }) => value?.trim())
  userId?: string;

  @ApiPropertyOptional({
    description: 'Search in filename (case insensitive)',
    example: 'report',
  })
  @IsOptional()
  @IsString()
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  @Transform(({ value }) => value?.trim())
  filename?: string;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    minimum: 1,
    maximum: 100,
    default: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Number of items to skip (for pagination)',
    minimum: 0,
    default: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  offset?: number = 0;

  /**
   * Get MIME type filter based on file type category
   */
  getMimeTypeFilter(): string[] | null {
    switch (this.fileType) {
      case FileTypeFilter.IMAGES:
        return ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      case FileTypeFilter.DOCUMENTS:
        return [
          'application/pdf',
          'text/plain',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ];
      case FileTypeFilter.OFFICE:
        return [
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ];
      case FileTypeFilter.PDF:
        return ['application/pdf'];
      case FileTypeFilter.TEXT:
        return ['text/plain'];
      case FileTypeFilter.ALL:
      default:
        return null; // No filter
    }
  }

  /**
   * Validate that pagination parameters are reasonable
   */
  validatePagination(): void {
    if (this.limit && this.limit > 100) {
      this.limit = 100;
    }
    if (this.offset && this.offset < 0) {
      this.offset = 0;
    }
  }
}
