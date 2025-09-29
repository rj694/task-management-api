import { Injectable } from '@nestjs/common';

/**
 * Interface for field changes
 */
export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
  displayName: string;
}

/**
 * Interface for diff result
 */
export interface DiffResult {
  hasChanges: boolean;
  changes: FieldChange[];
  summary: string;
}

/**
 * Field configuration for entities
 */
interface FieldConfig {
  displayName: string;
  formatter?: (value: unknown) => string;
  exclude?: boolean;
}

/**
 * Configuration for different entity types
 */
const ENTITY_FIELD_CONFIG: Record<string, Record<string, FieldConfig>> = {
  Task: {
    title: { displayName: 'Title' },
    description: { displayName: 'Description' },
    status: { displayName: 'Status' },
    priority: { displayName: 'Priority' },
    due_date: {
      displayName: 'Due Date',
      formatter: value =>
        value
          ? new Date(value as string).toLocaleDateString('en-GB')
          : 'No due date',
    },
    assignee_id: { displayName: 'Assignee' },
    is_archived: {
      displayName: 'Status',
      formatter: value => (value ? 'Archived' : 'Active'),
    },
    position: { exclude: true, displayName: 'Position' },
    updated_at: { exclude: true, displayName: 'Updated At' },
    created_at: { exclude: true, displayName: 'Created At' },
  },
  Project: {
    name: { displayName: 'Name' },
    description: { displayName: 'Description' },
    color: { displayName: 'Colour' },
    is_archived: {
      displayName: 'Status',
      formatter: value => (value ? 'Archived' : 'Active'),
    },
    updated_at: { exclude: true, displayName: 'Updated At' },
    created_at: { exclude: true, displayName: 'Created At' },
  },
  User: {
    first_name: { displayName: 'First Name' },
    last_name: { displayName: 'Last Name' },
    username: { displayName: 'Username' },
    email: { displayName: 'Email' },
    email_notifications_enabled: {
      displayName: 'Email Notifications',
      formatter: value => (value ? 'Enabled' : 'Disabled'),
    },
    notification_frequency: { displayName: 'Notification Frequency' },
    reminder_hours_before: { displayName: 'Reminder Hours' },
    daily_summary_time: { displayName: 'Daily Summary Time' },
    updated_at: { exclude: true, displayName: 'Updated At' },
    created_at: { exclude: true, displayName: 'Created At' },
    password: { exclude: true, displayName: 'Password' },
    avatar_url: { exclude: true, displayName: 'Avatar URL' }, // Sensitive data
  },
};

/**
 * Activity Diff Service
 *
 * Generates human-readable diffs between before and after states of entities.
 * Used for activity logging to show what changed in updates.
 */
@Injectable()
export class ActivityDiffService {
  /**
   * Generate diff between before and after states of an entity
   *
   * @param entityType - Type of entity (Task, Project, User)
   * @param beforeState - State before changes
   * @param afterState - State after changes
   * @returns Detailed diff result with changes and summary
   */
  generateDiff(
    entityType: string,
    beforeState: Record<string, unknown>,
    afterState: Record<string, unknown>,
  ): DiffResult {
    const fieldConfig = ENTITY_FIELD_CONFIG[entityType] || {};
    const changes: FieldChange[] = [];

    // Get all unique fields from both states
    const allFields = new Set([
      ...Object.keys(beforeState),
      ...Object.keys(afterState),
    ]);

    for (const field of allFields) {
      const config = fieldConfig[field];

      // Skip excluded fields
      if (config?.exclude) {
        continue;
      }

      const oldValue = beforeState[field];
      const newValue = afterState[field];

      // Check if values are different (handle null/undefined properly)
      if (!this.valuesEqual(oldValue, newValue)) {
        changes.push({
          field,
          oldValue,
          newValue,
          displayName: config?.displayName || this.formatFieldName(field),
        });
      }
    }

    return {
      hasChanges: changes.length > 0,
      changes,
      summary: this.generateSummary(entityType, changes),
    };
  }

