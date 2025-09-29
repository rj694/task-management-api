import { Transform, TransformOptions } from 'class-transformer';
import { Priority } from '@prisma/client';

/**
 * Available priority values as a readonly array for validation
 */
export const PRIORITY_VALUES: readonly Priority[] = [
  Priority.LOW,
  Priority.MEDIUM,
  Priority.HIGH,
  Priority.URGENT,
] as const;

/**
 * Transform function to normalise priority values to uppercase
 *
 * This transformer accepts priority values in any case (uppercase, lowercase, or mixed)
 * and normalises them to the proper enum format expected by the system.
 *
 * **Use Cases:**
 * - Accepts user input like "medium", "MEDIUM", "Medium"
 * - Normalises all to "MEDIUM" for consistency
 * - Maintains backwards compatibility with existing uppercase inputs
 * - Provides clear error handling for invalid values
 *
 * **Behaviour:**
 * - Returns undefined for null/undefined inputs (preserves optional fields)
 * - Converts valid strings to uppercase Priority enum values
 * - Returns the original value unchanged if it's not a string (for validation errors)
 * - Returns the original value unchanged if it's not a valid Priority (for validation errors)
 *
 * @param value - The input value to transform
 * @returns Normalised Priority enum value or undefined/original value
 *
 * @example
 * ```typescript
 * @Transform(normalisePriority)
 * @IsEnum(Priority)
 * priority?: Priority;
 * ```
 */
function normalisePriority({ value }: { value: unknown }): unknown {
  // Handle null/undefined values (preserves optional field behaviour)
  if (value === null || value === undefined) {
    return value;
  }

  // Only process string values
  if (typeof value !== 'string') {
    return value; // Return unchanged for validation to handle
  }

  // Convert to uppercase and check if it's a valid Priority enum value
  const upperValue = value.toUpperCase() as Priority;

  // Verify the normalised value is actually a valid Priority enum
  if (PRIORITY_VALUES.includes(upperValue)) {
    return upperValue;
  }

  // Return original value for invalid strings so validation can catch it
  return value;
}

/**
 * Class-transformer decorator for normalising Priority enum values
 *
 * Apply this decorator to Priority fields in DTOs to enable case-insensitive input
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
 *     enum: Priority,
 *     description: 'Task priority level (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormalisePriority()
 *   @IsEnum(Priority, { message: ENTITY_VALIDATION_MESSAGES.TASK.PRIORITY })
 *   priority?: Priority;
 * }
 * ```
 */
export function NormalisePriority(options?: TransformOptions) {
  return Transform(normalisePriority, options);
}

/**
 * Array version of priority normalisation for filtering and bulk operations
 *
 * Handles arrays of priority values, normalising each element whilst preserving
 * the array structure for subsequent validation. Also converts single values to arrays
 * for consistency with query parameter handling.
 *
 * @param value - Array or single priority value to normalise
 * @returns Array with normalised Priority values
 *
 * @example
 * ```typescript
 * @Transform(({ value }) => normalisePriorityArray(value))
 * @IsArray()
 * @IsEnum(Priority, { each: true })
 * priorities?: Priority[];
 * ```
 */
function normalisePriorityArray({ value }: { value: unknown }): unknown {
  // Handle null/undefined values
  if (value === null || value === undefined) {
    return value;
  }

  // Handle arrays normally
  if (Array.isArray(value)) {
    // Transform each element in the array
    return value.map(item => normalisePriority({ value: item }));
  }

  // Convert single string values to arrays (common with query parameters)
  if (typeof value === 'string') {
    return [normalisePriority({ value })];
  }

  // Return non-string, non-array values unchanged for validation to handle
  return value;
}

/**
 * Class-transformer decorator for normalising arrays of Priority enum values
 *
 * Use this for filtering endpoints and bulk operations that accept multiple priority values.
 *
 * @example
 * ```typescript
 * export class TaskFilterDto {
 *   @ApiPropertyOptional({
 *     enum: Priority,
 *     isArray: true,
 *     description: 'Filter by priority levels (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormalisePriorityArray()
 *   @IsArray()
 *   @IsEnum(Priority, { each: true })
 *   priorities?: Priority[];
 * }
 * ```
 */
export function NormalisePriorityArray(options?: TransformOptions) {
  return Transform(normalisePriorityArray, options);
}
