import { SetMetadata } from '@nestjs/common';
import type { ActivityType } from '@prisma/client';

/**
 * Interface for change tracking metadata
 */
export interface ChangeTrackingConfig {
  entityType: string;
  activityType: ActivityType;
  entityIdParam?: string;
  beforeEntityLoader?: string;
  userIdParam?: string;
  projectIdParam?: string;
  taskIdParam?: string;
  description?: string;
}

/**
 * Metadata key for change tracking
 */
export const CHANGE_TRACKING_KEY = 'changeTracking';

/**
 * Change Tracking Decorator
 *
 * Automatically captures before and after states of entities and logs changes
 * using the ActivityLoggingService with diff generation.
 *
 * @param config - Configuration for change tracking
 * @returns Method decorator
 *
 * @example
 * ```typescript
 * @ChangeTracking({
 *   entityType: 'Task',
 *   activityType: 'TASK_UPDATED',
 *   entityIdParam: 'taskId',
 *   beforeEntityLoader: 'findById',
 *   userIdParam: 'userId',
 * })
 * async update(taskId: string, userId: string, updateDto: UpdateTaskDto) {
 *   // Method implementation
 * }
 * ```
 */
export function ChangeTracking(config: ChangeTrackingConfig) {
  return function <T extends object>(
    target: T,
    propertyName: string,
    descriptor: PropertyDescriptor,
  ) {
    // Store metadata for the interceptor
    SetMetadata(CHANGE_TRACKING_KEY, config)(
      target as object,
      propertyName,
      descriptor,
    );

    return descriptor;
  };
}
