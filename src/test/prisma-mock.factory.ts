/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaService } from '../database';
import type {
  User,
  Project,
  Task,
  Activity,
  RefreshToken,
  ProjectMember,
  TaskComment,
  Tag,
  TaskTag,
} from '@prisma/client';

/**
 * Deep mock type that properly handles Prisma client method types for Jest
 */
export type MockPrismaService = {
  // Lifecycle methods
  onModuleInit: jest.MockedFunction<() => Promise<void>>;
  onModuleDestroy: jest.MockedFunction<() => Promise<void>>;

  // Custom methods
  executeTransaction: jest.MockedFunction<PrismaService['executeTransaction']>;
  healthCheck: jest.MockedFunction<() => Promise<boolean>>;
  getStats: jest.MockedFunction<PrismaService['getStats']>;

  // Prisma client methods
  user: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  project: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  task: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  activity: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  refreshToken: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  projectMember: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  taskComment: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  tag: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  taskTag: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  oAuthAccount: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  taskTemplate: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };
  recurringTaskPattern: {
    create: jest.MockedFunction<any>;
    findFirst: jest.MockedFunction<any>;
    findUnique: jest.MockedFunction<any>;
    findMany: jest.MockedFunction<any>;
    update: jest.MockedFunction<any>;
    delete: jest.MockedFunction<any>;
    deleteMany: jest.MockedFunction<any>;
    count: jest.MockedFunction<any>;
    groupBy: jest.MockedFunction<any>;
    aggregate: jest.MockedFunction<any>;
    updateMany: jest.MockedFunction<any>;
    upsert: jest.MockedFunction<any>;
  };

  // Prisma client base methods
  $transaction: jest.MockedFunction<any>;
  $queryRaw: jest.MockedFunction<any>;
  $executeRaw: jest.MockedFunction<any>;
  $queryRawUnsafe: jest.MockedFunction<any>;
  $executeRawUnsafe: jest.MockedFunction<any>;
  $disconnect: jest.MockedFunction<any>;
  $connect: jest.MockedFunction<any>;
  $on: jest.MockedFunction<any>;
  $extends: jest.MockedFunction<any>;
};

/**
 * Create a properly typed mock Prisma service for testing
 */
export function createMockPrismaService(): MockPrismaService {
  return {
    // Lifecycle methods
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),

    // Custom methods
    executeTransaction: jest.fn(),
    healthCheck: jest.fn(),
    getStats: jest.fn(),

    user: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    project: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    task: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    activity: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    projectMember: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    taskComment: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    tag: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    taskTag: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    oAuthAccount: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    taskTemplate: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    recurringTaskPattern: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
    $executeRawUnsafe: jest.fn(),
    $disconnect: jest.fn(),
    $connect: jest.fn(),
    $on: jest.fn(),
    $extends: jest.fn(),
  } as MockPrismaService;
}

/**
 * Common mock data factories for testing
 */
export const createMockUser = (overrides?: Partial<User>): User => ({
  id: '550e8400-e29b-41d4-a716-446655440000',
  email: 'test@example.com',
  username: 'testuser',
  first_name: 'Test',
  last_name: 'User',
  password: '$argon2id$v=19$m=65536,t=3,p=1$salt$hash',
  avatar_url: null,
  is_verified: true,
  is_active: true,
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  updated_at: new Date('2023-01-01T00:00:00.000Z'),
  // Notification preferences with defaults
  email_notifications_enabled: true,
  notification_frequency: 'DAILY',
  reminder_hours_before: 24,
  daily_summary_time: '09:00',
  instant_task_assigned: true,
  instant_task_completed: false,
  instant_project_invitation: true,
  instant_task_comment: true,
  ...overrides,
});

export const createMockProject = (overrides?: Partial<Project>): Project => ({
  id: '550e8400-e29b-41d4-a716-446655440001',
  name: 'Test Project',
  description: 'A test project',
  color: '#3b82f6',
  start_date: null,
  end_date: null,
  priority: 'MEDIUM' as const,
  status: 'PLANNING' as const,
  is_archived: false,
  owner_id: '550e8400-e29b-41d4-a716-446655440000',
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  updated_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockTask = (overrides?: Partial<Task>): Task => ({
  id: '550e8400-e29b-41d4-a716-446655440002',
  title: 'Test Task',
  description: 'A test task',
  status: 'TODO',
  priority: 'MEDIUM',
  position: 1.0,
  due_date: null,
  completed_at: null,
  is_archived: false,
  project_id: '550e8400-e29b-41d4-a716-446655440001',
  assignee_id: null,
  creator_id: '550e8400-e29b-41d4-a716-446655440000',
  parent_id: null,
  recurring_pattern_id: null,
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  updated_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockActivity = (
  overrides?: Partial<Activity>,
): Activity => ({
  id: '550e8400-e29b-41d4-a716-446655440003',
  type: 'USER_LOGIN',
  description: 'User logged in',
  metadata: null,
  user_id: '550e8400-e29b-41d4-a716-446655440000',
  project_id: null,
  task_id: null,
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockRefreshToken = (
  overrides?: Partial<RefreshToken>,
): RefreshToken => ({
  id: '550e8400-e29b-41d4-a716-446655440004',
  token: 'mock-refresh-token',
  user_id: '550e8400-e29b-41d4-a716-446655440000',
  expires_at: new Date('2024-01-01T00:00:00.000Z'),
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockProjectMember = (
  overrides?: Partial<ProjectMember>,
): ProjectMember => ({
  id: '550e8400-e29b-41d4-a716-446655440005',
  user_id: '550e8400-e29b-41d4-a716-446655440000',
  project_id: '550e8400-e29b-41d4-a716-446655440001',
  role: 'MEMBER',
  joined_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockTaskComment = (
  overrides?: Partial<TaskComment>,
): TaskComment => ({
  id: '550e8400-e29b-41d4-a716-446655440006',
  content: 'Test comment',
  task_id: '550e8400-e29b-41d4-a716-446655440002',
  user_id: '550e8400-e29b-41d4-a716-446655440000',
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  updated_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockTag = (overrides?: Partial<Tag>): Tag => ({
  id: '550e8400-e29b-41d4-a716-446655440007',
  name: 'test-tag',
  color: '#6b7280',
  created_at: new Date('2023-01-01T00:00:00.000Z'),
  ...overrides,
});

export const createMockTaskTag = (overrides?: Partial<TaskTag>): TaskTag => ({
  id: '550e8400-e29b-41d4-a716-446655440008',
  task_id: '550e8400-e29b-41d4-a716-446655440002',
  tag_id: '550e8400-e29b-41d4-a716-446655440007',
  ...overrides,
});
