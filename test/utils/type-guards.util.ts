import type {
  WebSocketEventType,
  WebSocketEventMap,
  UserTypingStartEvent,
  UserTypingStopEvent,
  TaskCreatedEvent,
  TaskUpdatedEvent,
  TaskDeletedEvent,
  TaskAssignedEvent,
  TaskStatusChangedEvent,
  TaskAttachmentAddedEvent,
  TaskAttachmentDeletedEvent,
  PresenceStatusChangeEvent,
  UserViewingTaskStartEvent,
  UserViewingTaskStopEvent,
  ProjectCreatedEvent,
  ProjectUpdatedEvent,
  ProjectMemberAddedEvent,
  ProjectMemberRemovedEvent,
  ProjectMemberRoleUpdatedEvent,
  UserActivityEvent,
  RecurringTaskPatternCreatedEvent,
  RecurringTaskPatternUpdatedEvent,
  RecurringTaskPatternDeletedEvent,
  RecurringTaskPatternStateChangedEvent,
  TasksGeneratedFromPatternEvent,
  BaseEvent,
  UUID,
  ISO8601Timestamp,
} from '../../src/modules/notifications/interfaces/events.interface';

/**
 * Enhanced type guard utilities for WebSocket events
 *
 * Provides comprehensive type-safe event discrimination and validation
 * for WebSocket E2E tests with branded types and discriminated unions.
 */

/**
 * Validates if a string is a valid UUID
 */
const isValidUUID = (value: unknown): value is UUID => {
  if (typeof value !== 'string') return false;
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
};

/**
 * Validates if a string is a valid ISO 8601 timestamp
 */
const isValidISO8601 = (value: unknown): value is ISO8601Timestamp => {
  if (typeof value !== 'string') return false;
  const date = new Date(value);
  return !isNaN(date.getTime()) && value === date.toISOString();
};

/**
 * Validates base event structure with branded types
 */
const isValidBaseEvent = <T extends string>(
  eventType: T,
  payload: unknown,
): payload is BaseEvent<T> => {
  if (!payload || typeof payload !== 'object') return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    data.__type === eventType &&
    isValidISO8601(data.timestamp) &&
    isValidUUID(data.userId) &&
    isValidUUID(data.projectId)
  );
};

/**
 * Validates EventUser structure
 */
const isValidEventUser = (user: unknown): boolean => {
  if (!user || typeof user !== 'object') return false;

  const userData = user as Record<string, unknown>;

  return (
    isValidUUID(userData.id) &&
    typeof userData.email === 'string' &&
    userData.email.length > 0 &&
    (userData.firstName === undefined ||
      typeof userData.firstName === 'string') &&
    (userData.lastName === undefined || typeof userData.lastName === 'string')
  );
};

/**
 * Checks if an unknown value is a valid WebSocket event payload
 * for a specific event type with comprehensive validation
 */
export function isWebSocketEventPayload<T extends WebSocketEventType>(
  eventType: T,
  payload: unknown,
): payload is WebSocketEventMap[T] {
  if (!isValidBaseEvent(eventType, payload)) {
    return false;
  }

  // Event-specific validation using exhaustive checking
  switch (eventType) {
    case 'task.created':
      return isTaskCreatedEvent(payload);
    case 'task.updated':
      return isTaskUpdatedEvent(payload);
    case 'task.deleted':
      return isTaskDeletedEvent(payload);
    case 'task.assigned':
      return isTaskAssignedEvent(payload);
    case 'task.status.changed':
      return isTaskStatusChangedEvent(payload);
    case 'task.attachment.added':
      return isTaskAttachmentAddedEvent(payload);
    case 'task.attachment.deleted':
      return isTaskAttachmentDeletedEvent(payload);
    case 'project.created':
      return isProjectCreatedEvent(payload);
    case 'project.updated':
      return isProjectUpdatedEvent(payload);
    case 'project.member.added':
      return isProjectMemberAddedEvent(payload);
    case 'project.member.removed':
      return isProjectMemberRemovedEvent(payload);
    case 'project.member.role.updated':
      return isProjectMemberRoleUpdatedEvent(payload);
    case 'user.activity':
      return isUserActivityEvent(payload);
    case 'presence.status.changed':
      return isPresenceStatusChangeEvent(payload);
    case 'presence.typing.start':
      return isUserTypingStartEvent(payload);
    case 'presence.typing.stop':
      return isUserTypingStopEvent(payload);
    case 'presence.viewing.task.start':
      return isUserViewingTaskStartEvent(payload);
    case 'presence.viewing.task.stop':
      return isUserViewingTaskStopEvent(payload);
    case 'recurring.pattern.created':
      return isRecurringTaskPatternCreatedEvent(payload);
    case 'recurring.pattern.updated':
      return isRecurringTaskPatternUpdatedEvent(payload);
    case 'recurring.pattern.deleted':
      return isRecurringTaskPatternDeletedEvent(payload);
    case 'recurring.pattern.state.changed':
      return isRecurringTaskPatternStateChangedEvent(payload);
    case 'recurring.tasks.generated':
      return isTasksGeneratedFromPatternEvent(payload);
    default: {
      // Exhaustive check - this should never be reached
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const _exhaustive: never = eventType;
      return false;
    }
  }
}

