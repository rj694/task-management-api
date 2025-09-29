import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { validate as isValidUuid } from 'uuid';
import DOMPurify from 'isomorphic-dompurify';
import { VALIDATION_MESSAGES } from '@common/constants/validation-messages.constants';
import { TaskSortField, SortOrder } from '@modules/tasks/dto/task-filter.dto';
import { TaskStatus, Priority } from '@prisma/client';

/**
 * Custom validation decorators for enhanced API input validation
 *
 * Provides reusable validation patterns for common business rules,
 * security concerns, and data integrity requirements.
 */

// ========================================
// Business Rule Validators
// ========================================

/**
 * Validates project name format
 * Must be 1-100 characters, alphanumeric with spaces, hyphens, underscores
 */
@ValidatorConstraint({ name: 'isValidProjectName', async: false })
export class IsValidProjectNameConstraint
  implements ValidatorConstraintInterface
{
  validate(projectName: string): boolean {
    if (!projectName || typeof projectName !== 'string') {
      return false;
    }

    // Check length
    if (projectName.length < 1 || projectName.length > 100) {
      return false;
    }

    // Must not be only whitespace
    if (projectName.trim().length === 0) {
      return false;
    }

    // Check format: alphanumeric with spaces, hyphens, underscores, periods
    // No newlines, tabs, or control characters allowed
    const projectNameRegex = /^[a-zA-Z0-9 \-_.]+$/;
    if (!projectNameRegex.test(projectName)) {
      return false;
    }

    // No multiple consecutive spaces
    if (/  +/.test(projectName)) {
      return false;
    }

    // No leading or trailing whitespace
    if (projectName !== projectName.trim()) {
      return false;
    }

    return true;
  }

  defaultMessage(): string {
    return 'Project name must be 1-100 characters long and contain only letters, numbers, spaces, hyphens, underscores, and periods';
  }
}

/**
 * Project name validation decorator
 */
export function IsValidProjectName(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsValidProjectNameConstraint,
    });
  };
}

/**
 * Validates task title format
 * Must be 1-200 characters with meaningful content
 */
@ValidatorConstraint({ name: 'isValidTaskTitle', async: false })
export class IsValidTaskTitleConstraint
  implements ValidatorConstraintInterface
{
  validate(title: string): boolean {
    if (!title || typeof title !== 'string') {
      return false;
    }

    // Check length
    if (title.length < 1 || title.length > 200) {
      return false;
    }

    // Must contain at least one alphanumeric character
    if (!/[a-zA-Z0-9]/.test(title)) {
      return false;
    }

    // Must not be only whitespace
    if (title.trim().length === 0) {
      return false;
    }

    return true;
  }

  defaultMessage(): string {
    return 'Task title must be 1-200 characters long and contain meaningful content';
  }
}

/**
 * Task title validation decorator
 */
export function IsValidTaskTitle(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsValidTaskTitleConstraint,
    });
  };
}

/**
 * Validates username format with enhanced rules
 * 3-30 characters, alphanumeric with underscores, no leading/trailing underscores
 */
@ValidatorConstraint({ name: 'isValidUsername', async: false })
export class IsValidUsernameConstraint implements ValidatorConstraintInterface {
  validate(username: string): boolean {
    if (!username || typeof username !== 'string') {
      return false;
    }

    // Check length
    if (username.length < 3 || username.length > 30) {
      return false;
    }

    // Check format: alphanumeric with underscores
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      return false;
    }

    // No leading or trailing underscores
    if (username.startsWith('_') || username.endsWith('_')) {
      return false;
    }

    // No consecutive underscores
    if (username.includes('__')) {
      return false;
    }

    // Must start with a letter or number
    if (!/^[a-zA-Z0-9]/.test(username)) {
      return false;
    }

    return true;
  }

  defaultMessage(): string {
    return 'Username must be 3-30 characters, alphanumeric with underscores, cannot start/end with underscores or contain consecutive underscores';
  }
}

/**
 * Enhanced username validation decorator
 */
export function IsValidUsername(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsValidUsernameConstraint,
    });
  };
}

/**
 * Validates password strength with comprehensive requirements
 */
