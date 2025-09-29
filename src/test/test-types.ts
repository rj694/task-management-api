/**
 * Test helper types for proper type safety in Jest tests
 */

import type { Request, Response } from 'express';
import type { ArgumentsHost } from '@nestjs/common';

/**
 * Mock Express Request type for testing
 */
export interface MockRequest extends Partial<Request> {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  ip?: string;
}

/**
 * Mock Express Response type for testing
 */
export interface MockResponse extends Partial<Response> {
  status?: jest.MockedFunction<(code: number) => Response>;
  json?: jest.MockedFunction<(obj: Record<string, unknown>) => Response>;
  send?: jest.MockedFunction<(body?: unknown) => Response>;
}

/**
 * Mock ArgumentsHost type for testing
 */
export interface MockArgumentsHost {
  switchToHttp: jest.MockedFunction<
    () => {
      getRequest: jest.MockedFunction<() => MockRequest>;
      getResponse: jest.MockedFunction<() => MockResponse>;
      getNext: jest.MockedFunction<() => unknown>;
    }
  >;
  switchToRpc: jest.MockedFunction<
    () => {
      getData: jest.MockedFunction<<T>() => T>;
      getContext: jest.MockedFunction<<T>() => T>;
    }
  >;
  switchToWs: jest.MockedFunction<
    () => {
      getClient: jest.MockedFunction<() => unknown>;
      getData: jest.MockedFunction<() => unknown>;
      getPattern: jest.MockedFunction<() => string>;
    }
  >;
  getArgs: jest.MockedFunction<
    <T extends ReadonlyArray<unknown> = ReadonlyArray<unknown>>() => T
  >;
  getArgByIndex: jest.MockedFunction<<T = unknown>(index: number) => T>;
  getType: jest.MockedFunction<() => string>;
}

/**
 * Database error interface for testing error scenarios
 */
export interface DatabaseError extends Error {
  code?: string;
  severity?: string;
  detail?: string;
  table?: string;
  column?: string;
  constraint?: string;
}

/**
 * Prisma error interface for testing Prisma-specific errors
 */
export interface PrismaError extends Error {
  code: string;
  clientVersion: string;
  meta?: {
    target?: string[];
    field_name?: string;
    object_name?: string;
    database_error?: string;
  };
}

/**
 * WebSocket event base interface for testing
 */
export interface BaseWebSocketEvent {
  timestamp: Date;
  userId: string;
  projectId: string;
}

/**
 * Task event interfaces for WebSocket testing
 */
