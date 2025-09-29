import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose, Type, Transform } from 'class-transformer';
import type { TaskStatus, Priority } from '@prisma/client';

/**
 * Basic user information for task responses
 *
 * Limited user data to prevent exposing sensitive information.
 */
export class TaskUserDto {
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
 * Basic project information for task responses
 *
 * Limited project data to provide context without excessive nesting.
 */
export class TaskProjectDto {
  @ApiProperty({
    description: 'Project ID',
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

  @ApiProperty({
    description: 'Project colour as hex code',
    example: '#3b82f6',
  })
  @Expose()
  color!: string;
}

/**
 * DTO for task responses
 *
 * Provides a clean, consistent format for task data returned to clients.
 * Includes related entities while preventing over-fetching of data.
 */
export class TaskResponseDto {
  @ApiProperty({
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'Task title',
    example: 'Implement user authentication system',
  })
  @Expose()
  title!: string;

  @ApiPropertyOptional({
    description: 'Task description',
    example:
      'Create a comprehensive authentication system with JWT tokens, password hashing, and user session management',
  })
  @Expose()
  description?: string;

  @ApiProperty({
    description: 'Current task status',
    enum: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'],
    example: 'IN_PROGRESS',
  })
  @Expose()
  status!: TaskStatus;

  @ApiProperty({
    description: 'Task priority level',
    enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
    example: 'HIGH',
  })
  @Expose()
  priority!: Priority;

  @ApiProperty({
    description: 'Task position for ordering',
    example: 1.5,
  })
  @Expose()
  position!: number;

  @ApiPropertyOptional({
    description: 'Task due date',
    example: '2024-02-15T23:59:59.000Z',
  })
  @Transform(({ obj }) => obj.due_date)
  @Expose()
  dueDate?: Date;

  @ApiPropertyOptional({
    description: 'Task completion timestamp',
    example: '2024-02-10T15:30:00.000Z',
  })
  @Transform(({ obj }) => obj.completed_at)
  @Expose()
  completedAt?: Date;

  @ApiProperty({
    description: 'Whether the task is archived',
    example: false,
  })
  @Transform(({ obj }) => obj.is_archived)
  @Expose()
  isArchived!: boolean;

  @ApiProperty({
    description: 'Task creation timestamp',
    example: '2024-01-15T10:30:00.000Z',
  })
  @Transform(({ obj }) => obj.created_at)
  @Expose()
  createdAt!: Date;

  @ApiProperty({
    description: 'Task last update timestamp',
    example: '2024-01-16T14:20:00.000Z',
  })
  @Transform(({ obj }) => obj.updated_at)
  @Expose()
  updatedAt!: Date;

  @ApiProperty({
    description: 'Project this task belongs to',
    type: TaskProjectDto,
  })
  @Expose()
  @Type(() => TaskProjectDto)
  project!: TaskProjectDto;

  @ApiPropertyOptional({
    description: 'User assigned to this task',
    type: TaskUserDto,
  })
  @Expose()
  @Type(() => TaskUserDto)
  assignee?: TaskUserDto;

  @ApiProperty({
    description: 'User who created this task',
    type: TaskUserDto,
  })
  @Expose()
  @Type(() => TaskUserDto)
  creator!: TaskUserDto;

  @ApiPropertyOptional({
    description: 'Number of comments on this task',
    example: 3,
  })
  @Expose()
  commentCount?: number;

  @ApiPropertyOptional({
    description: 'Number of tags associated with this task',
    example: 2,
  })
  @Expose()
  tagCount?: number;

  @ApiPropertyOptional({
    description: 'Parent task ID if this is a subtask',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @Transform(({ obj }) => obj.parent_id)
  @Expose()
  parentId?: string;

  @ApiPropertyOptional({
    description: 'Parent task details if this is a subtask',
    type: () => TaskResponseDto,
  })
  @Expose()
  @Type(() => TaskResponseDto)
  parent?: TaskResponseDto;

  @ApiPropertyOptional({
    description: 'Subtasks of this task',
    type: () => [TaskResponseDto],
  })
  @Expose()
  @Type(() => TaskResponseDto)
  children?: TaskResponseDto[];

  @ApiPropertyOptional({
    description: 'Number of subtasks',
    example: 5,
  })
  @Expose()
  subtaskCount?: number;

  @ApiPropertyOptional({
    description: 'Tasks that this task depends on',
    type: () => [TaskResponseDto],
  })
  @Expose()
  @Type(() => TaskResponseDto)
  dependencies?: TaskResponseDto[];

  @ApiPropertyOptional({
    description: 'Tasks that depend on this task',
    type: () => [TaskResponseDto],
  })
  @Expose()
  @Type(() => TaskResponseDto)
  dependents?: TaskResponseDto[];

  @ApiPropertyOptional({
    description: 'Number of dependencies',
    example: 2,
  })
  @Expose()
  dependencyCount?: number;

  @ApiPropertyOptional({
    description: 'Number of dependent tasks',
    example: 3,
  })
  @Expose()
  dependentCount?: number;
}
