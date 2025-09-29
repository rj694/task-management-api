import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsUUID, ArrayMinSize, ArrayMaxSize } from 'class-validator';
import { Expose, Type, Transform } from 'class-transformer';
import type { TaskStatus, Priority } from '@prisma/client';

/**
 * DTO for adding dependencies to a task
 */
export class AddTaskDependenciesDto {
  @ApiProperty({
    description:
      'Array of task IDs that this task will depend on. NOTE: Use "dependencyIds", not "dependencies" or "dependsOn"',
    example: [
      '550e8400-e29b-41d4-a716-446655440001',
      '550e8400-e29b-41d4-a716-446655440002',
    ],
    type: [String],
    examples: {
      single: {
        value: ['550e8400-e29b-41d4-a716-446655440001'],
        summary: 'Single dependency',
      },
      multiple: {
        value: [
          '550e8400-e29b-41d4-a716-446655440001',
          '550e8400-e29b-41d4-a716-446655440002',
          '550e8400-e29b-41d4-a716-446655440003',
        ],
        summary: 'Multiple dependencies (up to 50)',
      },
    },
  })
  @IsArray()
  @ArrayMinSize(1, {
    message: 'At least one dependency must be specified',
  })
  @ArrayMaxSize(50, {
    message: 'Cannot add more than 50 dependencies at once',
  })
  @IsUUID(4, {
    each: true,
    message: 'Each dependency ID must be a valid UUID',
  })
  @Expose()
  dependencyIds!: string[];
}

/**
 * DTO for removing dependencies from a task
 */
export class RemoveTaskDependenciesDto {
  @ApiProperty({
    description: 'Array of dependency task IDs to remove',
    example: [
      '550e8400-e29b-41d4-a716-446655440001',
      '550e8400-e29b-41d4-a716-446655440002',
    ],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1, {
    message: 'At least one dependency must be specified',
  })
  @ArrayMaxSize(50, {
    message: 'Cannot remove more than 50 dependencies at once',
  })
  @IsUUID(4, {
    each: true,
    message: 'Each dependency ID must be a valid UUID',
  })
  @Expose()
  dependencyIds!: string[];
}

/**
 * DTO for a task dependency response (simplified task info)
 */
export class TaskDependencyResponseDto {
  @ApiProperty({
    description: 'Task unique identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @Expose()
  id!: string;

  @ApiProperty({
    description: 'Task title',
    example: 'Implement authentication system',
  })
  @Expose()
  title!: string;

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

  @ApiPropertyOptional({
    description: 'Task due date (transformed from due_date in database)',
    example: '2024-02-15T23:59:59.000Z',
  })
  @Transform(({ obj }) => obj.due_date)
  @Expose()
  dueDate?: Date;

  @ApiPropertyOptional({
    description: 'Assignee information',
    type: Object,
    example: {
      id: '550e8400-e29b-41d4-a716-446655440003',
      email: 'john.doe@example.com',
      username: 'johndoe',
      firstName: 'John',
      lastName: 'Doe',
    },
  })
  @Transform(({ obj }) =>
    obj.assignee
      ? {
          id: obj.assignee.id,
          email: obj.assignee.email,
          username: obj.assignee.username,
          firstName: obj.assignee.first_name,
          lastName: obj.assignee.last_name,
        }
      : undefined,
  )
  @Expose()
  @Type(() => Object)
  assignee?: {
    id: string;
    email: string;
    username?: string;
    firstName?: string;
    lastName?: string;
  };

  @ApiPropertyOptional({
    description:
      'Task completion timestamp (transformed from completed_at in database)',
    example: '2024-02-10T15:30:00.000Z',
  })
  @Transform(({ obj }) => obj.completed_at)
  @Expose()
  completedAt?: Date;
}

/**
 * DTO for dependency validation response
 */
export class DependencyValidationResponseDto {
  @ApiProperty({
    description: 'Whether the task can be completed',
    example: false,
  })
  @Expose()
  canComplete!: boolean;

  @ApiProperty({
    description: 'List of tasks blocking completion',
    type: [Object],
    example: [
      {
        id: '550e8400-e29b-41d4-a716-446655440001',
        title: 'Setup database',
        status: 'TODO',
      },
    ],
  })
  @Expose()
  @Type(() => Object)
  blockingTasks!: Array<{
    id: string;
    title: string;
    status: TaskStatus;
  }>;
}

/**
 * DTO for dependency count response
 */
export class DependencyCountResponseDto {
  @ApiProperty({
    description: 'Number of items affected',
    example: 3,
  })
  @Expose()
  count!: number;
}
