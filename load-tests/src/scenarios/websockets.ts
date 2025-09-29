/**
 * WebSocket Load Testing Scenarios
 * Tests real-time WebSocket connections, presence system, and event broadcasting
 */

import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import http, { Response } from 'k6/http';
import ws from 'k6/ws';
import { Rate, Counter } from 'k6/metrics';
import {
  createTestConfig,
  getBaseUrl,
  getApiUrl,
  validateEnvironment,
} from '@utils/config';
import {
  generateWebSocketEvent,
  PREDEFINED_TEST_USERS,
} from '@utils/test-data';
import {
  loginUser,
  createProject,
  validateApiResponse,
  extractApiData,
  simulateUserBehaviour,
  errorRate,
} from '@utils/helpers';
import type {
  TestCredentials,
  TestProject,
  WebSocketConnection,
  ScenarioOptions,
} from '@types/k6';

// Custom metrics for WebSocket scenarios
const wsConnectionRate = new Rate('ws_connection_success');
const wsMessageRate = new Rate('ws_message_success');
const presenceUpdateRate = new Rate('presence_update_success');
const roomJoinRate = new Rate('room_join_success');
const eventBroadcastRate = new Rate('event_broadcast_success');
const wsConnectionDuration = new Counter('ws_connection_duration');

// Test configuration
const config = createTestConfig('load');

/**
 * k6 test configuration for WebSocket scenarios
 */
export const options: ScenarioOptions = {
  stages: [
    { duration: '30s', target: 10 }, // Ramp up to 10 connections
    { duration: '2m', target: 25 }, // Scale to 25 connections
    { duration: '1m', target: 50 }, // Peak at 50 connections
    { duration: '1m', target: 25 }, // Scale down
    { duration: '30s', target: 0 }, // Graceful shutdown
  ],
  thresholds: {
    ...config.thresholds,
    // WebSocket-specific thresholds
    ws_connection_success: ['rate>0.95'], // 95% connection success
    ws_message_success: ['rate>0.90'], // 90% message success
    presence_update_success: ['rate>0.88'], // 88% presence update success
    room_join_success: ['rate>0.92'], // 92% room join success
    event_broadcast_success: ['rate>0.85'], // 85% broadcast success
    ws_session_duration: ['p(95)<30000'], // 95% of sessions under 30s
    ws_connecting_time: ['p(95)<500'], // Connection time under 500ms
  },
  scenarios: {
    // Basic WebSocket connection testing
    websocket_connections: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 8 },
        { duration: '1m30s', target: 15 },
        { duration: '30s', target: 0 },
      ],
      gracefulStop: '30s',
      exec: 'testWebSocketConnections',
    },

    // Presence system testing
    presence_system: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '45s', target: 6 },
        { duration: '1m', target: 12 },
        { duration: '30s', target: 0 },
      ],
      startTime: '30s',
      gracefulStop: '30s',
      exec: 'testPresenceSystem',
    },

    // Real-time event broadcasting
    event_broadcasting: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 4 },
        { duration: '1m30s', target: 10 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m',
      gracefulStop: '30s',
      exec: 'testEventBroadcasting',
    },

    // High-frequency updates
    high_frequency_updates: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '1m', target: 5 },
        { duration: '1m', target: 8 },
        { duration: '30s', target: 0 },
      ],
      startTime: '2m',
      gracefulStop: '30s',
      exec: 'testHighFrequencyUpdates',
    },
  },
};

/**
 * Interface for WebSocket test data
 */
interface WebSocketTestData {
  authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }>;
  testProjects: Array<{
    project: TestProject;
    ownerId: string;
  }>;
}

/**
 * Setup function - runs once before all scenarios
 */
