/**
 * Mixed Workload Load Testing Scenarios
 * Simulates realistic user behaviour combining REST API calls with WebSocket connections
 */

import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import http, { Response } from 'k6/http';
import ws from 'k6/ws';
import { Rate, Counter, Trend } from 'k6/metrics';
import {
  createTestConfig,
  getBaseUrl,
  getApiUrl,
  validateEnvironment,
} from '@utils/config';
import {
  generateTestProject,
  generateTestTask,
  generateTaskUpdate,
  generateTaskComment,
  generateWebSocketEvent,
  PREDEFINED_TEST_USERS,
} from '@utils/test-data';
import {
  loginUser,
  createProject,
  getUserProjects,
  createTask,
  getProjectTasks,
  updateTask,
  addTaskComment,
  validateApiResponse,
  extractApiData,
  createAuthHeaders,
  simulateUserBehaviour,
  errorRate,
} from '@utils/helpers';
import type {
  TestCredentials,
  TestProject,
  TestTask,
  ScenarioOptions,
} from '@types/k6';

// Custom metrics for mixed workload scenarios
const userSessionRate = new Rate('user_session_success');
const collaborationRate = new Rate('collaboration_success');
const realtimeInteractionRate = new Rate('realtime_interaction_success');
const workflowCompletionRate = new Rate('workflow_completion_success');
const systemThroughput = new Counter('system_total_operations');
const userSessionDuration = new Trend('user_session_duration');

// Test configuration for realistic mixed workload
const config = createTestConfig('load');

/**
 * k6 test configuration for mixed workload scenarios
 */
export const options: ScenarioOptions = {
  // Realistic load progression simulating business hours
  stages: [
    { duration: '2m', target: 5 }, // Morning startup
    { duration: '5m', target: 15 }, // Mid-morning ramp
    { duration: '3m', target: 25 }, // Peak morning activity
    { duration: '5m', target: 20 }, // Steady work period
    { duration: '3m', target: 35 }, // Peak afternoon activity
    { duration: '2m', target: 15 }, // Wind down
    { duration: '1m', target: 0 }, // End of day
  ],
  thresholds: {
    ...config.thresholds,
    // Mixed workload specific thresholds
    user_session_success: ['rate>0.90'], // 90% successful user sessions
    collaboration_success: ['rate>0.85'], // 85% successful collaborations
    realtime_interaction_success: ['rate>0.88'], // 88% real-time success
    workflow_completion_success: ['rate>0.82'], // 82% complete workflows
    system_total_operations: ['count>1000'], // Minimum operations throughput
    user_session_duration: ['p(95)<300000'], // 95% of sessions under 5 minutes

    // Overall system health under mixed load
    http_req_duration: ['p(95)<1000', 'p(99)<2000'], // Response times under mixed load
    http_req_failed: ['rate<0.02'], // Less than 2% failure rate under mixed load
    data_received: ['rate<50MB/s'], // Reasonable bandwidth usage
  },
  scenarios: {
    // Typical user workflow scenario
    user_workflow: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '2m', target: 8 },
        { duration: '8m', target: 15 },
        { duration: '2m', target: 0 },
      ],
      gracefulStop: '1m',
      exec: 'testUserWorkflow',
    },

    // Real-time collaboration scenario
    collaboration: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '3m', target: 6 },
        { duration: '6m', target: 12 },
        { duration: '2m', target: 0 },
      ],
      startTime: '1m',
      gracefulStop: '1m',
      exec: 'testCollaboration',
    },

    // Background operations (notifications, updates)
    background_operations: {
      executor: 'constant-vus',
      vus: 3,
      duration: '15m',
      startTime: '30s',
      gracefulStop: '30s',
      exec: 'testBackgroundOperations',
    },

    // Heavy user scenario (power users)
    heavy_users: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '4m', target: 4 },
        { duration: '6m', target: 8 },
        { duration: '2m', target: 0 },
      ],
      startTime: '2m',
      gracefulStop: '1m',
      exec: 'testHeavyUser',
    },
  },
};

/**
 * Interface for mixed workload test data
 */
