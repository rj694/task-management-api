import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose, Type, Transform } from 'class-transformer';
import { Priority, ProjectStatus } from '@prisma/client';

/**
 * Basic user information for project responses
 *
 * Limited user data to prevent exposing sensitive information.
 */
export class ProjectOwnerDto {
  @ApiProperty({
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'User email',
    example: 'john.doe@example.com',
  })
  @Expose()
  email!: string;

  @ApiPropertyOptional({
    description: 'Username',
    example: 'johndoe',
  })
  @Expose()
  username?: string;

  @ApiPropertyOptional({
    description: 'First name',
    example: 'John',
  })
  @Transform(({ obj }) => obj.first_name)
  @Expose()
  firstName?: string;

  @ApiPropertyOptional({
    description: 'Last name',
    example: 'Doe',
  })
  @Transform(({ obj }) => obj.last_name)
  @Expose()
  lastName?: string;
}

/**
 * DTO for project responses
 *
 * Provides a clean, consistent format for project data returned to clients.
 * Excludes sensitive information and formats data appropriately.
 */
export class ProjectResponseDto {
  @ApiProperty({
    description: 'Project unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'Project name',
    example: 'Website Redesign Project',
  })
  @Expose()
  name!: string;

  @ApiPropertyOptional({
    description: 'Project description',
    example:
      'Complete redesign of company website with modern UI/UX principles',
  })
  @Expose()
  description?: string;

  @ApiProperty({
    description: 'Project color as hex code',
    example: '#3b82f6',
  })
  @Expose()
  color!: string;

  @ApiProperty({
    description: 'Whether the project is archived',
    example: false,
  })
  @Transform(({ obj }) => obj.is_archived)
  @Expose()
  isArchived!: boolean;

  @ApiProperty({
    description: 'Project creation timestamp',
    example: '2024-01-15T10:30:00.000Z',
  })
  @Transform(({ obj }) => obj.created_at)
  @Expose()
  createdAt!: Date;

  @ApiProperty({
    description: 'Project last update timestamp',
    example: '2024-01-16T14:20:00.000Z',
  })
  @Transform(({ obj }) => obj.updated_at)
  @Expose()
  updatedAt!: Date;

  @ApiProperty({
    description: 'Project owner information',
    type: ProjectOwnerDto,
  })
  @Expose()
  @Type(() => ProjectOwnerDto)
  owner!: ProjectOwnerDto;

  @ApiPropertyOptional({
    description: 'Number of tasks in this project',
    example: 15,
  })
  @Expose()
  taskCount?: number;

  @ApiPropertyOptional({
    description: 'Number of project members',
    example: 5,
  })
  @Expose()
  memberCount?: number;

  @ApiPropertyOptional({
    description: 'Project start date in ISO 8601 format',
    example: '2025-01-01T09:00:00.000Z',
  })
  @Transform(({ obj }) => obj.start_date?.toISOString())
  @Expose()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'Project end date in ISO 8601 format',
    example: '2025-12-31T17:00:00.000Z',
  })
  @Transform(({ obj }) => obj.end_date?.toISOString())
  @Expose()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Project priority level',
    enum: Priority,
    example: 'HIGH',
  })
  @Expose()
  priority?: Priority;

  @ApiPropertyOptional({
    description: 'Project status',
    enum: ProjectStatus,
    example: 'ACTIVE',
  })
  @Expose()
  status?: ProjectStatus;
}
