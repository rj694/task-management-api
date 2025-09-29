/**
 * Load testing configuration utilities
 * Provides environment-specific configuration and test settings
 */

import { PerformanceThresholds, TestConfig } from '@types/k6';

/**
 * Default base URL for load testing
 * Can be overridden via K6_BASE_URL environment variable
 */
const DEFAULT_BASE_URL = 'http://localhost:3000';

/**
 * Get the base URL for API requests
 */
export function getBaseUrl(): string {
  return __ENV.K6_BASE_URL || DEFAULT_BASE_URL;
}

/**
 * Get API URL with versioning
 */
export function getApiUrl(): string {
  const baseUrl = getBaseUrl();
  return `${baseUrl}/api/v1`;
}

/**
 * Default performance thresholds for load tests
 * Based on the project performance requirements
 */
export const DEFAULT_THRESHOLDS: PerformanceThresholds = {
  // 95th percentile response time thresholds
  http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
  'http_req_duration{name:auth}': ['p(95)<200'], // Auth requests under 200ms
  'http_req_duration{name:projects}': ['p(95)<300'], // Project ops under 300ms
  'http_req_duration{name:tasks}': ['p(95)<200'], // Task ops under 200ms

  // Error rate thresholds
  http_req_failed: ['rate<0.01'], // Less than 1% error rate

  // Request rate thresholds (requests per second)
  http_reqs: ['rate>10'], // At least 10 RPS overall
  'http_reqs{name:auth}': ['rate>50'], // Auth endpoints: 50+ RPS
  'http_reqs{name:projects}': ['rate>30'], // Project endpoints: 30+ RPS
  'http_reqs{name:tasks}': ['rate>40'], // Task endpoints: 40+ RPS

  // Virtual user constraints
  vus: ['value<=100'], // Max 100 concurrent users for testing
  vus_max: ['value<=150'], // Max peak of 150 users

  // Data transfer thresholds
  data_received: ['rate<10MB/s'], // Reasonable data transfer limits
  data_sent: ['rate<5MB/s'],

  // Iteration duration (complete test cycle time)
  iteration_duration: ['p(95)<10s'], // 95% of iterations complete within 10s
};

/**
 * Test stages for gradual load ramping
 * Follows industry best practices for load testing
 */
export const DEFAULT_LOAD_STAGES = [
  { duration: '30s', target: 5 }, // Ramp up to 5 users over 30s
  { duration: '1m', target: 15 }, // Ramp to 15 users over 1 minute
  { duration: '2m', target: 15 }, // Stay at 15 users for 2 minutes
  { duration: '30s', target: 25 }, // Peak load at 25 users for 30s
  { duration: '1m', target: 10 }, // Ramp down to 10 users
  { duration: '30s', target: 0 }, // Graceful shutdown
];

/**
 * Stress testing stages for finding breaking points
 */
export const STRESS_TEST_STAGES = [
  { duration: '1m', target: 10 }, // Normal load
  { duration: '2m', target: 25 }, // Above normal
  { duration: '1m', target: 50 }, // High load
  { duration: '2m', target: 75 }, // Very high load
  { duration: '1m', target: 100 }, // Stress level
  { duration: '3m', target: 100 }, // Sustained stress
  { duration: '1m', target: 0 }, // Recovery
];

/**
 * Peak testing stages for maximum capacity
 */
export const PEAK_TEST_STAGES = [
  { duration: '30s', target: 50 }, // Quick ramp to peak
  { duration: '5m', target: 50 }, // Sustained peak load
  { duration: '30s', target: 0 }, // Quick shutdown
];

/**
 * Create test configuration for different scenarios
 */
export function createTestConfig(
  scenario: 'load' | 'stress' | 'peak' | 'smoke' = 'load'
): TestConfig {
  let stages;

  switch (scenario) {
    case 'stress':
      stages = STRESS_TEST_STAGES;
      break;
    case 'peak':
      stages = PEAK_TEST_STAGES;
      break;
    case 'smoke':
      stages = [{ duration: '1m', target: 1 }]; // Single user smoke test
      break;
    default:
      stages = DEFAULT_LOAD_STAGES;
  }

  return {
    baseUrl: getApiUrl(),
    stages,
    thresholds: DEFAULT_THRESHOLDS,
  };
}

/**
 * Get test environment information
 */
export function getTestEnvironment(): {
  environment: string;
  baseUrl: string;
  apiUrl: string;
  testType: string;
} {
  return {
    environment: __ENV.NODE_ENV || 'development',
    baseUrl: getBaseUrl(),
    apiUrl: getApiUrl(),
    testType: __ENV.K6_TEST_TYPE || 'load',
  };
}

/**
 * Validate environment configuration
 */
export function validateEnvironment(): void {
  const requiredEnvVars = ['K6_BASE_URL'];
  const missing = requiredEnvVars.filter(envVar => !__ENV[envVar]);

  if (missing.length > 0) {
    console.warn(
      `Warning: Missing environment variables: ${missing.join(', ')}`
    );
    console.warn('Using default configuration');
  }
}
