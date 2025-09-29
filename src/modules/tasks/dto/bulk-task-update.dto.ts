import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsUUID,
  ValidateNested,
  ArrayNotEmpty,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { UpdateTaskDto } from './update-task.dto';

/**
 * Single task update within a bulk operation
 */
export class BulkTaskUpdateItem {
  /**
   * ID of the task to update
   */
  @ApiProperty({
    description: 'UUID of the task to update',
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  @IsUUID(4, {
    message: 'taskId must be a valid UUID version 4',
  })
  taskId!: string;

  /**
   * Update data for the task
   */
  @ApiProperty({
    description: 'Task update data containing the fields to be updated',
    type: UpdateTaskDto,
    example: {
      title: 'Updated task title',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      assigneeId: '660e8400-e29b-41d4-a716-446655440001',
    },
  })
  @ValidateNested()
  @Type(() => UpdateTaskDto)
  updateData!: UpdateTaskDto;
}

/**
 * DTO for bulk task updates
 *
 * Allows updating multiple tasks in a single operation with
 * different update data for each task.
 */
export class BulkTaskUpdateDto {
  /**
   * Array of task updates to perform
   *
   * Maximum of 50 tasks can be updated in a single bulk operation
   * to prevent performance issues.
   */
  @ApiProperty({
    description:
      'Array of task updates to perform in bulk operation. Each item must contain "taskId" and "updateData" properties. The "updateData" object can contain any valid task update fields (title, status, priority, assigneeId, etc.)',
    type: [BulkTaskUpdateItem],
    minItems: 1,
    maxItems: 50,
    examples: {
      'simple-updates': {
        summary: 'Simple status and priority updates',
        value: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            updateData: {
              status: 'IN_PROGRESS',
              priority: 'HIGH',
            },
          },
          {
            taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
            updateData: {
              status: 'COMPLETED',
            },
          },
        ],
      },
      'comprehensive-updates': {
        summary: 'Comprehensive task updates with multiple fields',
        value: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            updateData: {
              title: 'Updated task title',
              status: 'IN_PROGRESS',
              priority: 'HIGH',
              assigneeId: '660e8400-e29b-41d4-a716-446655440001',
            },
          },
        ],
      },
      'common-mistake': {
        summary:
          'INCORRECT: Missing updateData wrapper (will cause validation error)',
        value: [
          {
            taskId: '550e8400-e29b-41d4-a716-446655440000',
            status: 'IN_PROGRESS', // ❌ Should be wrapped in updateData
            priority: 'HIGH', // ❌ Should be wrapped in updateData
          },
        ],
      },
    },
    example: [
      {
        taskId: '550e8400-e29b-41d4-a716-446655440000',
        updateData: {
          status: 'IN_PROGRESS',
          priority: 'HIGH',
        },
      },
      {
        taskId: '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
        updateData: {
          title: 'Updated task title',
          assigneeId: '660e8400-e29b-41d4-a716-446655440001',
        },
      },
    ],
  })
  @IsArray({
    message:
      'updates must be an array of task update objects. Expected format: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
  })
  @ArrayNotEmpty({
    message:
      'At least one task update must be provided in the updates array. Ensure your request body contains: {"updates": [{"taskId": "uuid", "updateData": {...}}]}',
  })
  @ArrayMaxSize(50, {
    message:
      'Maximum 50 tasks can be updated in a single bulk operation. Please reduce the number of items in the updates array.',
  })
  @ValidateNested({ each: true })
  @Type(() => BulkTaskUpdateItem)
  updates!: BulkTaskUpdateItem[];
}

/**
 * Response for a single task in bulk update operation
 */
export class BulkTaskUpdateResultItem {
  /**
   * ID of the task
   */
  @ApiProperty({
    description: 'UUID of the task',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  taskId!: string;

  /**
   * Whether the update was successful
   */
  @ApiProperty({
    description: 'Whether the update was successful',
    example: true,
  })
  success!: boolean;

  /**
   * Error message if update failed
   */
  @ApiPropertyOptional({
    description: 'Error message if update failed',
    example: 'Task not found',
  })
  error?: string;
}

/**
 * Response DTO for bulk task update operation
 */
export class BulkTaskUpdateResponseDto {
  /**
   * Total number of tasks processed
   */
  @ApiProperty({
    description: 'Total number of tasks processed',
    example: 5,
  })
  totalProcessed!: number;

  /**
   * Number of successful updates
   */
  @ApiProperty({
    description: 'Number of successful updates',
    example: 4,
  })
  successCount!: number;

  /**
   * Number of failed updates
   */
  @ApiProperty({
    description: 'Number of failed updates',
    example: 1,
  })
  failureCount!: number;

  /**
   * Detailed results for each task
   */
  @ApiProperty({
    description: 'Detailed results for each task',
    type: [BulkTaskUpdateResultItem],
  })
  results!: BulkTaskUpdateResultItem[];
}