export interface TaskEventPayload {
  id: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  position?: number;
  dueDate?: Date | null;
  assigneeId?: string | null;
  creatorId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TaskCreatedEvent extends BaseWebSocketEvent {
  task: TaskEventPayload;
  creator: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  assignee?: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

export interface TaskUpdatedEvent extends BaseWebSocketEvent {
  task: TaskEventPayload;
  updatedBy: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  assignee?: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  changes: Array<{
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }>;
}

export interface TaskAssignedEvent extends BaseWebSocketEvent {
  taskId: string;
  taskTitle: string;
  assignee: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  assignedBy: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  previousAssignee?: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

/**
 * Project event interfaces for WebSocket testing
 */
export interface ProjectEventPayload {
  id: string;
  name: string;
  description?: string;
  color?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProjectCreatedEvent extends BaseWebSocketEvent {
  project: ProjectEventPayload;
  owner: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

export interface ProjectUpdatedEvent extends BaseWebSocketEvent {
  project: ProjectEventPayload;
  updatedBy: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  changes: Array<{
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }>;
}

/**
 * Generic error response interface for testing
 */
export interface ErrorResponse {
  statusCode: number;
  timestamp: string;
  path: string;
  method: string;
  message: string;
  error?: string;
  requestId?: string;
  details?: Record<string, unknown>;
}

/**
 * AllExceptionsFilter with private methods exposed for testing
 */
export interface AllExceptionsFilterWithPrivates {
  catch: (exception: unknown, host: ArgumentsHost) => void;
  logError: (
    error: unknown,
    request: MockRequest,
    statusCode: number,
    context?: string,
  ) => void;
}

/**
 * Helper function to create properly typed database errors
 */
export function createDatabaseError(
  message: string,
  code?: string,
  severity?: string,
): DatabaseError {
  const error = new Error(message) as DatabaseError;
  if (code) error.code = code;
  if (severity) error.severity = severity;
  return error;
}

/**
 * Helper function to create properly typed Prisma errors
 */
export function createPrismaError(
  message: string,
  code: string,
  clientVersion = '5.0.0',
  meta?: PrismaError['meta'],
): PrismaError {
  const error = new Error(message) as PrismaError;
  error.name = 'PrismaClientKnownRequestError';
  error.code = code;
  error.clientVersion = clientVersion;
  error.meta = meta;
  return error;
}

/**
 * API Test Response Types for Enhanced Token Testing
 */

/**
 * Authentication token test response interface
 */
export interface AuthTokenTestResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  tokenType: string;
  user: {
    id: string;
    email: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    isVerified: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

/**
 * Token validation test response interface
 */
export interface TokenValidationTestResponse {
  valid: boolean;
  expired: boolean;
  timeRemaining: number;
  claims?: {
    sub: string;
    email: string;
    iat: number;
    exp: number;
    aud: string;
    iss: string;
  };
}

/**
 * Project test response interface
 */
export interface ProjectTestResponse {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  owner: {
    id: string;
    email: string;
    username?: string | null;
    first_name?: string;
    last_name?: string;
  };
  taskCount: number;
  memberCount: number;
}

/**
 * Task test response interface
 */
export interface TaskTestResponse {
  id: string;
  title: string;
  description: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  position: number;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  project_id: string;
  creator_id: string;
  assignee_id: string | null;
  creator: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  assignee?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  } | null;
}

/**
 * API Test Client Configuration interface
 */
export interface ApiTestClientConfig {
  baseUrl?: string;
  timeout?: number;
  retryAttempts?: number;
  retryDelay?: number;
  followRedirects?: boolean;
  validateStatus?: (status: number) => boolean;
  headers?: Record<string, string>;
}

/**
 * Token refresh test scenario interface
 */
export interface TokenRefreshTestScenario {
  description: string;
  initialTokenValid: boolean;
  shouldRefreshSucceed: boolean;
  expectedStatusCode: number;
  expectedErrorType?: 'INVALID_TOKEN' | 'EXPIRED_REFRESH' | 'USER_INACTIVE';
}

/**
 * Concurrent token operation test interface
 */
export interface ConcurrentTokenTestCase {
  testName: string;
  concurrentRequests: number;
  requestDelay: number;
  expectedSuccessCount: number;
  expectedFailureCount: number;
  tokenShouldExpireDuring: boolean;
}

/**
 * API Health Check test response interface
 */
export interface HealthCheckTestResponse {
  status: 'UP' | 'DOWN' | 'DEGRADED';
  timestamp: string;
  uptime?: number;
  environment?: string;
  dependencies?: {
    database?: boolean;
    redis?: boolean;
    queues?: boolean;
  };
}

/**
 * User profile test response interface
 */
export interface UserProfileTestResponse {
  id: string;
  email: string;
  username?: string | null;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Authentication flow test state interface
 */
export interface AuthFlowTestState {
  step: 'REGISTRATION' | 'LOGIN' | 'VERIFIED' | 'TOKEN_REFRESH' | 'LOGOUT';
  user?: UserProfileTestResponse;
  session?: AuthTokenTestResponse;
  lastError?: ErrorResponse;
  completedAt?: Date;
}

/**
 * Performance test metrics interface
 */
export interface TokenPerformanceMetrics {
  operationType: 'LOGIN' | 'REFRESH' | 'REQUEST' | 'LOGOUT';
  responseTimeMs: number;
  successful: boolean;
  timestamp: Date;
  errorType?: string;
  tokenAge?: number;
}

/**
 * Helper function to create auth token test data
 */
export function createAuthTokenTestData(
  overrides: Partial<AuthTokenTestResponse> = {},
): AuthTokenTestResponse {
  const now = Date.now();
  return {
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    expiresAt: Math.floor(now / 1000) + 900, // 15 minutes
    tokenType: 'Bearer',
    user: {
      id: 'test-user-id',
      email: 'test@example.com',
      username: 'testuser',
      firstName: 'Test',
      lastName: 'User',
      isVerified: true,
      isActive: true,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    },
    ...overrides,
  };
}

/**
 * Helper function to create project test data
 */
export function createProjectTestData(
  overrides: Partial<ProjectTestResponse> = {},
): ProjectTestResponse {
  return {
    id: 'test-project-id',
    name: 'Test Project',
    description: 'A test project for API testing',
    color: '#3498db',
    is_archived: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    owner: {
      id: 'test-user-id',
      email: 'test@example.com',
      username: 'testuser',
      first_name: 'Test',
      last_name: 'User',
    },
    taskCount: 0,
    memberCount: 1,
    ...overrides,
  };
}

/**
 * Helper function to create task test data
 */
export function createTaskTestData(
  overrides: Partial<TaskTestResponse> = {},
): TaskTestResponse {
  return {
    id: 'test-task-id',
    title: 'Test Task',
    description: 'A test task for API testing',
    status: 'TODO',
    priority: 'MEDIUM',
    position: 1,
    due_date: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    project_id: 'test-project-id',
    creator_id: 'test-user-id',
    assignee_id: null,
    creator: {
      id: 'test-user-id',
      email: 'test@example.com',
      first_name: 'Test',
      last_name: 'User',
    },
    assignee: null,
    ...overrides,
  };
}

/**
 * Helper function to create token validation test data
 */
export function createTokenValidationTestData(
  overrides: Partial<TokenValidationTestResponse> = {},
): TokenValidationTestResponse {
  const now = Math.floor(Date.now() / 1000);
  return {
    valid: true,
    expired: false,
    timeRemaining: 900, // 15 minutes
    claims: {
      sub: 'test-user-id',
      email: 'test@example.com',
      iat: now,
      exp: now + 900,
      aud: 'task-management-app',
      iss: 'task-management-api',
    },
    ...overrides,
  };
}
