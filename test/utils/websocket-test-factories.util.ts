import type { TaskStatus, Priority, ProjectRole } from '@prisma/client';
import type {
  WebSocketEventType,
  WebSocketEventMap,
  TaskCreatedEvent,
  TaskUpdatedEvent,
  TaskDeletedEvent,
  TaskAssignedEvent,
  TaskStatusChangedEvent,
  TaskAttachmentAddedEvent,
  TaskAttachmentDeletedEvent,
  ProjectCreatedEvent,
  ProjectUpdatedEvent,
  ProjectMemberAddedEvent,
  ProjectMemberRemovedEvent,
  ProjectMemberRoleUpdatedEvent,
  UserActivityEvent,
  PresenceStatusChangeEvent,
  UserTypingStartEvent,
  UserTypingStopEvent,
  UserViewingTaskStartEvent,
  UserViewingTaskStopEvent,
  RecurringTaskPatternCreatedEvent,
  RecurringTaskPatternUpdatedEvent,
  RecurringTaskPatternDeletedEvent,
  RecurringTaskPatternStateChangedEvent,
  TasksGeneratedFromPatternEvent,
  EventUser,
  EventTask,
  EventProject,
  EventRecurringTaskPattern,
  EventTaskAttachment,
  EventChange,
  UUID,
  ISO8601Timestamp,
  BrandedEventType,
  TypingLocation,
  PresenceStatus,
  UserActivityType,
  RecurringPatternState,
} from '../../src/modules/notifications/interfaces/events.interface';

// Import the runtime functions separately
import {
  createUUID,
  createTimestamp,
} from '../../src/modules/notifications/interfaces/events.interface';

/**
 * Type-safe WebSocket Event Test Factories
 *
 * Provides factory functions for generating properly typed WebSocket event data
 * for testing purposes. All factories include branded types and proper validation.
 */

// ========================================
// Base Factory Utilities
// ========================================

/**
 * Generate a random UUID for testing
 */
export const generateTestUUID = (): UUID => {
  const hex = '0123456789abcdef';
  let uuid = '';
  for (let i = 0; i < 32; i++) {
    if (i === 8 || i === 12 || i === 16 || i === 20) {
      uuid += '-';
    }
    uuid += hex[Math.floor(Math.random() * 16)];
  }
  return createUUID(uuid);
};

/**
 * Create test timestamp
 */
export const generateTestTimestamp = (date?: Date): ISO8601Timestamp => {
  return createTimestamp(date);
};

/**
 * Create test event user
 */
export const createTestEventUser = (
  overrides: Partial<EventUser> = {},
): EventUser => ({
  id: generateTestUUID(),
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'User',
  ...overrides,
});

/**
 * Create test event task
 */
export const createTestEventTask = (
  overrides: Partial<EventTask> = {},
): EventTask => ({
  id: generateTestUUID(),
  title: 'Test Task',
  description: 'Test task description',
  status: 'TODO' as TaskStatus,
  priority: 'MEDIUM' as Priority,
  position: 1,
  projectId: generateTestUUID(),
  assigneeId: generateTestUUID(),
  creatorId: generateTestUUID(),
  dueDate: generateTestTimestamp(),
  createdAt: generateTestTimestamp(),
  updatedAt: generateTestTimestamp(),
  ...overrides,
});

/**
 * Create test event project
 */
export const createTestEventProject = (
  overrides: Partial<EventProject> = {},
): EventProject => ({
  id: generateTestUUID(),
  name: 'Test Project',
  description: 'Test project description',
  color: '#0066cc',
  ownerId: generateTestUUID(),
  createdAt: generateTestTimestamp(),
  updatedAt: generateTestTimestamp(),
  ...overrides,
});

/**
 * Create test event attachment
 */
export const createTestEventAttachment = (
  overrides: Partial<EventTaskAttachment> = {},
): EventTaskAttachment => ({
  id: generateTestUUID(),
  originalFilename: 'test-file.pdf',
  mimeType: 'application/pdf',
  fileSize: 1024,
  isImage: false,
  isDocument: true,
  ...overrides,
});

/**
 * Create test event changes
 */
export const createTestEventChanges = (
  count: number = 1,
): readonly EventChange[] => {
  const changes: EventChange[] = [];
  for (let i = 0; i < count; i++) {
    changes.push({
      field: `field${i}`,
      oldValue: `oldValue${i}`,
      newValue: `newValue${i}`,
    });
  }
  return changes;
};

/**
 * Create test recurring pattern
 */
