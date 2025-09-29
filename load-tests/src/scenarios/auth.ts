/**
 * Authentication Load Testing Scenarios
 * Tests user registration, login, token refresh, and OAuth flows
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
  generateTestCredentials,
  generateTestUsers,
  PREDEFINED_TEST_USERS,
} from '@utils/test-data';
import {
  registerUser,
  loginUser,
  getCurrentUser,
  validateApiResponse,
  extractApiData,
  createAuthHeaders,
  simulateUserBehaviour,
  errorRate,
  authSuccessRate,
} from '@utils/helpers';
import type { ApiResponse, TestCredentials, ScenarioOptions } from '@types/k6';

// Custom metrics for authentication scenarios
const registrationRate = new Rate('auth_registration_success');
const loginRate = new Rate('auth_login_success');
const tokenRefreshRate = new Rate('auth_token_refresh_success');
const profileAccessRate = new Rate('auth_profile_access_success');

// Test configuration
const config = createTestConfig('load');

/**
 * k6 test configuration for authentication scenarios
 */
export const options: ScenarioOptions = {
  stages: config.stages,
  thresholds: {
    ...config.thresholds,
    // Authentication-specific thresholds
    'http_req_duration{name:auth}': ['p(95)<200', 'p(99)<500'],
    'http_reqs{name:auth}': ['rate>50'], // Auth endpoints should handle 50+ RPS
    auth_success_rate: ['rate>0.95'], // 95% auth success rate
    auth_registration_success: ['rate>0.90'], // 90% registration success
    auth_login_success: ['rate>0.95'], // 95% login success
    auth_token_refresh_success: ['rate>0.98'], // 98% token refresh success
  },
  scenarios: {
    // User registration scenario
    user_registration: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 5 },
        { duration: '1m', target: 10 },
        { duration: '30s', target: 0 },
      ],
      gracefulStop: '30s',
      exec: 'testUserRegistration',
    },

    // User login scenario with existing users
    user_login: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 8 },
        { duration: '2m', target: 15 },
        { duration: '30s', target: 0 },
      ],
      startTime: '45s', // Start after some users are registered
      gracefulStop: '30s',
      exec: 'testUserLogin',
    },

    // Token refresh scenario
    token_refresh: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 3 },
        { duration: '1m', target: 5 },
        { duration: '30s', target: 0 },
      ],
      startTime: '2m', // Start after login scenarios
      gracefulStop: '30s',
      exec: 'testTokenRefresh',
    },

    // Profile access scenario
    profile_access: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '1m', target: 10 },
        { duration: '2m', target: 20 },
        { duration: '30s', target: 0 },
      ],
      startTime: '1m', // Start after initial registrations
      gracefulStop: '30s',
      exec: 'testProfileAccess',
    },
  },
};

/**
 * Setup function - runs once before all scenarios
 */
export function setup(): { testUsers: TestCredentials[] } {
  console.log('Setting up authentication load tests...');

  // Validate environment configuration
  validateEnvironment();

  // Generate test users for concurrent testing
  const testUsers = generateTestUsers(20);

  console.log(
    `Generated ${testUsers.length} test users for authentication testing`
  );
  console.log(`API URL: ${getApiUrl()}`);

  return { testUsers };
}

/**
 * Test user registration flow
 */
