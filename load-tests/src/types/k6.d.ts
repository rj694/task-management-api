/**
 * Extended k6 type definitions for Task Management API load testing
 * Provides additional type safety for our specific test scenarios
 */

import { Options } from 'k6/options';

declare global {
  /**
   * k6 environment variables available during test execution
   */
  const __ENV: Record<string, string>;

  /**
   * Virtual user ID (1-based index)
   */
  const __VU: number;

  /**
   * Current iteration number for the current VU
   */
  const __ITER: number;
}

/**
 * Test configuration interface for our load tests
 */
export interface TestConfig {
  baseUrl: string;
  stages: Array<{
    duration: string;
    target: number;
  }>;
  thresholds: Record<string, string[]>;
  scenarios?: Record<string, unknown>;
}

/**
 * Authentication credentials for load testing
 */
export interface TestCredentials {
  email: string;
  password: string;
  userId?: string;
  accessToken?: string;
}

/**
 * Test data interfaces matching our API responses
 */
export interface TestUser {
  id: string;
  email: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TestProject {
  id: string;
  name: string;
  description?: string;
  color?: string;
  owner_id: string;
}

export interface TestTask {
  id: string;
  title: string;
  description?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  project_id: string;
  assignee_id?: string;
  creator_id: string;
}

/**
 * API response wrappers
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

/**
 * Load test scenario options
 */
export interface ScenarioOptions extends Options {
  scenarios: Record<
    string,
    {
      executor: string;
      vus?: number;
      startVUs?: number;
      iterations?: number;
      duration?: string;
      stages?: Array<{
        duration: string;
        target: number;
      }>;
      startTime?: string;
      gracefulStop?: string;
      env?: Record<string, string>;
      exec?: string;
    }
  >;
}

/**
 * Performance threshold configuration
 */
export interface PerformanceThresholds {
  [key: string]: string[];
  http_req_duration: string[];
  http_req_failed: string[];
  http_reqs: string[];
  vus: string[];
  vus_max: string[];
  data_received: string[];
  data_sent: string[];
  iteration_duration: string[];
}

/**
 * WebSocket connection interface for k6
 */
export interface WebSocketConnection {
  url: string;
  protocols?: string[];
  params?: {
    headers?: Record<string, string>;
    tags?: Record<string, string>;
  };
}

export * from 'k6/options';
export * from 'k6/http';
export * from 'k6/ws';
export * from 'k6/metrics';