export const createTestRecurringPattern = (
  overrides: Partial<EventRecurringTaskPattern> = {},
): EventRecurringTaskPattern => ({
  id: generateTestUUID(),
  name: 'Test Pattern',
  title: 'Test Recurring Task',
  taskDescription: 'Test recurring task description',
  recurrenceType: 'weekly',
  intervalValue: 1,
  daysOfWeek: [1, 3, 5],
  dayOfMonth: 15,
  timeOfDay: '09:00',
  isActive: true,
  isPaused: false,
  nextGeneration: generateTestTimestamp(),
  ...overrides,
});

// ========================================
// Task Event Factories
// ========================================

/**
 * Factory for TaskCreatedEvent
 */
export const createTaskCreatedEvent = (
  overrides: Partial<Omit<TaskCreatedEvent, '__type'>> = {},
): TaskCreatedEvent => ({
  __type: 'task.created' as BrandedEventType<'task.created'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  task: createTestEventTask(),
  creator: createTestEventUser(),
  assignee: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for TaskUpdatedEvent
 */
export const createTaskUpdatedEvent = (
  overrides: Partial<Omit<TaskUpdatedEvent, '__type'>> = {},
): TaskUpdatedEvent => ({
  __type: 'task.updated' as BrandedEventType<'task.updated'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  task: createTestEventTask(),
  updatedBy: createTestEventUser(),
  assignee: createTestEventUser(),
  changes: createTestEventChanges(2),
  ...overrides,
});

/**
 * Factory for TaskDeletedEvent
 */
export const createTaskDeletedEvent = (
  overrides: Partial<Omit<TaskDeletedEvent, '__type'>> = {},
): TaskDeletedEvent => ({
  __type: 'task.deleted' as BrandedEventType<'task.deleted'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  deletedBy: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for TaskAssignedEvent
 */
export const createTaskAssignedEvent = (
  overrides: Partial<Omit<TaskAssignedEvent, '__type'>> = {},
): TaskAssignedEvent => ({
  __type: 'task.assigned' as BrandedEventType<'task.assigned'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  taskTitle: 'Test Task',
  assignee: createTestEventUser(),
  assignedBy: createTestEventUser(),
  previousAssignee: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for TaskStatusChangedEvent
 */
export const createTaskStatusChangedEvent = (
  overrides: Partial<Omit<TaskStatusChangedEvent, '__type'>> = {},
): TaskStatusChangedEvent => ({
  __type: 'task.status.changed' as BrandedEventType<'task.status.changed'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  taskTitle: 'Test Task',
  oldStatus: 'TODO' as TaskStatus,
  newStatus: 'IN_PROGRESS' as TaskStatus,
  changedBy: createTestEventUser(),
  completedAt: generateTestTimestamp(),
  ...overrides,
});

/**
 * Factory for TaskAttachmentAddedEvent
 */
export const createTaskAttachmentAddedEvent = (
  overrides: Partial<Omit<TaskAttachmentAddedEvent, '__type'>> = {},
): TaskAttachmentAddedEvent => ({
  __type: 'task.attachment.added' as BrandedEventType<'task.attachment.added'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  taskTitle: 'Test Task',
  attachment: createTestEventAttachment(),
  uploadedBy: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for TaskAttachmentDeletedEvent
 */
export const createTaskAttachmentDeletedEvent = (
  overrides: Partial<Omit<TaskAttachmentDeletedEvent, '__type'>> = {},
): TaskAttachmentDeletedEvent => ({
  __type:
    'task.attachment.deleted' as BrandedEventType<'task.attachment.deleted'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  taskTitle: 'Test Task',
  attachmentId: generateTestUUID(),
  filename: 'test-file.pdf',
  deletedBy: createTestEventUser(),
  ...overrides,
});

// ========================================
// Project Event Factories
// ========================================

/**
 * Factory for ProjectCreatedEvent
 */
export const createProjectCreatedEvent = (
  overrides: Partial<Omit<ProjectCreatedEvent, '__type'>> = {},
): ProjectCreatedEvent => ({
  __type: 'project.created' as BrandedEventType<'project.created'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  project: createTestEventProject(),
  owner: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for ProjectUpdatedEvent
 */
export const createProjectUpdatedEvent = (
  overrides: Partial<Omit<ProjectUpdatedEvent, '__type'>> = {},
): ProjectUpdatedEvent => ({
  __type: 'project.updated' as BrandedEventType<'project.updated'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  project: createTestEventProject(),
  updatedBy: createTestEventUser(),
  changes: createTestEventChanges(1),
  ...overrides,
});

/**
 * Factory for ProjectMemberAddedEvent
 */
export const createProjectMemberAddedEvent = (
  overrides: Partial<Omit<ProjectMemberAddedEvent, '__type'>> = {},
): ProjectMemberAddedEvent => ({
  __type: 'project.member.added' as BrandedEventType<'project.member.added'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  member: createTestEventUser(),
  role: 'MEMBER' as ProjectRole,
  addedBy: createTestEventUser(),
  joinedAt: generateTestTimestamp(),
  ...overrides,
});

/**
 * Factory for ProjectMemberRemovedEvent
 */
export const createProjectMemberRemovedEvent = (
  overrides: Partial<Omit<ProjectMemberRemovedEvent, '__type'>> = {},
): ProjectMemberRemovedEvent => ({
  __type:
    'project.member.removed' as BrandedEventType<'project.member.removed'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  memberId: generateTestUUID(),
  memberEmail: 'member@example.com',
  removedBy: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for ProjectMemberRoleUpdatedEvent
 */
export const createProjectMemberRoleUpdatedEvent = (
  overrides: Partial<Omit<ProjectMemberRoleUpdatedEvent, '__type'>> = {},
): ProjectMemberRoleUpdatedEvent => ({
  __type:
    'project.member.role.updated' as BrandedEventType<'project.member.role.updated'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  member: createTestEventUser(),
  oldRole: 'MEMBER' as ProjectRole,
  newRole: 'ADMIN' as ProjectRole,
  updatedBy: createTestEventUser(),
  ...overrides,
});

// ========================================
// Activity & Presence Event Factories
// ========================================

/**
 * Factory for UserActivityEvent
 */
export const createUserActivityEvent = (
  overrides: Partial<Omit<UserActivityEvent, '__type'>> = {},
): UserActivityEvent => ({
  __type: 'user.activity' as BrandedEventType<'user.activity'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  activityType: 'viewing_task' as UserActivityType,
  taskId: generateTestUUID(),
  metadata: { page: 'task-details' },
  ...overrides,
});

/**
 * Factory for PresenceStatusChangeEvent
 */
export const createPresenceStatusChangeEvent = (
  overrides: Partial<Omit<PresenceStatusChangeEvent, '__type'>> = {},
): PresenceStatusChangeEvent => ({
  __type:
    'presence.status.changed' as BrandedEventType<'presence.status.changed'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  status: 'online' as PresenceStatus,
  user: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for UserTypingStartEvent
 */
export const createUserTypingStartEvent = (
  overrides: Partial<Omit<UserTypingStartEvent, '__type'>> = {},
): UserTypingStartEvent => ({
  __type: 'presence.typing.start' as BrandedEventType<'presence.typing.start'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  location: 'task_description' as TypingLocation,
  user: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for UserTypingStopEvent
 */
export const createUserTypingStopEvent = (
  overrides: Partial<Omit<UserTypingStopEvent, '__type'>> = {},
): UserTypingStopEvent => ({
  __type: 'presence.typing.stop' as BrandedEventType<'presence.typing.stop'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  location: 'task_description' as TypingLocation,
  user: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for UserViewingTaskStartEvent
 */
export const createUserViewingTaskStartEvent = (
  overrides: Partial<Omit<UserViewingTaskStartEvent, '__type'>> = {},
): UserViewingTaskStartEvent => ({
  __type:
    'presence.viewing.task.start' as BrandedEventType<'presence.viewing.task.start'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  user: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for UserViewingTaskStopEvent
 */
export const createUserViewingTaskStopEvent = (
  overrides: Partial<Omit<UserViewingTaskStopEvent, '__type'>> = {},
): UserViewingTaskStopEvent => ({
  __type:
    'presence.viewing.task.stop' as BrandedEventType<'presence.viewing.task.stop'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  taskId: generateTestUUID(),
  user: createTestEventUser(),
  ...overrides,
});

// ========================================
// Recurring Pattern Event Factories
// ========================================

/**
 * Factory for RecurringTaskPatternCreatedEvent
 */
export const createRecurringTaskPatternCreatedEvent = (
  overrides: Partial<Omit<RecurringTaskPatternCreatedEvent, '__type'>> = {},
): RecurringTaskPatternCreatedEvent => ({
  __type:
    'recurring.pattern.created' as BrandedEventType<'recurring.pattern.created'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  pattern: createTestRecurringPattern(),
  creator: createTestEventUser(),
  assignee: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for RecurringTaskPatternUpdatedEvent
 */
export const createRecurringTaskPatternUpdatedEvent = (
  overrides: Partial<Omit<RecurringTaskPatternUpdatedEvent, '__type'>> = {},
): RecurringTaskPatternUpdatedEvent => ({
  __type:
    'recurring.pattern.updated' as BrandedEventType<'recurring.pattern.updated'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  pattern: createTestRecurringPattern(),
  updatedBy: createTestEventUser(),
  assignee: createTestEventUser(),
  changes: createTestEventChanges(1),
  ...overrides,
});

/**
 * Factory for RecurringTaskPatternDeletedEvent
 */
export const createRecurringTaskPatternDeletedEvent = (
  overrides: Partial<Omit<RecurringTaskPatternDeletedEvent, '__type'>> = {},
): RecurringTaskPatternDeletedEvent => ({
  __type:
    'recurring.pattern.deleted' as BrandedEventType<'recurring.pattern.deleted'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  patternId: generateTestUUID(),
  patternName: 'Test Pattern',
  deletedBy: createTestEventUser(),
  ...overrides,
});

/**
 * Factory for RecurringTaskPatternStateChangedEvent
 */
export const createRecurringTaskPatternStateChangedEvent = (
  overrides: Partial<
    Omit<RecurringTaskPatternStateChangedEvent, '__type'>
  > = {},
): RecurringTaskPatternStateChangedEvent => ({
  __type:
    'recurring.pattern.state.changed' as BrandedEventType<'recurring.pattern.state.changed'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  pattern: createTestRecurringPattern(),
  updatedBy: createTestEventUser(),
  oldState: 'active' as RecurringPatternState,
  newState: 'paused' as RecurringPatternState,
  ...overrides,
});

/**
 * Factory for TasksGeneratedFromPatternEvent
 */
export const createTasksGeneratedFromPatternEvent = (
  overrides: Partial<Omit<TasksGeneratedFromPatternEvent, '__type'>> = {},
): TasksGeneratedFromPatternEvent => ({
  __type:
    'recurring.tasks.generated' as BrandedEventType<'recurring.tasks.generated'>,
  timestamp: generateTestTimestamp(),
  userId: generateTestUUID(),
  projectId: generateTestUUID(),
  pattern: createTestRecurringPattern(),
  generatedTasks: [createTestEventTask(), createTestEventTask()],
  generatedCount: 2,
  ...overrides,
});

// ========================================
// Generic Factory Functions
// ========================================

/**
 * Create any event type using a factory map
 */
export const eventFactories = {
  'task.created': createTaskCreatedEvent,
  'task.updated': createTaskUpdatedEvent,
  'task.deleted': createTaskDeletedEvent,
  'task.assigned': createTaskAssignedEvent,
  'task.status.changed': createTaskStatusChangedEvent,
  'task.attachment.added': createTaskAttachmentAddedEvent,
  'task.attachment.deleted': createTaskAttachmentDeletedEvent,
  'project.created': createProjectCreatedEvent,
  'project.updated': createProjectUpdatedEvent,
  'project.member.added': createProjectMemberAddedEvent,
  'project.member.removed': createProjectMemberRemovedEvent,
  'project.member.role.updated': createProjectMemberRoleUpdatedEvent,
  'user.activity': createUserActivityEvent,
  'presence.status.changed': createPresenceStatusChangeEvent,
  'presence.typing.start': createUserTypingStartEvent,
  'presence.typing.stop': createUserTypingStopEvent,
  'presence.viewing.task.start': createUserViewingTaskStartEvent,
  'presence.viewing.task.stop': createUserViewingTaskStopEvent,
  'recurring.pattern.created': createRecurringTaskPatternCreatedEvent,
  'recurring.pattern.updated': createRecurringTaskPatternUpdatedEvent,
  'recurring.pattern.deleted': createRecurringTaskPatternDeletedEvent,
  'recurring.pattern.state.changed':
    createRecurringTaskPatternStateChangedEvent,
  'recurring.tasks.generated': createTasksGeneratedFromPatternEvent,
} as const;

/**
 * Create an event of any type using the factory map
 */
export function createEvent<T extends WebSocketEventType>(
  eventType: T,
  overrides?: Partial<Omit<WebSocketEventMap[T], '__type'>>,
): WebSocketEventMap[T] {
  const factory = eventFactories[eventType];
  return factory(overrides as any) as WebSocketEventMap[T];
}

/**
 * Create multiple events of the same type
 */
export function createEvents<T extends WebSocketEventType>(
  eventType: T,
  count: number,
  overrides?: Partial<Omit<WebSocketEventMap[T], '__type'>>,
): WebSocketEventMap[T][] {
  return Array.from({ length: count }, (_, index) =>
    createEvent(eventType, { ...overrides, userId: generateTestUUID() } as any),
  );
}

/**
 * Create events of different types
 */
export function createMixedEvents(
  eventTypes: WebSocketEventType[],
): WebSocketEventMap[WebSocketEventType][] {
  return eventTypes.map(eventType => createEvent(eventType));
}
