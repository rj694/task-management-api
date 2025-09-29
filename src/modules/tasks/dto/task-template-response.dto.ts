import { Expose, Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Priority, TaskStatus } from '@prisma/client';

/**
 * User summary in template response
 */
class TemplatCreatorDto {
  @ApiProperty({
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'User email',
    example: 'user@example.com',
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
  @Expose()
  firstName?: string;

  @ApiPropertyOptional({
    description: 'Last name',
    example: 'Doe',
  })
  @Expose()
  lastName?: string;
}

/**
 * Project summary in template response
 */
class TemplateProjectDto {
  @ApiProperty({
    description: 'Project ID',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'Project name',
    example: 'Development Team',
  })
  @Expose()
  name!: string;

  @ApiPropertyOptional({
    description: 'Project colour',
    example: '#3b82f6',
  })
  @Expose()
  color?: string;
}

/**
 * Response DTO for task template
 */
export class TaskTemplateResponseDto {
  @ApiProperty({
    description: 'Template ID',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'Template name',
    example: 'Weekly Sprint Planning',
  })
  @Expose()
  name!: string;

  @ApiPropertyOptional({
    description: 'Template description',
    example: 'Template for sprint planning meetings',
  })
  @Expose()
  description?: string;

  @ApiProperty({
    description: 'Default priority',
    enum: Priority,
    example: Priority.HIGH,
  })
  @Expose()
  priority!: Priority;

  @ApiPropertyOptional({
    description: 'Template category',
    example: 'Sprint Management',
  })
  @Expose()
  category?: string;

  @ApiPropertyOptional({
    description: 'Tags for tasks created from this template',
    type: [String],
    example: ['sprint', 'planning', 'recurring'],
  })
  @Expose()
  @Transform(({ value }) => {
    if (!value) return undefined;
    if (Array.isArray(value)) return value as string[];
    try {
      return JSON.parse(value as string) as string[];
    } catch {
      return undefined;
    }
  })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Estimated hours for task completion',
    example: 4,
  })
  @Expose()
  @Transform(({ value }) => (value === null ? undefined : (value as number)))
  estimatedHours?: number;

  @ApiPropertyOptional({
    description: 'Checklist items',
    type: [String],
    example: ['Review previous sprint', 'Update backlog', 'Plan sprint goals'],
  })
  @Expose()
  @Transform(({ value }) => {
    if (!value) return undefined;
    if (Array.isArray(value)) return value as string[];
    try {
      return JSON.parse(value as string) as string[];
    } catch {
      return undefined;
    }
  })
  checklist?: string[];

  @ApiPropertyOptional({
    description: 'Default title for tasks created from this template',
    example: 'Sprint Planning Task',
  })
  @Expose()
  defaultTitle?: string;

  @ApiPropertyOptional({
    description: 'Default description for tasks created from this template',
    example:
      'Complete the sprint planning activities as outlined in the template',
  })
  @Expose()
  defaultDescription?: string;

  @ApiProperty({
    description: 'Default status for tasks created from this template',
    enum: TaskStatus,
    example: TaskStatus.TODO,
  })
  @Expose()
  defaultStatus!: TaskStatus;

  @ApiProperty({
    description: 'Whether template is publicly available',
    example: false,
  })
  @Expose()
  isPublic!: boolean;

  @ApiProperty({
    description: 'Whether template is active',
    example: true,
  })
  @Expose()
  isActive!: boolean;

  @ApiProperty({
    description: 'Number of times this template has been used',
    example: 15,
  })
  @Expose()
  usageCount!: number;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2023-01-01T00:00:00.000Z',
  })
  @Expose()
  @Type(() => Date)
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2023-01-02T00:00:00.000Z',
  })
  @Expose()
  @Type(() => Date)
  updatedAt!: Date;

  @ApiPropertyOptional({
    description: 'Project ID this template belongs to',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @Expose()
  @Transform(({ value }) => (value === null ? undefined : (value as number)))
  projectId?: string;

  @ApiProperty({
    description: 'ID of user who created the template',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  createdById!: string;

  @ApiPropertyOptional({
    description: 'Project details if template belongs to a project',
    type: TemplateProjectDto,
  })
  @Expose()
  @Type(() => TemplateProjectDto)
  @Transform(({ value }) => (value === null ? undefined : (value as number)))
  project?: TemplateProjectDto;

  @ApiProperty({
    description: 'User who created the template',
    type: TemplatCreatorDto,
  })
  @Expose()
  @Type(() => TemplatCreatorDto)
  createdBy!: TemplatCreatorDto;
}