export function setup(): WebSocketTestData {
  console.log('Setting up WebSocket load tests...');

  // Validate environment configuration
  validateEnvironment();

  // Authenticate test users for WebSocket connections
  const authenticatedUsers: Array<{
    credentials: TestCredentials;
    token: string;
    userId: string;
  }> = [];

  const testUsers = PREDEFINED_TEST_USERS.slice(0, 6); // Use first 6 users

  for (const credentials of testUsers) {
    const token = loginUser(credentials);
    if (token) {
      // Get user ID
      const profileResponse = http.get(`${getApiUrl()}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (profileResponse.status === 200) {
        const apiResponse = validateApiResponse<{ user: { id: string } }>(
          profileResponse
        );
        const userId =
          extractApiData(apiResponse)?.user.id || `ws-user-${Math.random()}`;
        authenticatedUsers.push({ credentials, token, userId });
      }
    }
  }

  // Create test projects for room-based testing
  const testProjects: Array<{
    project: TestProject;
    ownerId: string;
  }> = [];

  for (let i = 0; i < Math.min(3, authenticatedUsers.length); i++) {
    const user = authenticatedUsers[i];
    const response = http.post(
      `${getApiUrl()}/projects`,
      JSON.stringify({
        name: `WebSocket Test Project ${i + 1}`,
        description: `Project for WebSocket load testing`,
        color: '#3b82f6',
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
      }
    );

    if (response.status === 201) {
      const apiResponse = validateApiResponse<{ project: TestProject }>(
        response,
        201
      );
      const project = extractApiData(apiResponse)?.project;
      if (project) {
        testProjects.push({ project, ownerId: user.userId });
      }
    }
  }

  console.log(`WebSocket setup complete:`);
  console.log(`- Authenticated users: ${authenticatedUsers.length}`);
  console.log(`- Test projects: ${testProjects.length}`);
  console.log(`- WebSocket URL: ${getBaseUrl().replace('http', 'ws')}`);

  return { authenticatedUsers, testProjects };
}

/**
 * Test basic WebSocket connections and authentication
 */
export function testWebSocketConnections(data: WebSocketTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No authenticated users for WebSocket testing`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(
      `[VU ${__VU}] Testing WebSocket connection for: ${user.credentials.email}`
    );

    // Construct WebSocket URL with authentication
    const wsUrl = `${getBaseUrl().replace('http', 'ws')}/?token=${user.token}`;

    const startTime = Date.now();

    const response = ws.connect(
      wsUrl,
      {
        headers: {
          Authorization: `Bearer ${user.token}`,
        },
        tags: { name: 'websocket', operation: 'connect' },
      },
      socket => {
        const connectionTime = Date.now() - startTime;
        wsConnectionDuration.add(connectionTime);

        const connectionSuccess = check(socket, {
          'WebSocket connection established': () => socket.readyState === 1,
        });

        wsConnectionRate.add(connectionSuccess);

        if (connectionSuccess) {
          console.log(
            `[VU ${__VU}] WebSocket connected in ${connectionTime}ms`
          );

          // Test basic message sending
          socket.on('open', () => {
            console.log(`[VU ${__VU}] WebSocket opened, sending test message`);

            // Send authentication confirmation
            socket.send(
              JSON.stringify({
                event: 'authenticate',
                data: { token: user.token },
              })
            );

            // Send heartbeat
            socket.send(
              JSON.stringify({
                event: 'heartbeat',
                data: { userId: user.userId, timestamp: Date.now() },
              })
            );
          });

          socket.on('message', message => {
            const messageSuccess = check(message, {
              'WebSocket message received': msg =>
                msg !== null && msg !== undefined,
              'Message is valid JSON': msg => {
                try {
                  JSON.parse(msg);
                  return true;
                } catch {
                  return false;
                }
              },
            });

            wsMessageRate.add(messageSuccess);

            if (messageSuccess) {
              console.log(`[VU ${__VU}] Received WebSocket message`);
            }
          });

          socket.on('error', error => {
            console.error(`[VU ${__VU}] WebSocket error:`, error);
            wsConnectionRate.add(0);
          });

          // Keep connection alive for a realistic duration
          const sessionDuration = Math.random() * 10 + 5; // 5-15 seconds
          sleep(sessionDuration);

          // Gracefully close connection
          socket.close();
          console.log(
            `[VU ${__VU}] WebSocket connection closed after ${sessionDuration}s`
          );
        } else {
          console.warn(
            `[VU ${__VU}] WebSocket connection failed for: ${user.credentials.email}`
          );
        }
      }
    );

    // Brief pause between connection attempts
    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test presence system functionality
 */
export function testPresenceSystem(data: WebSocketTestData): void {
  simulateUserBehaviour(() => {
    if (
      data.authenticatedUsers.length === 0 ||
      data.testProjects.length === 0
    ) {
      console.error(`[VU ${__VU}] Insufficient test data for presence testing`);
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const project = data.testProjects[projectIndex];

    console.log(
      `[VU ${__VU}] Testing presence system - User: ${user.credentials.email}, Project: ${project.project.name}`
    );

    const wsUrl = `${getBaseUrl().replace('http', 'ws')}/?token=${user.token}`;

    const response = ws.connect(
      wsUrl,
      {
        tags: { name: 'websocket', operation: 'presence' },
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

          // Update presence status
          socket.send(
            JSON.stringify({
              event: 'presence_update',
              data: {
                userId: user.userId,
                projectId: project.project.id,
                status: 'online',
                activity: 'viewing_tasks',
              },
            })
          );
        });

        socket.on('message', message => {
          try {
            const data = JSON.parse(message);

            // Check for presence-related events
            if (
              data.event === 'user_joined' ||
              data.event === 'presence_updated'
            ) {
              const presenceSuccess = check(data, {
                'presence event received': () => data.event !== null,
                'presence data valid': () => data.data && data.data.userId,
              });

              presenceUpdateRate.add(presenceSuccess);
            }

            // Check for room join confirmation
            if (data.event === 'room_joined') {
              const roomJoinSuccess = check(data, {
                'room join confirmed': () =>
                  data.data && data.data.projectId === project.project.id,
              });

              roomJoinRate.add(roomJoinSuccess);
            }
          } catch (error) {
            console.error(
              `[VU ${__VU}] Error parsing WebSocket message:`,
              error
            );
          }
        });

        // Simulate realistic presence activity
        const activities = ['viewing_tasks', 'editing_task', 'typing_comment'];
        let activityCount = 0;

        const activityInterval = setInterval(() => {
          if (activityCount < 5) {
            const activity =
              activities[Math.floor(Math.random() * activities.length)];

            socket.send(
              JSON.stringify({
                event: 'presence_update',
                data: {
                  userId: user.userId,
                  projectId: project.project.id,
                  activity,
                  timestamp: Date.now(),
                },
              })
            );

            activityCount++;
          }
        }, 2000); // Every 2 seconds

        // Typing indicators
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
                data: {
                  userId: user.userId,
                  projectId: project.project.id,
                },
              })
            );
          }, 3000);
        }, 5000);

        // Keep presence active for realistic duration
        sleep(12);

        // Clean up and leave
        clearInterval(activityInterval);
        socket.send(
          JSON.stringify({
            event: 'leave_project',
            data: { projectId: project.project.id, userId: user.userId },
          })
        );

        socket.close();
      }
    );

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test real-time event broadcasting
 */