@ValidatorConstraint({ name: 'isStrongPassword', async: false })
export class IsStrongPasswordConstraint
  implements ValidatorConstraintInterface
{
  validate(password: string): boolean {
    if (!password || typeof password !== 'string') {
      return false;
    }

    // Length check
    if (password.length < 8 || password.length > 128) {
      return false;
    }

    // Must contain lowercase letter
    if (!/[a-z]/.test(password)) {
      return false;
    }

    // Must contain uppercase letter
    if (!/[A-Z]/.test(password)) {
      return false;
    }

    // Must contain number
    if (!/\d/.test(password)) {
      return false;
    }

    // Must contain special character
    // Support comprehensive set of special characters that are commonly used
    // and that the API can handle properly with JSON.stringify()
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password)) {
      return false;
    }

    // No common weak patterns
    const weakPatterns = [
      /^(.)\1+$/, // All same character
      /^(012|123|234|345|456|567|678|789|890|abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz)/i, // Sequential
      /^(qwerty|asdfgh|zxcvbn)/i, // Keyboard patterns
    ];

    if (weakPatterns.some(pattern => pattern.test(password))) {
      return false;
    }

    return true;
  }

  defaultMessage(): string {
    return 'Password must be 8-128 characters with uppercase, lowercase, number, special character, and no weak patterns';
  }
}

/**
 * Strong password validation decorator
 */
export function IsStrongPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsStrongPasswordConstraint,
    });
  };
}

// ========================================
// Data Format Validators
// ========================================

/**
 * Validates future date (must be in the future)
 */
@ValidatorConstraint({ name: 'isFutureDate', async: false })
export class IsFutureDateConstraint implements ValidatorConstraintInterface {
  validate(dateString: string): boolean {
    if (!dateString) {
      return true; // Optional field
    }

    const date = new Date(dateString);
    const now = new Date();

    // Check if valid date
    if (isNaN(date.getTime())) {
      return false;
    }

    // Must be in the future (at least 1 minute from now)
    const minFutureTime = new Date(now.getTime() + 60000); // 1 minute buffer
    return date > minFutureTime;
  }

  defaultMessage(): string {
    return 'Date must be in the future';
  }
}

/**
 * Future date validation decorator
 */
export function IsFutureDate(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsFutureDateConstraint,
    });
  };
}

/**
 * Validates UUID v4 format specifically
 */
@ValidatorConstraint({ name: 'isUUIDv4', async: false })
export class IsUUIDv4Constraint implements ValidatorConstraintInterface {
  validate(uuid: string): boolean {
    if (!uuid) {
      return true; // Optional field
    }

    return isValidUuid(uuid);
  }

  defaultMessage(): string {
    return 'Must be a valid UUID v4 format';
  }
}

/**
 * UUID v4 validation decorator
 */
export function IsUUIDv4(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsUUIDv4Constraint,
    });
  };
}

// ========================================
// Security Validators
// ========================================

/**
 * Sanitises and validates text input to prevent XSS
 */
@ValidatorConstraint({ name: 'isSafeText', async: false })
export class IsSafeTextConstraint implements ValidatorConstraintInterface {
  validate(text: string, _args: ValidationArguments): boolean {
    if (!text || typeof text !== 'string') {
      return !text; // Empty is valid if optional
    }

    // Sanitise the text
    const sanitised = DOMPurify.sanitize(text, {
      ALLOWED_TAGS: [],
      ALLOWED_ATTR: [],
    });

    // If sanitised version is different, it contained unsafe content
    if (sanitised !== text) {
      return false;
    }

    // Additional checks for suspicious patterns
    const suspiciousPatterns = [
      /<script/i,
      /javascript:/i,
      /data:text\/html/i,
      /vbscript:/i,
      /on\w+\s*=/i, // Event handlers like onclick=
    ];

    return !suspiciousPatterns.some(pattern => pattern.test(text));
  }

  defaultMessage(): string {
    return 'Text contains potentially unsafe content';
  }
}

/**
 * Safe text validation decorator (prevents XSS)
 */
export function IsSafeText(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsSafeTextConstraint,
    });
  };
}

/**
 * Validates that text doesn't contain SQL injection patterns
 */
