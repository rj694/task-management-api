/**
 * Centralised validation message constants for consistent error responses
 *
 * These constants provide reusable, developer-friendly validation messages
 * that follow industry best practices for API error communication.
 *
 * @example
 * ```typescript
 * @IsString({ message: VALIDATION_MESSAGES.FIELD.STRING('title') })
 * @MaxLength(100, { message: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('title', 100) })
 * ```
 */

import {
  NotificationFrequency,
  Priority,
  ProjectStatus,
  TaskStatus,
} from '@prisma/client';

/**
 * Generic field validation message generators
 */
export const VALIDATION_MESSAGES = {
  /**
   * Standard field validation messages
   */
  FIELD: {
    REQUIRED: (field: string) => `${field} is required`,
    STRING: (field: string) => `${field} must be a valid string`,
    NUMBER: (field: string) => `${field} must be a valid number`,
    INTEGER: (field: string) => `${field} must be a valid integer`,
    BOOLEAN: (field: string) => `${field} must be a valid boolean`,
    EMAIL: (field: string) => `${field} must be a valid email address`,
    /**
     * UUID validation messages
     *
     * UUID v4 is required for security reasons as it uses cryptographically
     * random values, preventing information leakage that could occur with
     * UUID v1 (timestamp + MAC address) or other predictable formats.
     */
    UUID: (field: string) => `${field} must be a valid UUID version 4`,
    UUID_V4: (field: string) => `${field} must be a valid UUID version 4`,
    UUID_ANY: (field: string) => `${field} must be a valid UUID (any version)`,
    DATE: (field: string) => `${field} must be a valid ISO 8601 date string`,
    ARRAY: (field: string) => `${field} must be an array`,
    OBJECT: (field: string) => `${field} must be a valid object`,
    URL: (field: string) => `${field} must be a valid URL`,

    /**
     * Length validation messages
     */
    MIN_LENGTH: (field: string, min: number) =>
      `${field} must be at least ${min} character${min === 1 ? '' : 's'} long`,
    MAX_LENGTH: (field: string, max: number) =>
      `${field} must not be longer than ${max} character${max === 1 ? '' : 's'}`,
    LENGTH: (field: string, min: number, max: number) =>
      `${field} must be between ${min} and ${max} characters long`,

    /**
     * Numeric range validation messages
     */
    MIN: (field: string, min: number) => `${field} must be at least ${min}`,
    MAX: (field: string, max: number) =>
      `${field} must not be greater than ${max}`,
    RANGE: (field: string, min: number, max: number) =>
      `${field} must be between ${min} and ${max}`,

    /**
     * Array validation messages
     */
    ARRAY_MIN_SIZE: (field: string, min: number) =>
      `${field} must contain at least ${min} item${min === 1 ? '' : 's'}`,
    ARRAY_MAX_SIZE: (field: string, max: number) =>
      `${field} must contain no more than ${max} item${max === 1 ? '' : 's'}`,
    ARRAY_NOT_EMPTY: (field: string) => `${field} must not be empty`,
  },

  /**
   * Pattern validation messages
   */
  PATTERN: {
    TIME_FORMAT: (field: string) =>
      `${field} must be in HH:mm format (e.g., 09:30)`,
    COLOUR_HEX: (field: string) =>
      `${field} must be a valid hex colour code (e.g., #FF0000)`,
    SLUG: (field: string) =>
      `${field} must contain only lowercase letters, numbers, and hyphens`,
  },

  /**
   * Enum validation messages with dynamic value lists
   */
  ENUM: {
    PRIORITY: () => {
      const values = Object.values(Priority).join(', ');
      return `priority must be one of the following values: ${values}`;
    },
    TASK_STATUS: () => {
      const values = Object.values(TaskStatus).join(', ');
      return `status must be one of the following values: ${values}`;
    },
    PROJECT_STATUS: () => {
      const values = Object.values(ProjectStatus).join(', ');
      return `status must be one of the following values: ${values}`;
    },
    NOTIFICATION_FREQUENCY: () => {
      const values = Object.values(NotificationFrequency).join(', ');
      return `notificationFrequency must be one of the following values: ${values}`;
    },
    CUSTOM: (field: string, values: readonly string[]) =>
      `${field} must be one of the following values: ${values.join(', ')}`,
  },

  /**
   * Business logic validation messages
   */
  BUSINESS: {
    UNIQUE_EMAIL: 'A user with this email address already exists',
    UNIQUE_USERNAME: 'This username is already taken',
    PASSWORD_STRENGTH:
      'Password must contain at least 8 characters with uppercase, lowercase, number, and special character',
    DATE_FUTURE: (field: string) => `${field} must be a future date`,
    DATE_PAST: (field: string) => `${field} must be a past date`,
    START_BEFORE_END: 'Start date must be before end date',
  },

  /**
   * File validation messages
   */
  FILE: {
    REQUIRED: 'File is required',
    SIZE: (maxSizeMB: number) => `File size must not exceed ${maxSizeMB}MB`,
    TYPE: (allowedTypes: readonly string[]) =>
      `File type must be one of: ${allowedTypes.join(', ')}`,
    IMAGE_DIMENSIONS: (maxWidth: number, maxHeight: number) =>
      `Image dimensions must not exceed ${maxWidth}x${maxHeight} pixels`,
  },

  /**
   * Relationship validation messages
   */
  RELATION: {
    EXISTS: (entity: string) => `The specified ${entity} does not exist`,
    ACCESS_DENIED: (entity: string) =>
      `You do not have access to this ${entity}`,
    CANNOT_DELETE: (entity: string, reason: string) =>
      `Cannot delete ${entity}: ${reason}`,
    CIRCULAR_DEPENDENCY: 'This operation would create a circular dependency',
  },

  /**
   * RESTful API design validation messages
   */
  API_DESIGN: {
    FIELD_IN_PATH: (field: string) =>
      `${field} should not be included in the request body when provided in the URL path`,
    PROJECT_ID_IN_BODY:
      'projectId should not be included in the request body for project-scoped task creation. ' +
      'Use POST /api/v1/tasks if you need to specify projectId in the body.',
    REDUNDANT_FIELD: (field: string, endpoint: string) =>
      `${field} is redundant when using ${endpoint} as it's already specified in the URL path`,
    WRONG_ENDPOINT: (currentField: string, suggestedEndpoint: string) =>
      `To include ${currentField} in the request body, use ${suggestedEndpoint} instead`,
  },

  /**
   * Query parameter validation messages for better developer experience
   */
  QUERY_PARAMS: {
    /**
     * Sorting parameter messages
     */
    SORT_FIELD_INVALID: (field: string, validFields: string[]) =>
      `sort_by field '${field}' is not valid. Valid options are: ${validFields.join(', ')}`,
    SORT_ORDER_INVALID: (order: string) =>
      `sort_order '${order}' is not valid. Valid options are: asc, desc`,
    SORT_SYNTAX_HELP: (invalidParam: string) =>
      `Parameter '${invalidParam}' is not supported. Use 'sort_by' and 'sort_order' instead. Example: ?sort_by=created_at&sort_order=desc`,

    /**
     * Filtering parameter messages
     */
    STATUS_FILTER_INVALID: (values: string[], validStatuses: string[]) =>
      `Invalid status values: ${values.join(', ')}. Valid options are: ${validStatuses.join(', ')}`,
    PRIORITY_FILTER_INVALID: (values: string[], validPriorities: string[]) =>
      `Invalid priority values: ${values.join(', ')}. Valid options are: ${validPriorities.join(', ')}`,

    /**
     * Pagination parameter messages
     */
    PAGE_INVALID: (value: string) =>
      `page '${value}' is not valid. Must be a positive integer (1 or greater)`,
    LIMIT_INVALID: (value: string) =>
      `limit '${value}' is not valid. Must be a positive integer between 1 and 100`,
    CURSOR_INVALID: (value: string) =>
      `cursor '${value}' is not valid. Must be a base64-encoded cursor string`,

    /**
     * Common parameter mistakes and suggestions
     */
    UNKNOWN_PARAM_SUGGESTION: (paramName: string, suggestions: string[]) =>
      `Unknown parameter '${paramName}'. Did you mean: ${suggestions.join(', ')}?`,
    DEPRECATED_PARAM: (oldParam: string, newParam: string) =>
      `Parameter '${oldParam}' is deprecated. Please use '${newParam}' instead`,

    /**
     * Helpful examples for common scenarios
     */
    EXAMPLES: {
      BASIC_FILTERING: 'Example: ?status=TODO&priority=HIGH',
      SORTING: 'Example: ?sort_by=created_at&sort_order=desc',
      PAGINATION: 'Example: ?page=1&limit=20',
      COMBINED:
        'Example: ?status=TODO&sort_by=priority&sort_order=asc&page=1&limit=10',
    },
  },
} as const;

