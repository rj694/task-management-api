/**
 * Helper utilities for k6 load testing
 * Provides common functionality used across all test scenarios
 */

import { check } from 'k6';
import { Rate } from 'k6/metrics';
import http, { Response } from 'k6/http';
import { TestCredentials, ApiResponse } from '@types/k6';
import { getApiUrl } from './config';

/**
 * Custom metrics for tracking specific performance indicators
 */
export const errorRate = new Rate('custom_error_rate');
export const authSuccessRate = new Rate('auth_success_rate');
export const apiResponseRate = new Rate('api_response_success_rate');

/**
 * Common HTTP headers for API requests
 */
const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'User-Agent': 'k6-load-test/1.0',
};

/**
 * Create headers with authentication token
 */
export function createAuthHeaders(token: string): Record<string, string> {
  return {
    ...DEFAULT_HEADERS,
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Sleep for a random duration to simulate realistic user behaviour
 */
export function randomSleep(
  minSeconds: number = 1,
  maxSeconds: number = 3
): void {
  const sleepDuration = Math.random() * (maxSeconds - minSeconds) + minSeconds;
  // Note: k6 sleep function needs to be imported in the actual test files
  // We'll use a simple timeout approach here
  const start = Date.now();
  while (Date.now() - start < sleepDuration * 1000) {
    // Simple busy wait - in actual k6 tests, use sleep() function
  }
}

/**
 * Perform user registration
 */
export function registerUser(credentials: TestCredentials): string | null {
  const response = http.post(
    `${getApiUrl()}/auth/register`,
    JSON.stringify({
      email: credentials.email,
      password: credentials.password,
      first_name: 'Load',
      last_name: 'Test',
    }),
    {
      headers: DEFAULT_HEADERS,
      tags: { name: 'auth', operation: 'register' },
    }
  );

  const success = check(response, {
    'registration successful': (r: Response) => r.status === 201,
    'response has access token': (r: Response) => {
      try {
        const body = JSON.parse(r.body as string) as ApiResponse<{
          access_token: string;
        }>;
        return !!body.data?.access_token;
      } catch {
        return false;
      }
    },
  });

  authSuccessRate.add(success);

  if (response.status === 201) {
    try {
      const body = JSON.parse(response.body as string) as ApiResponse<{
        access_token: string;
      }>;
      return body.data?.access_token || null;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Perform user login and return access token
 */
export function loginUser(credentials: TestCredentials): string | null {
  const response = http.post(
    `${getApiUrl()}/auth/login`,
    JSON.stringify({
      email: credentials.email,
      password: credentials.password,
    }),
    {
      headers: DEFAULT_HEADERS,
      tags: { name: 'auth', operation: 'login' },
    }
  );

  const success = check(response, {
    'login successful': (r: Response) => r.status === 200,
    'response has access token': (r: Response) => {
      try {
        const body = JSON.parse(r.body as string) as ApiResponse<{
          access_token: string;
        }>;
        return !!body.data?.access_token;
      } catch {
        return false;
      }
    },
  });

  authSuccessRate.add(success);

  if (response.status === 200) {
    try {
      const body = JSON.parse(response.body as string) as ApiResponse<{
        access_token: string;
      }>;
      return body.data?.access_token || null;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Get current user profile
 */
export function getCurrentUser(token: string): Response {
  return http.get(`${getApiUrl()}/users/me`, {
    headers: createAuthHeaders(token),
    tags: { name: 'users', operation: 'get_profile' },
  });
}

/**
 * Create a new project
 */
export function createProject(
  token: string,
  projectData: {
    name: string;
    description?: string;
    color?: string;
  }
): Response {
  return http.post(`${getApiUrl()}/projects`, JSON.stringify(projectData), {
    headers: createAuthHeaders(token),
    tags: { name: 'projects', operation: 'create' },
  });
}

/**
 * Get user's projects
 */
export function getUserProjects(token: string, limit: number = 10): Response {
  return http.get(`${getApiUrl()}/projects?limit=${limit}`, {
    headers: createAuthHeaders(token),
    tags: { name: 'projects', operation: 'list' },
  });
}

/**
 * Create a new task
 */
export function createTask(
  token: string,
  projectId: string,
  taskData: {
    title: string;
    description?: string;
    priority?: string;
    assignee_id?: string;
  }
): Response {
  return http.post(
    `${getApiUrl()}/projects/${projectId}/tasks`,
    JSON.stringify(taskData),
    {
      headers: createAuthHeaders(token),
      tags: { name: 'tasks', operation: 'create' },
    }
  );
}

/**
 * Get tasks for a project
 */
export function getProjectTasks(
  token: string,
  projectId: string,
  filters: Record<string, string | string[]> = {}
): Response {
  const queryParams = new URLSearchParams();

  Object.entries(filters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach(v => queryParams.append(key, v));
    } else {
      queryParams.append(key, value);
    }
  });

  const queryString = queryParams.toString();
  const url = `${getApiUrl()}/projects/${projectId}/tasks${queryString ? `?${queryString}` : ''}`;

  return http.get(url, {
    headers: createAuthHeaders(token),
    tags: { name: 'tasks', operation: 'list' },
  });
}

/**
 * Update a task
 */
export function updateTask(
  token: string,
  projectId: string,
  taskId: string,
  updates: Record<string, unknown>
): Response {
  return http.patch(
    `${getApiUrl()}/projects/${projectId}/tasks/${taskId}`,
    JSON.stringify(updates),
    {
      headers: createAuthHeaders(token),
      tags: { name: 'tasks', operation: 'update' },
    }
  );
}

/**
 * Add a comment to a task
 */
export function addTaskComment(
  token: string,
  projectId: string,
  taskId: string,
  content: string
): Response {
  return http.post(
    `${getApiUrl()}/projects/${projectId}/tasks/${taskId}/comments`,
    JSON.stringify({ content }),
    {
      headers: createAuthHeaders(token),
      tags: { name: 'tasks', operation: 'add_comment' },
    }
  );
}

/**
 * Get health check status
 */
export function getHealthCheck(): Response {
  return http.get(`${getApiUrl().replace('/api/v1', '')}/health`, {
    headers: DEFAULT_HEADERS,
    tags: { name: 'health', operation: 'check' },
  });
}

/**
 * Validate API response structure and track success rate
 */
export function validateApiResponse<T>(
  response: Response,
  expectedStatus: number = 200,
  operation: string = 'api_call'
): T | null {
  const success = check(response, {
    [`${operation} - status is ${expectedStatus}`]: (r: Response) =>
      r.status === expectedStatus,
    [`${operation} - response time OK`]: (r: Response) =>
      r.timings.duration < 5000, // 5s max
    [`${operation} - has valid JSON body`]: (r: Response) => {
      try {
        JSON.parse(r.body as string);
        return true;
      } catch {
        return false;
      }
    },
  });

  apiResponseRate.add(success);

  if (!success) {
    errorRate.add(1);
    console.warn(`${operation} failed:`, {
      status: response.status,
      body: response.body,
      duration: response.timings.duration,
    });
    return null;
  }

  try {
    return JSON.parse(response.body as string) as T;
  } catch {
    return null;
  }
}

/**
 * Extract data from API response wrapper
 */
export function extractApiData<T>(apiResponse: ApiResponse<T>): T | null {
  return apiResponse.success ? apiResponse.data || null : null;
}

/**
 * Perform bulk operations with rate limiting
 */
export function performBulkOperations<T>(
  operations: (() => T)[],
  batchSize: number = 5,
  delayBetweenBatches: number = 100
): T[] {
  const results: T[] = [];

  for (let i = 0; i < operations.length; i += batchSize) {
    const batch = operations.slice(i, i + batchSize);

    // Execute batch
    batch.forEach(operation => {
      try {
        const result = operation();
        results.push(result);
      } catch (error) {
        console.error('Bulk operation failed:', error);
        errorRate.add(1);
      }
    });

    // Delay between batches to prevent overwhelming the server
    if (i + batchSize < operations.length && delayBetweenBatches > 0) {
      const start = Date.now();
      while (Date.now() - start < delayBetweenBatches) {
        // Simple delay
      }
    }
  }

  return results;
}

/**
 * Generate realistic user activity patterns
 */
export function simulateUserBehaviour(callback: () => void): void {
  // Simulate realistic user think time
  const thinkTime = Math.random() * 2 + 0.5; // 0.5-2.5 seconds
  const start = Date.now();
  while (Date.now() - start < thinkTime * 1000) {
    // Think time
  }

  // Execute the user action
  try {
    callback();
  } catch (error) {
    console.error('User behaviour simulation failed:', error);
    errorRate.add(1);
  }
}