interface MixedWorkloadTestData {
  authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }>;
  sharedProjects: Array<{
    project: TestProject;
    ownerId: string;
    ownerToken: string;
    members: string[];
  }>;
  globalTaskPool: Array<{
    task: TestTask;
    projectId: string;
  }>;
}

/**
 * Setup function - prepares shared test environment
 */
export function setup(): MixedWorkloadTestData {
  console.log('Setting up mixed workload load tests...');

  validateEnvironment();

  // Authenticate users for mixed workload testing
  const authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }> = [];

  const testUsers = PREDEFINED_TEST_USERS.slice(0, 12); // Use up to 12 users

  for (const credentials of testUsers) {
    const token = loginUser(credentials);
    if (token) {
      const profileResponse = http.get(`${getApiUrl()}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (profileResponse.status === 200) {
        const apiResponse = validateApiResponse<{ user: { id: string } }>(
          profileResponse
        );
        const userId =
          extractApiData(apiResponse)?.user.id ||
          `mixed-user-${Date.now()}-${Math.random()}`;
        authenticatedUsers.push({ credentials, token, userId });
      }
    }
  }

  // Create shared projects for collaborative testing
  const sharedProjects: Array<{
    project: TestProject;
    ownerId: string;
    ownerToken: string;
    members: string[];
  }> = [];

  // Create 4 shared projects with different member configurations
  for (let i = 0; i < Math.min(4, authenticatedUsers.length); i++) {
    const owner = authenticatedUsers[i];
    const projectData = generateTestProject(owner.userId);
    projectData.name = `Mixed Workload Project ${i + 1}`;

    const response = createProject(owner.token, projectData);
    if (response.status === 201) {
      const apiResponse = validateApiResponse<{ project: TestProject }>(
        response,
        201
      );
      const project = extractApiData(apiResponse)?.project;

      if (project) {
        const members: string[] = [owner.userId];

        // Add 2-4 random members to each project
        const memberCount = Math.floor(Math.random() * 3) + 2; // 2-4 members
        for (
          let j = 1;
          j <= memberCount && j < authenticatedUsers.length;
          j++
        ) {
          const memberIndex = (i + j) % authenticatedUsers.length;
          if (memberIndex !== i) {
            members.push(authenticatedUsers[memberIndex].userId);

            // Add member to project (simplified for setup)
            http.post(
              `${getApiUrl()}/projects/${project.id}/members`,
              JSON.stringify({
                email: authenticatedUsers[memberIndex].credentials.email,
                role: 'MEMBER',
              }),
              {
                headers: createAuthHeaders(owner.token),
              }
            );
          }
        }

        sharedProjects.push({
          project,
          ownerId: owner.userId,
          ownerToken: owner.token,
          members,
        });
      }
    }
  }

  // Pre-populate with some tasks for realistic testing
  const globalTaskPool: Array<{ task: TestTask; projectId: string }> = [];

  for (const projectData of sharedProjects) {
    for (let i = 0; i < 5; i++) {
      // 5 tasks per project
      const creatorIndex = Math.floor(
        Math.random() * authenticatedUsers.length
      );
      const creator = authenticatedUsers[creatorIndex];

      const taskData = generateTestTask(projectData.project.id, creator.userId);
      const response = createTask(
        projectData.ownerToken,
        projectData.project.id,
        taskData
      );

      if (response.status === 201) {
        const apiResponse = validateApiResponse<{ task: TestTask }>(
          response,
          201
        );
        const task = extractApiData(apiResponse)?.task;
        if (task) {
          globalTaskPool.push({ task, projectId: projectData.project.id });
        }
      }
    }
  }

  console.log('Mixed workload setup complete:');
  console.log(`- Authenticated users: ${authenticatedUsers.length}`);
  console.log(`- Shared projects: ${sharedProjects.length}`);
  console.log(`- Pre-created tasks: ${globalTaskPool.length}`);

  return { authenticatedUsers, sharedProjects, globalTaskPool };
}

/**
 * Test typical user workflow (login -> view projects -> work on tasks -> logout)
 */
export function testUserWorkflow(data: MixedWorkloadTestData): void {
  const sessionStart = Date.now();

  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(`[VU ${__VU}] No users available for workflow testing`);
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(
      `[VU ${__VU}] Starting user workflow for: ${user.credentials.email}`
    );

    let workflowSuccess = true;
    systemThroughput.add(1); // Count workflow start

    try {
      // Step 1: Get user's dashboard (projects overview)
      sleep(Math.random() * 2 + 1); // Think time

      const projectsResponse = getUserProjects(user.token, 15);
      const projectsSuccess = check(projectsResponse, {
        'dashboard load successful': (r: Response) => r.status === 200,
      });

      if (!projectsSuccess) workflowSuccess = false;
      systemThroughput.add(1);

      // Step 2: Select a project to work on
      const availableProjects = data.sharedProjects.filter(p =>
        p.members.includes(user.userId)
      );

      if (availableProjects.length === 0) {
        console.warn(`[VU ${__VU}] No accessible projects for user workflow`);
        return;
      }

      const selectedProject =
        availableProjects[Math.floor(Math.random() * availableProjects.length)];

      sleep(Math.random() * 1.5 + 0.5); // Think time

      // Step 3: Load project tasks
      const tasksResponse = getProjectTasks(
        user.token,
        selectedProject.project.id,
        {
          limit: '20',
          sort_by: 'updated_at',
          sort_order: 'desc',
        }
      );

      const tasksSuccess = check(tasksResponse, {
        'project tasks load successful': (r: Response) => r.status === 200,
      });

      if (!tasksSuccess) workflowSuccess = false;
      systemThroughput.add(1);

      // Step 4: Work on tasks (create, update, comment)
      const taskOperations = Math.floor(Math.random() * 4) + 2; // 2-5 operations

      for (let i = 0; i < taskOperations; i++) {
        sleep(Math.random() * 3 + 2); // Work time between operations

        const operation = Math.random();

        if (operation < 0.4) {
          // Create a new task (40% chance)
          const newTaskData = generateTestTask(
            selectedProject.project.id,
            user.userId
          );
          const createResponse = createTask(
            user.token,
            selectedProject.project.id,
            newTaskData
          );

          check(createResponse, {
            'task creation in workflow successful': (r: Response) =>
              r.status === 201,
          });
        } else if (operation < 0.7) {
          // Update an existing task (30% chance)
          const existingTasks = data.globalTaskPool.filter(
            t => t.projectId === selectedProject.project.id
          );

          if (existingTasks.length > 0) {
            const targetTask =
              existingTasks[Math.floor(Math.random() * existingTasks.length)];
            const updates = generateTaskUpdate();

            const updateResponse = updateTask(
              user.token,
              selectedProject.project.id,
              targetTask.task.id,
              updates
            );

            check(updateResponse, {
              'task update in workflow successful': (r: Response) =>
                r.status === 200,
            });
          }
        } else {
          // Add a comment (30% chance)
          const existingTasks = data.globalTaskPool.filter(
            t => t.projectId === selectedProject.project.id
          );

          if (existingTasks.length > 0) {
            const targetTask =
              existingTasks[Math.floor(Math.random() * existingTasks.length)];
            const commentData = generateTaskComment();

            const commentResponse = addTaskComment(
              user.token,
              selectedProject.project.id,
              targetTask.task.id,
              commentData.content
            );

            check(commentResponse, {
              'task comment in workflow successful': (r: Response) =>
                r.status === 201,
            });
          }
        }

        systemThroughput.add(1);
      }

      // Step 5: Check notifications/activity
      const activityResponse = http.get(
        `${getApiUrl()}/projects/${selectedProject.project.id}/activity`,
        {
          headers: createAuthHeaders(user.token),
          tags: { name: 'activity', operation: 'get_recent' },
        }
      );

      check(activityResponse, {
        'activity check successful': (r: Response) => r.status === 200,
      });

      systemThroughput.add(1);
    } catch (error) {
      console.error(`[VU ${__VU}] Workflow error:`, error);
      workflowSuccess = false;
    }

    const sessionDuration = Date.now() - sessionStart;
    userSessionDuration.add(sessionDuration);
    userSessionRate.add(workflowSuccess);

    console.log(
      `[VU ${__VU}] User workflow completed in ${sessionDuration}ms - Success: ${workflowSuccess}`
    );

    // Session end think time
    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test real-time collaboration between multiple users
 */
export function testCollaboration(data: MixedWorkloadTestData): void {
  simulateUserBehaviour(() => {
    if (
      data.authenticatedUsers.length < 2 ||
      data.sharedProjects.length === 0
    ) {
      console.error(
        `[VU ${__VU}] Insufficient users/projects for collaboration testing`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    // Find projects this user is a member of
    const userProjects = data.sharedProjects.filter(p =>
      p.members.includes(user.userId)
    );

    if (userProjects.length === 0) {
      console.warn(`[VU ${__VU}] No collaborative projects for user`);
      return;
    }

    const project =
      userProjects[Math.floor(Math.random() * userProjects.length)];

    console.log(
      `[VU ${__VU}] Testing collaboration in project: ${project.project.name}`
    );

    let collaborationSuccess = true;

    // Establish WebSocket connection for real-time collaboration
    const wsUrl = `${getBaseUrl().replace('http', 'ws')}/?token=${user.token}`;

    const wsResponse = ws.connect(
      wsUrl,
      {
        tags: { name: 'collaboration', operation: 'realtime' },
      },
      socket => {
        socket.on('open', () => {
          // Join project room
          socket.send(
            JSON.stringify({
              event: 'join_project',
              data: { projectId: project.project.id, userId: user.userId },
            })
          );

          // Update presence
          socket.send(
            JSON.stringify({
              event: 'presence_update',
              data: {
                userId: user.userId,
                projectId: project.project.id,
                status: 'online',
                activity: 'collaborating',
              },
            })
          );
        });

        socket.on('message', message => {
          try {
            const data = JSON.parse(message);

            // Track real-time collaboration events
            if (
              (data.event && data.event.includes('task.')) ||
              data.event.includes('user.')
            ) {
              const realtimeSuccess = check(data, {
                'real-time event received': () => !!data.event,
                'collaboration data valid': () => !!data.data,
              });

              realtimeInteractionRate.add(realtimeSuccess);
            }
          } catch (error) {
            console.error(`[VU ${__VU}] WebSocket message error:`, error);
          }
        });

        // Simulate collaborative work
        setTimeout(() => {
          // Create a task while connected
          const taskData = generateTestTask(project.project.id, user.userId);
          const response = createTask(user.token, project.project.id, taskData);

          const taskSuccess = check(response, {
            'collaborative task creation successful': (r: Response) =>
              r.status === 201,
          });

          if (!taskSuccess) collaborationSuccess = false;
          systemThroughput.add(1);
        }, 2000);

        // Simulate typing in comments
        setTimeout(() => {
          socket.send(
            JSON.stringify({
              event: 'typing_start',
              data: {
                userId: user.userId,
                projectId: project.project.id,
                location: 'task_comment',
              },
            })
          );

          setTimeout(() => {
            socket.send(
              JSON.stringify({
                event: 'typing_stop',
                data: { userId: user.userId, projectId: project.project.id },
              })
            );
          }, 3000);
        }, 5000);

        // Keep collaborative session active
        sleep(12);

        socket.close();
      }
    );

    // Concurrent API operations during WebSocket session
    sleep(3);

    // Check project members
    const membersResponse = http.get(
      `${getApiUrl()}/projects/${project.project.id}/members`,
      {
        headers: createAuthHeaders(user.token),
        tags: { name: 'collaboration', operation: 'check_members' },
      }
    );

    check(membersResponse, {
      'project members check successful': (r: Response) => r.status === 200,
    });

    collaborationRate.add(collaborationSuccess);
    systemThroughput.add(1);

    console.log(
      `[VU ${__VU}] Collaboration test completed - Success: ${collaborationSuccess}`
    );

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test background operations (health checks, metrics, periodic tasks)
 */
export function testBackgroundOperations(): void {
  simulateUserBehaviour(() => {
    console.log(`[VU ${__VU}] Running background operations check`);

    // Health check
    const healthResponse = http.get(
      `${getApiUrl().replace('/api/v1', '')}/health`,
      {
        tags: { name: 'background', operation: 'health_check' },
      }
    );

    check(healthResponse, {
      'health check successful': (r: Response) => r.status === 200,
    });

    // Metrics endpoint
    const metricsResponse = http.get(
      `${getApiUrl().replace('/api/v1', '')}/metrics`,
      {
        tags: { name: 'background', operation: 'metrics' },
      }
    );

    check(metricsResponse, {
      'metrics endpoint accessible': (r: Response) => r.status === 200,
    });

    systemThroughput.add(2);

    // Longer sleep for background operations
    sleep(Math.random() * 10 + 15); // 15-25 seconds
  });
}

/**
 * Test heavy user behaviour (power users with high activity)
 */
export function testHeavyUser(data: MixedWorkloadTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(`[VU ${__VU}] No users available for heavy user testing`);
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(
      `[VU ${__VU}] Testing heavy user behaviour for: ${user.credentials.email}`
    );

    let operationsCompleted = 0;
    const targetOperations = Math.floor(Math.random() * 10) + 15; // 15-24 operations

    // Heavy users work across multiple projects
    const userProjects = data.sharedProjects.filter(p =>
      p.members.includes(user.userId)
    );

    if (userProjects.length === 0) {
      console.warn(`[VU ${__VU}] No projects available for heavy user testing`);
      return;
    }

    // Rapid-fire operations
    while (operationsCompleted < targetOperations) {
      const project =
        userProjects[Math.floor(Math.random() * userProjects.length)];
      const operation = Math.random();

      if (operation < 0.3) {
        // Bulk task creation
        for (let i = 0; i < 3; i++) {
          const taskData = generateTestTask(project.project.id, user.userId);
          createTask(user.token, project.project.id, taskData);
          systemThroughput.add(1);
        }
        operationsCompleted += 3;
      } else if (operation < 0.5) {
        // Task filtering and searches
        const filters = [
          { status: 'TODO', limit: '50' },
          { assignee_id: user.userId, limit: '25' },
          { priority: 'HIGH', sort_by: 'due_date' },
        ];

        const filter = filters[Math.floor(Math.random() * filters.length)];
        getProjectTasks(user.token, project.project.id, filter);
        systemThroughput.add(1);
        operationsCompleted++;
      } else if (operation < 0.8) {
        // Multiple task updates
        const existingTasks = data.globalTaskPool.filter(
          t => t.projectId === project.project.id
        );

        if (existingTasks.length > 0) {
          const task =
            existingTasks[Math.floor(Math.random() * existingTasks.length)];
          const updates = generateTaskUpdate();
          updateTask(user.token, project.project.id, task.task.id, updates);
          systemThroughput.add(1);
        }
        operationsCompleted++;
      } else {
        // Project management operations
        getUserProjects(user.token, 50);
        systemThroughput.add(1);
        operationsCompleted++;
      }

      // Minimal think time for heavy users
      sleep(Math.random() * 0.5 + 0.2);
    }

    const workflowSuccess = operationsCompleted >= targetOperations * 0.8;
    workflowCompletionRate.add(workflowSuccess);

    console.log(
      `[VU ${__VU}] Heavy user completed ${operationsCompleted}/${targetOperations} operations`
    );

    sleep(Math.random() * 3 + 2);
  });
}

/**
 * Teardown function - runs once after all scenarios complete
 */
export function teardown(data: MixedWorkloadTestData): void {
  console.log('Mixed workload load test completed');
  console.log(`Total authenticated users: ${data.authenticatedUsers.length}`);
  console.log(`Total shared projects: ${data.sharedProjects.length}`);
  console.log(`Total pre-created tasks: ${data.globalTaskPool.length}`);

  // Log final metrics
  console.log('Mixed Workload Test Summary:');
  console.log(`- User session success rate: ${userSessionRate}`);
  console.log(`- Collaboration success rate: ${collaborationRate}`);
  console.log(`- Real-time interaction rate: ${realtimeInteractionRate}`);
  console.log(`- Workflow completion rate: ${workflowCompletionRate}`);
  console.log(`- Total system operations: ${systemThroughput}`);
  console.log(`- Average session duration: ${userSessionDuration}`);
  console.log(`- Overall error rate: ${errorRate}`);

  // System performance summary
  console.log('\\nSystem Performance Under Mixed Load:');
  console.log('- Concurrent users supported');
  console.log('- Real-time + REST API performance');
  console.log('- Collaborative features stability');
  console.log('- Background operations resilience');
}
