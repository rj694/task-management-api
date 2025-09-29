import { Transform, TransformOptions } from 'class-transformer';
import { TaskStatus } from '@prisma/client';

/**
 * Available task status values as a readonly array for validation
 */
export const TASK_STATUS_VALUES: readonly TaskStatus[] = [
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.IN_REVIEW,
  TaskStatus.COMPLETED,
] as const;

/**
 * Transform function to normalise task status values to uppercase
 *
 * This transformer accepts status values in any case (uppercase, lowercase, or mixed)
 * and normalises them to the proper enum format expected by the system.
 *
 * **Use Cases:**
 * - Accepts user input like "todo", "TODO", "Todo"
 * - Accepts "in_progress", "IN_PROGRESS", "In_Progress"
 * - Accepts "done", "DONE", "Done" (aliased to "COMPLETED")
 * - Normalises all to proper enum format for consistency
 * - Maintains backwards compatibility with existing uppercase inputs
 * - Provides clear error handling for invalid values
 *
 * **Alias Support:**
 * - "DONE" (any case) is automatically converted to "COMPLETED"
 * - This improves user experience whilst maintaining internal consistency
 * - Database still stores "COMPLETED" to preserve data integrity
 *
 * **Behaviour:**
 * - Returns undefined for null/undefined inputs (preserves optional fields)
 * - Converts valid strings to uppercase TaskStatus enum values
 * - Maps "DONE" alias to "COMPLETED" enum value
 * - Returns the original value unchanged if it's not a string (for validation errors)
 * - Returns the original value unchanged if it's not a valid TaskStatus (for validation errors)
 *
 * @param value - The input value to transform
 * @returns Normalised TaskStatus enum value or undefined/original value
 *
 * @example
 * ```typescript
 * @Transform(normaliseTaskStatus)
 * @IsEnum(TaskStatus)
 * status?: TaskStatus;
 * ```
 */
function normaliseTaskStatus({ value }: { value: unknown }): unknown {
  // Handle null/undefined values (preserves optional field behaviour)
  if (value === null || value === undefined) {
    return value;
  }

  // Only process string values
  if (typeof value !== 'string') {
    return value; // Return unchanged for validation to handle
  }

  // Convert to uppercase for consistent processing
  const upperValue = value.toUpperCase();

  // Handle "DONE" alias - map to "COMPLETED" for internal consistency
  if (upperValue === 'DONE') {
    return TaskStatus.COMPLETED;
  }

  // Check if it's a valid TaskStatus enum value
  const taskStatus = upperValue as TaskStatus;
  if (TASK_STATUS_VALUES.includes(taskStatus)) {
    return taskStatus;
  }

  // Return original value for invalid strings so validation can catch it
  return value;
}

/**
 * Class-transformer decorator for normalising TaskStatus enum values
 *
 * Apply this decorator to TaskStatus fields in DTOs to enable case-insensitive input
 * whilst maintaining strict validation and type safety.
 *
 * **Industry Best Practice:**
 * Follows the principle of "be liberal in what you accept, conservative in what you send"
 * by accepting flexible input formats whilst maintaining strict internal consistency.
 *
 * @example
 * ```typescript
 * export class CreateTaskDto {
 *   @ApiPropertyOptional({
 *     enum: TaskStatus,
 *     description: 'Task status (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormaliseTaskStatus()
 *   @IsEnum(TaskStatus, { message: ENTITY_VALIDATION_MESSAGES.TASK.STATUS })
 *   status?: TaskStatus;
 * }
 * ```
 */
export function NormaliseTaskStatus(options?: TransformOptions) {
  return Transform(normaliseTaskStatus, options);
}

/**
 * Array version of task status normalisation for filtering and bulk operations
 *
 * Handles arrays of status values, normalising each element whilst preserving
 * the array structure for subsequent validation. Also converts single values to arrays
 * for consistency with query parameter handling. Supports the "DONE" alias.
 *
 * @param value - Array or single status value to normalise
 * @returns Array with normalised TaskStatus values
 *
 * @example
 * ```typescript
 * @Transform(({ value }) => normaliseTaskStatusArray(value))
 * @IsArray()
 * @IsEnum(TaskStatus, { each: true })
 * statuses?: TaskStatus[];
 * ```
 */
function normaliseTaskStatusArray({ value }: { value: unknown }): unknown {
  // Handle null/undefined values
  if (value === null || value === undefined) {
    return value;
  }

  // Handle arrays normally
  if (Array.isArray(value)) {
    // Transform each element in the array
    return value.map(item => normaliseTaskStatus({ value: item }));
  }

  // Convert single string values to arrays (common with query parameters)
  if (typeof value === 'string') {
    return [normaliseTaskStatus({ value })];
  }

  // Return non-string, non-array values unchanged for validation to handle
  return value;
}

/**
 * Class-transformer decorator for normalising arrays of TaskStatus enum values
 *
 * Use this for filtering endpoints and bulk operations that accept multiple status values.
 *
 * @example
 * ```typescript
 * export class TaskFilterDto {
 *   @ApiPropertyOptional({
 *     enum: TaskStatus,
 *     isArray: true,
 *     description: 'Filter by status values (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormaliseTaskStatusArray()
 *   @IsArray()
 *   @IsEnum(TaskStatus, { each: true })
 *   statuses?: TaskStatus[];
 * }
 * ```
 */
export function NormaliseTaskStatusArray(options?: TransformOptions) {
  return Transform(normaliseTaskStatusArray, options);
}
