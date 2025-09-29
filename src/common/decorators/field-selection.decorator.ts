import { SetMetadata } from '@nestjs/common';

/**
 * Field selection configuration options
 */
export interface FieldSelectionOptions {
  /**
   * Default fields to include when no fields are specified
   */
  defaultFields?: string[];

  /**
   * Fields that are always included regardless of selection
   */
  alwaysInclude?: string[];

  /**
   * Fields that are never included in responses
   */
  exclude?: string[];

  /**
   * Maximum number of fields that can be requested
   */
  maxFields?: number;

  /**
   * Whether to allow nested field selection (e.g., 'user.name')
   */
  allowNested?: boolean;

  /**
   * Custom field validation function
   */
  validator?: (fields: string[]) => boolean;
}

/**
 * Metadata key for field selection decorator
 */
export const FIELD_SELECTION_METADATA = 'fieldSelection:options';

/**
 * Decorator to enable field selection (sparse fieldsets) for an endpoint
 *
 * Allows clients to specify which fields to include in the response using
 * the 'fields' query parameter (e.g., ?fields=id,name,status)
 *
 * @param options - Field selection configuration options
 *
 * @example
 * ```typescript
 * @FieldSelection({
 *   defaultFields: ['id', 'name', 'status'],
 *   alwaysInclude: ['id'],
 *   exclude: ['password', 'secret'],
 * })
 * @Get()
 * async findAll(): Promise<User[]> {
 *   return this.userService.findAll();
 * }
 * ```
 *
 * Client usage:
 * - GET /users?fields=id,name,email
 * - GET /projects?fields=id,name,description,owner.name
 */
export const FieldSelection = (options: FieldSelectionOptions = {}) => {
  return SetMetadata(FIELD_SELECTION_METADATA, options);
};

/**
 * Utility class for field selection operations
 */
export class FieldSelectionUtils {
  /**
   * Parse fields string into an array
   */
  static parseFields(fieldsParam?: string): string[] {
    if (!fieldsParam || typeof fieldsParam !== 'string') {
      return [];
    }

    return fieldsParam
      .split(',')
      .map(field => field.trim())
      .filter(field => field.length > 0);
  }

  /**
   * Validate fields against configuration
   */
  static validateFields(
    fields: string[],
    options: FieldSelectionOptions,
  ): { valid: boolean; error?: string } {
    // Check maximum fields limit
    if (options.maxFields && fields.length > options.maxFields) {
      return {
        valid: false,
        error: `Maximum ${options.maxFields} fields allowed, got ${fields.length}`,
      };
    }

    // Check for excluded fields
    if (options.exclude) {
      const excludedFound = fields.find(field =>
        options.exclude!.some(excluded => field.startsWith(excluded)),
      );
      if (excludedFound) {
        return {
          valid: false,
          error: `Field '${excludedFound}' is not allowed`,
        };
      }
    }

    // Check nested fields if not allowed
    if (!options.allowNested && fields.some(field => field.includes('.'))) {
      return {
        valid: false,
        error: 'Nested field selection not allowed for this endpoint',
      };
    }

    // Run custom validator if provided
    if (options.validator && !options.validator(fields)) {
      return {
        valid: false,
        error: 'Field validation failed',
      };
    }

    return { valid: true };
  }

  /**
   * Merge selected fields with configuration defaults
   */
  static mergeFields(
    selectedFields: string[],
    options: FieldSelectionOptions,
  ): string[] {
    // Start with selected fields or defaults
    let fields =
      selectedFields.length > 0 ? selectedFields : options.defaultFields || [];

    // Add always-included fields
    if (options.alwaysInclude) {
      fields = [...new Set([...fields, ...options.alwaysInclude])];
    }

    // Remove excluded fields
    if (options.exclude) {
      fields = fields.filter(
        field => !options.exclude!.some(excluded => field.startsWith(excluded)),
      );
    }

    return fields;
  }

  /**
   * Filter object properties based on field selection
   */
  static filterObject(
    obj: Record<string, unknown>,
    fields: string[],
  ): Record<string, unknown> {
    if (!fields.length) {
      return obj;
    }

    const result: Record<string, unknown> = {};
    const simpleFields = fields.filter(f => !f.includes('.'));
    const nestedFields = fields.filter(f => f.includes('.'));

    // Handle simple fields
    for (const field of simpleFields) {
      if (Object.hasOwn(obj, field)) {
        result[field] = obj[field];
      }
    }

    // Handle nested fields
    const nestedGroups = new Map<string, string[]>();
    for (const field of nestedFields) {
      const [parent, ...rest] = field.split('.');
      const childPath = rest.join('.');

      if (!parent) continue; // Skip invalid fields

      if (!nestedGroups.has(parent)) {
        nestedGroups.set(parent, []);
      }
      nestedGroups.get(parent)!.push(childPath);
    }

    for (const [parent, childFields] of nestedGroups) {
      if (Object.hasOwn(obj, parent) && obj[parent] != null) {
        const parentValue = obj[parent];

        if (Array.isArray(parentValue)) {
          result[parent] = parentValue.map(item =>
            typeof item === 'object' && item !== null
              ? this.filterObject(item as Record<string, unknown>, childFields)
              : (item as unknown),
          );
        } else if (typeof parentValue === 'object') {
          result[parent] = this.filterObject(
            parentValue as Record<string, unknown>,
            childFields,
          );
        } else {
          result[parent] = parentValue;
        }
      }
    }

    return result;
  }

  /**
   * Filter an array of objects based on field selection
   */
  static filterArray(
    array: Record<string, unknown>[],
    fields: string[],
  ): Record<string, unknown>[] {
    return array.map(item => this.filterObject(item, fields));
  }
}
