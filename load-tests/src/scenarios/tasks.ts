/**
 * Task Operations Load Testing Scenarios
 * Tests task CRUD operations, filtering, searching, comments, and advanced features
 */

import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import http, { Response } from 'k6/http';
import { Rate } from 'k6/metrics';
import {
  createTestConfig,
  getApiUrl,
  validateEnvironment,
} from '@utils/config';
import {
  generateTestTask,
  generateBulkTasks,
  generateTaskUpdate,
  generateTaskFilters,
  generateTaskComment,
  PREDEFINED_TEST_USERS,
} from '@utils/test-data';
import {
  loginUser,
  createProject,
  createTask,
  getProjectTasks,
  updateTask,
  addTaskComment,
  validateApiResponse,
  extractApiData,
  createAuthHeaders,
  simulateUserBehaviour,
  performBulkOperations,
  errorRate,
} from '@utils/helpers';
import type {
  ApiResponse,
  TestCredentials,
  TestProject,
  TestTask,
  ScenarioOptions,
} from '@types/k6';

// Custom metrics for task scenarios
const taskCreationRate = new Rate('task_creation_success');
const taskListingRate = new Rate('task_listing_success');
const taskUpdateRate = new Rate('task_update_success');
const taskCommentRate = new Rate('task_comment_success');
const taskFilteringRate = new Rate('task_filtering_success');
const bulkOperationsRate = new Rate('bulk_operations_success');

// Test configuration
const config = createTestConfig('load');

/**
 * k6 test configuration for task scenarios
 */
export const options: ScenarioOptions = {
  stages: config.stages,
  thresholds: {
    ...config.thresholds,
    // Task-specific thresholds
    'http_req_duration{name:tasks}': ['p(95)<200', 'p(99)<600'],
    'http_reqs{name:tasks}': ['rate>40'], // Task endpoints should handle 40+ RPS
    task_creation_success: ['rate>0.92'], // 92% task creation success
    task_listing_success: ['rate>0.95'], // 95% task listing success
    task_update_success: ['rate>0.90'], // 90% task update success
    task_filtering_success: ['rate>0.93'], // 93% filtering success
    bulk_operations_success: ['rate>0.85'], // 85% bulk operations success
  },
  scenarios: {
    // Task creation scenario
    task_creation: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 8 },
        { duration: '2m', target: 15 },
        { duration: '30s', target: 0 },
      ],
      gracefulStop: '30s',
      exec: 'testTaskCreation',
    },

    // Task listing and filtering
    task_listing: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '2m', target: 20 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m', // Start after tasks are created
      gracefulStop: '30s',
      exec: 'testTaskListing',
    },

    // Task updates and status changes
    task_management: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '45s', target: 6 },
        { duration: '1m30s', target: 12 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m30s', // Start after tasks exist
      gracefulStop: '30s',
      exec: 'testTaskManagement',
    },

    // Task comments and interactions
    task_interactions: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '1m', target: 5 },
        { duration: '1m', target: 8 },
        { duration: '30s', target: 0 },
      ],
      startTime: '2m', // Start after tasks exist
      gracefulStop: '30s',
      exec: 'testTaskInteractions',
    },

    // Bulk operations scenario
    bulk_operations: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '45s', target: 3 },
        { duration: '1m', target: 5 },
        { duration: '30s', target: 0 },
      ],
      startTime: '2m30s', // Start after tasks exist
      gracefulStop: '30s',
      exec: 'testBulkOperations',
    },
  },
};

/**
 * Interface for test data shared between scenarios
 */
interface TaskTestData {
  authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }>;
  testProjects: Array<{
    project: TestProject;
    ownerId: string;
    ownerToken: string;
  }>;
  createdTasks: Array<{
    task: TestTask;
    projectId: string;
  }>;
}

/**
 * Setup function - runs once before all scenarios
 */
