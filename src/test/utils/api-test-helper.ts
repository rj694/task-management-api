/**
 * API Test Helper Utilities
 *
 * Provides comprehensive testing utilities for making authenticated API requests,
 * managing test users, and handling token lifecycle during testing.
 */

const axios = require('axios');

/**
 * User registration data for tests
 */
export interface TestUserRegistration {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  username?: string;
}

/**
 * Authentication session data
 */
export interface TestAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  tokenType: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    isVerified: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

/**
 * API test helper configuration
 */
export interface ApiTestHelperConfig {
  baseUrl?: string;
  timeout?: number;
  verbose?: boolean;
  retries?: number;
  retryDelay?: number;
}

/**
 * Main API test helper class
 */
export class ApiTestHelper {
  private readonly client: any;
  private readonly config: Required<ApiTestHelperConfig>;
  private currentSession: TestAuthSession | null = null;

  constructor(config: ApiTestHelperConfig = {}) {
    this.config = {
      baseUrl: config.baseUrl || 'http://localhost:3001',
      timeout: config.timeout || 10000,
      verbose: config.verbose || false,
      retries: config.retries || 3,
      retryDelay: config.retryDelay || 1000,
    };

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout,
      headers: {
        'Content-Type': 'application/json',
        'X-Test-Client': 'api-test-helper',
      },
    });

    this.setupInterceptors();
  }

  /**
   * Set up request and response interceptors
   */
  private setupInterceptors(): void {
    // Request interceptor for authentication and logging
    this.client.interceptors.request.use((requestConfig: any) => {
      if (this.currentSession?.accessToken) {
        requestConfig.headers = requestConfig.headers || {};
        requestConfig.headers['Authorization'] =
          `Bearer ${this.currentSession.accessToken}`;
      }

      if (this.config.verbose) {
        console.log(
          `🔵 ${requestConfig.method?.toUpperCase()} ${requestConfig.url}`,
        );
        if (requestConfig.data) {
          console.log('  📤 Request body:', requestConfig.data);
        }
      }

      return requestConfig;
    });

    // Response interceptor for logging and error handling
    this.client.interceptors.response.use(
      (response: any) => {
        if (this.config.verbose) {
          console.log(
            `🟢 ${response.status} ${response.config.method?.toUpperCase()} ${response.config.url}`,
          );
          console.log('  📥 Response body:', response.data);
        }
        return response;
      },
      async (error: any) => {
        if (this.config.verbose) {
          console.log(
            `🔴 ${error.response?.status || 'Network Error'} ${error.config?.method?.toUpperCase()} ${error.config?.url}`,
          );
          if (error.response?.data) {
            console.log('  📥 Error response:', error.response.data);
          }
        }

        // Handle token expiration
        if (error.response?.status === 401 && this.currentSession) {
          if (this.config.verbose) {
            console.log('🔄 Attempting token refresh...');
          }

          try {
            await this.refreshToken();
            // Retry the original request with new token
            if (error.config) {
              error.config.headers = error.config.headers || {};
              error.config.headers['Authorization'] =
                `Bearer ${this.currentSession.accessToken}`;
              return this.client.request(error.config);
            }
          } catch (refreshError) {
            if (this.config.verbose) {
              console.log('❌ Token refresh failed:', refreshError);
            }
            this.currentSession = null;
          }
        }

        throw error;
      },
    );
  }

  /**
   * Register a new test user
   */
  async register(userData: TestUserRegistration): Promise<TestAuthSession> {
    const response = await this.client.post('/api/v1/auth/register', userData);
    this.currentSession = response.data;
    return response.data;
  }

  /**
   * Log in an existing user
   */
  async login(email: string, password: string): Promise<TestAuthSession> {
    const response = await this.client.post('/api/v1/auth/login', {
      email,
      password,
    });
    this.currentSession = response.data;
    return response.data;
  }

  /**
   * Refresh the current access token
   */
  async refreshToken(): Promise<TestAuthSession> {
    if (!this.currentSession) {
      throw new Error('No active session to refresh');
    }

    const response = await this.client.post('/api/v1/auth/refresh', {
      refreshToken: this.currentSession.refreshToken,
    });
    this.currentSession = response.data;
    return response.data;
  }

  /**
   * Log out the current user
   */
  async logout(): Promise<void> {
    if (this.currentSession) {
      await this.client.post('/api/v1/auth/logout');
      this.currentSession = null;
    }
  }

  /**
   * Get the current user profile
   */
  async getCurrentUser(): Promise<any> {
    const response = await this.client.get('/api/v1/users/me');
    return response.data;
  }

  /**
   * Create a new project
   */
  async createProject(projectData: {
    name: string;
    description?: string;
    color?: string;
  }): Promise<any> {
    const response = await this.client.post('/api/v1/projects', projectData);
    return response.data;
  }

  /**
   * Create a new task in a project
   */
  async createTask(
    projectId: string,
    taskData: {
      title: string;
      description?: string;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
    },
  ): Promise<any> {
    const response = await this.client.post(
      `/api/v1/projects/${projectId}/tasks`,
      taskData,
    );
    return response.data;
  }

  /**
   * Get all projects for the current user
   */
  async getProjects(): Promise<any[]> {
    const response = await this.client.get('/api/v1/projects');
    return response.data || [];
  }

  /**
   * Get tasks for a project
   */
  async getTasks(projectId: string): Promise<any[]> {
    const response = await this.client.get(
      `/api/v1/projects/${projectId}/tasks`,
    );
    return response.data || [];
  }

  /**
   * Make a generic authenticated request
   */
  async request<T = any>(config: any): Promise<any> {
    return this.client.request(config);
  }

  /**
   * Get the current authentication session
   */
  getCurrentSession(): TestAuthSession | null {
    return this.currentSession;
  }

  /**
   * Get the current authentication session (alias for getCurrentSession)
   */
  getSession(): TestAuthSession | null {
    return this.currentSession;
  }

  /**
   * Check if the current token is expired
   */
  isTokenExpired(): boolean {
    if (!this.currentSession) {
      return true;
    }
    return this.currentSession.expiresAt <= Date.now();
  }

  /**
   * Get the remaining time before token expires (in seconds)
   */
  getTokenTimeRemaining(): number {
    if (!this.currentSession) {
      return 0;
    }
    const remaining = Math.max(0, this.currentSession.expiresAt - Date.now());
    return Math.floor(remaining / 1000);
  }

  /**
   * Refresh access token (alias for refreshToken)
   */
  async refreshAccessToken(): Promise<TestAuthSession> {
    return this.refreshToken();
  }

  /**
   * Set the authentication session manually
   */
  setSession(session: TestAuthSession): void {
    this.currentSession = session;
  }

  /**
   * Clear the current session
   */
  clearSession(): void {
    this.currentSession = null;
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return (
      this.currentSession !== null && this.currentSession.expiresAt > Date.now()
    );
  }

  /**
   * Wait for a specified amount of time (useful for testing timing scenarios)
   */
  async wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Generate a unique email for testing
   */
  static generateUniqueEmail(prefix: string = 'test'): string {
    return `${prefix}+${Date.now()}+${Math.random().toString(36).substring(7)}@example.com`;
  }

  /**
   * Generate test user data with unique email
   */
  static generateTestUser(
    overrides: Partial<TestUserRegistration> = {},
  ): TestUserRegistration {
    return {
      email: this.generateUniqueEmail(),
      password: 'TestPassword123!',
      firstName: 'Test',
      lastName: 'User',
      ...overrides,
    };
  }
}

