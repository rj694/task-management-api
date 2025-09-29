/**
 * Test data generation utilities for load testing
 * Provides realistic test data that matches the API schema
 */

import { TestCredentials, TestUser, TestProject, TestTask } from '@types/k6';

/**
 * Generate a unique identifier for test data
 * Uses VU ID and iteration to ensure uniqueness across concurrent tests
 */
function generateUniqueId(prefix: string = ''): string {
  const timestamp = Date.now();
  const vu = __VU || 1;
  const iter = __ITER || 0;
  return `${prefix}${timestamp}_vu${vu}_iter${iter}`;
}

/**
 * Generate random integer between min and max (inclusive)
 */
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Select random element from array
 */
function randomChoice<T>(array: T[]): T {
  return array[randomInt(0, array.length - 1)]!;
}

/**
 * Generate random email address for testing
 */
export function generateTestEmail(): string {
  const domains = ['example.com', 'test.org', 'loadtest.dev'];
  const uniqueId = generateUniqueId();
  return `loadtest_${uniqueId}@${randomChoice(domains)}`;
}

/**
 * Generate test user credentials
 */
export function generateTestCredentials(): TestCredentials {
  return {
    email: generateTestEmail(),
    password: 'LoadTest123!', // Standard password for all test users
  };
}

/**
 * Generate multiple test users for concurrent testing
 */
export function generateTestUsers(count: number): TestCredentials[] {
  const users: TestCredentials[] = [];
  for (let i = 0; i < count; i++) {
    users.push(generateTestCredentials());
  }
  return users;
}

/**
 * Pre-defined test users for consistent testing
 * These should be created in the test database beforehand
 */
export const PREDEFINED_TEST_USERS: TestCredentials[] = [
  { email: 'loadtest1@example.com', password: 'LoadTest123!' },
  { email: 'loadtest2@example.com', password: 'LoadTest123!' },
  { email: 'loadtest3@example.com', password: 'LoadTest123!' },
  { email: 'loadtest4@example.com', password: 'LoadTest123!' },
  { email: 'loadtest5@example.com', password: 'LoadTest123!' },
];

/**
 * Generate test project data
 */
export function generateTestProject(ownerId?: string): Omit<TestProject, 'id'> {
  const projectNames = [
    'Load Testing Project',
    'Performance Evaluation',
    'Stress Test Initiative',
    'Capacity Planning',
    'System Benchmarking',
    'Quality Assurance Testing',
    'Production Readiness',
    'Scalability Assessment',
  ];

  const descriptions = [
    'A project created for load testing purposes',
    'Testing system performance under various load conditions',
    'Evaluating application capacity and scalability',
    'Benchmark testing for production deployment',
    'Quality assurance through performance testing',
  ];

  const colors = [
    '#3b82f6',
    '#ef4444',
    '#10b981',
    '#f59e0b',
    '#8b5cf6',
    '#06b6d4',
  ];

  return {
    name: `${randomChoice(projectNames)} ${generateUniqueId()}`,
    description: randomChoice(descriptions),
    color: randomChoice(colors),
    owner_id: ownerId || 'test-user-id',
  };
}

/**
 * Generate test task data
 */
export function generateTestTask(
  projectId: string,
  creatorId: string,
  assigneeId?: string
): Omit<TestTask, 'id'> {
  const taskTitles = [
    'Implement new feature',
    'Fix critical bug',
    'Update documentation',
    'Code review',
    'Deploy to production',
    'Performance optimisation',
    'Security audit',
    'Database migration',
    'API endpoint development',
    'Unit test creation',
    'Integration testing',
    'Load testing setup',
  ];

  const descriptions = [
    'Complete the assigned task according to specifications',
    'Ensure all requirements are met before marking as done',
    'Follow best practices and coding standards',
    'Test thoroughly before submitting for review',
    'Document any important changes or decisions',
  ];

  const statuses: TestTask['status'][] = [
    'TODO',
    'IN_PROGRESS',
    'IN_REVIEW',
    'COMPLETED',
  ];
  const priorities: TestTask['priority'][] = [
    'LOW',
    'MEDIUM',
    'HIGH',
    'URGENT',
  ];

  return {
    title: `${randomChoice(taskTitles)} ${generateUniqueId('task_')}`,
    description: randomChoice(descriptions),
    status: randomChoice(statuses),
    priority: randomChoice(priorities),
    project_id: projectId,
    creator_id: creatorId,
    assignee_id: assigneeId,
  };
}

/**
 * Generate bulk task data for load testing
 */
export function generateBulkTasks(
  count: number,
  projectId: string,
  creatorId: string,
  assigneeIds: string[] = []
): Array<Omit<TestTask, 'id'>> {
  const tasks: Array<Omit<TestTask, 'id'>> = [];

  for (let i = 0; i < count; i++) {
    const assigneeId =
      assigneeIds.length > 0 ? randomChoice(assigneeIds) : undefined;

    tasks.push(generateTestTask(projectId, creatorId, assigneeId));
  }

  return tasks;
}

/**
 * Generate task update data for testing task modifications
 */
export function generateTaskUpdate(): Partial<TestTask> {
  const updates = [
    {
      status: randomChoice([
        'TODO',
        'IN_PROGRESS',
        'IN_REVIEW',
        'COMPLETED',
      ] as TestTask['status'][]),
    },
    {
      priority: randomChoice([
        'LOW',
        'MEDIUM',
        'HIGH',
        'URGENT',
      ] as TestTask['priority'][]),
    },
    { title: `Updated Task ${generateUniqueId('upd_')}` },
    { description: 'Task description updated during load testing' },
  ];

  return randomChoice(updates);
}

/**
 * Generate task filter parameters for testing advanced filtering
 */
export function generateTaskFilters(): Record<string, string | string[]> {
  const filters: Array<Record<string, string>> = [
    { status: randomChoice(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED']) },
    { priority: randomChoice(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) },
    { include_archived: randomChoice(['true', 'false']) },
    {
      sort_by: randomChoice([
        'created_at',
        'updated_at',
        'due_date',
        'priority',
      ]),
    },
    { sort_order: randomChoice(['asc', 'desc']) },
    { limit: randomChoice(['10', '25', '50']) },
  ];

  return randomChoice(filters);
}

/**
 * Generate realistic comment content for task comments
 */
export function generateTaskComment(): { content: string } {
  const comments = [
    'This looks good to me, ready for review',
    'Found an issue with the implementation, needs revision',
    'Great work! Just a few minor suggestions',
    'Could you please add some documentation for this?',
    'Tested locally and everything works as expected',
    'This change might impact performance, please verify',
    'Approved! Ready for production deployment',
    'Please update the unit tests for this change',
  ];

  return {
    content: `${randomChoice(comments)} (Load test comment ${generateUniqueId('cmt_')})`,
  };
}

/**
 * Generate WebSocket event data for real-time testing
 */
export interface WebSocketEventData {
  event: string;
  data: Record<string, unknown>;
}

export function generateWebSocketEvent(
  projectId: string,
  userId: string
): WebSocketEventData {
  const events = [
    {
      event: 'join_project',
      data: { projectId, userId },
    },
    {
      event: 'leave_project',
      data: { projectId, userId },
    },
    {
      event: 'typing_start',
      data: { projectId, userId, location: 'task_comment' },
    },
    {
      event: 'typing_stop',
      data: { projectId, userId },
    },
    {
      event: 'heartbeat',
      data: { userId, timestamp: Date.now() },
    },
  ];

  return randomChoice(events);
}
