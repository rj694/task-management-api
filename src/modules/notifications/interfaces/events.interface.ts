/**
 * WebSocket Event Interfaces
 *
 * Defines all WebSocket event types and payloads for real-time communication.
 * Following the pattern: entity.action (e.g. task.created, project.member.added)
 *
 * Enhanced with branded types and discriminated unions for better type safety.
 */

import type { TaskStatus, Priority, ProjectRole } from '@prisma/client';

// ========================================
// Branded Types for Type Safety
// ========================================

/**
 * Brand for WebSocket event type discrimination
 */
declare const EventTypeBrand: unique symbol;

/**
 * Branded event type for compile-time type safety
 */
export type BrandedEventType<T extends string> = T & {
  readonly [EventTypeBrand]: T;
};

/**
 * ISO 8601 timestamp string for consistent date handling
 */
export type ISO8601Timestamp = string & { readonly __iso8601: true };

/**
 * UUID string for consistent ID handling
 */
export type UUID = string & { readonly __uuid: true };

/**
 * Helper to create ISO8601 timestamp
 */
export const createTimestamp = (date: Date = new Date()): ISO8601Timestamp =>
  date.toISOString() as ISO8601Timestamp;

/**
 * Helper to create UUID type
 */
export const createUUID = (id: string): UUID => id as UUID;

/**
 * Helper to create branded event type
 */
export const createEventType = <T extends string>(
  type: T,
): BrandedEventType<T> => type as BrandedEventType<T>;

// ========================================
// Base Event Interfaces
// ========================================

/**
 * Base interface for all WebSocket events with discriminated union support
 */
export interface BaseEvent<T extends string = string> {
  readonly __type: BrandedEventType<T>;
  readonly timestamp: ISO8601Timestamp;
  readonly userId: UUID;
  readonly projectId: UUID;
}

/**
 * User information for event payloads
 */
export interface EventUser {
  readonly id: UUID;
  readonly email: string;
  readonly firstName?: string;
  readonly lastName?: string;
}

// ========================================
// Task Events
// ========================================

/**
 * Task representation for events
 */
export interface EventTask {
  readonly id: UUID;
  readonly title: string;
  readonly description?: string;
  readonly status: TaskStatus;
  readonly priority: Priority;
  readonly position: number;
  readonly projectId: UUID;
  readonly assigneeId?: UUID;
  readonly creatorId: UUID;
  readonly dueDate?: ISO8601Timestamp;
  readonly createdAt: ISO8601Timestamp;
  readonly updatedAt?: ISO8601Timestamp;
}

/**
 * Task attachment representation for events
 */
export interface EventTaskAttachment {
  readonly id: UUID;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly isImage: boolean;
  readonly isDocument: boolean;
}

/**
 * Change tracking for update events
 */
export interface EventChange {
  readonly field: string;
  readonly oldValue: unknown;
  readonly newValue: unknown;
}

/**
 * Task created event payload
 */
export interface TaskCreatedEvent extends BaseEvent<'task.created'> {
  readonly task: EventTask;
  readonly assignee?: EventUser;
  readonly creator: EventUser;
}

/**
 * Task updated event payload
 */
export interface TaskUpdatedEvent extends BaseEvent<'task.updated'> {
  readonly task: EventTask;
  readonly assignee?: EventUser;
  readonly updatedBy: EventUser;
  readonly changes: readonly EventChange[];
}

/**
 * Task deleted event payload
 */
export interface TaskDeletedEvent extends BaseEvent<'task.deleted'> {
  readonly taskId: UUID;
  readonly deletedBy: EventUser;
}

/**
 * Task assigned event payload
 */
export interface TaskAssignedEvent extends BaseEvent<'task.assigned'> {
  readonly taskId: UUID;
  readonly taskTitle: string;
  readonly assignee: EventUser;
  readonly assignedBy: EventUser;
  readonly previousAssignee?: EventUser;
}

/**
 * Task status changed event payload
 */
export interface TaskStatusChangedEvent
  extends BaseEvent<'task.status.changed'> {
  readonly taskId: UUID;
  readonly taskTitle: string;
  readonly oldStatus: TaskStatus;
  readonly newStatus: TaskStatus;
  readonly changedBy: EventUser;
  readonly completedAt?: ISO8601Timestamp;
}

