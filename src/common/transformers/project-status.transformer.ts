import { Transform, TransformOptions } from 'class-transformer';
import { ProjectStatus } from '@prisma/client';

/**
 * Available project status values as a readonly array for validation
 */
export const PROJECT_STATUS_VALUES: readonly ProjectStatus[] = [
  ProjectStatus.PLANNING,
  ProjectStatus.ACTIVE,
  ProjectStatus.ON_HOLD,
  ProjectStatus.COMPLETED,
  ProjectStatus.ARCHIVED,
] as const;

/**
 * Transform function to normalise project status values to uppercase
 *
 * This transformer accepts project status values in any case (uppercase, lowercase, or mixed)
 * and normalises them to the proper enum format expected by the system.
 *
 * **Use Cases:**
 * - Accepts user input like "active", "ACTIVE", "Active"
 * - Normalises all to "ACTIVE" for consistency
 * - Maintains backwards compatibility with existing uppercase inputs
 * - Provides clear error handling for invalid values
 *
 * **Behaviour:**
 * - Returns undefined for null/undefined inputs (preserves optional fields)
 * - Converts valid strings to uppercase ProjectStatus enum values
 * - Returns the original value unchanged if it's not a string (for validation errors)
 * - Returns the original value unchanged if it's not a valid ProjectStatus (for validation errors)
 *
 * @param value - The input value to transform
 * @returns Normalised ProjectStatus enum value or undefined/original value
 *
 * @example
 * ```typescript
 * @Transform(normaliseProjectStatus)
 * @IsEnum(ProjectStatus)
 * status?: ProjectStatus;
 * ```
 */
function normaliseProjectStatus({ value }: { value: unknown }): unknown {
  // Handle null/undefined values (preserves optional field behaviour)
  if (value === null || value === undefined) {
    return value;
  }

  // Only process string values
  if (typeof value !== 'string') {
    return value; // Return unchanged for validation to handle
  }

  // Convert to uppercase and check if it's a valid ProjectStatus enum value
  const upperValue = value.toUpperCase() as ProjectStatus;

  // Verify the normalised value is actually a valid ProjectStatus enum
  if (PROJECT_STATUS_VALUES.includes(upperValue)) {
    return upperValue;
  }

  // Return original value for invalid strings so validation can catch it
  return value;
}

/**
 * Class-transformer decorator for normalising ProjectStatus enum values
 *
 * Apply this decorator to ProjectStatus fields in DTOs to enable case-insensitive input
 * whilst maintaining strict validation and type safety.
 *
 * **Industry Best Practice:**
 * Follows the principle of "be liberal in what you accept, conservative in what you send"
 * by accepting flexible input formats whilst maintaining strict internal consistency.
 *
 * @example
 * ```typescript
 * export class CreateProjectDto {
 *   @ApiPropertyOptional({
 *     enum: ProjectStatus,
 *     description: 'Project status (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormaliseProjectStatus()
 *   @IsEnum(ProjectStatus, { message: ENTITY_VALIDATION_MESSAGES.PROJECT.STATUS })
 *   status?: ProjectStatus;
 * }
 * ```
 */
export function NormaliseProjectStatus(options?: TransformOptions) {
  return Transform(normaliseProjectStatus, options);
}

/**
 * Array version of project status normalisation for filtering and bulk operations
 *
 * Handles arrays of project status values, normalising each element whilst preserving
 * the array structure for subsequent validation. Also converts single values to arrays
 * for consistency with query parameter handling.
 *
 * @param value - Array or single project status value to normalise
 * @returns Array with normalised ProjectStatus values
 *
 * @example
 * ```typescript
 * @Transform(({ value }) => normaliseProjectStatusArray(value))
 * @IsArray()
 * @IsEnum(ProjectStatus, { each: true })
 * statuses?: ProjectStatus[];
 * ```
 */
function normaliseProjectStatusArray({ value }: { value: unknown }): unknown {
  // Handle null/undefined values
  if (value === null || value === undefined) {
    return value;
  }

  // Handle arrays normally
  if (Array.isArray(value)) {
    // Transform each element in the array
    return value.map(item => normaliseProjectStatus({ value: item }));
  }

  // Convert single string values to arrays (common with query parameters)
  if (typeof value === 'string') {
    return [normaliseProjectStatus({ value })];
  }

  // Return non-string, non-array values unchanged for validation to handle
  return value;
}

/**
 * Class-transformer decorator for normalising arrays of ProjectStatus enum values
 *
 * Use this for filtering endpoints and bulk operations that accept multiple project status values.
 *
 * @example
 * ```typescript
 * export class ProjectFilterDto {
 *   @ApiPropertyOptional({
 *     enum: ProjectStatus,
 *     isArray: true,
 *     description: 'Filter by project statuses (case-insensitive)',
 *   })
 *   @IsOptional()
 *   @NormaliseProjectStatusArray()
 *   @IsArray()
 *   @IsEnum(ProjectStatus, { each: true })
 *   statuses?: ProjectStatus[];
 * }
 * ```
 */
export function NormaliseProjectStatusArray(options?: TransformOptions) {
  return Transform(normaliseProjectStatusArray, options);
}