export function setup(): TaskTestData {
  console.log('Setting up task load tests...');

  // Validate environment configuration
  validateEnvironment();

  // Authenticate test users
  const authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }> = [];

  // Use predefined users for consistent testing
  const testUsers = PREDEFINED_TEST_USERS.slice(0, 8); // Use first 8 users

  for (const credentials of testUsers) {
    const token = loginUser(credentials);
    if (token) {
      // Get user ID by fetching profile
      const profileResponse = http.get(`${getApiUrl()}/users/me`, {
        headers: createAuthHeaders(token),
      });

      if (profileResponse.status === 200) {
        const apiResponse = validateApiResponse<{ user: { id: string } }>(
          profileResponse
        );
        const userId =
          extractApiData(apiResponse)?.user.id || `user-${Math.random()}`;
        authenticatedUsers.push({ credentials, token, userId });
      }
    }
  }

  // Create test projects for task operations
  const testProjects: Array<{
    project: TestProject;
    ownerId: string;
    ownerToken: string;
  }> = [];

  for (let i = 0; i < Math.min(4, authenticatedUsers.length); i++) {
    const user = authenticatedUsers[i];
    const projectData = {
      name: `Task Load Test Project ${i + 1}`,
      description: `Project for task load testing - Owner: ${user.credentials.email}`,
      color: ['#3b82f6', '#ef4444', '#10b981', '#f59e0b'][i],
    };

    const response = createProject(user.token, projectData);
    if (response.status === 201) {
      const apiResponse = validateApiResponse<{ project: TestProject }>(
        response,
        201
      );
      const project = extractApiData(apiResponse)?.project;
      if (project) {
        testProjects.push({
          project,
          ownerId: user.userId,
          ownerToken: user.token,
        });
      }
    }
  }

  console.log(
    `Authenticated ${authenticatedUsers.length} users for task testing`
  );
  console.log(
    `Created ${testProjects.length} test projects for task operations`
  );

  return {
    authenticatedUsers,
    testProjects,
    createdTasks: [],
  };
}

/**
 * Test task creation operations
 */
export function testTaskCreation(data: TaskTestData): void {
  simulateUserBehaviour(() => {
    if (data.testProjects.length === 0) {
      console.error(
        `[VU ${__VU}] No test projects available for task creation`
      );
      return;
    }

    // Select a random project
    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const { project, ownerToken } = data.testProjects[projectIndex];

    // Select a random user (may be different from project owner)
    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(`[VU ${__VU}] Creating task in project: ${project.name}`);

    // Generate task data
    const taskData = generateTestTask(project.id, user.userId);

    // Create the task using the project owner's token (for permissions)
    const response = createTask(ownerToken, project.id, taskData);

    const success = check(response, {
      'task creation successful': (r: Response) => r.status === 201,
      'response has task data': (r: Response) => {
        const apiResponse = validateApiResponse<{ task: TestTask }>(r, 201);
        const task = extractApiData(apiResponse)?.task;
        return !!(task?.id && task?.title);
      },
    });

    taskCreationRate.add(success);

    if (success) {
      const apiResponse = validateApiResponse<{ task: TestTask }>(
        response,
        201
      );
      const task = extractApiData(apiResponse)?.task;

      if (task) {
        data.createdTasks.push({ task, projectId: project.id });
        console.log(`[VU ${__VU}] Task created successfully: ${task.title}`);
      }
    } else {
      console.warn(
        `[VU ${__VU}] Task creation failed in project: ${project.name}`
      );
    }

    sleep(Math.random() * 1.5 + 0.5);
  });
}

/**
 * Test task listing and filtering operations
 */
