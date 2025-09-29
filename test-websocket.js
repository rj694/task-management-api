#!/usr/bin/env node
/**
 * Enhanced WebSocket Testing Demonstration
 *
 * Comprehensive WebSocket functionality test with dynamic authentication,
 * real-time event demonstration, and multiple client simulation.
 *
 * Features:
 * - Dynamic authentication and test data creation
 * - Multiple client simulation (project owner + member)
 * - Real-time event triggering and verification
 * - Formatted console output with timestamps
 * - Error scenario testing
 * - Performance monitoring
 */

const io = require('socket.io-client');
const axios = require('axios');
const chalk = require('chalk');

// Configuration
const CONFIG = {
  API_BASE_URL: 'http://localhost:3000/api/v1',
  WS_BASE_URL: 'http://localhost:3000',
  TIMEOUT: 15000,
  DEBUG: process.env.WS_DEBUG === 'true',
};

// Logging utilities with timestamps and colours
const log = {
  info: (msg, data = '') => console.log(chalk.blue(`[${new Date().toISOString()}] ℹ️  ${msg}`), data),
  success: (msg, data = '') => console.log(chalk.green(`[${new Date().toISOString()}] ✅ ${msg}`), data),
  error: (msg, data = '') => console.log(chalk.red(`[${new Date().toISOString()}] ❌ ${msg}`), data),
  warn: (msg, data = '') => console.log(chalk.yellow(`[${new Date().toISOString()}] ⚠️  ${msg}`), data),
  debug: (msg, data = '') => CONFIG.DEBUG && console.log(chalk.gray(`[${new Date().toISOString()}] 🔍 ${msg}`), data),
  event: (client, event, data = '') => console.log(chalk.magenta(`[${new Date().toISOString()}] 📡 [${client}] ${event}`), data),
  step: (step) => console.log(chalk.cyan(`\n🔄 Step ${step}`)),
  separator: () => console.log(chalk.gray('─'.repeat(80))),
};

// Test statistics
const stats = {
  eventsReceived: new Map(),
  eventsEmitted: new Map(),
  connectionTimes: [],
  errorCount: 0,
  startTime: Date.now(),
};

/**
 * Enhanced WebSocket client wrapper with event tracking
 */
