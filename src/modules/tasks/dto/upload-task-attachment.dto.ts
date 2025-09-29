import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO for task attachment upload
 * Used for OpenAPI documentation of file upload endpoints
 */
export class UploadTaskAttachmentDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'File to upload as task attachment',
    example: 'file.pdf',
  })
  file!: Express.Multer.File;
}

/**
 * Upload file validation constants
 */
export const UPLOAD_VALIDATION = {
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  ALLOWED_MIME_TYPES: [
    'image/jpeg',
    'image/png',
    'image/gif',
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ] as const,
  ALLOWED_EXTENSIONS: [
    '.jpg',
    '.jpeg',
    '.png',
    '.gif',
    '.pdf',
    '.txt',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
  ] as const,
} as const;

/**
 * File upload error messages
 */
export const UPLOAD_ERRORS = {
  NO_FILE: 'No file provided',
  FILE_TOO_LARGE: 'File size exceeds maximum allowed size',
  INVALID_TYPE: 'File type not allowed',
  INVALID_EXTENSION: 'File extension not allowed',
  UPLOAD_FAILED: 'File upload failed',
  VALIDATION_FAILED: 'File validation failed',
} as const;