@ValidatorConstraint({ name: 'isSafeSQLText', async: false })
export class IsSafeSQLTextConstraint implements ValidatorConstraintInterface {
  validate(text: string): boolean {
    if (!text || typeof text !== 'string') {
      return true; // Optional field or empty is safe
    }

    // SQL injection patterns - more specific to avoid false positives
    const sqlPatterns = [
      /('|(\\'))|(;|;\\s)/i, // Single quotes and semicolons
      /\b(select|insert|update|delete|drop|create|alter|exec|execute|union)\s+/i, // SQL commands with space
      /--\s*$/m, // SQL comments at end of line
      /\/\*[\s\S]*?\*\//, // Multi-line comments
      /\bxp_\w+/i, // Extended stored procedures
      /\bsp_\w+/i, // Stored procedures
      /\b(or|and)\s+['"]?\w+['"]?\s*=\s*['"]?\w*['"]?\s*(or|and|$)/i, // Classic injection patterns
    ];

    return !sqlPatterns.some(pattern => pattern.test(text));
  }

  defaultMessage(): string {
    return 'Text contains potentially unsafe SQL patterns';
  }
}

/**
 * SQL-safe text validation decorator
 */
export function IsSafeSQLText(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsSafeSQLTextConstraint,
    });
  };
}

// ========================================
// International Field Validators
// ========================================

/**
 * Validates colour/color field accepting both British and American spellings
 * Ensures mutual exclusivity and proper hex format validation
 */
@ValidatorConstraint({ name: 'acceptsBothColorSpellings', async: false })
export class AcceptsBothColorSpellingsConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, validationArguments: ValidationArguments): boolean {
    const object = validationArguments.object as Record<string, unknown>;
    const { color, colour } = object;

    // Check if both fields are provided (not allowed)
    if (color !== undefined && colour !== undefined) {
      return false;
    }

    // Get the actual colour value (from either field)
    const colorValue = color || colour;

    // If no colour value provided, it's valid (optional field)
    if (colorValue === undefined) {
      return true;
    }

    // Validate the colour value format
    if (typeof colorValue !== 'string') {
      return false;
    }

    // Validate hex colour format
    const hexColorRegex = /^#[0-9a-fA-F]{6}$/;
    return hexColorRegex.test(colorValue);
  }

  defaultMessage(validationArguments: ValidationArguments): string {
    const object = validationArguments.object as Record<string, unknown>;
    const { color, colour } = object;

    if (color !== undefined && colour !== undefined) {
      return 'Only one of "color" or "colour" can be provided, not both';
    }

    return 'Color must be a valid hex color code (e.g. #3b82f6)';
  }
}

/**
 * Decorator that accepts both British and American spellings of colour
 * Validates mutual exclusivity and hex format
 */
export function AcceptsBothColorSpellings(
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: AcceptsBothColorSpellingsConstraint,
    });
  };
}

// ========================================
// API Design Validators
// ========================================

/**
 * Validates that a field should not exist in the request body
 * when it's already provided in the URL path. This decorator
 * helps enforce proper RESTful API design principles.
 */
@ValidatorConstraint({ name: 'shouldNotExistInBody', async: false })
export class ShouldNotExistInBodyConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, _validationArguments: ValidationArguments): boolean {
    // If the field exists (is not undefined), validation fails
    return value === undefined;
  }

  defaultMessage(validationArguments: ValidationArguments): string {
    const propertyName = validationArguments.property;

    // Use centralised validation messages for consistency
    if (propertyName === 'projectId') {
      return `property ${propertyName} should not exist. ${VALIDATION_MESSAGES.API_DESIGN.PROJECT_ID_IN_BODY}`;
    }

    return `property ${VALIDATION_MESSAGES.API_DESIGN.FIELD_IN_PATH(propertyName)}`;
  }
}

/**
 * Decorator that validates a field should not be present in the request body.
 * Used for enforcing RESTful API design where URL path parameters should not
 * be duplicated in the request body.
 *
 * @param validationOptions - Standard validation options
 *
 * @example
 * ```typescript
 * class CreateTaskDto {
 *   @ShouldNotExistInBody()
 *   @IsOptional() // This should always be optional since it shouldn't exist
 *   projectId?: string;
 * }
 * ```
 */
export function ShouldNotExistInBody(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: ShouldNotExistInBodyConstraint,
    });
  };
}

// ========================================
// Cross-Field Validators
// ========================================

