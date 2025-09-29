/**
 * Type-Safe API Client for Development Testing
 *
 * Provides a comprehensive, type-safe interface for testing all API endpoints
 * with automatic authentication handling and proper error management.
 *
 * Industry best practices:
 * - Full TypeScript typing for all endpoints
 * - Automatic token management and refresh
 * - Proper error handling with detailed context
 * - Request/response logging for debugging
 * - Rate limiting awareness
 */

import { AuthManager, AuthenticationError } from './auth-manager';
import type { LoginDto, RegisterDto, AuthResponseDto } from '@modules/auth/dto';

/**
 * Configuration for the API client
 */
export interface ApiClientConfig {
  readonly baseUrl: string;
  readonly timeout: number;
  readonly retries: number;
  readonly debug: boolean;
  readonly authManager?: AuthManager;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: ApiClientConfig = {
  baseUrl: 'http://localhost:3001',
  timeout: 30000,
  retries: 3,
  debug: false,
};

/**
 * API request options
 */
export interface RequestOptions {
  readonly timeout?: number;
  readonly retries?: number;
  readonly headers?: Record<string, string>;
  readonly requireAuth?: boolean;
}

/**
 * Paginated response structure
 */
export interface PaginatedResponse<T> {
  readonly data: T[];
  readonly meta: {
    readonly page: number;
    readonly limit: number;
    readonly total: number;
    readonly totalPages: number;
    readonly hasNext: boolean;
    readonly hasPrevious: boolean;
  };
}

/**
 * Project data structures
 */
export interface Project {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly color?: string;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly owner: {
    readonly id: string;
    readonly email: string;
    readonly username?: string;
    readonly firstName?: string;
    readonly lastName?: string;
  };
  readonly taskCount: number;
  readonly memberCount: number;
}

/**
 * Task data structures
 */
export interface Task {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED';
  readonly priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  readonly position: number;
  readonly dueDate?: string;
  readonly completedAt?: string;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly project: {
    readonly id: string;
    readonly name: string;
    readonly color?: string;
  };
  readonly assignee?: {
    readonly id: string;
    readonly email: string;
    readonly username?: string;
    readonly firstName?: string;
    readonly lastName?: string;
  };
  readonly creator: {
    readonly id: string;
    readonly email: string;
    readonly username?: string;
    readonly firstName?: string;
    readonly lastName?: string;
  };
  readonly commentCount: number;
  readonly tagCount: number;
  readonly parentId?: string;
  readonly subtaskCount: number;
}

/**
 * User data structures
 */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly username?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly avatarUrl?: string;
  readonly isVerified: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Bulk operation data structures
 */

/**
 * Single task update within a bulk operation
 */
export interface BulkTaskUpdateItem {
  readonly taskId: string;
  readonly updateData: Partial<{
    title: string;
    description: string;
    status: Task['status'];
    priority: Task['priority'];
    assigneeId: string;
    dueDate: string;
  }>;
}

/**
 * Request structure for bulk task updates
 */
export interface BulkTaskUpdateRequest {
  readonly updates: BulkTaskUpdateItem[];
}

/**
 * Result for a single task in bulk update operation
 */
export interface BulkTaskUpdateResultItem {
  readonly taskId: string;
  readonly success: boolean;
  readonly error?: string;
}

/**
 * Response structure for bulk task update operation
 */
export interface BulkTaskUpdateResponse {
  readonly totalProcessed: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly results: BulkTaskUpdateResultItem[];
}

/**
 * Request structure for bulk task deletion
 */
export interface BulkTaskDeleteRequest {
  readonly taskIds: string[];
}

/**
 * Result for a single task in bulk delete operation
 */
export interface BulkTaskDeleteResultItem {
  readonly taskId: string;
  readonly success: boolean;
  readonly error?: string;
}

/**
 * Response structure for bulk task delete operation
 */
export interface BulkTaskDeleteResponse {
  readonly totalProcessed: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly results: BulkTaskDeleteResultItem[];
}

/**
 * API Error with detailed information
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly method: string,
    public readonly url: string,
    public readonly response?: any,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Type-safe API client for all endpoints
 *
 * Provides a comprehensive interface for testing the Task Management API
 * with automatic authentication, error handling, and full TypeScript support.
 *
 * @example
 * ```typescript
 * const client = new ApiClient();
 *
 * // Authenticate
 * await client.auth.login({
 *   email: 'test@example.com',
 *   password: 'password123'
 * });
 *
 * // Create project
 * const project = await client.projects.create({
 *   name: 'Test Project',
 *   description: 'A test project'
 * });
 *
 * // Create task
 * const task = await client.tasks.create(project.id, {
 *   title: 'Test Task',
 *   priority: 'HIGH'
 * });
 * ```
 */
export class ApiClient {
  private readonly config: ApiClientConfig;
  private readonly authManager: AuthManager;

