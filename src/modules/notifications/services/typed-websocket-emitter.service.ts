import { Injectable } from '@nestjs/common';
import type { TaskStatus, Priority, ProjectRole } from '@prisma/client';

import type {
  EventUser,
  TaskCreatedEvent,
  TaskUpdatedEvent,
  TaskDeletedEvent,
  TaskAssignedEvent,
  TaskStatusChangedEvent,
  TaskAttachmentAddedEvent,
  TaskAttachmentDeletedEvent,
  EventRecurringTaskPattern,
  RecurringTaskPatternCreatedEvent,
  RecurringTaskPatternUpdatedEvent,
  RecurringTaskPatternDeletedEvent,
  RecurringTaskPatternStateChangedEvent,
  TasksGeneratedFromPatternEvent,
  ProjectCreatedEvent,
  ProjectUpdatedEvent,
  ProjectMemberAddedEvent,
  ProjectMemberRemovedEvent,
  ProjectMemberRoleUpdatedEvent,
  UserActivityEvent,
} from '../interfaces';
import { createTimestamp, createUUID, createEventType } from '../interfaces';
import { IWebSocketTaskEmitter } from '@common/interfaces/websocket-events.interface';
import { WebSocketEventService } from './websocket-event.service';

/**
 * Typed WebSocket Emitter Service
 *
 * Provides type-safe, convenient methods for emitting specific WebSocket events.
 * Acts as a higher-level interface over the generic WebSocketEventService.
 */
@Injectable()
export class TypedWebSocketEmitterService implements IWebSocketTaskEmitter {
  constructor(private readonly webSocketEventService: WebSocketEventService) {}

  // ========================================
  // Task Events
  // ========================================