// ========================================
// Task Event Type Guards
// ========================================

/**
 * Type guard for TaskCreatedEvent
 */
export function isTaskCreatedEvent(
  payload: unknown,
): payload is TaskCreatedEvent {
  if (!isValidBaseEvent('task.created', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.task === 'object' &&
    data.task !== null &&
    isValidEventUser(data.creator) &&
    (data.assignee === undefined || isValidEventUser(data.assignee))
  );
}

/**
 * Type guard for TaskUpdatedEvent
 */
export function isTaskUpdatedEvent(
  payload: unknown,
): payload is TaskUpdatedEvent {
  if (!isValidBaseEvent('task.updated', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.task === 'object' &&
    data.task !== null &&
    isValidEventUser(data.updatedBy) &&
    Array.isArray(data.changes) &&
    (data.assignee === undefined || isValidEventUser(data.assignee))
  );
}

/**
 * Type guard for TaskDeletedEvent
 */
export function isTaskDeletedEvent(
  payload: unknown,
): payload is TaskDeletedEvent {
  if (!isValidBaseEvent('task.deleted', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return isValidUUID(data.taskId) && isValidEventUser(data.deletedBy);
}

/**
 * Type guard for TaskAssignedEvent
 */
export function isTaskAssignedEvent(
  payload: unknown,
): payload is TaskAssignedEvent {
  if (!isValidBaseEvent('task.assigned', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.taskId) &&
    typeof data.taskTitle === 'string' &&
    isValidEventUser(data.assignee) &&
    isValidEventUser(data.assignedBy) &&
    (data.previousAssignee === undefined ||
      isValidEventUser(data.previousAssignee))
  );
}

/**
 * Type guard for TaskStatusChangedEvent
 */
export function isTaskStatusChangedEvent(
  payload: unknown,
): payload is TaskStatusChangedEvent {
  if (!isValidBaseEvent('task.status.changed', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.taskId) &&
    typeof data.taskTitle === 'string' &&
    typeof data.oldStatus === 'string' &&
    typeof data.newStatus === 'string' &&
    isValidEventUser(data.changedBy) &&
    (data.completedAt === undefined || isValidISO8601(data.completedAt))
  );
}

/**
 * Type guard for TaskAttachmentAddedEvent
 */
export function isTaskAttachmentAddedEvent(
  payload: unknown,
): payload is TaskAttachmentAddedEvent {
  if (!isValidBaseEvent('task.attachment.added', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.taskId) &&
    typeof data.taskTitle === 'string' &&
    typeof data.attachment === 'object' &&
    data.attachment !== null &&
    isValidEventUser(data.uploadedBy)
  );
}

/**
 * Type guard for TaskAttachmentDeletedEvent
 */
export function isTaskAttachmentDeletedEvent(
  payload: unknown,
): payload is TaskAttachmentDeletedEvent {
  if (!isValidBaseEvent('task.attachment.deleted', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.taskId) &&
    typeof data.taskTitle === 'string' &&
    isValidUUID(data.attachmentId) &&
    typeof data.filename === 'string' &&
    isValidEventUser(data.deletedBy)
  );
}

// ========================================
// Project Event Type Guards
// ========================================

/**
 * Type guard for ProjectCreatedEvent
 */
export function isProjectCreatedEvent(
  payload: unknown,
): payload is ProjectCreatedEvent {
  if (!isValidBaseEvent('project.created', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.project === 'object' &&
    data.project !== null &&
    isValidEventUser(data.owner)
  );
}

/**
 * Type guard for ProjectUpdatedEvent
 */
export function isProjectUpdatedEvent(
  payload: unknown,
): payload is ProjectUpdatedEvent {
  if (!isValidBaseEvent('project.updated', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.project === 'object' &&
    data.project !== null &&
    isValidEventUser(data.updatedBy) &&
    Array.isArray(data.changes)
  );
}

/**
 * Type guard for ProjectMemberAddedEvent
 */
export function isProjectMemberAddedEvent(
  payload: unknown,
): payload is ProjectMemberAddedEvent {
  if (!isValidBaseEvent('project.member.added', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidEventUser(data.member) &&
    typeof data.role === 'string' &&
    isValidEventUser(data.addedBy) &&
    isValidISO8601(data.joinedAt)
  );
}

/**
 * Type guard for ProjectMemberRemovedEvent
 */
export function isProjectMemberRemovedEvent(
  payload: unknown,
): payload is ProjectMemberRemovedEvent {
  if (!isValidBaseEvent('project.member.removed', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.memberId) &&
    typeof data.memberEmail === 'string' &&
    isValidEventUser(data.removedBy)
  );
}

/**
 * Type guard for ProjectMemberRoleUpdatedEvent
 */
export function isProjectMemberRoleUpdatedEvent(
  payload: unknown,
): payload is ProjectMemberRoleUpdatedEvent {
  if (!isValidBaseEvent('project.member.role.updated', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidEventUser(data.member) &&
    typeof data.oldRole === 'string' &&
    typeof data.newRole === 'string' &&
    isValidEventUser(data.updatedBy)
  );
}

// ========================================
// Activity & Presence Event Type Guards
// ========================================

/**
 * Type guard for UserActivityEvent
 */
export function isUserActivityEvent(
  payload: unknown,
): payload is UserActivityEvent {
  if (!isValidBaseEvent('user.activity', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.activityType === 'string' &&
    ['viewing_task', 'editing_task', 'typing', 'idle'].includes(
      data.activityType,
    ) &&
    (data.taskId === undefined || isValidUUID(data.taskId)) &&
    (data.metadata === undefined || typeof data.metadata === 'object')
  );
}

/**
 * Type guard for PresenceStatusChangeEvent
 */
export function isPresenceStatusChangeEvent(
  payload: unknown,
): payload is PresenceStatusChangeEvent {
  if (!isValidBaseEvent('presence.status.changed', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.status === 'string' &&
    ['online', 'offline', 'away'].includes(data.status) &&
    isValidEventUser(data.user)
  );
}

/**
 * Type guard for UserTypingStartEvent
 */
export function isUserTypingStartEvent(
  payload: unknown,
): payload is UserTypingStartEvent {
  if (!isValidBaseEvent('presence.typing.start', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.location === 'string' &&
    ['task_description', 'task_comment', 'project_description'].includes(
      data.location,
    ) &&
    (data.taskId === undefined || isValidUUID(data.taskId)) &&
    isValidEventUser(data.user)
  );
}

/**
 * Type guard for UserTypingStopEvent
 */
export function isUserTypingStopEvent(
  payload: unknown,
): payload is UserTypingStopEvent {
  if (!isValidBaseEvent('presence.typing.stop', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.location === 'string' &&
    ['task_description', 'task_comment', 'project_description'].includes(
      data.location,
    ) &&
    (data.taskId === undefined || isValidUUID(data.taskId)) &&
    isValidEventUser(data.user)
  );
}

/**
 * Type guard for UserViewingTaskStartEvent
 */
export function isUserViewingTaskStartEvent(
  payload: unknown,
): payload is UserViewingTaskStartEvent {
  if (!isValidBaseEvent('presence.viewing.task.start', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return isValidUUID(data.taskId) && isValidEventUser(data.user);
}

/**
 * Type guard for UserViewingTaskStopEvent
 */
export function isUserViewingTaskStopEvent(
  payload: unknown,
): payload is UserViewingTaskStopEvent {
  if (!isValidBaseEvent('presence.viewing.task.stop', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return isValidUUID(data.taskId) && isValidEventUser(data.user);
}

// ========================================
// Recurring Pattern Event Type Guards
// ========================================

/**
 * Type guard for RecurringTaskPatternCreatedEvent
 */
export function isRecurringTaskPatternCreatedEvent(
  payload: unknown,
): payload is RecurringTaskPatternCreatedEvent {
  if (!isValidBaseEvent('recurring.pattern.created', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.pattern === 'object' &&
    data.pattern !== null &&
    isValidEventUser(data.creator) &&
    (data.assignee === undefined || isValidEventUser(data.assignee))
  );
}

/**
 * Type guard for RecurringTaskPatternUpdatedEvent
 */
export function isRecurringTaskPatternUpdatedEvent(
  payload: unknown,
): payload is RecurringTaskPatternUpdatedEvent {
  if (!isValidBaseEvent('recurring.pattern.updated', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.pattern === 'object' &&
    data.pattern !== null &&
    isValidEventUser(data.updatedBy) &&
    Array.isArray(data.changes) &&
    (data.assignee === undefined || isValidEventUser(data.assignee))
  );
}

/**
 * Type guard for RecurringTaskPatternDeletedEvent
 */
export function isRecurringTaskPatternDeletedEvent(
  payload: unknown,
): payload is RecurringTaskPatternDeletedEvent {
  if (!isValidBaseEvent('recurring.pattern.deleted', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    isValidUUID(data.patternId) &&
    typeof data.patternName === 'string' &&
    isValidEventUser(data.deletedBy)
  );
}

/**
 * Type guard for RecurringTaskPatternStateChangedEvent
 */
export function isRecurringTaskPatternStateChangedEvent(
  payload: unknown,
): payload is RecurringTaskPatternStateChangedEvent {
  if (!isValidBaseEvent('recurring.pattern.state.changed', payload))
    return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.pattern === 'object' &&
    data.pattern !== null &&
    isValidEventUser(data.updatedBy) &&
    typeof data.oldState === 'string' &&
    typeof data.newState === 'string' &&
    ['active', 'paused', 'inactive'].includes(data.oldState) &&
    ['active', 'paused', 'inactive'].includes(data.newState)
  );
}

/**
 * Type guard for TasksGeneratedFromPatternEvent
 */
export function isTasksGeneratedFromPatternEvent(
  payload: unknown,
): payload is TasksGeneratedFromPatternEvent {
  if (!isValidBaseEvent('recurring.tasks.generated', payload)) return false;

  const data = payload as unknown as Record<string, unknown>;

  return (
    typeof data.pattern === 'object' &&
    data.pattern !== null &&
    Array.isArray(data.generatedTasks) &&
    typeof data.generatedCount === 'number'
  );
}

// ========================================
// Enhanced Helper Functions
// ========================================

/**
 * Helper function to assert event type and provide type narrowing
 */
export function assertEventType<T extends WebSocketEventType>(
  eventType: T,
  payload: unknown,
): asserts payload is WebSocketEventMap[T] {
  if (!isWebSocketEventPayload(eventType, payload)) {
    throw new Error(
      `Invalid payload for event type: ${eventType}. ` +
        `Expected payload to match ${eventType} structure.`,
    );
  }
}

/**
 * Create a runtime type validator for specific event types
 */
export function createEventValidator<T extends WebSocketEventType>(
  eventType: T,
) {
  return (payload: unknown): WebSocketEventMap[T] => {
    assertEventType(eventType, payload);
    return payload;
  };
}

/**
 * Validate multiple events of the same type
 */
export function validateEventArray<T extends WebSocketEventType>(
  eventType: T,
  payloads: unknown[],
): WebSocketEventMap[T][] {
  return payloads.map((payload, index) => {
    try {
      assertEventType(eventType, payload);
      return payload;
    } catch (error) {
      throw new Error(
        `Invalid payload at index ${index} for event type ${eventType}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  });
}

/**
 * Safe event type extraction with fallback
 */
export function safeExtractEventType(
  payload: unknown,
): WebSocketEventType | null {
  if (!payload || typeof payload !== 'object') return null;

  const data = payload as unknown as Record<string, unknown>;

  if (typeof data.__type !== 'string') return null;

  // Verify it's a valid event type
  const validEventTypes: WebSocketEventType[] = [
    'task.created',
    'task.updated',
    'task.deleted',
    'task.assigned',
    'task.status.changed',
    'task.attachment.added',
    'task.attachment.deleted',
    'project.created',
    'project.updated',
    'project.member.added',
    'project.member.removed',
    'project.member.role.updated',
    'user.activity',
    'presence.status.changed',
    'presence.typing.start',
    'presence.typing.stop',
    'presence.viewing.task.start',
    'presence.viewing.task.stop',
    'recurring.pattern.created',
    'recurring.pattern.updated',
    'recurring.pattern.deleted',
    'recurring.pattern.state.changed',
    'recurring.tasks.generated',
  ];

  return validEventTypes.includes(data.__type as WebSocketEventType)
    ? (data.__type as WebSocketEventType)
    : null;
}