  /**
   * Generate a human-readable summary of changes
   *
   * @param entityType - Type of entity
   * @param changes - List of field changes
   * @returns Human-readable summary string
   */
  private generateSummary(entityType: string, changes: FieldChange[]): string {
    if (changes.length === 0) {
      return `No changes made to ${entityType.toLowerCase()}`;
    }

    if (changes.length === 1) {
      const change = changes[0];
      if (!change) {
        return `Updated ${entityType.toLowerCase()}`;
      }
      const config = ENTITY_FIELD_CONFIG[entityType]?.[change.field];
      const formattedOld = config?.formatter
        ? config.formatter(change.oldValue)
        : this.formatValue(change.oldValue);
      const formattedNew = config?.formatter
        ? config.formatter(change.newValue)
        : this.formatValue(change.newValue);

      return `Changed ${change.displayName} from "${formattedOld}" to "${formattedNew}"`;
    }

    if (changes.length === 2) {
      const fieldNames = changes.map(c => c.displayName.toLowerCase());
      return `Updated ${fieldNames.join(' and ')}`;
    }

    const fieldCount = changes.length;
    const firstField = changes[0]?.displayName?.toLowerCase() || 'field';
    return `Updated ${firstField} and ${fieldCount - 1} other field${fieldCount > 2 ? 's' : ''}`;
  }

  /**
   * Format field name for display (convert snake_case to Title Case)
   */
  private formatFieldName(field: string): string {
    return field
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Format a value for display in summaries
   */
  private formatValue(value: unknown): string {
    if (value === null || value === undefined) {
      return 'none';
    }

    if (typeof value === 'boolean') {
      return value ? 'yes' : 'no';
    }

    if (typeof value === 'string') {
      return value.length > 50 ? `${value.slice(0, 47)}...` : value;
    }

    // eslint-disable-next-line @typescript-eslint/no-base-to-string
    return String(value);
  }

  /**
   * Compare two values for equality (handles null/undefined properly)
   */
  private valuesEqual(a: unknown, b: unknown): boolean {
    // Handle null/undefined cases
    if (a === null || a === undefined) {
      return b === null || b === undefined;
    }
    if (b === null || b === undefined) {
      return false;
    }

    // Handle dates
    if (a instanceof Date && b instanceof Date) {
      return a.getTime() === b.getTime();
    }

    // Handle string dates
    if (typeof a === 'string' && typeof b === 'string') {
      // Try parsing as dates if they look like ISO strings
      if (a.includes('T') && b.includes('T')) {
        try {
          const dateA = new Date(a);
          const dateB = new Date(b);
          if (!isNaN(dateA.getTime()) && !isNaN(dateB.getTime())) {
            return dateA.getTime() === dateB.getTime();
          }
        } catch {
          // Fall through to regular string comparison
        }
      }
    }

    // Deep equality for objects (shallow for now)
    if (typeof a === 'object' && typeof b === 'object') {
      return JSON.stringify(a) === JSON.stringify(b);
    }

    return a === b;
  }

  /**
   * Create metadata object with before/after states and diff
   *
   * @param entityType - Type of entity
   * @param beforeState - State before changes
   * @param afterState - State after changes
   * @param additionalMetadata - Additional metadata to include
   * @returns Complete metadata object for activity logging
   */
  createChangeMetadata(
    entityType: string,
    beforeState: Record<string, unknown>,
    afterState: Record<string, unknown>,
    additionalMetadata: Record<string, unknown> = {},
  ): Record<string, unknown> {
    const diff = this.generateDiff(entityType, beforeState, afterState);

    return {
      ...additionalMetadata,
      entityType,
      beforeState: this.sanitizeState(beforeState),
      afterState: this.sanitizeState(afterState),
      changes: diff.changes,
      changeCount: diff.changes.length,
      changeSummary: diff.summary,
    };
  }

  /**
   * Remove sensitive fields from state before logging
   */
  private sanitizeState(
    state: Record<string, unknown>,
  ): Record<string, unknown> {
    const sanitized = { ...state };

    // Remove sensitive fields
    const sensitiveFields = [
      'password',
      'refresh_token',
      'email_verification_token',
    ];
    sensitiveFields.forEach(field => {
      delete sanitized[field];
    });

    return sanitized;
  }
}