export function testTaskListing(data: TaskTestData): void {
  simulateUserBehaviour(() => {
    if (data.testProjects.length === 0) {
      console.error(`[VU ${__VU}] No test projects available for task listing`);
      return;
    }

    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const { project, ownerToken } = data.testProjects[projectIndex];

    console.log(`[VU ${__VU}] Listing tasks for project: ${project.name}`);

    // Test basic task listing
    const listResponse = getProjectTasks(ownerToken, project.id);

    const listSuccess = check(listResponse, {
      'task listing successful': (r: Response) => r.status === 200,
      'response has tasks array': (r: Response) => {
        const apiResponse = validateApiResponse<{ tasks: unknown[] }>(r);
        const data = extractApiData(apiResponse);
        return Array.isArray(data?.tasks);
      },
    });

    taskListingRate.add(listSuccess);

    if (listSuccess) {
      // Test task filtering
      const filters = generateTaskFilters();
      const filterResponse = getProjectTasks(ownerToken, project.id, filters);

      const filterSuccess = check(filterResponse, {
        'filtered task listing successful': (r: Response) => r.status === 200,
        'filtered response valid': (r: Response) => {
          const apiResponse = validateApiResponse<{
            tasks: unknown[];
            total: number;
          }>(r);
          const responseData = extractApiData(apiResponse);
          return (
            Array.isArray(responseData?.tasks) &&
            typeof responseData?.total === 'number'
          );
        },
      });

      taskFilteringRate.add(filterSuccess);

      // Test task search
      const searchResponse = http.get(
        `${getApiUrl()}/projects/${project.id}/tasks?search=test`,
        {
          headers: createAuthHeaders(ownerToken),
          tags: { name: 'tasks', operation: 'search' },
        }
      );

      check(searchResponse, {
        'task search successful': (r: Response) => r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Task listing and filtering successful for: ${project.name}`
      );
    } else {
      console.warn(
        `[VU ${__VU}] Task listing failed for project: ${project.name}`
      );
    }

    sleep(Math.random() * 1.2 + 0.3);
  });
}

/**
 * Test task management operations (updates, status changes)
 */
export function testTaskManagement(data: TaskTestData): void {
  simulateUserBehaviour(() => {
    if (data.testProjects.length === 0) {
      console.error(
        `[VU ${__VU}] No test projects available for task management`
      );
      return;
    }

    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const { project, ownerToken } = data.testProjects[projectIndex];

    console.log(
      `[VU ${__VU}] Testing task management for project: ${project.name}`
    );

    // Create a task to manage
    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];
    const taskData = generateTestTask(project.id, user.userId);

    const createResponse = createTask(ownerToken, project.id, taskData);

    if (createResponse.status !== 201) {
      console.warn(`[VU ${__VU}] Could not create task for management testing`);
      return;
    }

    const apiResponse = validateApiResponse<{ task: TestTask }>(
      createResponse,
      201
    );
    const task = extractApiData(apiResponse)?.task;

    if (!task?.id) {
      console.warn(`[VU ${__VU}] Created task missing ID`);
      return;
    }

    sleep(0.5); // Brief pause

    // Test task updates
    const updates = generateTaskUpdate();
    const updateResponse = updateTask(ownerToken, project.id, task.id, updates);

    const updateSuccess = check(updateResponse, {
      'task update successful': (r: Response) => r.status === 200,
      'updated task reflects changes': (r: Response) => {
        const response = validateApiResponse<{ task: TestTask }>(r);
        return !!extractApiData(response)?.task;
      },
    });

    taskUpdateRate.add(updateSuccess);

    if (updateSuccess) {
      // Test status transitions
      const statusUpdates = ['IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'];
      const newStatus =
        statusUpdates[Math.floor(Math.random() * statusUpdates.length)];

      const statusResponse = updateTask(ownerToken, project.id, task.id, {
        status: newStatus,
      });

      check(statusResponse, {
        'task status update successful': (r: Response) => r.status === 200,
      });

      // Test task assignment
      const assigneeIndex = Math.floor(
        Math.random() * data.authenticatedUsers.length
      );
      const assignee = data.authenticatedUsers[assigneeIndex];

      const assignResponse = updateTask(ownerToken, project.id, task.id, {
        assignee_id: assignee.userId,
      });

      check(assignResponse, {
        'task assignment successful': (r: Response) => r.status === 200,
      });

      console.log(`[VU ${__VU}] Task management successful for: ${task.title}`);
    } else {
      console.warn(`[VU ${__VU}] Task update failed for: ${task.title}`);
    }

    sleep(Math.random() * 2 + 0.5);
  });
}

/**
 * Test task interactions (comments, attachments)
 */
export function testTaskInteractions(data: TaskTestData): void {
  simulateUserBehaviour(() => {
    if (data.createdTasks.length === 0) {
      console.error(`[VU ${__VU}] No tasks available for interaction testing`);
      return;
    }

    const taskIndex = Math.floor(Math.random() * data.createdTasks.length);
    const { task, projectId } = data.createdTasks[taskIndex];

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(`[VU ${__VU}] Testing task interactions for: ${task.title}`);

    // Test adding comments
    const commentData = generateTaskComment();
    const commentResponse = addTaskComment(
      user.token,
      projectId,
      task.id,
      commentData.content
    );

    const commentSuccess = check(commentResponse, {
      'task comment successful': (r: Response) => r.status === 201,
      'comment response valid': (r: Response) => {
        const apiResponse = validateApiResponse<{
          comment: { content: string };
        }>(r, 201);
        return !!extractApiData(apiResponse)?.comment;
      },
    });

    taskCommentRate.add(commentSuccess);

    if (commentSuccess) {
      // Test getting task comments
      const getCommentsResponse = http.get(
        `${getApiUrl()}/projects/${projectId}/tasks/${task.id}/comments`,
        {
          headers: createAuthHeaders(user.token),
          tags: { name: 'tasks', operation: 'get_comments' },
        }
      );

      check(getCommentsResponse, {
        'get task comments successful': (r: Response) => r.status === 200,
      });

      // Test task activity history
      const activityResponse = http.get(
        `${getApiUrl()}/projects/${projectId}/tasks/${task.id}/activity`,
        {
          headers: createAuthHeaders(user.token),
          tags: { name: 'tasks', operation: 'get_activity' },
        }
      );

      check(activityResponse, {
        'task activity retrieval successful': (r: Response) => r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Task interactions successful for: ${task.title}`
      );
    } else {
      console.warn(`[VU ${__VU}] Task comment failed for: ${task.title}`);
    }

    sleep(Math.random() * 1.5 + 0.5);
  });
}

/**
 * Test bulk operations
 */
export function testBulkOperations(data: TaskTestData): void {
  simulateUserBehaviour(() => {
    if (data.testProjects.length === 0) {
      console.error(
        `[VU ${__VU}] No test projects available for bulk operations`
      );
      return;
    }

    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const { project, ownerToken } = data.testProjects[projectIndex];

    console.log(
      `[VU ${__VU}] Testing bulk operations for project: ${project.name}`
    );

    // Create multiple tasks for bulk operations
    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    const bulkTasks = generateBulkTasks(5, project.id, user.userId);

    // Perform bulk task creation
    const createOperations = bulkTasks.map(
      taskData => () => createTask(ownerToken, project.id, taskData)
    );

    const createResults = performBulkOperations(createOperations, 2, 200);
    const successfulCreations = createResults.filter(r => r.status === 201);

    const bulkCreateSuccess =
      successfulCreations.length / createResults.length >= 0.8;
    bulkOperationsRate.add(bulkCreateSuccess);

    if (bulkCreateSuccess && successfulCreations.length > 0) {
      // Extract task IDs for bulk updates
      const taskIds: string[] = [];

      for (const response of successfulCreations) {
        const apiResponse = validateApiResponse<{ task: TestTask }>(
          response,
          201
        );
        const task = extractApiData(apiResponse)?.task;
        if (task?.id) {
          taskIds.push(task.id);
        }
      }

      if (taskIds.length > 0) {
        sleep(0.5);

        // Perform bulk status update
        const bulkUpdateResponse = http.patch(
          `${getApiUrl()}/projects/${project.id}/tasks/bulk`,
          JSON.stringify({
            task_ids: taskIds,
            updates: { status: 'IN_PROGRESS' },
          }),
          {
            headers: createAuthHeaders(ownerToken),
            tags: { name: 'tasks', operation: 'bulk_update' },
          }
        );

        check(bulkUpdateResponse, {
          'bulk task update successful': (r: Response) => r.status === 200,
        });

        console.log(
          `[VU ${__VU}] Bulk operations successful - created ${successfulCreations.length} tasks`
        );
      }
    } else {
      console.warn(
        `[VU ${__VU}] Bulk operations failed for project: ${project.name}`
      );
    }

    sleep(Math.random() * 3 + 1);
  });
}

/**
 * Teardown function - runs once after all scenarios complete
 */
export function teardown(data: TaskTestData): void {
  console.log('Task operations load test completed');
  console.log(`Total authenticated users: ${data.authenticatedUsers.length}`);
  console.log(`Total test projects: ${data.testProjects.length}`);
  console.log(`Total tasks created: ${data.createdTasks.length}`);

  // Log final metrics
  console.log('Task Test Summary:');
  console.log(`- Task creation rate: ${taskCreationRate}`);
  console.log(`- Task listing rate: ${taskListingRate}`);
  console.log(`- Task update rate: ${taskUpdateRate}`);
  console.log(`- Task comment rate: ${taskCommentRate}`);
  console.log(`- Task filtering rate: ${taskFilteringRate}`);
  console.log(`- Bulk operations rate: ${bulkOperationsRate}`);
  console.log(`- Overall error rate: ${errorRate}`);
}