  constructor(config: Partial<ApiClientConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.authManager =
      config.authManager ||
      new AuthManager({
        baseUrl: this.config.baseUrl,
      });
  }

  /**
   * Authentication endpoints
   */
  readonly auth = {
    /**
     * Login with email and password
     */
    login: async (credentials: LoginDto): Promise<AuthResponseDto> => {
      const user = await this.authManager.login(credentials);
      return {
        accessToken: await this.authManager.getValidToken(),
        refreshToken: this.authManager['state'].token!.refreshToken,
        expiresAt: this.authManager['state'].token!.expiresAt,
        tokenType: this.authManager['state'].token!.tokenType,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          isVerified: user.isVerified,
          isActive: user.isActive,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };
    },

    /**
     * Register new user
     */
    register: async (userData: RegisterDto): Promise<AuthResponseDto> => {
      const user = await this.authManager.register(userData);
      return {
        accessToken: await this.authManager.getValidToken(),
        refreshToken: this.authManager['state'].token!.refreshToken,
        expiresAt: this.authManager['state'].token!.expiresAt,
        tokenType: this.authManager['state'].token!.tokenType,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          isVerified: user.isVerified,
          isActive: user.isActive,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };
    },

    /**
     * Refresh access token
     */
    refresh: async (): Promise<string> => {
      await this.authManager.refreshToken();
      return this.authManager.getValidToken();
    },

    /**
     * Logout
     */
    logout: async (): Promise<void> => {
      await this.authManager.logout();
    },

    /**
     * Get current user
     */
    getCurrentUser: () => this.authManager.getCurrentUser(),

    /**
     * Check if authenticated
     */
    isAuthenticated: () => this.authManager.isAuthenticated(),
  };

  /**
   * User endpoints
   */
  readonly users = {
    /**
     * Get current user profile
     */
    me: async (): Promise<User> => {
      return this.request<User>('GET', '/api/v1/users/me');
    },

    /**
     * Update current user profile
     */
    updateMe: async (
      updates: Partial<
        Pick<User, 'firstName' | 'lastName' | 'username' | 'avatarUrl'>
      >,
    ): Promise<User> => {
      return this.request<User>('PATCH', '/api/v1/users/me', { body: updates });
    },

    /**
     * Search users with comprehensive search parameters
     */
    search: async (
      searchParams: {
        q?: string;
        limit?: number;
        cursor?: string;
        sort?: 'asc' | 'desc';
      } = {},
    ): Promise<{
      users: User[];
      totalCount: number;
      hasNextPage: boolean;
      nextCursor?: string;
    }> => {
      const queryParams = new URLSearchParams();

      if (searchParams.q) {
        queryParams.set('q', searchParams.q);
      }

      if (searchParams.limit !== undefined) {
        queryParams.set('limit', searchParams.limit.toString());
      }

      if (searchParams.cursor) {
        queryParams.set('cursor', searchParams.cursor);
      }

      if (searchParams.sort) {
        queryParams.set('sort', searchParams.sort);
      }

      const queryString = queryParams.toString();
      const endpoint = `/api/v1/users/search${queryString ? `?${queryString}` : ''}`;

      return this.request<{
        users: User[];
        totalCount: number;
        hasNextPage: boolean;
        nextCursor?: string;
      }>('GET', endpoint);
    },

    /**
     * Get notification preferences
     */
    getNotificationPreferences: async (): Promise<{
      emailNotificationsEnabled: boolean;
      notificationFrequency: 'INSTANT' | 'DAILY' | 'WEEKLY';
      reminderHoursBefore: number;
      dailySummaryTime: string;
      instantTaskAssigned: boolean;
      instantTaskCompleted: boolean;
      instantProjectInvitation: boolean;
      instantTaskComment: boolean;
    }> => {
      return this.request('GET', '/api/v1/users/me/notification-preferences');
    },

    /**
     * Update notification preferences
     */
    updateNotificationPreferences: async (preferences: {
      emailNotificationsEnabled?: boolean;
      notificationFrequency?: 'INSTANT' | 'DAILY' | 'WEEKLY';
      reminderHoursBefore?: number;
      dailySummaryTime?: string;
      instantTaskAssigned?: boolean;
      instantTaskCompleted?: boolean;
      instantProjectInvitation?: boolean;
      instantTaskComment?: boolean;
    }): Promise<{
      emailNotificationsEnabled: boolean;
      notificationFrequency: 'INSTANT' | 'DAILY' | 'WEEKLY';
      reminderHoursBefore: number;
      dailySummaryTime: string;
      instantTaskAssigned: boolean;
      instantTaskCompleted: boolean;
      instantProjectInvitation: boolean;
      instantTaskComment: boolean;
    }> => {
      return this.request(
        'PATCH',
        '/api/v1/users/me/notification-preferences',
        { body: preferences },
      );
    },

    /**
     * Delete user account
     */
    deleteAccount: async (): Promise<{ message: string }> => {
      return this.request('DELETE', '/api/v1/users/me');
    },
  };