/**
 * Validates that one field matches another (useful for password confirmation)
 */
export function IsMatchingField(
  property: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [property],
      validator: {
        name: 'isMatchingField',
        validate(value: unknown, validationArguments: ValidationArguments) {
          const [relatedPropertyName] = validationArguments.constraints as [
            string,
          ];
          const relatedValue = (
            validationArguments.object as Record<string, unknown>
          )[relatedPropertyName];
          return value === relatedValue;
        },
        defaultMessage(validationArguments: ValidationArguments) {
          const [relatedPropertyName] = validationArguments.constraints as [
            string,
          ];
          return `${propertyName} must match ${relatedPropertyName}`;
        },
      },
    });
  };
}

/**
 * Validates that a date field is after another date field
 */
export function IsAfterDate(
  property: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [property],
      validator: {
        name: 'isAfterDate',
        validate(value: unknown, validationArguments: ValidationArguments) {
          const [relatedPropertyName] = validationArguments.constraints as [
            string,
          ];
          const relatedValue = (
            validationArguments.object as Record<string, unknown>
          )[relatedPropertyName];

          if (!value || !relatedValue) {
            return true; // If either is missing, let other validators handle it
          }

          const currentDate = new Date(value as string);
          const relatedDate = new Date(relatedValue as string);

          // Check if both are valid dates
          if (isNaN(currentDate.getTime()) || isNaN(relatedDate.getTime())) {
            return false;
          }

          return currentDate > relatedDate;
        },
        defaultMessage(validationArguments: ValidationArguments) {
          const [relatedPropertyName] = validationArguments.constraints as [
            string,
          ];
          return `${propertyName} must be after ${relatedPropertyName}`;
        },
      },
    });
  };
}

// ========================================
// Query Parameter Validators
// ========================================

/**
 * Validates task sort field with helpful error messages for common mistakes
 */
@ValidatorConstraint({ name: 'isValidTaskSortField', async: false })
export class IsValidTaskSortFieldConstraint
  implements ValidatorConstraintInterface
{
  validate(field: string): boolean {
    if (!field) {
      return true; // Optional field
    }

    return Object.values(TaskSortField).includes(field as TaskSortField);
  }

  defaultMessage(args: ValidationArguments): string {
    const field = args.value as string;
    const validFields = Object.values(TaskSortField);

    // Check for common mistakes and provide helpful suggestions
    const commonMistakes: Record<string, string> = {
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      dueDate: 'due_date',
      completedAt: 'completed_at',
      created: 'created_at',
      updated: 'updated_at',
      due: 'due_date',
      completed: 'completed_at',
      name: 'title',
    };

    if (field && commonMistakes[field]) {
      return `sort_by field '${field}' is not valid. Did you mean '${commonMistakes[field]}'? Valid options are: ${validFields.join(', ')}`;
    }

    return VALIDATION_MESSAGES.QUERY_PARAMS.SORT_FIELD_INVALID(
      field,
      validFields,
    );
  }
}

/**
 * Task sort field validation decorator with enhanced error messages
 */
export function IsValidTaskSortField(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: () => IsValidTaskSortFieldConstraint,
    });
  };
}

/**
 * Validates sort order with helpful error messages
 */
@ValidatorConstraint({ name: 'isValidSortOrder', async: false })
export class IsValidSortOrderConstraint
  implements ValidatorConstraintInterface
{
  validate(order: string): boolean {
    if (!order) {
      return true; // Optional field
    }

    return Object.values(SortOrder).includes(order as SortOrder);
  }

  defaultMessage(args: ValidationArguments): string {
    const order = args.value as string;

    // Check for common mistakes
    const commonMistakes: Record<string, string> = {
      ascending: 'asc',
      descending: 'desc',
      up: 'asc',
      down: 'desc',
      '1': 'asc',
      '-1': 'desc',
    };

    if (order && commonMistakes[order.toLowerCase()]) {
      return `sort_order '${order}' is not valid. Did you mean '${commonMistakes[order.toLowerCase()]}'? Valid options are: asc, desc`;
    }

    return VALIDATION_MESSAGES.QUERY_PARAMS.SORT_ORDER_INVALID(order);
  }
}

/**
 * Sort order validation decorator with enhanced error messages
 */