export function testUserRegistration(): void {
  simulateUserBehaviour(() => {
    const credentials = generateTestCredentials();

    console.log(`[VU ${__VU}] Registering user: ${credentials.email}`);

    // Attempt user registration
    const token = registerUser(credentials);

    if (token) {
      registrationRate.add(1);

      // Verify we can access profile with the new token
      const profileResponse = getCurrentUser(token);

      const profileSuccess = check(profileResponse, {
        'can access profile after registration': (r: Response) =>
          r.status === 200,
      });

      profileAccessRate.add(profileSuccess);

      console.log(
        `[VU ${__VU}] Registration successful for ${credentials.email}`
      );
    } else {
      registrationRate.add(0);
      console.warn(`[VU ${__VU}] Registration failed for ${credentials.email}`);
    }

    // Realistic user think time
    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Test user login flow with existing users
 */
export function testUserLogin(data: { testUsers: TestCredentials[] }): void {
  simulateUserBehaviour(() => {
    // Use predefined users or fallback to generated users
    const availableUsers =
      PREDEFINED_TEST_USERS.length > 0 ? PREDEFINED_TEST_USERS : data.testUsers;

    if (availableUsers.length === 0) {
      console.error(`[VU ${__VU}] No test users available for login testing`);
      return;
    }

    // Select a random user for this login attempt
    const userIndex = Math.floor(Math.random() * availableUsers.length);
    const credentials = availableUsers[userIndex];

    console.log(`[VU ${__VU}] Logging in user: ${credentials.email}`);

    // Attempt login
    const token = loginUser(credentials);

    if (token) {
      loginRate.add(1);

      // Test accessing protected resources
      const profileResponse = getCurrentUser(token);

      const profileSuccess = check(profileResponse, {
        'can access profile after login': (r: Response) => r.status === 200,
        'profile response has user data': (r: Response) => {
          const apiResponse = validateApiResponse<{ user: unknown }>(r);
          return !!(apiResponse && extractApiData(apiResponse)?.user);
        },
      });

      profileAccessRate.add(profileSuccess);

      console.log(`[VU ${__VU}] Login successful for ${credentials.email}`);
    } else {
      loginRate.add(0);
      console.warn(`[VU ${__VU}] Login failed for ${credentials.email}`);
    }

    // Simulate user activity time
    sleep(Math.random() * 3 + 1);
  });
}

/**
 * Test token refresh flow
 */
export function testTokenRefresh(data: { testUsers: TestCredentials[] }): void {
  simulateUserBehaviour(() => {
    const availableUsers =
      PREDEFINED_TEST_USERS.length > 0 ? PREDEFINED_TEST_USERS : data.testUsers;

    if (availableUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No test users available for token refresh testing`
      );
      return;
    }

    const userIndex = Math.floor(Math.random() * availableUsers.length);
    const credentials = availableUsers[userIndex];

    console.log(`[VU ${__VU}] Testing token refresh for: ${credentials.email}`);

    // First, login to get tokens
    const loginResponse = http.post(
      `${getApiUrl()}/auth/login`,
      JSON.stringify({
        email: credentials.email,
        password: credentials.password,
      }),
      {
        headers: {
          'Content-Type': 'application/json',
        },
        tags: { name: 'auth', operation: 'login' },
      }
    );

    const loginData = validateApiResponse<{
      access_token: string;
      refresh_token: string;
    }>(loginResponse);

    if (!loginData || !extractApiData(loginData)?.refresh_token) {
      console.warn(
        `[VU ${__VU}] Could not get refresh token for ${credentials.email}`
      );
      tokenRefreshRate.add(0);
      return;
    }

    const refreshToken = extractApiData(loginData)!.refresh_token;

    // Wait a bit to simulate token usage
    sleep(1);

    // Test token refresh
    const refreshResponse = http.post(
      `${getApiUrl()}/auth/refresh`,
      JSON.stringify({
        refresh_token: refreshToken,
      }),
      {
        headers: {
          'Content-Type': 'application/json',
        },
        tags: { name: 'auth', operation: 'refresh' },
      }
    );

    const refreshSuccess = check(refreshResponse, {
      'token refresh successful': (r: Response) => r.status === 200,
      'refresh response has new access token': (r: Response) => {
        const apiResponse = validateApiResponse<{ access_token: string }>(r);
        return !!(apiResponse && extractApiData(apiResponse)?.access_token);
      },
    });

    tokenRefreshRate.add(refreshSuccess);

    if (refreshSuccess) {
      console.log(
        `[VU ${__VU}] Token refresh successful for ${credentials.email}`
      );
    } else {
      console.warn(
        `[VU ${__VU}] Token refresh failed for ${credentials.email}`
      );
    }

    sleep(Math.random() * 2 + 0.5);
  });
}

/**
 * Test profile access and updates
 */
export function testProfileAccess(data: {
  testUsers: TestCredentials[];
}): void {
  simulateUserBehaviour(() => {
    const availableUsers =
      PREDEFINED_TEST_USERS.length > 0 ? PREDEFINED_TEST_USERS : data.testUsers;

    if (availableUsers.length === 0) {
      console.error(
        `[VU ${__VU}] No test users available for profile access testing`
      );
      return;
    }

    const userIndex = Math.floor(Math.random() * availableUsers.length);
    const credentials = availableUsers[userIndex];

    console.log(
      `[VU ${__VU}] Testing profile access for: ${credentials.email}`
    );

    // Login to get access token
    const token = loginUser(credentials);

    if (!token) {
      console.warn(`[VU ${__VU}] Could not login for profile access test`);
      return;
    }

    // Test profile access
    const profileResponse = getCurrentUser(token);

    const profileSuccess = check(profileResponse, {
      'profile access successful': (r: Response) => r.status === 200,
      'profile has required fields': (r: Response) => {
        const apiResponse = validateApiResponse<{
          user: { id: string; email: string };
        }>(r);
        const userData = extractApiData(apiResponse)?.user;
        return !!(userData?.id && userData?.email);
      },
    });

    profileAccessRate.add(profileSuccess);

    if (profileSuccess) {
      // Test profile update
      const updateResponse = http.patch(
        `${getApiUrl()}/users/me`,
        JSON.stringify({
          first_name: `LoadTest${__VU}`,
          last_name: `User${Math.floor(Math.random() * 1000)}`,
        }),
        {
          headers: createAuthHeaders(token),
          tags: { name: 'users', operation: 'update_profile' },
        }
      );

      check(updateResponse, {
        'profile update successful': (r: Response) => r.status === 200,
      });

      console.log(
        `[VU ${__VU}] Profile access and update successful for ${credentials.email}`
      );
    } else {
      console.warn(
        `[VU ${__VU}] Profile access failed for ${credentials.email}`
      );
    }

    sleep(Math.random() * 2 + 1);
  });
}

/**
 * Teardown function - runs once after all scenarios complete
 */
export function teardown(data: { testUsers: TestCredentials[] }): void {
  console.log('Authentication load test completed');
  console.log(`Total test users created: ${data.testUsers.length}`);

  // Log final metrics
  console.log('Authentication Test Summary:');
  console.log(`- Registration rate: ${registrationRate}`);
  console.log(`- Login rate: ${loginRate}`);
  console.log(`- Token refresh rate: ${tokenRefreshRate}`);
  console.log(`- Profile access rate: ${profileAccessRate}`);
  console.log(`- Overall error rate: ${errorRate}`);
}
