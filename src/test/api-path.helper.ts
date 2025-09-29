/**
 * Test utility for generating dynamic API paths that respect configuration
 *
 * This helper ensures all tests use consistent API paths that will adapt
 * when the API_PREFIX environment variable changes.
 */

import type { Configuration } from '@config';

/**
 * Configuration interface for API path generation
 */
interface ApiPathConfig {
  apiPrefix: string;
  apiVersion: string;
  port: number;
}

/**
 * Default configuration that matches the application defaults
 */
const DEFAULT_CONFIG: ApiPathConfig = {
  apiPrefix: 'api',
  apiVersion: 'v1',
  port: 3000,
};

/**
 * Get the full API prefix (e.g., 'api/v1')
 */
export function getApiPrefix(config: Partial<ApiPathConfig> = {}): string {
  const { apiPrefix, apiVersion } = { ...DEFAULT_CONFIG, ...config };
  return `${apiPrefix}/${apiVersion}`;
}

/**
 * Get a full API path with prefix (e.g., '/api/v1/auth/login')
 */
export function getApiPath(
  endpoint: string,
  config: Partial<ApiPathConfig> = {},
): string {
  const prefix = getApiPrefix(config);
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint.slice(1) : endpoint;
  return `/${prefix}/${cleanEndpoint}`;
}

/**
 * Get the base URL for API endpoints (e.g., 'http://localhost:3000/api/v1')
 */
export function getApiBaseUrl(config: Partial<ApiPathConfig> = {}): string {
  const { port } = { ...DEFAULT_CONFIG, ...config };
  const prefix = getApiPrefix(config);
  return `http://localhost:${port}/${prefix}`;
}

/**
 * Get the server base URL without API prefix (e.g., 'http://localhost:3000')
 */
export function getServerBaseUrl(config: Partial<ApiPathConfig> = {}): string {
  const { port } = { ...DEFAULT_CONFIG, ...config };
  return `http://localhost:${port}`;
}

/**
 * Get Swagger documentation URL (e.g., 'http://localhost:3000/docs')
 */
export function getSwaggerDocsUrl(config: Partial<ApiPathConfig> = {}): string {
  const { port } = { ...DEFAULT_CONFIG, ...config };
  return `http://localhost:${port}/docs`;
}

/**
 * Get Swagger JSON endpoint URL (e.g., 'http://localhost:3000/api/docs')
 */
export function getSwaggerJsonUrl(config: Partial<ApiPathConfig> = {}): string {
  const { port, apiPrefix } = { ...DEFAULT_CONFIG, ...config };
  return `http://localhost:${port}/${apiPrefix}/docs`;
}

/**
 * Extract configuration from NestJS Configuration object
 */
export function getConfigFromAppConfig(
  appConfig: Configuration['app'],
): ApiPathConfig {
  return {
    apiPrefix: appConfig.apiPrefix,
    apiVersion: 'v1', // Currently hardcoded in application
    port: appConfig.port,
  };
}

/**
 * Common API endpoints for testing
 */
export const API_ENDPOINTS = {
  // Authentication
  AUTH_REGISTER: 'auth/register',
  AUTH_LOGIN: 'auth/login',
  AUTH_REFRESH: 'auth/refresh',
  AUTH_LOGOUT: 'auth/logout',

  // Users
  USERS_ME: 'users/me',
  USERS_PROFILE: 'users/me',

  // Projects
  PROJECTS: 'projects',
  PROJECT_BY_ID: (id: string) => `projects/${id}`,
  PROJECT_TASKS: (id: string) => `projects/${id}/tasks`,
  PROJECT_MEMBERS: (id: string) => `projects/${id}/members`,

  // Tasks
  TASKS: 'tasks',
  TASK_BY_ID: (id: string) => `tasks/${id}`,
  TASK_COMMENTS: (id: string) => `tasks/${id}/comments`,

  // Health
  HEALTH: '/health', // Note: Health endpoints don't use API prefix
  HEALTH_LIVE: '/health/live',
  HEALTH_READY: '/health/ready',
  HEALTH_DETAILED: '/health/detailed',
} as const;

/**
 * Helper to build common API paths for tests
 */
export const buildApiPaths = (config: Partial<ApiPathConfig> = {}) => ({
  // Authentication paths
  authRegister: getApiPath(API_ENDPOINTS.AUTH_REGISTER, config),
  authLogin: getApiPath(API_ENDPOINTS.AUTH_LOGIN, config),
  authRefresh: getApiPath(API_ENDPOINTS.AUTH_REFRESH, config),
  authLogout: getApiPath(API_ENDPOINTS.AUTH_LOGOUT, config),

  // User paths
  usersMe: getApiPath(API_ENDPOINTS.USERS_ME, config),

  // Project paths
  projects: getApiPath(API_ENDPOINTS.PROJECTS, config),
  projectById: (id: string) =>
    getApiPath(API_ENDPOINTS.PROJECT_BY_ID(id), config),
  projectTasks: (id: string) =>
    getApiPath(API_ENDPOINTS.PROJECT_TASKS(id), config),

  // Health paths (no prefix)
  health: API_ENDPOINTS.HEALTH,
  healthLive: API_ENDPOINTS.HEALTH_LIVE,
  healthReady: API_ENDPOINTS.HEALTH_READY,

  // Base URLs
  apiBase: getApiBaseUrl(config),
  serverBase: getServerBaseUrl(config),
  swaggerDocs: getSwaggerDocsUrl(config),
  swaggerJson: getSwaggerJsonUrl(config),
});

/**
 * Type-safe helper for tests that need to configure custom API prefix
 */
export function withCustomApiPrefix(
  apiPrefix: string,
  apiVersion = 'v1',
  port = 3000,
) {
  const config = { apiPrefix, apiVersion, port };
  return buildApiPaths(config);
}