export function IsValidSortOrder(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: () => IsValidSortOrderConstraint,
    });
  };
}

/**
 * Validates task status array with enhanced error messages
 */
@ValidatorConstraint({ name: 'isValidTaskStatusArray', async: false })
export class IsValidTaskStatusArrayConstraint
  implements ValidatorConstraintInterface
{
  validate(statuses: TaskStatus[]): boolean {
    if (!statuses || !Array.isArray(statuses)) {
      return true; // Let other validators handle this
    }

    return statuses.every(status => Object.values(TaskStatus).includes(status));
  }

  defaultMessage(args: ValidationArguments): string {
    const statuses = args.value as TaskStatus[];
    const validStatuses = Object.values(TaskStatus);

    if (!Array.isArray(statuses)) {
      return 'status must be an array of valid task statuses';
    }

    const invalidStatuses = statuses.filter(
      status => !Object.values(TaskStatus).includes(status),
    );

    // Check for common mistakes
    const commonMistakes: Record<string, string> = {
      done: 'COMPLETED',
      complete: 'COMPLETED',
      finished: 'COMPLETED',
      pending: 'TODO',
      open: 'TODO',
      new: 'TODO',
      'in-progress': 'IN_PROGRESS',
      in_progress: 'IN_PROGRESS',
      inprogress: 'IN_PROGRESS',
      progress: 'IN_PROGRESS',
      review: 'IN_REVIEW',
      reviewing: 'IN_REVIEW',
    };

    if (invalidStatuses.length > 0) {
      const suggestions = invalidStatuses.map(status => {
        const suggestion = commonMistakes[status.toLowerCase()];
        return suggestion
          ? `'${status}' → '${suggestion}'`
          : `'${status}' (unknown)`;
      });

      return `Invalid status values found. Suggestions: ${suggestions.join(', ')}. Valid options are: ${validStatuses.join(', ')}`;
    }

    return VALIDATION_MESSAGES.QUERY_PARAMS.STATUS_FILTER_INVALID(
      invalidStatuses,
      validStatuses,
    );
  }
}

/**
 * Enhanced task status array validation decorator
 */
export function IsValidTaskStatusArray(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: () => IsValidTaskStatusArrayConstraint,
    });
  };
}

/**
 * Validates priority array with enhanced error messages
 */
@ValidatorConstraint({ name: 'isValidPriorityArray', async: false })
export class IsValidPriorityArrayConstraint
  implements ValidatorConstraintInterface
{
  validate(priorities: Priority[]): boolean {
    if (!priorities || !Array.isArray(priorities)) {
      return true; // Let other validators handle this
    }

    return priorities.every(priority =>
      Object.values(Priority).includes(priority),
    );
  }

  defaultMessage(args: ValidationArguments): string {
    const priorities = args.value as Priority[];
    const validPriorities = Object.values(Priority);

    if (!Array.isArray(priorities)) {
      return 'priority must be an array of valid priority levels';
    }

    const invalidPriorities = priorities.filter(
      priority => !Object.values(Priority).includes(priority),
    );

    // Check for common mistakes
    const commonMistakes: Record<string, string> = {
      critical: 'URGENT',
      highest: 'URGENT',
      top: 'URGENT',
      important: 'HIGH',
      major: 'HIGH',
      normal: 'MEDIUM',
      standard: 'MEDIUM',
      regular: 'MEDIUM',
      minor: 'LOW',
      small: 'LOW',
      trivial: 'LOW',
    };

    if (invalidPriorities.length > 0) {
      const suggestions = invalidPriorities.map(priority => {
        const suggestion = commonMistakes[priority.toLowerCase()];
        return suggestion
          ? `'${priority}' → '${suggestion}'`
          : `'${priority}' (unknown)`;
      });

      return `Invalid priority values found. Suggestions: ${suggestions.join(', ')}. Valid options are: ${validPriorities.join(', ')}`;
    }

    return VALIDATION_MESSAGES.QUERY_PARAMS.PRIORITY_FILTER_INVALID(
      invalidPriorities,
      validPriorities,
    );
  }
}

/**
 * Enhanced priority array validation decorator
 */
export function IsValidPriorityArray(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: () => IsValidPriorityArrayConstraint,
    });
  };
}