  /**
   * Project endpoints
   */
  readonly projects = {
    /**
     * Create new project
     */
    create: async (data: {
      name: string;
      description?: string;
      color?: string;
    }): Promise<Project> => {
      return this.request<Project>('POST', '/api/v1/projects', { body: data });
    },

    /**
     * List user's projects
     */
    list: async (): Promise<Project[]> => {
      return this.request<Project[]>('GET', '/api/v1/projects');
    },

    /**
     * Get project by ID
     */
    get: async (id: string): Promise<Project> => {
      return this.request<Project>('GET', `/api/v1/projects/${id}`);
    },

    /**
     * Update project
     */
    update: async (
      id: string,
      updates: Partial<Pick<Project, 'name' | 'description' | 'color'>>,
    ): Promise<Project> => {
      return this.request<Project>('PATCH', `/api/v1/projects/${id}`, {
        body: updates,
      });
    },

    /**
     * Delete project
     */
    delete: async (id: string): Promise<void> => {
      await this.request<void>('DELETE', `/api/v1/projects/${id}`);
    },

    /**
     * Get project members
     */
    getMembers: async (
      id: string,
    ): Promise<
      Array<{
        id: string;
        userId: string;
        email: string;
        username?: string;
        firstName?: string;
        lastName?: string;
        role: 'VIEWER' | 'MEMBER' | 'ADMIN';
        joinedAt: string;
        isOwner: boolean;
      }>
    > => {
      return this.request('GET', `/api/v1/projects/${id}/members`);
    },

    /**
     * Add member to project
     */
    addMember: async (
      projectId: string,
      data: {
        userId: string;
        role: 'VIEWER' | 'MEMBER' | 'ADMIN';
      },
    ): Promise<{
      id: string;
      userId: string;
      email: string;
      role: string;
      joinedAt: string;
      isOwner: boolean;
    }> => {
      return this.request('POST', `/api/v1/projects/${projectId}/members`, {
        body: data,
      });
    },
  };

