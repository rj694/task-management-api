/**
 * Shared WebSocket Event Interfaces
 *
 * This module contains shared interfaces and types that prevent circular dependencies
 * between TasksModule and NotificationsModule by providing a common contract
 * that both modules can depend upon.
 */

import type { ProjectRole } from '@prisma/client';

/**
 * Injection token for WebSocket task emitter
 */
export const WEBSOCKET_TASK_EMITTER = Symbol('WEBSOCKET_TASK_EMITTER');

// ========================================
// Branded Types for Type Safety
// ========================================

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

// ========================================
// Event User Interface
// ========================================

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
// Task Attachment Interfaces
// ========================================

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

// ========================================
// WebSocket Emitter Interface
// ========================================

/**
 * Interface for WebSocket event emission related to tasks.
 * This interface prevents circular dependencies by allowing services
 * to depend on an interface rather than the concrete NotificationsModule.
 */
export interface IWebSocketTaskEmitter {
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
      status: string; // TaskStatus from Prisma
      priority: string; // Priority from Prisma
      position: number;
      dueDate?: Date | null;
      assigneeId?: string | null;
      creatorId: string;
      createdAt: Date;
    };
    assignee?: EventUser;
    creator: EventUser;
  }): void;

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
  }): void;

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
  }): void;
}
