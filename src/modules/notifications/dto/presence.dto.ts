/**
 * Data Transfer Objects for presence-related WebSocket events
 *
 * Defines validation schemas for all incoming presence events from clients.
 * Uses class-validator decorators to ensure type safety and data integrity.
 */

import {
  IsEnum,
  IsUUID,
  IsOptional,
  IsString,
  IsArray,
  IsDateString,
  ValidateNested,
  ArrayNotEmpty,
  MaxLength,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import {
  TypingLocation,
  PresenceStatus,
} from '../interfaces/presence.interface';

// ========================================
// Heartbeat DTOs
// ========================================

/**
 * DTO for heartbeat events to keep presence active
 */
export class HeartbeatDto {
  @IsArray()
  @ArrayNotEmpty()
  /**
   * Using UUID 'all' for project IDs to support external integrations
   * whilst maintaining compatibility with third-party systems that may
   * use different UUID versions for project identification.
   */
  @IsUUID('all', { each: true })
  @Transform(({ value }): string[] =>
    Array.isArray(value) ? value : [value as string],
  )
  projectIds!: string[];
}

// ========================================
// Typing Indicator DTOs
// ========================================

/**
 * DTO for starting typing indicator
 */
export class StartTypingDto {
  /**
   * Project ID using UUID v4 for security (prevents information leakage
   * from predictable UUID formats like v1 with timestamp/MAC data).
   */
  @IsUUID(4)
  projectId!: string;

  @IsOptional()
  /**
   * Task ID using UUID v4 for security consistency with other internal entities.
   */
  @IsUUID(4)
  taskId?: string;

  @IsEnum(TypingLocation)
  location!: TypingLocation;
}

/**
 * DTO for stopping typing indicator
 */
export class StopTypingDto {
  @IsUUID(4)
  projectId!: string;

  @IsOptional()
  @IsUUID(4)
  taskId?: string;

  @IsEnum(TypingLocation)
  location!: TypingLocation;
}

// ========================================
// Task Viewing DTOs
// ========================================

/**
 * DTO for starting task viewing
 */
export class StartViewingTaskDto {
  @IsUUID(4)
  taskId!: string;

  @IsUUID(4)
  projectId!: string;
}

/**
 * DTO for stopping task viewing
 */
export class StopViewingTaskDto {
  @IsUUID(4)
  taskId!: string;

  @IsUUID(4)
  projectId!: string;
}

// ========================================
// Presence Status DTOs
// ========================================

/**
 * DTO for updating presence status
 */
export class UpdatePresenceStatusDto {
  @IsUUID(4)
  projectId!: string;

  @IsEnum(PresenceStatus)
  status!: PresenceStatus;
}

// ========================================
// Query DTOs for REST endpoints
// ========================================

/**
 * DTO for querying project presence information
 */
export class GetProjectPresenceDto {
  @IsUUID(4)
  projectId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  include?: 'typing' | 'viewing' | 'all';
}

/**
 * DTO for querying task viewing information
 */
export class GetTaskViewingDto {
  @IsUUID(4)
  taskId!: string;

  @IsOptional()
  @IsDateString()
  since?: string;
}

// ========================================
// Batch Operation DTOs
// ========================================

/**
 * DTO for batch presence updates (used internally)
 */
export class BatchPresenceUpdateDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => PresenceUpdateItem)
  updates!: PresenceUpdateItem[];
}

/**
 * Individual presence update item for batch operations
 */
export class PresenceUpdateItem {
  @IsUUID(4)
  userId!: string;

  @IsUUID(4)
  projectId!: string;

  @IsEnum(PresenceStatus)
  status!: PresenceStatus;

  @IsOptional()
  @IsString()
  socketId?: string;
}

// ========================================
// Response DTOs
// ========================================

/**
 * DTO for presence status response
 */
export class PresenceStatusResponseDto {
  @IsUUID(4)
  userId!: string;

  @IsUUID(4)
  projectId!: string;

  @IsEnum(PresenceStatus)
  status!: PresenceStatus;

  @IsDateString()
  lastSeen!: string;

  user!: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * DTO for typing indicator response
 */
export class TypingIndicatorResponseDto {
  @IsUUID(4)
  userId!: string;

  @IsUUID(4)
  projectId!: string;

  @IsOptional()
  @IsUUID(4)
  taskId?: string;

  @IsEnum(TypingLocation)
  location!: TypingLocation;

  @IsDateString()
  startedAt!: string;

  user!: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * DTO for task viewing response
 */
export class TaskViewingResponseDto {
  @IsUUID(4)
  userId!: string;

  @IsUUID(4)
  taskId!: string;

  @IsUUID(4)
  projectId!: string;

  @IsDateString()
  startedAt!: string;

  @IsDateString()
  lastActivity!: string;

  user!: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

// ========================================
// Validation Helper Functions
// ========================================

/**
 * Validates that a typing location is appropriate for the given context
 */
export function isValidTypingContext(
  location: TypingLocation,
  taskId?: string,
): boolean {
  switch (location) {
    case TypingLocation.TASK_DESCRIPTION:
    case TypingLocation.TASK_COMMENT:
      return taskId !== undefined;
    case TypingLocation.PROJECT_DESCRIPTION:
      return true;
    default:
      return false;
  }
}

/**
 * Validates that presence status transition is allowed
 */
export function isValidPresenceTransition(
  fromStatus: PresenceStatus,
  toStatus: PresenceStatus,
): boolean {
  // All transitions are currently allowed
  // Can be extended with business logic if needed
  const validTransitions: Record<PresenceStatus, PresenceStatus[]> = {
    [PresenceStatus.OFFLINE]: [PresenceStatus.ONLINE, PresenceStatus.AWAY],
    [PresenceStatus.ONLINE]: [
      PresenceStatus.OFFLINE,
      PresenceStatus.AWAY,
      PresenceStatus.ONLINE,
    ],
    [PresenceStatus.AWAY]: [PresenceStatus.ONLINE, PresenceStatus.OFFLINE],
  };

  return validTransitions[fromStatus]?.includes(toStatus) ?? false;
}