  /**
   * Task endpoints
   */
  readonly tasks = {
    /**
     * Create task in project
     */
    create: async (
      projectId: string,
      data: {
        title: string;
        description?: string;
        status?: Task['status'];
        priority?: Task['priority'];
        assigneeId?: string;
        dueDate?: string;
      },
    ): Promise<Task> => {
      return this.request<Task>('POST', `/api/v1/projects/${projectId}/tasks`, {
        body: data,
      });
    },

    /**
     * List tasks in project
     */
    list: async (projectId: string): Promise<Task[]> => {
      return this.request<Task[]>('GET', `/api/v1/projects/${projectId}/tasks`);
    },

    /**
     * Get task by ID
     */
    get: async (id: string): Promise<Task> => {
      return this.request<Task>('GET', `/api/v1/tasks/${id}`);
    },

    /**
     * Update task
     */
    update: async (
      id: string,
      updates: Partial<{
        title: string;
        description: string;
        status: Task['status'];
        priority: Task['priority'];
        assigneeId: string;
        dueDate: string;
      }>,
    ): Promise<Task> => {
      return this.request<Task>('PATCH', `/api/v1/tasks/${id}`, {
        body: updates,
      });
    },

    /**
     * Delete task
     */
    delete: async (id: string): Promise<void> => {
      await this.request<void>('DELETE', `/api/v1/tasks/${id}`);
    },

    /**
     * Filter tasks in project
     */
    filter: async (
      projectId: string,
      filters: {
        search?: string;
        status?: Task['status'][];
        priority?: Task['priority'][];
        assigneeId?: string;
        creatorId?: string;
        unassigned?: boolean;
        tagIds?: string[];
        created_after?: string;
        created_before?: string;
        due_after?: string;
        due_before?: string;
        dueDateBefore?: string; // Alternative naming for compatibility
        completed_after?: string;
        completed_before?: string;
        overdue?: boolean;
        due_today?: boolean;
        due_this_week?: boolean;
        include_archived?: boolean;
        recurringPatternId?: string;
        parentId?: string;
        has_subtasks?: boolean;
        is_root_task?: boolean;
        page?: number;
        limit?: number;
      },
    ): Promise<{
      tasks: Task[];
      meta: {
        page: number;
        limit: number;
        total: number;
        total_pages: number;
        has_next: boolean;
        has_previous: boolean;
      };
      filters_applied: Record<string, any>;
    }> => {
      const params = new URLSearchParams();
      if (filters.search) params.append('search', filters.search);
      if (filters.status)
        filters.status.forEach(s => params.append('status', s));
      if (filters.priority)
        filters.priority.forEach(p => params.append('priority', p));
      if (filters.assigneeId) params.append('assigneeId', filters.assigneeId);
      if (filters.creatorId) params.append('creatorId', filters.creatorId);
      if (filters.unassigned !== undefined)
        params.append('unassigned', filters.unassigned.toString());
      if (filters.tagIds)
        filters.tagIds.forEach(tag => params.append('tagIds', tag));
      if (filters.created_after)
        params.append('created_after', filters.created_after);
      if (filters.created_before)
        params.append('created_before', filters.created_before);
      if (filters.due_after) params.append('due_after', filters.due_after);
      if (filters.due_before) params.append('due_before', filters.due_before);
      if (filters.dueDateBefore)
        params.append('due_before', filters.dueDateBefore); // Map alternative naming
      if (filters.completed_after)
        params.append('completed_after', filters.completed_after);
      if (filters.completed_before)
        params.append('completed_before', filters.completed_before);
      if (filters.overdue !== undefined)
        params.append('overdue', filters.overdue.toString());
      if (filters.due_today !== undefined)
        params.append('due_today', filters.due_today.toString());
      if (filters.due_this_week !== undefined)
        params.append('due_this_week', filters.due_this_week.toString());
      if (filters.include_archived !== undefined)
        params.append('include_archived', filters.include_archived.toString());
      if (filters.recurringPatternId)
        params.append('recurringPatternId', filters.recurringPatternId);
      if (filters.parentId) params.append('parentId', filters.parentId);
      if (filters.has_subtasks !== undefined)
        params.append('has_subtasks', filters.has_subtasks.toString());
      if (filters.is_root_task !== undefined)
        params.append('is_root_task', filters.is_root_task.toString());
      if (filters.page) params.append('page', filters.page.toString());
      if (filters.limit) params.append('limit', filters.limit.toString());

      return this.request(
        'GET',
        `/api/v1/projects/${projectId}/tasks/filter?${params}`,
      );
    },

    /**
     * Create subtask
     */
    createSubtask: async (
      projectId: string,
      parentId: string,
      data: {
        title: string;
        description?: string;
        priority?: Task['priority'];
      },
    ): Promise<Task> => {
      return this.request<Task>(
        'POST',
        `/api/v1/projects/${projectId}/tasks/${parentId}/subtasks`,
        { body: data },
      );
    },

    /**
     * Add task dependencies
     */
    addDependencies: async (
      projectId: string,
      taskId: string,
      dependencyIds: string[],
    ): Promise<Task[]> => {
      return this.request<Task[]>(
        'POST',
        `/api/v1/projects/${projectId}/tasks/${taskId}/dependencies`,
        {
          body: { dependency_ids: dependencyIds },
        },
      );
    },

    /**
     * Upload task attachment
     */
    uploadAttachment: async (
      projectId: string,
      taskId: string,
      file: File,
    ): Promise<{
      id: string;
      original_filename: string;
      mime_type: string;
      file_size: number;
      created_at: string;
    }> => {
      const formData = new FormData();
      formData.append('file', file);

      return this.request(
        'POST',
        `/api/v1/projects/${projectId}/tasks/${taskId}/attachments`,
        {
          body: formData,
          isFormData: true,
        },
      );
    },

    /**
     * Bulk update multiple tasks
     *
     * Update multiple tasks within a project in a single operation.
     * Each task can have different update data (title, status, priority, assignee, etc.).
     * Maximum 50 tasks can be updated per request.
     */
    bulkUpdate: async (
      projectId: string,
      updates: BulkTaskUpdateItem[],
    ): Promise<BulkTaskUpdateResponse> => {
      return this.request<BulkTaskUpdateResponse>(
        'PATCH',
        `/api/v1/projects/${projectId}/tasks/bulk`,
        {
          body: { updates },
        },
      );
    },

    /**
     * Bulk delete multiple tasks
     *
     * Delete multiple tasks within a project in a single operation.
     * Maximum 50 tasks can be deleted per request.
     */
    bulkDelete: async (
      projectId: string,
      taskIds: string[],
    ): Promise<BulkTaskDeleteResponse> => {
      return this.request<BulkTaskDeleteResponse>(
        'DELETE',
        `/api/v1/projects/${projectId}/tasks/bulk`,
        {
          body: { taskIds },
        },
      );
    },
  };

