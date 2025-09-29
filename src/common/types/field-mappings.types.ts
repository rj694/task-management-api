/**
 * Type definitions for explicit field mapping between API (camelCase) and Database (snake_case)
 *
 * These types provide compile-time safety and documentation for field transformations
 * that occur between the API layer and database layer. This follows industry best
 * practices of using appropriate naming conventions for each layer whilst maintaining
 * type safety.
 *
 * **Conventions:**
 * - API layer: JavaScript/TypeScript camelCase naming
 * - Database layer: SQL snake_case naming
 * - Transformation: Handled automatically by Prisma ORM
 */

/**
 * Branded type for API field names (camelCase)
 *
 * Used to ensure type safety when working with API-layer field names.
 */
export type ApiFieldName = string & { readonly __brand: 'ApiFieldName' };

/**
 * Branded type for Database field names (snake_case)
 *
 * Used to ensure type safety when working with database-layer field names.
 */
export type DatabaseFieldName = string & {
  readonly __brand: 'DatabaseFieldName';
};

/**
 * Field mapping type that explicitly defines the transformation
 * between API and Database field naming conventions
 */
export interface FieldMapping {
  /** The camelCase field name used in the API layer */
  api: ApiFieldName;
  /** The snake_case field name used in the database layer */
  database: DatabaseFieldName;
  /** Human-readable description of what this field represents */
  description: string;
}

/**
 * User-related field mappings
 *
 * Defines the explicit transformations for user entity fields
 * between API camelCase and database snake_case naming.
 */
export const USER_FIELD_MAPPINGS: Record<string, FieldMapping> = {
  firstName: {
    api: 'firstName' as ApiFieldName,
    database: 'first_name' as DatabaseFieldName,
    description: 'User first name',
  },
  lastName: {
    api: 'lastName' as ApiFieldName,
    database: 'last_name' as DatabaseFieldName,
    description: 'User last name',
  },
  avatarUrl: {
    api: 'avatarUrl' as ApiFieldName,
    database: 'avatar_url' as DatabaseFieldName,
    description: 'User avatar image URL',
  },
  isVerified: {
    api: 'isVerified' as ApiFieldName,
    database: 'is_verified' as DatabaseFieldName,
    description: 'Whether the user email is verified',
  },
  isActive: {
    api: 'isActive' as ApiFieldName,
    database: 'is_active' as DatabaseFieldName,
    description: 'Whether the user account is active',
  },
  createdAt: {
    api: 'createdAt' as ApiFieldName,
    database: 'created_at' as DatabaseFieldName,
    description: 'Account creation timestamp',
  },
  updatedAt: {
    api: 'updatedAt' as ApiFieldName,
    database: 'updated_at' as DatabaseFieldName,
    description: 'Account last updated timestamp',
  },
} as const;

/**
 * Task-related field mappings
 *
 * Defines the explicit transformations for task entity fields
 * between API camelCase and database snake_case naming.
 */
export const TASK_FIELD_MAPPINGS: Record<string, FieldMapping> = {
  dueDate: {
    api: 'dueDate' as ApiFieldName,
    database: 'due_date' as DatabaseFieldName,
    description: 'Task due date',
  },
  assigneeId: {
    api: 'assigneeId' as ApiFieldName,
    database: 'assignee_id' as DatabaseFieldName,
    description: 'ID of the user assigned to this task',
  },
  creatorId: {
    api: 'creatorId' as ApiFieldName,
    database: 'creator_id' as DatabaseFieldName,
    description: 'ID of the user who created this task',
  },
  projectId: {
    api: 'projectId' as ApiFieldName,
    database: 'project_id' as DatabaseFieldName,
    description: 'ID of the project this task belongs to',
  },
  parentId: {
    api: 'parentId' as ApiFieldName,
    database: 'parent_id' as DatabaseFieldName,
    description: 'ID of the parent task (for subtasks)',
  },
  completedAt: {
    api: 'completedAt' as ApiFieldName,
    database: 'completed_at' as DatabaseFieldName,
    description: 'Task completion timestamp',
  },
  isArchived: {
    api: 'isArchived' as ApiFieldName,
    database: 'is_archived' as DatabaseFieldName,
    description: 'Whether the task is archived',
  },
  createdAt: {
    api: 'createdAt' as ApiFieldName,
    database: 'created_at' as DatabaseFieldName,
    description: 'Task creation timestamp',
  },
  updatedAt: {
    api: 'updatedAt' as ApiFieldName,
    database: 'updated_at' as DatabaseFieldName,
    description: 'Task last updated timestamp',
  },
} as const;

/**
 * Project-related field mappings
 *
 * Defines the explicit transformations for project entity fields
 * between API camelCase and database snake_case naming.
 */
export const PROJECT_FIELD_MAPPINGS: Record<string, FieldMapping> = {
  ownerId: {
    api: 'ownerId' as ApiFieldName,
    database: 'owner_id' as DatabaseFieldName,
    description: 'ID of the user who owns this project',
  },
  isArchived: {
    api: 'isArchived' as ApiFieldName,
    database: 'is_archived' as DatabaseFieldName,
    description: 'Whether the project is archived',
  },
  createdAt: {
    api: 'createdAt' as ApiFieldName,
    database: 'created_at' as DatabaseFieldName,
    description: 'Project creation timestamp',
  },
  updatedAt: {
    api: 'updatedAt' as ApiFieldName,
    database: 'updated_at' as DatabaseFieldName,
    description: 'Project last updated timestamp',
  },
} as const;

/**
 * All field mappings combined for easy reference
 */
export const ALL_FIELD_MAPPINGS = {
  USER: USER_FIELD_MAPPINGS,
  TASK: TASK_FIELD_MAPPINGS,
  PROJECT: PROJECT_FIELD_MAPPINGS,
} as const;

/**
 * Utility type to extract API field names from a field mapping object
 */
export type ApiFieldNames<T extends Record<string, FieldMapping>> = {
  [K in keyof T]: T[K]['api'];
}[keyof T];

/**
 * Utility type to extract Database field names from a field mapping object
 */
export type DatabaseFieldNames<T extends Record<string, FieldMapping>> = {
  [K in keyof T]: T[K]['database'];
}[keyof T];

/**
 * Type-safe helper function to get API field name for a given mapping key
 *
 * @param mappings - The field mappings object
 * @param key - The mapping key
 * @returns The API field name
 */
export function getApiFieldName<T extends Record<string, FieldMapping>>(
  mappings: T,
  key: keyof T,
): T[typeof key]['api'] | undefined {
  return mappings[key]?.api;
}

/**
 * Type-safe helper function to get Database field name for a given mapping key
 *
 * @param mappings - The field mappings object
 * @param key - The mapping key
 * @returns The database field name
 */
export function getDatabaseFieldName<T extends Record<string, FieldMapping>>(
  mappings: T,
  key: keyof T,
): T[typeof key]['database'] | undefined {
  return mappings[key]?.database;
}

/**
 * Get field description for documentation purposes
 *
 * @param mappings - The field mappings object
 * @param key - The mapping key
 * @returns The field description
 */
export function getFieldDescription<T extends Record<string, FieldMapping>>(
  mappings: T,
  key: keyof T,
): string {
  return mappings[key]?.description || '';
}

/**
 * Type for validating that a field exists in the API layer
 */
export type ApiField<
  T extends Record<string, FieldMapping>,
  K extends keyof T,
> = T[K]['api'];

/**
 * Type for validating that a field exists in the Database layer
 */
export type DatabaseField<
  T extends Record<string, FieldMapping>,
  K extends keyof T,
> = T[K]['database'];
