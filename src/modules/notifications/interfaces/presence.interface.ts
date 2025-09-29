/**
 * Presence-related interfaces for real-time user activity tracking
 *
 * Defines types for online status, typing indicators, and task viewing states.
 * Used by the PresenceService for Redis storage and WebSocket event broadcasting.
 */

// ========================================
// Core Presence Types
// ========================================

/**
 * User presence status in a project
 */
export interface UserPresence {
  userId: string;
  projectId: string;
  status: PresenceStatus;
  lastSeen: Date;
  socketId: string;
}

/**
 * Possible presence statuses
 */
export enum PresenceStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  AWAY = 'away',
}

/**
 * Typing indicator state for a user
 */
export interface TypingIndicator {
  userId: string;
  projectId: string;
  taskId?: string;
  location: TypingLocation;
  startedAt: Date;
  expiresAt: Date;
}

/**
 * Where the user is typing
 */
export enum TypingLocation {
  TASK_DESCRIPTION = 'task_description',
  TASK_COMMENT = 'task_comment',
  PROJECT_DESCRIPTION = 'project_description',
}

/**
 * Task viewing indicator state
 */
export interface TaskViewingIndicator {
  userId: string;
  taskId: string;
  projectId: string;
  startedAt: Date;
  lastActivity: Date;
}

// ========================================
// Presence Event Payloads
// ========================================

/**
 * User online/offline status change event
 */
export interface PresenceStatusEvent {
  userId: string;
  projectId: string;
  status: PresenceStatus;
  timestamp: string;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * User started typing event
 */
export interface TypingStartEvent {
  userId: string;
  projectId: string;
  taskId?: string;
  location: TypingLocation;
  timestamp: string;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * User stopped typing event
 */
export interface TypingStopEvent {
  userId: string;
  projectId: string;
  taskId?: string;
  location: TypingLocation;
  timestamp: string;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * User started viewing task event
 */
export interface TaskViewingStartEvent {
  userId: string;
  taskId: string;
  projectId: string;
  timestamp: string;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * User stopped viewing task event
 */
export interface TaskViewingStopEvent {
  userId: string;
  taskId: string;
  projectId: string;
  timestamp: string;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * Heartbeat event to keep connection alive
 */
export interface HeartbeatEvent {
  userId: string;
  projectIds: string[];
  timestamp: string;
}

// ========================================
// Aggregated Presence Data
// ========================================

/**
 * Combined presence information for a project
 */
export interface ProjectPresence {
  projectId: string;
  onlineUsers: Array<{
    userId: string;
    status: PresenceStatus;
    lastSeen: Date;
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
    };
  }>;
  typingIndicators: Array<{
    userId: string;
    taskId?: string;
    location: TypingLocation;
    startedAt: Date;
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
    };
  }>;
}

/**
 * Task viewing information
 */
export interface TaskViewingInfo {
  taskId: string;
  projectId: string;
  viewers: Array<{
    userId: string;
    startedAt: Date;
    lastActivity: Date;
    user: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
    };
  }>;
}

// ========================================
// Service Configuration
// ========================================

/**
 * Configuration options for presence service
 */
export interface PresenceConfig {
  heartbeatInterval: number; // milliseconds (default: 30000 - 30s)
  presenceTimeout: number; // milliseconds (default: 90000 - 90s)
  typingTimeout: number; // milliseconds (default: 3000 - 3s)
  viewingTimeout: number; // milliseconds (default: 300000 - 5m)
  typingDebounceInterval: number; // milliseconds (default: 500ms)
  viewingDebounceInterval: number; // milliseconds (default: 1000ms)
  maxPresenceEventsPerSecond: number; // rate limit (default: 10)
}

/**
 * Default presence configuration
 */
export const DEFAULT_PRESENCE_CONFIG: PresenceConfig = {
  heartbeatInterval: 30000, // 30 seconds
  presenceTimeout: 90000, // 90 seconds
  typingTimeout: 3000, // 3 seconds
  viewingTimeout: 300000, // 5 minutes
  typingDebounceInterval: 500, // 500ms
  viewingDebounceInterval: 1000, // 1 second
  maxPresenceEventsPerSecond: 10,
};

// ========================================
// Redis Data Structures
// ========================================

/**
 * Redis key patterns for presence data
 */
export const PRESENCE_REDIS_KEYS = {
  PROJECT_USERS: (projectId: string) => `presence:project:${projectId}:users`,
  USER_PROJECTS: (userId: string) => `presence:user:${userId}:projects`,
  USER_DETAILS: (userId: string) => `presence:user:${userId}:details`,
  TYPING_INDICATORS: (projectId: string) => `presence:typing:${projectId}`,
  TASK_VIEWERS: (taskId: string) => `presence:viewing:${taskId}`,
  HEARTBEAT: (userId: string) => `presence:heartbeat:${userId}`,
} as const;

/**
 * Stored user presence data in Redis
 */
export interface StoredUserPresence {
  userId: string;
  status: PresenceStatus;
  lastSeen: number; // Unix timestamp
  socketId: string;
  projectIds: string[];
}

/**
 * Stored typing indicator data in Redis
 */
export interface StoredTypingIndicator {
  userId: string;
  taskId?: string;
  location: TypingLocation;
  startedAt: number; // Unix timestamp
}

/**
 * Stored task viewing data in Redis
 */
export interface StoredTaskViewing {
  userId: string;
  startedAt: number; // Unix timestamp
  lastActivity: number; // Unix timestamp
}
