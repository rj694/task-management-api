import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsUUID, ArrayNotEmpty, ArrayMaxSize } from 'class-validator';

/**
 * DTO for bulk task deletion
 *
 * Allows deleting multiple tasks in a single operation.
 */
export class BulkTaskDeleteDto {
  /**
   * Array of task IDs to delete
   *
   * Maximum of 50 tasks can be deleted in a single bulk operation
   * to prevent performance issues.
   */
  @ApiProperty({
    description: 'Array of task UUIDs to delete in bulk operation',
    type: [String],
    minItems: 1,
    maxItems: 50,
    example: [
      '550e8400-e29b-41d4-a716-446655440000',
      '6ba7b810-4dad-41d1-80b4-00c04fd430c8',
      '7ca8c930-4dad-41d1-80b4-00c04fd430c9',
    ],
  })
  @IsArray({
    message: 'taskIds must be an array of UUID strings',
  })
  @ArrayNotEmpty({
    message: 'At least one task ID must be provided in the taskIds array',
  })
  @ArrayMaxSize(50, {
    message: 'Maximum 50 tasks can be deleted in a single bulk operation',
  })
  @IsUUID(4, {
    each: true,
    message: 'Each task ID must be a valid UUID format',
  })
  taskIds!: string[];
}

/**
 * Response for a single task in bulk delete operation
 */
export class BulkTaskDeleteResultItem {
  /**
   * ID of the task
   */
  @ApiProperty({
    description: 'UUID of the task',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  taskId!: string;

  /**
   * Whether the deletion was successful
   */
  @ApiProperty({
    description: 'Whether the deletion was successful',
    example: true,
  })
  success!: boolean;

  /**
   * Error message if deletion failed
   */
  @ApiPropertyOptional({
    description: 'Error message if deletion failed',
    example: 'Task not found',
  })
  error?: string;
}

/**
 * Response DTO for bulk task delete operation
 */
export class BulkTaskDeleteResponseDto {
  /**
   * Total number of tasks processed
   */
  @ApiProperty({
    description: 'Total number of tasks processed',
    example: 5,
  })
  totalProcessed!: number;

  /**
   * Number of successful deletions
   */
  @ApiProperty({
    description: 'Number of successful deletions',
    example: 4,
  })
  successCount!: number;

  /**
   * Number of failed deletions
   */
  @ApiProperty({
    description: 'Number of failed deletions',
    example: 1,
  })
  failureCount!: number;

  /**
   * Detailed results for each task
   */
  @ApiProperty({
    description: 'Detailed results for each task',
    type: [BulkTaskDeleteResultItem],
  })
  results!: BulkTaskDeleteResultItem[];
}