/**
 * Task attachment added event payload
 */
export interface TaskAttachmentAddedEvent
  extends BaseEvent<'task.attachment.added'> {
  readonly taskId: UUID;
  readonly taskTitle: string;
  readonly attachment: EventTaskAttachment;
  readonly uploadedBy: EventUser;
}

/**
 * Task attachment deleted event payload
 */
export interface TaskAttachmentDeletedEvent
  extends BaseEvent<'task.attachment.deleted'> {
  readonly taskId: UUID;
  readonly taskTitle: string;
  readonly attachmentId: UUID;
  readonly filename: string;
  readonly deletedBy: EventUser;
}

// ========================================
// Project Events
// ========================================

/**
 * Project representation for events
 */
export interface EventProject {
  readonly id: UUID;
  readonly name: string;
  readonly description?: string;
  readonly color?: string;
  readonly ownerId: UUID;
  readonly createdAt: ISO8601Timestamp;
  readonly updatedAt?: ISO8601Timestamp;
}

/**
 * Project created event payload
 */
export interface ProjectCreatedEvent extends BaseEvent<'project.created'> {
  readonly project: EventProject;
  readonly owner: EventUser;
}

/**
 * Project updated event payload
 */
export interface ProjectUpdatedEvent extends BaseEvent<'project.updated'> {
  readonly project: EventProject;
  readonly updatedBy: EventUser;
  readonly changes: readonly EventChange[];
}

/**
 * Project member added event payload
 */
export interface ProjectMemberAddedEvent
  extends BaseEvent<'project.member.added'> {
  readonly member: EventUser;
  readonly role: ProjectRole;
  readonly addedBy: EventUser;
  readonly joinedAt: ISO8601Timestamp;
}

/**
 * Project member removed event payload
 */
export interface ProjectMemberRemovedEvent
  extends BaseEvent<'project.member.removed'> {
  readonly memberId: UUID;
  readonly memberEmail: string;
  readonly removedBy: EventUser;
}

/**
 * Project member role updated event payload
 */
export interface ProjectMemberRoleUpdatedEvent
  extends BaseEvent<'project.member.role.updated'> {
  readonly member: EventUser;
  readonly oldRole: ProjectRole;
  readonly newRole: ProjectRole;
  readonly updatedBy: EventUser;
}

// ========================================
// Activity Events
// ========================================

/**
 * User activity types
 */
export type UserActivityType =
  | 'viewing_task'
  | 'editing_task'
  | 'typing'
  | 'idle';

/**
 * User activity event payload (for presence indicators)
 */
export interface UserActivityEvent extends BaseEvent<'user.activity'> {
  readonly activityType: UserActivityType;
  readonly taskId?: UUID;
  readonly metadata?: Record<string, unknown>;
}

// ========================================
// Presence Events
// ========================================

/**
 * Presence status types
 */
export type PresenceStatus = 'online' | 'offline' | 'away';

/**
 * Typing location types
 */
export type TypingLocation =
  | 'task_description'
  | 'task_comment'
  | 'project_description';

/**
 * User presence status change event
 */
export interface PresenceStatusChangeEvent
  extends BaseEvent<'presence.status.changed'> {
  readonly status: PresenceStatus;
  readonly user: EventUser;
}

/**
 * User started typing event
 */
export interface UserTypingStartEvent
  extends BaseEvent<'presence.typing.start'> {
  readonly taskId?: UUID;
  readonly location: TypingLocation;
  readonly user: EventUser;
}

/**
 * User stopped typing event
 */
export interface UserTypingStopEvent extends BaseEvent<'presence.typing.stop'> {
  readonly taskId?: UUID;
  readonly location: TypingLocation;
  readonly user: EventUser;
}

/**
 * User started viewing task event
 */
export interface UserViewingTaskStartEvent
  extends BaseEvent<'presence.viewing.task.start'> {
  readonly taskId: UUID;
  readonly user: EventUser;
}

/**
 * User stopped viewing task event
 */
export interface UserViewingTaskStopEvent
  extends BaseEvent<'presence.viewing.task.stop'> {
  readonly taskId: UUID;
  readonly user: EventUser;
}

/**
 * All possible WebSocket event types
 */
// ========================================
// Recurring Task Pattern Events
// ========================================

/**
 * Recurring task pattern states
 */