  /**
   * Health endpoints
   */
  readonly health = {
    /**
     * Basic health check
     */
    basic: async (): Promise<{
      status: string;
      timestamp: string;
      uptime: number;
      environment: string;
    }> => {
      return this.request('GET', '/health', { requireAuth: false });
    },
  };

  /**
   * Make authenticated HTTP request
   */
  private async request<T = any>(
    method: string,
    path: string,
    options: {
      body?: any;
      headers?: Record<string, string>;
      requireAuth?: boolean;
      isFormData?: boolean;
    } & RequestOptions = {},
  ): Promise<T> {
    const {
      body,
      headers = {},
      requireAuth = true,
      isFormData = false,
      timeout = this.config.timeout,
      retries = this.config.retries,
    } = options;

    const url = `${this.config.baseUrl}${path}`;

    // Add authentication if required
    if (requireAuth) {
      if (!this.authManager.isAuthenticated()) {
        throw new AuthenticationError('Not authenticated. Please login first.');
      }
      headers['Authorization'] = this.authManager.getAuthorizationHeader();
    }

    // Set content type for JSON requests
    if (body && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }

    let lastError: Error;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const response = await fetch(url, {
          method,
          headers,
          body: isFormData ? body : body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (this.config.debug) {
          console.log(`${method} ${path} -> ${response.status}`);
        }

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new ApiError(
            errorData.message ||
              `HTTP ${response.status}: ${response.statusText}`,
            response.status,
            method,
            url,
            errorData,
          );
        }

        // Handle empty responses (e.g., 204 No Content)
        if (response.status === 204) {
          return undefined as T;
        }

        return await response.json();
      } catch (error) {
        lastError = error as Error;

        // Don't retry on client errors (4xx) or authentication errors
        if (error instanceof ApiError && error.statusCode < 500) {
          throw error;
        }

        if (error instanceof AuthenticationError) {
          throw error;
        }

        // If not the last attempt, wait before retrying
        if (attempt < retries) {
          await this.delay(1000 * attempt);
        }
      }
    }

    throw lastError!;
  }

  /**
   * Utility method for delays
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get the underlying auth manager
   */
  getAuthManager(): AuthManager {
    return this.authManager;
  }

  /**
   * Clear all authentication state
   */
  clearAuth(): void {
    this.authManager.clearSession();
  }
}

/**
 * Convenience function to create and configure API client
 */
export function createApiClient(config?: Partial<ApiClientConfig>): ApiClient {
  return new ApiClient(config);
}

/**
 * Global API client instance for testing scripts
 */
let globalApiClient: ApiClient | null = null;

/**
 * Get global API client instance
 */
export function getApiClient(config?: Partial<ApiClientConfig>): ApiClient {
  if (!globalApiClient) {
    globalApiClient = new ApiClient(config);
  }
  return globalApiClient;
}

/**
 * Reset global API client
 */
export function resetApiClient(): void {
  globalApiClient?.clearAuth();
  globalApiClient = null;
}
