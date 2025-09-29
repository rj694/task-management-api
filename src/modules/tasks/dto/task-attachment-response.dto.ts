/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */

import { ApiProperty } from '@nestjs/swagger';
import { Expose, Transform } from 'class-transformer';

/**
 * User information in task attachment response
 */
export class TaskAttachmentUserResponseDto {
  @ApiProperty({ description: 'User ID' })
  @Expose()
  id!: string;

  @ApiProperty({ description: 'Username', nullable: true })
  @Expose()
  username!: string | null;

  @ApiProperty({ description: 'First name', nullable: true })
  @Expose()
  first_name!: string | null;

  @ApiProperty({ description: 'Last name', nullable: true })
  @Expose()
  last_name!: string | null;

  @ApiProperty({ description: 'Full name', nullable: true })
  @Expose()
  @Transform(({ obj }) => {
    const firstName = obj.first_name || '';
    const lastName = obj.last_name || '';
    const fullName = `${firstName} ${lastName}`.trim();
    return fullName || obj.username || 'Unknown User';
  })
  full_name!: string;
}

/**
 * Task information in task attachment response
 */
export class TaskAttachmentTaskResponseDto {
  @ApiProperty({ description: 'Task ID' })
  @Expose()
  id!: string;

  @ApiProperty({ description: 'Task title' })
  @Expose()
  title!: string;

  @ApiProperty({ description: 'Project ID' })
  @Expose()
  project_id!: string;
}

/**
 * Task attachment response DTO
 */
export class TaskAttachmentResponseDto {
  @ApiProperty({ description: 'Attachment ID' })
  @Expose()
  id!: string;

  @ApiProperty({ description: 'Original filename' })
  @Expose()
  original_filename!: string;

  @ApiProperty({ description: 'MIME type of the file' })
  @Expose()
  mime_type!: string;

  @ApiProperty({ description: 'File size in bytes' })
  @Expose()
  file_size!: number;

  @ApiProperty({ description: 'Formatted file size for display' })
  @Expose()
  @Transform(({ obj }) => {
    const bytes = obj.file_size;
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]}`;
  })
  formatted_file_size!: string;

  @ApiProperty({ description: 'File extension' })
  @Expose()
  @Transform(({ obj }) => {
    const filename = obj.original_filename || '';
    const lastDotIndex = filename.lastIndexOf('.');
    return lastDotIndex !== -1 ? filename.substring(lastDotIndex) : '';
  })
  file_extension!: string;

  @ApiProperty({ description: 'Whether the file is an image' })
  @Expose()
  @Transform(({ obj }) => obj.mime_type?.startsWith('image/') || false)
  is_image!: boolean;

  @ApiProperty({ description: 'Whether the file is a document' })
  @Expose()
  @Transform(
    ({ obj }) =>
      obj.mime_type?.startsWith('application/') ||
      obj.mime_type === 'text/plain' ||
      false,
  )
  is_document!: boolean;

  @ApiProperty({ description: 'Created timestamp' })
  @Expose()
  created_at!: Date;

  @ApiProperty({ description: 'Updated timestamp' })
  @Expose()
  updated_at!: Date;

  @ApiProperty({
    description: 'User who uploaded the attachment',
    type: TaskAttachmentUserResponseDto,
  })
  @Expose()
  user!: TaskAttachmentUserResponseDto;

  @ApiProperty({
    description: 'Task information',
    type: TaskAttachmentTaskResponseDto,
  })
  @Expose()
  task!: TaskAttachmentTaskResponseDto;
}

/**
 * Task attachment list response DTO
 */
export class TaskAttachmentListResponseDto {
  @ApiProperty({
    description: 'List of task attachments',
    type: [TaskAttachmentResponseDto],
  })
  @Expose()
  attachments!: TaskAttachmentResponseDto[];

  @ApiProperty({ description: 'Total number of attachments' })
  @Expose()
  total!: number;

  @ApiProperty({ description: 'Current page offset' })
  @Expose()
  offset!: number;

  @ApiProperty({ description: 'Number of items per page' })
  @Expose()
  limit!: number;

  @ApiProperty({ description: 'Whether there are more pages' })
  @Expose()
  @Transform(({ obj }) => obj.offset + obj.limit < obj.total)
  has_more!: boolean;
}

/**
 * Task attachment statistics response DTO
 */
export class TaskAttachmentStatsResponseDto {
  @ApiProperty({ description: 'Total number of attachments' })
  @Expose()
  totalCount!: number;

  @ApiProperty({ description: 'Total size of all attachments in bytes' })
  @Expose()
  totalSize!: number;

  @ApiProperty({ description: 'Formatted total size for display' })
  @Expose()
  @Transform(({ obj }) => {
    const bytes = obj.totalSize;
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]}`;
  })
  formattedTotalSize!: string;

  @ApiProperty({
    description: 'Breakdown by file type',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        mimeType: { type: 'string', description: 'MIME type' },
        count: { type: 'number', description: 'Number of files of this type' },
        size: {
          type: 'number',
          description: 'Total size of files of this type',
        },
        formattedSize: {
          type: 'string',
          description: 'Formatted size for display',
        },
      },
    },
  })
  @Expose()
  @Transform(({ obj }) => {
    return (
      obj.typeBreakdown?.map(
        (breakdown: { mimeType: string; count: number; size: number }) => {
          const bytes = breakdown.size;
          const units = ['B', 'KB', 'MB', 'GB'];
          let size = bytes;
          let unitIndex = 0;

          while (size >= 1024 && unitIndex < units.length - 1) {
            size /= 1024;
            unitIndex++;
          }

          return {
            ...breakdown,
            formattedSize: `${size.toFixed(2)} ${units[unitIndex]}`,
          };
        },
      ) || []
    );
  })
  typeBreakdown!: Array<{
    mimeType: string;
    count: number;
    size: number;
    formattedSize: string;
  }>;
}