export type RecurringPatternState = 'active' | 'paused' | 'inactive';

/**
 * Recurring task pattern representation for events
 */
export interface EventRecurringTaskPattern {
  readonly id: UUID;
  readonly name: string;
  readonly title: string;
  readonly taskDescription?: string;
  readonly recurrenceType: string;
  readonly intervalValue: number;
  readonly daysOfWeek?: readonly number[];
  readonly dayOfMonth?: number;
  readonly timeOfDay?: string;
  readonly isActive: boolean;
  readonly isPaused: boolean;
  readonly nextGeneration?: ISO8601Timestamp;
}

/**
 * Recurring task pattern created event
 */
export interface RecurringTaskPatternCreatedEvent
  extends BaseEvent<'recurring.pattern.created'> {
  readonly pattern: EventRecurringTaskPattern;
  readonly assignee?: EventUser;
  readonly creator: EventUser;
}

/**
 * Recurring task pattern updated event
 */
export interface RecurringTaskPatternUpdatedEvent
  extends BaseEvent<'recurring.pattern.updated'> {
  readonly pattern: EventRecurringTaskPattern;
  readonly assignee?: EventUser;
  readonly updatedBy: EventUser;
  readonly changes: readonly EventChange[];
}

/**
 * Recurring task pattern deleted event
 */
export interface RecurringTaskPatternDeletedEvent
  extends BaseEvent<'recurring.pattern.deleted'> {
  readonly patternId: UUID;
  readonly patternName: string;
  readonly deletedBy: EventUser;
}

/**
 * Recurring task pattern paused/resumed event
 */
export interface RecurringTaskPatternStateChangedEvent
  extends BaseEvent<'recurring.pattern.state.changed'> {
  readonly pattern: EventRecurringTaskPattern;
  readonly updatedBy: EventUser;
  readonly oldState: RecurringPatternState;
  readonly newState: RecurringPatternState;
}

/**
 * Tasks generated from recurring pattern event
 */
export interface TasksGeneratedFromPatternEvent
  extends BaseEvent<'recurring.tasks.generated'> {
  readonly pattern: EventRecurringTaskPattern;
  readonly generatedTasks: readonly EventTask[];
  readonly generatedCount: number;
}

export type WebSocketEventType =
  // Task events
  | 'task.created'
  | 'task.updated'
  | 'task.deleted'
  | 'task.assigned'
  | 'task.status.changed'
  | 'task.attachment.added'
  | 'task.attachment.deleted'
  // Recurring task pattern events
  | 'recurring.pattern.created'
  | 'recurring.pattern.updated'
  | 'recurring.pattern.deleted'
  | 'recurring.pattern.state.changed'
  | 'recurring.tasks.generated'
  // Project events
  | 'project.created'
  | 'project.updated'
  | 'project.member.added'
  | 'project.member.removed'
  | 'project.member.role.updated'
  // Activity events
  | 'user.activity'
  // Presence events
  | 'presence.status.changed'
  | 'presence.typing.start'
  | 'presence.typing.stop'
  | 'presence.viewing.task.start'
  | 'presence.viewing.task.stop';

/**
 * Event payload mapping for type safety
 */
export interface WebSocketEventMap {
  'task.created': TaskCreatedEvent;
  'task.updated': TaskUpdatedEvent;
  'task.deleted': TaskDeletedEvent;
  'task.assigned': TaskAssignedEvent;
  'task.status.changed': TaskStatusChangedEvent;
  'task.attachment.added': TaskAttachmentAddedEvent;
  'task.attachment.deleted': TaskAttachmentDeletedEvent;
  'recurring.pattern.created': RecurringTaskPatternCreatedEvent;
  'recurring.pattern.updated': RecurringTaskPatternUpdatedEvent;
  'recurring.pattern.deleted': RecurringTaskPatternDeletedEvent;
  'recurring.pattern.state.changed': RecurringTaskPatternStateChangedEvent;
  'recurring.tasks.generated': TasksGeneratedFromPatternEvent;
  'project.created': ProjectCreatedEvent;
  'project.updated': ProjectUpdatedEvent;
  'project.member.added': ProjectMemberAddedEvent;
  'project.member.removed': ProjectMemberRemovedEvent;
  'project.member.role.updated': ProjectMemberRoleUpdatedEvent;
  'user.activity': UserActivityEvent;
  'presence.status.changed': PresenceStatusChangeEvent;
  'presence.typing.start': UserTypingStartEvent;
  'presence.typing.stop': UserTypingStopEvent;
  'presence.viewing.task.start': UserViewingTaskStartEvent;
  'presence.viewing.task.stop': UserViewingTaskStopEvent;
}