/**
 * Create a new API test helper instance
 */
export function createApiTestHelper(
  config?: ApiTestHelperConfig,
): ApiTestHelper {
  return new ApiTestHelper(config);
}

/**
 * Create an API test helper with an already authenticated user
 */
export async function createAuthenticatedTestHelper(
  userData?: Partial<TestUserRegistration>,
  config?: ApiTestHelperConfig,
): Promise<{
  helper: ApiTestHelper;
  session: TestAuthSession;
  user: TestUserRegistration;
}> {
  const helper = createApiTestHelper(config);
  const user = ApiTestHelper.generateTestUser(userData);
  const session = await helper.register(user);

  return {
    helper,
    session,
    user,
  };
}

/**
 * Demonstrate a complete API testing workflow
 */
export async function demonstrateApiTestingWorkflow(): Promise<void> {
  console.log('🧪 Starting API Testing Workflow Demo');

  try {
    // Create authenticated helper
    const { helper, session, user } = await createAuthenticatedTestHelper({
      email: ApiTestHelper.generateUniqueEmail('demo'),
    });

    console.log('✅ User registered and authenticated:', user.email);

    // Test basic operations
    const profile = await helper.getCurrentUser();
    console.log('✅ Retrieved user profile:', profile.email);

    // Create a project
    const project = await helper.createProject({
      name: 'Demo Project',
      description: 'A project created by the API test helper demo',
      color: '#3498db',
    });
    console.log('✅ Created project:', project.name);

    // Create a task
    const task = await helper.createTask(project.id, {
      title: 'Demo Task',
      description: 'A task created by the API test helper demo',
      priority: 'MEDIUM',
    });
    console.log('✅ Created task:', task.title);

    // Test token refresh
    await helper.refreshToken();
    console.log('✅ Token refreshed successfully');

    // Clean up
    await helper.logout();
    console.log('✅ User logged out');

    console.log('🎉 API Testing Workflow Demo completed successfully!');
  } catch (error) {
    console.error('❌ API Testing Workflow Demo failed:', error);
    throw error;
  }
}

// Note: ApiTestHelper is exported as a class above