export function testEventBroadcasting(data: WebSocketTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length < 2 || data.testProjects.length === 0) {
      console.error(
        `[VU ${__VU}] Need multiple users for event broadcasting test`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    const projectIndex = Math.floor(Math.random() * data.testProjects.length);
    const project = data.testProjects[projectIndex];

    console.log(
      `[VU ${__VU}] Testing event broadcasting - User: ${user.credentials.email}`
    );

    const wsUrl = `${getBaseUrl().replace('http', 'ws')}/?token=${user.token}`;

    const response = ws.connect(
      wsUrl,
      {
        tags: { name: 'websocket', operation: 'events' },
      },
      socket => {
        let eventsReceived = 0;
        let eventsSent = 0;

        socket.on('open', () => {
          // Join project room for event broadcasting
          socket.send(
            JSON.stringify({
              event: 'join_project',
              data: { projectId: project.project.id, userId: user.userId },
            })
          );
        });

        socket.on('message', message => {
          try {
            const data = JSON.parse(message);
            eventsReceived++;

            // Track different types of broadcasted events
            const eventTypes = [
              'task.created',
              'task.updated',
              'task.assigned',
              'project.member.added',
              'user.status.changed',
            ];

            if (eventTypes.includes(data.event)) {
              const eventSuccess = check(data, {
                'broadcast event valid': () => data.event && data.data,
                'event has timestamp': () =>
                  data.timestamp || data.data.timestamp,
              });

              eventBroadcastRate.add(eventSuccess);
            }
          } catch (error) {
            console.error(
              `[VU ${__VU}] Error processing broadcast event:`,
              error
            );
          }
        });

        // Simulate generating events that should be broadcasted
        const eventGenerator = setInterval(() => {
          if (eventsSent < 8) {
            const event = generateWebSocketEvent(
              project.project.id,
              user.userId
            );

            socket.send(
              JSON.stringify({
                event: event.event,
                data: {
                  ...event.data,
                  timestamp: Date.now(),
                  source: 'load_test',
                },
              })
            );

            eventsSent++;
          }
        }, 1500); // Every 1.5 seconds

        // Test rapid event sequences
        setTimeout(() => {
          // Simulate rapid task updates
          for (let i = 0; i < 3; i++) {
            socket.send(
              JSON.stringify({
                event: 'task.status.changed',
                data: {
                  taskId: `test-task-${i}`,
                  projectId: project.project.id,
                  userId: user.userId,
                  oldStatus: 'TODO',
                  newStatus: 'IN_PROGRESS',
                  timestamp: Date.now() + i,
                },
              })
            );
          }
        }, 8000);

        // Keep connection active for event testing
        sleep(15);

        clearInterval(eventGenerator);

        console.log(
          `[VU ${__VU}] Event broadcasting test complete - Sent: ${eventsSent}, Received: ${eventsReceived}`
        );

        socket.close();
      }
    );

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test high-frequency updates and system limits
 */
export function testHighFrequencyUpdates(data: WebSocketTestData): void {
  simulateUserBehaviour(() => {
    if (data.authenticatedUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No users available for high-frequency testing`
      );
      return;
    }

    const userIndex = Math.floor(
      Math.random() * data.authenticatedUsers.length
    );
    const user = data.authenticatedUsers[userIndex];

    console.log(
      `[VU ${__VU}] Testing high-frequency updates for: ${user.credentials.email}`
    );

    const wsUrl = `${getBaseUrl().replace('http', 'ws')}/?token=${user.token}`;

    const response = ws.connect(
      wsUrl,
      {
        tags: { name: 'websocket', operation: 'high_frequency' },
      },
      socket => {
        let messagesSent = 0;
        let messagesReceived = 0;
        const startTime = Date.now();

        socket.on('open', () => {
          console.log(`[VU ${__VU}] Starting high-frequency update test`);

          // Send rapid heartbeats to test system limits
          const rapidUpdates = setInterval(() => {
            if (messagesSent < 30) {
              // Send 30 rapid messages
              socket.send(
                JSON.stringify({
                  event: 'heartbeat',
                  data: {
                    userId: user.userId,
                    sequence: messagesSent,
                    timestamp: Date.now(),
                  },
                })
              );
              messagesSent++;
            } else {
              clearInterval(rapidUpdates);
            }
          }, 100); // Every 100ms

          // Test concurrent presence updates
          setTimeout(() => {
            for (let i = 0; i < 10; i++) {
              socket.send(
                JSON.stringify({
                  event: 'presence_update',
                  data: {
                    userId: user.userId,
                    status: i % 2 === 0 ? 'active' : 'idle',
                    batch: i,
                    timestamp: Date.now(),
                  },
                })
              );
            }
          }, 3000);
        });

        socket.on('message', message => {
          messagesReceived++;

          try {
            const data = JSON.parse(message);

            // Validate high-frequency message handling
            if (
              data.event === 'heartbeat_ack' ||
              data.event === 'presence_updated'
            ) {
              const highFreqSuccess = check(data, {
                'high frequency message valid': () => data.data !== null,
                'message sequence maintained': () =>
                  data.data.sequence !== undefined ||
                  data.data.batch !== undefined,
              });

              wsMessageRate.add(highFreqSuccess);
            }
          } catch (error) {
            console.error(
              `[VU ${__VU}] Error in high-frequency message:`,
              error
            );
          }
        });

        // Run high-frequency test for 10 seconds
        sleep(10);

        const duration = Date.now() - startTime;
        const messageRate = (messagesSent / duration) * 1000; // messages per second

        console.log(`[VU ${__VU}] High-frequency test complete:`);
        console.log(`  - Messages sent: ${messagesSent}`);
        console.log(`  - Messages received: ${messagesReceived}`);
        console.log(`  - Rate: ${messageRate.toFixed(2)} msg/sec`);

        socket.close();
      }
    );

    sleep(Math.random() * 3 + 2);
  });
}

/**
 * Teardown function - runs once after all scenarios complete
 */
export function teardown(data: WebSocketTestData): void {
  console.log('WebSocket load test completed');
  console.log(`Total authenticated users: ${data.authenticatedUsers.length}`);
  console.log(`Total test projects: ${data.testProjects.length}`);

  // Log final metrics
  console.log('WebSocket Test Summary:');
  console.log(`- Connection success rate: ${wsConnectionRate}`);
  console.log(`- Message success rate: ${wsMessageRate}`);
  console.log(`- Presence update rate: ${presenceUpdateRate}`);
  console.log(`- Room join success rate: ${roomJoinRate}`);
  console.log(`- Event broadcast rate: ${eventBroadcastRate}`);
  console.log(`- Average connection duration: ${wsConnectionDuration}`);
  console.log(`- Overall error rate: ${errorRate}`);
}