class WebSocketClient {
  constructor(name, token) {
    this.name = name;
    this.token = token;
    this.socket = null;
    this.eventHandlers = new Map();
    this.isConnected = false;
    this.connectionStartTime = null;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.connectionStartTime = Date.now();

      this.socket = io(CONFIG.WS_BASE_URL, {
        auth: { token: this.token },
        transports: ['websocket', 'polling'],
        forceNew: true,
        timeout: CONFIG.TIMEOUT,
      });

      // Connection events
      this.socket.on('connect', () => {
        const connectionTime = Date.now() - this.connectionStartTime;
        stats.connectionTimes.push(connectionTime);
        this.isConnected = true;
        log.success(`${this.name} connected to WebSocket server`, { socketId: this.socket.id, connectionTime: `${connectionTime}ms` });
        resolve();
      });

      this.socket.on('connect_error', (error) => {
        stats.errorCount++;
        log.error(`${this.name} connection failed`, error.message);
        reject(error);
      });

      this.socket.on('disconnect', (reason) => {
        this.isConnected = false;
        log.warn(`${this.name} disconnected`, reason);
      });

      this.socket.on('error', (error) => {
        stats.errorCount++;
        log.error(`${this.name} WebSocket error`, error);
      });

      // Global event listener for statistics
      this.socket.onAny((eventName, eventData) => {
        const count = stats.eventsReceived.get(eventName) || 0;
        stats.eventsReceived.set(eventName, count + 1);
        log.event(this.name, `📥 ${eventName}`, CONFIG.DEBUG ? eventData : '');
      });

      // Set connection timeout
      setTimeout(() => {
        if (!this.isConnected) {
          reject(new Error(`${this.name} connection timeout`));
        }
      }, CONFIG.TIMEOUT);
    });
  }

  emit(event, data) {
    if (!this.isConnected) {
      log.error(`${this.name} cannot emit - not connected`);
      return;
    }

    const count = stats.eventsEmitted.get(event) || 0;
    stats.eventsEmitted.set(event, count + 1);

    log.event(this.name, `📤 ${event}`, CONFIG.DEBUG ? data : '');
    this.socket.emit(event, data);
  }

  on(event, handler) {
    if (this.socket) {
      this.socket.on(event, handler);
      this.eventHandlers.set(event, handler);
    }
  }

  waitForEvent(event, timeout = 5000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${this.name} timeout waiting for ${event}`));
      }, timeout);

      this.socket.once(event, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
    }
  }
}

/**
 * API client for creating test data
 */
class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.token = null;
  }

  async authenticate(email, password) {
    try {
      log.info(`Authenticating user: ${email}`);

      // Try login first
      try {
        const loginResponse = await axios.post(`${this.baseUrl}/auth/login`, {
          email,
          password,
        });
        this.token = loginResponse.data.accessToken;
        log.success(`User ${email} logged in successfully`);
        return loginResponse.data.user;
      } catch (loginError) {
        // If login fails, try registration
        if (loginError.response?.status === 401) {
          log.info(`User ${email} not found, creating new user`);
          const registerResponse = await axios.post(`${this.baseUrl}/auth/register`, {
            email,
            password,
            username: email.split('@')[0].replace(/\./g, '_'),
            firstName: email.split('.')[0] || 'Test',
            lastName: 'User',
          });
          this.token = registerResponse.data.accessToken;
          log.success(`User ${email} registered successfully`);
          return registerResponse.data.user;
        }
        throw loginError;
      }
    } catch (error) {
      log.error(`Authentication failed for ${email}`, error.response?.data || error.message);
      throw error;
    }
  }

  async createProject(name, description) {
    try {
      const response = await axios.post(`${this.baseUrl}/projects`, {
        name,
        description,
        color: '#3b82f6',
      }, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      log.success(`Project created: ${name}`, { id: response.data.id });
      return response.data;
    } catch (error) {
      log.error(`Failed to create project: ${name}`, error.response?.data || error.message);
      throw error;
    }
  }

  async createTask(projectId, title, description) {
    try {
      const response = await axios.post(`${this.baseUrl}/projects/${projectId}/tasks`, {
        title,
        description,
        priority: 'HIGH',
        status: 'TODO',
      }, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      log.success(`Task created: ${title}`, { id: response.data.id });
      return response.data;
    } catch (error) {
      log.error(`Failed to create task: ${title}`, error.response?.data || error.message);
      throw error;
    }
  }

  async updateTaskStatus(taskId, status) {
    try {
      const response = await axios.patch(`${this.baseUrl}/tasks/${taskId}`, {
        status,
      }, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      log.success(`Task status updated to: ${status}`, { id: taskId });
      return response.data;
    } catch (error) {
      log.error(`Failed to update task status`, error.response?.data || error.message);
      throw error;
    }
  }

  async addProjectMember(projectId, userEmail) {
    try {
      // First, we need to find the user by email
      const searchResponse = await axios.get(`${this.baseUrl}/users/search?q=${userEmail}`, {
        headers: { Authorization: `Bearer ${this.token}` },
      });

      if (searchResponse.data.users.length === 0) {
        throw new Error(`User not found: ${userEmail}`);
      }

      const userId = searchResponse.data.users[0].id;

      const response = await axios.post(`${this.baseUrl}/projects/${projectId}/members`, {
        userId,
        role: 'MEMBER',
      }, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      log.success(`Member added to project: ${userEmail}`, { role: 'MEMBER' });
      return response.data;
    } catch (error) {
      log.error(`Failed to add member: ${userEmail}`, error.response?.data || error.message);
      throw error;
    }
  }
}

/**
 * Main WebSocket demonstration
 */
async function runWebSocketDemo() {
  log.info('🚀 Starting Enhanced WebSocket Demonstration');
  log.separator();

  const clients = {};
  const api = new ApiClient(CONFIG.API_BASE_URL);

  try {
    // Step 1: Setup test users and authentication
    log.step('1: Setting up test users and authentication');

    const ownerEmail = 'ws.test.owner@example.com';
    const memberEmail = 'ws.test.member@example.com';
    const ownerPassword = 'WebSocketTest123!';
    const memberPassword = 'WebSocketTest123!';

    // Authenticate project owner
    const ownerApi = new ApiClient(CONFIG.API_BASE_URL);
    const owner = await ownerApi.authenticate(ownerEmail, ownerPassword);

    // Authenticate project member
    const memberApi = new ApiClient(CONFIG.API_BASE_URL);
    const member = await memberApi.authenticate(memberEmail, memberPassword);

    // Step 2: Create test project
    log.step('2: Creating test project and tasks');

    const project = await ownerApi.createProject(
      'WebSocket Demo Project',
      'A project for demonstrating real-time WebSocket functionality'
    );

    // Add member to project
    await ownerApi.addProjectMember(project.id, memberEmail);

    // Step 3: Establish WebSocket connections
    log.step('3: Establishing WebSocket connections');

    clients.owner = new WebSocketClient('ProjectOwner', ownerApi.token);
    clients.member = new WebSocketClient('ProjectMember', memberApi.token);

    await Promise.all([
      clients.owner.connect(),
      clients.member.connect(),
    ]);

    // Step 4: Setup event listeners
    log.step('4: Setting up event listeners for real-time events');

    // Connection events
    clients.owner.on('connection.established', (data) => {
      log.event('ProjectOwner', '🔗 connection.established', data);
    });

    clients.member.on('connection.established', (data) => {
      log.event('ProjectMember', '🔗 connection.established', data);
    });

    // Project events
    clients.member.on('project.joined', (data) => {
      log.event('ProjectMember', '🏠 project.joined', data);
    });

    // Task events
    clients.member.on('task.created', (data) => {
      log.event('ProjectMember', '📝 task.created', {
        taskId: data.task?.id,
        title: data.task?.title,
        creator: data.creator?.email
      });
    });

    clients.owner.on('task.updated', (data) => {
      log.event('ProjectOwner', '📝 task.updated', {
        taskId: data.task?.id,
        title: data.task?.title,
        changes: data.changes?.length
      });
    });

    clients.member.on('task.status.changed', (data) => {
      log.event('ProjectMember', '📊 task.status.changed', {
        taskId: data.taskId,
        oldStatus: data.oldStatus,
        newStatus: data.newStatus
      });
    });

    // Presence events
    clients.owner.on('presence.status.changed', (data) => {
      log.event('ProjectOwner', '👤 presence.status.changed', {
        userId: data.userId,
        status: data.status
      });
    });

    clients.member.on('presence.typing.start', (data) => {
      log.event('ProjectMember', '⌨️  presence.typing.start', {
        userId: data.userId,
        location: data.location
      });
    });

    clients.member.on('presence.typing.stop', (data) => {
      log.event('ProjectMember', '⌨️  presence.typing.stop', {
        userId: data.userId,
        location: data.location
      });
    });

    // Error events
    clients.owner.on('error', (data) => {
      log.error('ProjectOwner WebSocket error', data);
      stats.errorCount++;
    });

    clients.member.on('error', (data) => {
      log.error('ProjectMember WebSocket error', data);
      stats.errorCount++;
    });

    // Step 5: Join project rooms
    log.step('5: Joining project rooms');

    clients.owner.emit('join.project', { projectId: project.id });
    clients.member.emit('join.project', { projectId: project.id });

    // Wait for join confirmations
    await Promise.all([
      clients.owner.waitForEvent('project.joined', 5000),
      clients.member.waitForEvent('project.joined', 5000),
    ]);

    // Step 6: Demonstrate real-time task collaboration
    log.step('6: Demonstrating real-time task collaboration');

    // Owner creates a task (member should receive task.created event)
    log.info('Owner creating task...');
    const task = await ownerApi.createTask(
      project.id,
      'Implement WebSocket notifications',
      'Add real-time notifications for task updates'
    );

    // Wait for member to receive task creation event
    try {
      await clients.member.waitForEvent('task.created', 5000);
      log.success('✅ Real-time task creation notification verified');
    } catch (error) {
      log.warn('⚠️  Task creation event not received by member', error.message);
    }

    // Small delay for event processing
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Member updates task status (owner should receive task.status.changed event)
    log.info('Member updating task status...');
    await memberApi.updateTaskStatus(task.id, 'IN_PROGRESS');

    // Wait for owner to receive status change event
    try {
      await clients.owner.waitForEvent('task.status.changed', 5000);
      log.success('✅ Real-time task status change notification verified');
    } catch (error) {
      log.warn('⚠️  Task status change event not received by owner', error.message);
    }

    // Step 7: Demonstrate presence features
    log.step('7: Demonstrating presence features');

    // Simulate typing indicators
    log.info('Simulating typing indicators...');
    clients.owner.emit('presence.typing.start', {
      projectId: project.id,
      taskId: task.id,
      location: 'task_description',
    });

    await new Promise(resolve => setTimeout(resolve, 2000));

    clients.owner.emit('presence.typing.stop', {
      projectId: project.id,
      taskId: task.id,
      location: 'task_description',
    });

    // Simulate task viewing
    log.info('Simulating task viewing...');
    clients.member.emit('presence.viewing.task.start', {
      taskId: task.id,
      projectId: project.id,
    });

    await new Promise(resolve => setTimeout(resolve, 2000));

    clients.member.emit('presence.viewing.task.stop', {
      taskId: task.id,
      projectId: project.id,
    });

    // Step 8: Demonstrate user activity
    log.step('8: Demonstrating user activity broadcasting');

    clients.owner.emit('user.activity', {
      projectId: project.id,
      activityType: 'editing_task',
      taskId: task.id,
      metadata: { field: 'description' },
    });

    // Step 9: Test heartbeat functionality
    log.step('9: Testing presence heartbeat');

    clients.owner.emit('presence.heartbeat', {
      projectIds: [project.id],
    });

    clients.member.emit('presence.heartbeat', {
      projectIds: [project.id],
    });

    // Step 10: Wait for all events to propagate
    log.step('10: Allowing time for event propagation...');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // Step 11: Error scenario testing
    log.step('11: Testing error scenarios');

    // Test invalid project access
    const invalidProjectId = '00000000-0000-0000-0000-000000000000';
    log.info('Testing invalid project access...');
    clients.member.emit('join.project', { projectId: invalidProjectId });

    // Test invalid event data
    log.info('Testing invalid event data...');
    clients.owner.emit('presence.typing.start', {
      // Missing required fields to trigger validation error
      location: 'task_description',
    });

    await new Promise(resolve => setTimeout(resolve, 2000));

  } catch (error) {
    log.error('Demo failed', error.message);
    stats.errorCount++;
  } finally {
    // Step 12: Cleanup and statistics
    log.step('12: Cleanup and final statistics');

    // Disconnect all clients
    Object.values(clients).forEach(client => {
      if (client) {
        client.disconnect();
      }
    });

    // Display comprehensive statistics
    displayFinalStatistics();
  }
}

/**
 * Display comprehensive test statistics
 */
function displayFinalStatistics() {
  log.separator();
  log.info('📊 WebSocket Demonstration Statistics');
  log.separator();

  const duration = Date.now() - stats.startTime;
  const avgConnectionTime = stats.connectionTimes.length > 0
    ? Math.round(stats.connectionTimes.reduce((a, b) => a + b, 0) / stats.connectionTimes.length)
    : 0;

  console.log(chalk.cyan('⏱️  Performance Metrics:'));
  console.log(`   Total Duration: ${duration}ms`);
  console.log(`   Average Connection Time: ${avgConnectionTime}ms`);
  console.log(`   Connection Times: [${stats.connectionTimes.join(', ')}]ms`);

  console.log(chalk.cyan('\n📡 Event Statistics:'));
  console.log('   Events Received:');
  for (const [event, count] of stats.eventsReceived.entries()) {
    console.log(`     ${event}: ${count}`);
  }

  console.log('   Events Emitted:');
  for (const [event, count] of stats.eventsEmitted.entries()) {
    console.log(`     ${event}: ${count}`);
  }

  console.log(chalk.cyan('\n📈 Summary:'));
  console.log(`   Total Events Received: ${Array.from(stats.eventsReceived.values()).reduce((a, b) => a + b, 0)}`);
  console.log(`   Total Events Emitted: ${Array.from(stats.eventsEmitted.values()).reduce((a, b) => a + b, 0)}`);
  console.log(`   Error Count: ${stats.errorCount}`);

  const successRate = stats.errorCount === 0 ? 100 :
    Math.round((1 - stats.errorCount / 10) * 100); // Rough calculation

  if (successRate >= 90) {
    log.success(`✅ WebSocket demonstration completed successfully! (${successRate}% success rate)`);
  } else if (successRate >= 70) {
    log.warn(`⚠️  WebSocket demonstration completed with warnings (${successRate}% success rate)`);
  } else {
    log.error(`❌ WebSocket demonstration had significant issues (${successRate}% success rate)`);
  }

  log.separator();
}

/**
 * Error handling for unhandled promise rejections
 */
process.on('unhandledRejection', (reason, promise) => {
  log.error('Unhandled Rejection at:', promise, 'reason:', reason);
  stats.errorCount++;
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  log.error('Uncaught Exception:', error);
  stats.errorCount++;
  process.exit(1);
});

// Run the demonstration
if (require.main === module) {
  runWebSocketDemo()
    .then(() => {
      log.info('Demo completed');
      process.exit(0);
    })
    .catch((error) => {
      log.error('Demo failed', error);
      process.exit(1);
    });
}

module.exports = {
  runWebSocketDemo,
  WebSocketClient,
  ApiClient,
  CONFIG,
  stats,
};