/**
 * WebSocket event structure with type safety
 */
export interface WebSocketEvent<
  T extends WebSocketEventType = WebSocketEventType,
> {
  event: T;
  data: WebSocketEventMap[T];
}

// ========================================
// Room Management
// ========================================

/**
 * WebSocket room types
 */
export type RoomType = 'project' | 'user';

/**
 * Branded room name for type safety
 */
export type RoomName = string & { readonly __roomName: true };

/**
 * Room identifier structure
 */
export interface Room {
  readonly type: RoomType;
  readonly id: UUID;
}

/**
 * Generate room name for joining/leaving
 */
export const getRoomName = (room: Room): RoomName =>
  `${room.type}:${room.id}` as RoomName;

/**
 * Create room name from type and ID
 */
export const createRoomName = (type: RoomType, id: UUID): RoomName =>
  `${type}:${id}` as RoomName;

// ========================================
// Client Event Interfaces
// ========================================

/**
 * Events that clients can emit to the server
 */
export interface ClientEvents {
  'join.project': { readonly projectId: UUID };
  'leave.project': { readonly projectId: UUID };
  'user.activity': Omit<UserActivityEvent, '__type' | 'timestamp' | 'userId'>;
  'presence.heartbeat': { readonly projectIds: readonly UUID[] };
  'presence.typing.start': {
    readonly projectId: UUID;
    readonly taskId?: UUID;
    readonly location: TypingLocation;
  };
  'presence.typing.stop': {
    readonly projectId: UUID;
    readonly taskId?: UUID;
    readonly location: TypingLocation;
  };
  'presence.viewing.task.start': {
    readonly taskId: UUID;
    readonly projectId: UUID;
  };
  'presence.viewing.task.stop': {
    readonly taskId: UUID;
    readonly projectId: UUID;
  };
  'presence.status.update': {
    readonly projectId: UUID;
    readonly status: PresenceStatus;
  };
}

/**
 * Connection established event
 */
export interface ConnectionEstablishedEvent {
  readonly userId: UUID;
  readonly timestamp: ISO8601Timestamp;
}

/**
 * WebSocket error event
 */
export interface WebSocketErrorEvent {
  readonly message: string;
  readonly code?: string;
  readonly timestamp?: ISO8601Timestamp;
}

/**
 * Events that server emits to clients
 */
export interface ServerEvents extends WebSocketEventMap {
  'connection.established': ConnectionEstablishedEvent;
  'project.joined': {
    readonly projectId: UUID;
    readonly timestamp: ISO8601Timestamp;
  };
  'project.left': {
    readonly projectId: UUID;
    readonly timestamp: ISO8601Timestamp;
  };
  error: WebSocketErrorEvent;
}

// ========================================
// Type Utilities and Helpers
// ========================================

/**
 * Extract event type from event payload
 */
export type ExtractEventType<T> = T extends BaseEvent<infer U> ? U : never;

/**
 * Type guard to check if an object is a valid WebSocket event
 */
export const isWebSocketEvent = <T extends WebSocketEventType>(
  eventType: T,
  obj: unknown,
): obj is WebSocketEventMap[T] => {
  if (!obj || typeof obj !== 'object') return false;

  const event = obj as Record<string, unknown>;
  return (
    typeof event.__type === 'string' &&
    event.__type === eventType &&
    typeof event.timestamp === 'string' &&
    typeof event.userId === 'string' &&
    typeof event.projectId === 'string'
  );
};

/**
 * Create a type-safe event factory
 */
export const createEventFactory = <T extends WebSocketEventType>(
  eventType: T,
) => {
  return (
    data: Omit<WebSocketEventMap[T], '__type' | 'timestamp'>,
  ): WebSocketEventMap[T] => {
    return {
      __type: eventType as BrandedEventType<T>,
      timestamp: createTimestamp(),
      ...data,
    } as unknown as WebSocketEventMap[T];
  };
};