  /**
   * Emits a task created event to project members
   */
  emitTaskCreated(params: {
    projectId: string;
    userId: string;
    task: {
      id: string;
      title: string;
      description?: string;
      status: TaskStatus;
      priority: Priority;
      position: number;
      dueDate?: Date | null;
      assigneeId?: string | null;
      creatorId: string;
      createdAt: Date;
    };
    assignee?: EventUser;
    creator: EventUser;
  }): void {
    const eventData: TaskCreatedEvent = {
      __type: createEventType('task.created'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      task: {
        id: createUUID(params.task.id),
        title: params.task.title,
        description: params.task.description,
        status: params.task.status,
        priority: params.task.priority,
        position: params.task.position,
        projectId: createUUID(params.projectId),
        assigneeId: params.task.assigneeId
          ? createUUID(params.task.assigneeId)
          : undefined,
        creatorId: createUUID(params.task.creatorId),
        dueDate: params.task.dueDate
          ? createTimestamp(params.task.dueDate)
          : undefined,
        createdAt: createTimestamp(params.task.createdAt),
      },
      assignee: params.assignee,
      creator: params.creator,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.created',
      eventData,
    );
  }

  /**
   * Emits a task updated event to project members
   */
  emitTaskUpdated(params: {
    projectId: string;
    userId: string;
    task: {
      id: string;
      title: string;
      description?: string;
      status: TaskStatus;
      priority: Priority;
      position: number;
      dueDate?: Date | null;
      assigneeId?: string | null;
      updatedAt: Date;
    };
    assignee?: EventUser;
    updatedBy: EventUser;
    changes: Array<{
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }>;
  }): void {
    const eventData: TaskUpdatedEvent = {
      __type: createEventType('task.updated'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      task: {
        id: createUUID(params.task.id),
        title: params.task.title,
        description: params.task.description,
        status: params.task.status,
        priority: params.task.priority,
        position: params.task.position,
        projectId: createUUID(params.projectId),
        assigneeId: params.task.assigneeId
          ? createUUID(params.task.assigneeId)
          : undefined,
        creatorId: createUUID(params.userId), // Using updater as creator for this context
        dueDate: params.task.dueDate
          ? createTimestamp(params.task.dueDate)
          : undefined,
        createdAt: createTimestamp(), // This should be passed from params if available
        updatedAt: createTimestamp(params.task.updatedAt),
      },
      assignee: params.assignee,
      updatedBy: params.updatedBy,
      changes: params.changes,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.updated',
      eventData,
    );
  }

  /**
   * Emits a task deleted event to project members
   */
  emitTaskDeleted(params: {
    projectId: string;
    taskId: string;
    deletedBy: EventUser;
  }): void {
    const eventData: TaskDeletedEvent = {
      __type: createEventType('task.deleted'),
      timestamp: createTimestamp(),
      userId: createUUID(params.deletedBy.id),
      projectId: createUUID(params.projectId),
      taskId: createUUID(params.taskId),
      deletedBy: params.deletedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.deleted',
      eventData,
    );
  }

  /**
   * Emits a task assigned event to project members and assignee
   */
  emitTaskAssigned(params: {
    projectId: string;
    taskId: string;
    taskTitle: string;
    assignee: EventUser;
    assignedBy: EventUser;
    previousAssignee?: EventUser;
  }): void {
    const eventData: TaskAssignedEvent = {
      __type: createEventType('task.assigned'),
      timestamp: createTimestamp(),
      userId: createUUID(params.assignedBy.id),
      projectId: createUUID(params.projectId),
      taskId: createUUID(params.taskId),
      taskTitle: params.taskTitle,
      assignee: params.assignee,
      assignedBy: params.assignedBy,
      previousAssignee: params.previousAssignee,
    };

    // Emit to project members
    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.assigned',
      eventData,
    );

    // Also emit directly to the new assignee (in case they're not currently in the project room)
    this.webSocketEventService.emitToUser(
      params.assignee.id,
      'task.assigned',
      eventData,
    );
  }

  /**
   * Emits a task status changed event to project members
   */
  emitTaskStatusChanged(params: {
    projectId: string;
    taskId: string;
    taskTitle: string;
    oldStatus: TaskStatus;
    newStatus: TaskStatus;
    changedBy: EventUser;
    completedAt?: Date | null;
  }): void {
    const eventData: TaskStatusChangedEvent = {
      __type: createEventType('task.status.changed'),
      timestamp: createTimestamp(),
      userId: createUUID(params.changedBy.id),
      projectId: createUUID(params.projectId),
      taskId: createUUID(params.taskId),
      taskTitle: params.taskTitle,
      oldStatus: params.oldStatus,
      newStatus: params.newStatus,
      changedBy: params.changedBy,
      completedAt: params.completedAt
        ? createTimestamp(params.completedAt)
        : undefined,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.status.changed',
      eventData,
    );
  }

  /**
   * Emits a task attachment added event to project members
   */
  emitTaskAttachmentAdded(params: {
    projectId: string;
    userId: string;
    taskId: string;
    taskTitle: string;
    attachment: {
      id: string;
      originalFilename: string;
      mimeType: string;
      fileSize: number;
      isImage: boolean;
      isDocument: boolean;
    };
    uploadedBy: EventUser;
  }): void {
    const eventData: TaskAttachmentAddedEvent = {
      __type: createEventType('task.attachment.added'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      taskId: createUUID(params.taskId),
      taskTitle: params.taskTitle,
      attachment: {
        id: createUUID(params.attachment.id),
        originalFilename: params.attachment.originalFilename,
        mimeType: params.attachment.mimeType,
        fileSize: params.attachment.fileSize,
        isImage: params.attachment.isImage,
        isDocument: params.attachment.isDocument,
      },
      uploadedBy: params.uploadedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.attachment.added',
      eventData,
    );
  }

  /**
   * Emits a task attachment deleted event to project members
   */
  emitTaskAttachmentDeleted(params: {
    projectId: string;
    userId: string;
    taskId: string;
    taskTitle: string;
    attachmentId: string;
    filename: string;
    deletedBy: EventUser;
  }): void {
    const eventData: TaskAttachmentDeletedEvent = {
      __type: createEventType('task.attachment.deleted'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      taskId: createUUID(params.taskId),
      taskTitle: params.taskTitle,
      attachmentId: createUUID(params.attachmentId),
      filename: params.filename,
      deletedBy: params.deletedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'task.attachment.deleted',
      eventData,
    );
  }

  // ========================================
  // Recurring Task Pattern Events
  // ========================================

  /**
   * Emits a recurring task pattern created event
   */
  emitRecurringPatternCreated(params: {
    projectId: string;
    userId: string;
    pattern: EventRecurringTaskPattern;
    assignee?: EventUser;
    creator: EventUser;
  }): void {
    const eventData: RecurringTaskPatternCreatedEvent = {
      __type: createEventType('recurring.pattern.created'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      pattern: params.pattern,
      assignee: params.assignee,
      creator: params.creator,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'recurring.pattern.created',
      eventData,
    );
  }

  /**
   * Emits a recurring task pattern updated event
   */
  emitRecurringPatternUpdated(params: {
    projectId: string;
    userId: string;
    pattern: EventRecurringTaskPattern;
    assignee?: EventUser;
    updatedBy: EventUser;
    changes: Array<{
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }>;
  }): void {
    const eventData: RecurringTaskPatternUpdatedEvent = {
      __type: createEventType('recurring.pattern.updated'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      pattern: params.pattern,
      assignee: params.assignee,
      updatedBy: params.updatedBy,
      changes: params.changes,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'recurring.pattern.updated',
      eventData,
    );
  }

  /**
   * Emits a recurring task pattern deleted event
   */
  emitRecurringPatternDeleted(params: {
    projectId: string;
    userId: string;
    patternId: string;
    patternName: string;
    deletedBy: EventUser;
  }): void {
    const eventData: RecurringTaskPatternDeletedEvent = {
      __type: createEventType('recurring.pattern.deleted'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      patternId: createUUID(params.patternId),
      patternName: params.patternName,
      deletedBy: params.deletedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'recurring.pattern.deleted',
      eventData,
    );
  }

  /**
   * Emits a recurring task pattern state changed event
   */
  emitRecurringPatternStateChanged(params: {
    projectId: string;
    userId: string;
    pattern: EventRecurringTaskPattern;
    updatedBy: EventUser;
    oldState: 'active' | 'paused' | 'inactive';
    newState: 'active' | 'paused' | 'inactive';
  }): void {
    const eventData: RecurringTaskPatternStateChangedEvent = {
      __type: createEventType('recurring.pattern.state.changed'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      pattern: params.pattern,
      updatedBy: params.updatedBy,
      oldState: params.oldState,
      newState: params.newState,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'recurring.pattern.state.changed',
      eventData,
    );
  }

  /**
   * Emits tasks generated from recurring pattern event
   */
  emitTasksGeneratedFromPattern(params: {
    projectId: string;
    userId: string;
    pattern: EventRecurringTaskPattern;
    generatedTasks: Array<{
      id: string;
      title: string;
      description?: string;
      status: TaskStatus;
      priority: Priority;
      position: number;
      projectId: string;
      assigneeId?: string;
      creatorId: string;
      dueDate?: Date;
      createdAt: Date;
    }>;
  }): void {
    const eventData: TasksGeneratedFromPatternEvent = {
      __type: createEventType('recurring.tasks.generated'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      pattern: params.pattern,
      generatedTasks: params.generatedTasks.map(task => ({
        id: createUUID(task.id),
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        position: task.position,
        projectId: createUUID(task.projectId),
        assigneeId: task.assigneeId ? createUUID(task.assigneeId) : undefined,
        creatorId: createUUID(task.creatorId),
        dueDate: task.dueDate ? createTimestamp(task.dueDate) : undefined,
        createdAt: createTimestamp(task.createdAt),
      })),
      generatedCount: params.generatedTasks.length,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'recurring.tasks.generated',
      eventData,
    );
  }

  // ========================================
  // Project Events
  // ========================================

  /**
   * Emits a project created event to the owner
   */
  emitProjectCreated(params: {
    project: {
      id: string;
      name: string;
      description?: string;
      color?: string;
      ownerId: string;
      createdAt: Date;
    };
    owner: EventUser;
  }): void {
    const eventData: ProjectCreatedEvent = {
      __type: createEventType('project.created'),
      timestamp: createTimestamp(),
      userId: createUUID(params.owner.id),
      projectId: createUUID(params.project.id),
      project: {
        id: createUUID(params.project.id),
        name: params.project.name,
        description: params.project.description,
        color: params.project.color,
        ownerId: createUUID(params.project.ownerId),
        createdAt: createTimestamp(params.project.createdAt),
      },
      owner: params.owner,
    };

    // Emit to the owner's personal room
    this.webSocketEventService.emitToUser(
      params.owner.id,
      'project.created',
      eventData,
    );
  }

  /**
   * Emits a project updated event to all project members
   */
  emitProjectUpdated(params: {
    projectId: string;
    project: {
      id: string;
      name: string;
      description?: string;
      color?: string;
      updatedAt: Date;
    };
    updatedBy: EventUser;
    changes: Array<{
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }>;
  }): void {
    const eventData: ProjectUpdatedEvent = {
      __type: createEventType('project.updated'),
      timestamp: createTimestamp(),
      userId: createUUID(params.updatedBy.id),
      projectId: createUUID(params.projectId),
      project: {
        id: createUUID(params.project.id),
        name: params.project.name,
        description: params.project.description,
        color: params.project.color,
        ownerId: createUUID(params.updatedBy.id), // Use updatedBy as fallback for ownerId
        createdAt: createTimestamp(params.project.updatedAt), // Use updatedAt as fallback for createdAt
        updatedAt: createTimestamp(params.project.updatedAt),
      },
      updatedBy: params.updatedBy,
      changes: params.changes,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'project.updated',
      eventData,
    );
  }

  /**
   * Emits a project member added event to all project members
   */
  emitProjectMemberAdded(params: {
    projectId: string;
    member: EventUser;
    role: ProjectRole;
    addedBy: EventUser;
    joinedAt: Date;
  }): void {
    const eventData: ProjectMemberAddedEvent = {
      __type: createEventType('project.member.added'),
      timestamp: createTimestamp(),
      userId: createUUID(params.addedBy.id),
      projectId: createUUID(params.projectId),
      member: params.member,
      role: params.role,
      addedBy: params.addedBy,
      joinedAt: createTimestamp(params.joinedAt),
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'project.member.added',
      eventData,
    );

    // Also notify the new member directly
    this.webSocketEventService.emitToUser(
      params.member.id,
      'project.member.added',
      eventData,
    );
  }

  /**
   * Emits a project member removed event to all remaining project members
   */
  emitProjectMemberRemoved(params: {
    projectId: string;
    memberId: string;
    memberEmail: string;
    removedBy: EventUser;
  }): void {
    const eventData: ProjectMemberRemovedEvent = {
      __type: createEventType('project.member.removed'),
      timestamp: createTimestamp(),
      userId: createUUID(params.removedBy.id),
      projectId: createUUID(params.projectId),
      memberId: createUUID(params.memberId),
      memberEmail: params.memberEmail,
      removedBy: params.removedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'project.member.removed',
      eventData,
    );

    // Also notify the removed member directly
    this.webSocketEventService.emitToUser(
      params.memberId,
      'project.member.removed',
      eventData,
    );
  }

  /**
   * Emits a project member role updated event to all project members
   */
  emitProjectMemberRoleUpdated(params: {
    projectId: string;
    member: EventUser;
    oldRole: ProjectRole;
    newRole: ProjectRole;
    updatedBy: EventUser;
  }): void {
    const eventData: ProjectMemberRoleUpdatedEvent = {
      __type: createEventType('project.member.role.updated'),
      timestamp: createTimestamp(),
      userId: createUUID(params.updatedBy.id),
      projectId: createUUID(params.projectId),
      member: params.member,
      oldRole: params.oldRole,
      newRole: params.newRole,
      updatedBy: params.updatedBy,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'project.member.role.updated',
      eventData,
    );

    // Also notify the member whose role was updated
    this.webSocketEventService.emitToUser(
      params.member.id,
      'project.member.role.updated',
      eventData,
    );
  }

  // ========================================
  // Activity Events
  // ========================================

  /**
   * Emits a user activity event to project members
   */
  emitUserActivity(params: {
    projectId: string;
    userId: string;
    activityType: 'viewing_task' | 'editing_task' | 'typing' | 'idle';
    taskId?: string;
    metadata?: Record<string, unknown>;
  }): void {
    const eventData: UserActivityEvent = {
      __type: createEventType('user.activity'),
      timestamp: createTimestamp(),
      userId: createUUID(params.userId),
      projectId: createUUID(params.projectId),
      activityType: params.activityType,
      taskId: params.taskId ? createUUID(params.taskId) : undefined,
      metadata: params.metadata,
    };

    this.webSocketEventService.emitToProject(
      params.projectId,
      'user.activity',
      eventData,
    );
  }
}
