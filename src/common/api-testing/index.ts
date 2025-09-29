/**
 * API Testing Utilities
 *
 * Comprehensive toolkit for testing the Task Management API with
 * type safety, authentication management, and industry best practices.
 *
 * @example
 * ```typescript
 * import { createApiClient } from './scripts/api-testing';
 *
 * const client = createApiClient();
 *
 * // Authenticate
 * await client.auth.login({
 *   email: 'test@example.com',
 *   password: 'password123'
 * });
 *
 * // Use the API
 * const projects = await client.projects.list();
 * ```
 */

// Auth Manager
export {
  AuthManager,
  getAuthManager,
  resetAuthManager,
  AuthenticationError,
  TokenExpiredError,
} from './auth-manager';

export type { AuthToken, UserSession, AuthManagerConfig } from './auth-manager';

// API Client
export {
  ApiClient,
  createApiClient,
  getApiClient,
  resetApiClient,
  ApiError,
} from './api-client';

export type {
  ApiClientConfig,
  RequestOptions,
  PaginatedResponse,
  Project,
  Task,
  User,
} from './api-client';

// Development Auth Utilities
export { DevAuthUtils } from './dev-auth-utilities';
export type { DevSession, DevAuthConfig } from './dev-auth-utilities';