/**
 * UUID validation helpers for consistent security policy enforcement
 */
export const UUID_VALIDATION = {
  /**
   * Standard UUID v4 validation for secure fields
   * Use this for most entity IDs, user references, etc.
   */
  V4_MESSAGE: (field: string) => VALIDATION_MESSAGES.FIELD.UUID_V4(field),

  /**
   * Any UUID validation for external system integration
   * Only use when absolutely necessary for third-party compatibility
   */
  ANY_MESSAGE: (field: string) => VALIDATION_MESSAGES.FIELD.UUID_ANY(field),
} as const;

/**
 * Pre-built validation message sets for common entities
 */
export const ENTITY_VALIDATION_MESSAGES = {
  USER: {
    EMAIL: VALIDATION_MESSAGES.FIELD.EMAIL('email'),
    USERNAME: VALIDATION_MESSAGES.FIELD.STRING('username'),
    USERNAME_LENGTH: VALIDATION_MESSAGES.FIELD.LENGTH('username', 3, 30),
    FIRST_NAME: VALIDATION_MESSAGES.FIELD.STRING('firstName'),
    LAST_NAME: VALIDATION_MESSAGES.FIELD.STRING('lastName'),
    PASSWORD: VALIDATION_MESSAGES.BUSINESS.PASSWORD_STRENGTH,
  },

  PROJECT: {
    NAME: VALIDATION_MESSAGES.FIELD.STRING('name'),
    NAME_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('name', 100),
    DESCRIPTION: VALIDATION_MESSAGES.FIELD.STRING('description'),
    DESCRIPTION_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH(
      'description',
      500,
    ),
    COLOUR: VALIDATION_MESSAGES.PATTERN.COLOUR_HEX('color'),
    START_DATE: VALIDATION_MESSAGES.FIELD.DATE('startDate'),
    END_DATE: VALIDATION_MESSAGES.FIELD.DATE('endDate'),
    PRIORITY: VALIDATION_MESSAGES.ENUM.PRIORITY(),
    STATUS: VALIDATION_MESSAGES.ENUM.PROJECT_STATUS(),
  },

  TASK: {
    TITLE: VALIDATION_MESSAGES.FIELD.STRING('title'),
    TITLE_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('title', 200),
    DESCRIPTION: VALIDATION_MESSAGES.FIELD.STRING('description'),
    DESCRIPTION_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH(
      'description',
      2000,
    ),
    PRIORITY: VALIDATION_MESSAGES.ENUM.PRIORITY(),
    STATUS: VALIDATION_MESSAGES.ENUM.TASK_STATUS(),
    DUE_DATE: VALIDATION_MESSAGES.FIELD.DATE('dueDate'),
    ESTIMATED_HOURS: VALIDATION_MESSAGES.FIELD.RANGE('estimatedHours', 0, 1000),
  },

  NOTIFICATION: {
    FREQUENCY: VALIDATION_MESSAGES.ENUM.NOTIFICATION_FREQUENCY(),
    REMINDER_HOURS: VALIDATION_MESSAGES.FIELD.RANGE(
      'reminderHoursBefore',
      1,
      168,
    ),
    DAILY_SUMMARY_TIME:
      VALIDATION_MESSAGES.PATTERN.TIME_FORMAT('dailySummaryTime'),
  },

  TEMPLATE: {
    NAME: VALIDATION_MESSAGES.FIELD.STRING('name'),
    NAME_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('name', 100),
    CATEGORY: VALIDATION_MESSAGES.FIELD.STRING('category'),
    CATEGORY_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('category', 50),
    TAGS: VALIDATION_MESSAGES.FIELD.ARRAY('tags'),
    TAG_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH('tag', 30),
    CHECKLIST: VALIDATION_MESSAGES.FIELD.ARRAY('checklist'),
    CHECKLIST_ITEM_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH(
      'checklist item',
      200,
    ),
    DEFAULT_TITLE: VALIDATION_MESSAGES.FIELD.STRING('defaultTitle'),
    DEFAULT_TITLE_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH(
      'defaultTitle',
      200,
    ),
    DEFAULT_DESCRIPTION: VALIDATION_MESSAGES.FIELD.STRING('defaultDescription'),
    DEFAULT_DESCRIPTION_LENGTH: VALIDATION_MESSAGES.FIELD.MAX_LENGTH(
      'defaultDescription',
      2000,
    ),
    DEFAULT_STATUS: VALIDATION_MESSAGES.ENUM.TASK_STATUS(),
  },
} as const;

/**
 * Helper function to get validation message for enum fields
 * Provides type-safe enum validation message generation
 */
export function getEnumValidationMessage<T extends Record<string, string>>(
  field: string,
  enumObject: T,
): string {
  const values = Object.values(enumObject).join(', ');
  return `${field} must be one of the following values: ${values}`;
}

/**
 * Helper function to create consistent validation messages for nested objects
 */
export function getNestedValidationMessage(
  parentField: string,
  childField: string,
  message: string,
): string {
  return `${parentField}.${childField} ${message}`;
}
