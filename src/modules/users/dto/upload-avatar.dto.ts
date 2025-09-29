import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO for avatar upload request
 *
 * Used for Swagger documentation of multipart/form-data upload
 */
export class UploadAvatarDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Avatar image file (JPEG, PNG, GIF, or WebP)',
    example: 'avatar.jpg',
  })
  file!: Express.Multer.File;
}
