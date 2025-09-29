import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/**
 * Response DTO for avatar upload operations
 */
@Exclude()
export class AvatarUploadResponseDto {
  @Expose()
  @ApiProperty({
    description: 'URL path to the uploaded avatar',
    example: '/uploads/avatars/123e4567-e89b-12d3-a456-426614174000.jpg',
  })
  avatar_url!: string;

  @Expose()
  @ApiProperty({
    description: 'Size of the uploaded file in bytes',
    example: 204800,
  })
  file_size!: number;

  @Expose()
  @ApiProperty({
    description: 'MIME type of the uploaded file',
    example: 'image/jpeg',
  })
  mime_type!: string;

  @Expose()
  @ApiProperty({
    description: 'Success message',
    example: 'Avatar uploaded successfully',
  })
  message!: string;
}
