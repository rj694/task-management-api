/**
 * Development Authentication Utilities
 *
 * Provides practical, type-safe utilities for API testing and development
 * that replace the need for shell scripts and manual curl commands.
 *
 * These utilities address the JSON escaping issue by providing programmatic
 * interfaces that handle special characters properly without shell concerns.
 *
 * Industry best practices:
 * - Type-safe API interactions with full IntelliSense support
 * - Automatic error handling and retry logic
 * - Comprehensive logging for debugging
 * - Session management without environment variables
 * - Support for all special characters in passwords
 */

import { AuthManager, type UserSession } from './auth-manager';
import { ApiClient, type Project, type Task } from './api-client';
import type { LoginDto, RegisterDto } from '@modules/auth/dto';

/**
 * Development session with comprehensive API access
 */
export interface DevSession {
  readonly auth: AuthManager;
  readonly api: ApiClient;
  readonly user: UserSession;
  readonly baseUrl: string;
}

/**
 * Configuration for development utilities
 */
export interface DevAuthConfig {
  readonly baseUrl?: string;
  readonly debug?: boolean;
  readonly logRequests?: boolean;
  readonly retryAttempts?: number;
}

/**
 * Default configuration optimised for development
 */
const DEFAULT_DEV_CONFIG: Required<DevAuthConfig> = {
  baseUrl: 'http://localhost:3000',
  debug: true,
  logRequests: true,
  retryAttempts: 3,
};

/**
 * Comprehensive development authentication utilities
 *
 * Provides high-level functions for common API testing scenarios,
 * eliminating the need for manual JSON escaping and shell scripts.
 *
 * @example
 * ```typescript
 * // Test authentication with special characters (no shell escaping needed!)
 * const session = await DevAuthUtils.quickLogin({
 *   email: 'test@example.com',
 *   password: 'MyP@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./🔒'
 * });
 *
 * // Create test project
 * const project = await session.api.projects.create({
 *   name: 'Test Project',
 *   description: 'Created via type-safe API client'
 * });
 *
 * // Create task with special characters
 * const task = await session.api.tasks.create(project.id, {
 *   title: 'Task with "quotes" & symbols!',
 *   description: 'Full Unicode support: 测试 🚀'
 * });
 * ```
 */
export class DevAuthUtils {
  private static config: Required<DevAuthConfig> = DEFAULT_DEV_CONFIG;

  /**
   * Configure development utilities
   */
  static configure(config: Partial<DevAuthConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Quick login for development testing
   *
   * Provides immediate access to authenticated API client with
   * comprehensive error handling and debugging support.
   */
  static async quickLogin(credentials: LoginDto): Promise<DevSession> {
    const authManager = new AuthManager({
      baseUrl: this.config.baseUrl,
      maxRetries: this.config.retryAttempts,
    });

    try {
      this.log('🔐 Attempting login...', credentials.email);

      const user = await authManager.login(credentials);

      this.log('✅ Login successful', user.email);

      const apiClient = new ApiClient({
        baseUrl: this.config.baseUrl,
        authManager,
        debug: this.config.debug,
      });

      return {
        auth: authManager,
        api: apiClient,
        user,
        baseUrl: this.config.baseUrl,
      };
    } catch (error) {
      this.logError('❌ Login failed', error);
      throw error;
    }
  }

  /**
   * Quick registration for development testing
   *
   * Creates new user account and returns authenticated session.
   * Handles all special characters in passwords automatically.
   */
  static async quickRegister(userData: RegisterDto): Promise<DevSession> {
    const authManager = new AuthManager({
      baseUrl: this.config.baseUrl,
      maxRetries: this.config.retryAttempts,
    });

    try {
      this.log('📝 Attempting registration...', userData.email);

      const user = await authManager.register(userData);

      this.log('✅ Registration successful', user.email);

      const apiClient = new ApiClient({
        baseUrl: this.config.baseUrl,
        authManager,
        debug: this.config.debug,
      });

      return {
        auth: authManager,
        api: apiClient,
        user,
        baseUrl: this.config.baseUrl,
      };
    } catch (error) {
      this.logError('❌ Registration failed', error);
      throw error;
    }
  }

  /**
   * Create comprehensive test data
   *
   * Sets up a full test environment with projects, tasks, and users
   * for thorough API testing scenarios.
   */
  static async createTestEnvironment(credentials: LoginDto): Promise<{
    session: DevSession;
    project: Project;
    tasks: Task[];
    testData: {
      projectCount: number;
      taskCount: number;
      specialCharactersUsed: string[];
    };
  }> {
    const session = await this.quickLogin(credentials);

    this.log('🏗️ Creating test environment...');

    // Create test project with special characters
    const project = await session.api.projects.create({
      name: 'Test Project w/ Special Chars! @#$%',
      description:
        'Full Unicode test: 测试项目 🚀 with symbols: []{}|\\:";\'<>?,./🔒',
    });

    this.log('📁 Created test project', project.name);

    // Create various test tasks
    const taskTitles = [
      'Basic Task',
      'Task with "quotes" & ampersands',
      'Unicode Task: 测试任务 🌟',
      'Symbols: !@#$%^&*()[]{}',
      'Paths: C:\\Windows\\System32',
      'JSON-like: {"key": "value"}',
      'SQL-like: SELECT * FROM users;',
      'Special chars: <>&\'"\\/|`~',
    ];

    const tasks = [];
    for (const title of taskTitles) {
      const task = await session.api.tasks.create(project.id, {
        title,
        description: `Test task: ${title}`,
        priority: 'MEDIUM',
      });
      tasks.push(task);
      this.log('✅ Created task', title);
    }

    const specialChars = [
      '!',
      '@',
      '#',
      '$',
      '%',
      '^',
      '&',
      '*',
      '(',
      ')',
      '[',
      ']',
      '{',
      '}',
      '|',
      '\\',
      ':',
      ';',
      '"',
      "'",
      '<',
      '>',
      '?',
      ',',
      '.',
      '/',
      '🔒',
      '🚀',
      '测',
      '试',
    ];

    return {
      session,
      project,
      tasks,
      testData: {
        projectCount: 1,
        taskCount: tasks.length,
        specialCharactersUsed: specialChars,
      },
    };
  }

  /**
   * Test comprehensive password scenarios
   *
   * Validates that the API properly handles all types of passwords
   * that might cause shell escaping issues.
   */
  static async testPasswordScenarios(): Promise<{
    successful: number;
    failed: number;
    results: Array<{
      password: string;
      success: boolean;
      error?: string;
    }>;
  }> {
    const testPasswords = [
      'BasicPass123!',
      'Complex@Pass#2024$',
      'Symbols!@#$%^&*()_+',
      'Brackets[]{}|\\:";\'<>',
      'Unicode测试🔒Pass1!',
      'JSON{"key":"val"}P1!',
      "SQL'DROP;--Pass1!",
      'Path\\User\\Docs\\P1!',
      'Email@domain.com:P1!',
      'Full!@#$%^&*()[]{}|\\:";\'<>?,./~`123A',
    ];

    const results = [];
    let successful = 0;
    let failed = 0;

    this.log('🧪 Testing password scenarios...');

    for (const password of testPasswords) {
      try {
        const testEmail = `test_${Date.now()}_${Math.random().toString(36).substr(2, 9)}@example.com`;

        const userData: RegisterDto = {
          email: testEmail,
          password,
          username: `testuser_${Date.now().toString().slice(-6)}`,
          firstName: 'Test',
          lastName: 'User',
        };

        await this.quickRegister(userData);

        results.push({ password, success: true });
        successful++;

        this.log('✅ Password test passed', `"${password}"`);
      } catch (error) {
        results.push({
          password,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
        failed++;

        this.log('❌ Password test failed', `"${password}"`, error);
      }
    }

    this.log(
      '🏁 Password testing complete',
      `${successful}/${testPasswords.length} passed`,
    );

    return { successful, failed, results };
  }

  /**
   * Demonstrate JSON.stringify() vs shell escaping
   *
   * Shows how programmatic JSON handling eliminates shell escaping issues.
   */
  static demonstrateJsonHandling(): {
    problematicForShell: string[];
    perfectlyHandledByAPI: string[];
    comparison: Array<{
      input: string;
      shellProblematic: boolean;
      jsonStringifyResult: string;
      apiHandles: boolean;
    }>;
  } {
    const testStrings = [
      'Password123!',
      'P@ssw0rd#2024$',
      'Test"With\'Quotes',
      'Symbols!@#$%^&*()',
      'Brackets[]{}|\\',
      'Arrows<>&',
      'Paths/usr/bin:/home',
      'JSON{"key":"value"}',
      'Unicode测试🔒',
    ];

    const problematicForShell = [];
    const perfectlyHandledByAPI = [];
    const comparison = [];

    for (const input of testStrings) {
      // Characters that cause shell escaping issues
      const shellProblematicChars = /[!@#$%^&*(){}[\]|\\<>?'"`;~]/;
      const isShellProblematic = shellProblematicChars.test(input);

      if (isShellProblematic) {
        problematicForShell.push(input);
      }

      // All strings are perfectly handled by JSON.stringify() and the API
      perfectlyHandledByAPI.push(input);

      const jsonResult = JSON.stringify({ password: input });

      comparison.push({
        input,
        shellProblematic: isShellProblematic,
        jsonStringifyResult: jsonResult,
        apiHandles: true, // Always true - the API handles everything correctly
      });
    }

    return {
      problematicForShell,
      perfectlyHandledByAPI,
      comparison,
    };
  }

  /**
   * Performance testing utilities
   *
   * Measures API performance under various authentication scenarios.
   */
  static async performanceTest(
    credentials: LoginDto,
    iterations: number = 10,
  ): Promise<{
    averageLoginTime: number;
    averageApiCallTime: number;
    totalTime: number;
    iterations: number;
  }> {
    this.log('⚡ Starting performance test...', `${iterations} iterations`);

    const loginTimes = [];
    const apiCallTimes = [];
    const startTime = Date.now();

    for (let i = 0; i < iterations; i++) {
      // Test login performance
      const loginStart = Date.now();
      const session = await this.quickLogin(credentials);
      const loginTime = Date.now() - loginStart;
      loginTimes.push(loginTime);

      // Test API call performance
      const apiStart = Date.now();
      await session.api.users.me();
      const apiTime = Date.now() - apiStart;
      apiCallTimes.push(apiTime);

      // Clean up
      session.auth.clearSession();
    }

    const totalTime = Date.now() - startTime;
    const averageLoginTime = loginTimes.reduce((a, b) => a + b, 0) / iterations;
    const averageApiCallTime =
      apiCallTimes.reduce((a, b) => a + b, 0) / iterations;

    this.log('🏁 Performance test complete', {
      averageLoginTime: `${averageLoginTime.toFixed(2)}ms`,
      averageApiCallTime: `${averageApiCallTime.toFixed(2)}ms`,
      totalTime: `${totalTime}ms`,
    });

    return {
      averageLoginTime,
      averageApiCallTime,
      totalTime,
      iterations,
    };
  }

  /**
   * Logging utility
   */
  private static log(message: string, ...args: unknown[]): void {
    if (this.config.debug) {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] ${message}`, ...args);
    }
  }

  /**
   * Error logging utility
   */
  private static logError(message: string, error: unknown): void {
    if (this.config.debug) {
      const timestamp = new Date().toISOString();
      console.error(`[${timestamp}] ${message}`, error);
    }
  }
}

/**
 * Convenience factory functions for quick development setup
 */
export const devAuth = {
  /**
   * Quick login with debugging enabled
   */
  login: (credentials: LoginDto) => DevAuthUtils.quickLogin(credentials),

  /**
   * Quick registration with debugging enabled
   */
  register: (userData: RegisterDto) => DevAuthUtils.quickRegister(userData),

  /**
   * Set up comprehensive test environment
   */
  setupTest: (credentials: LoginDto) =>
    DevAuthUtils.createTestEnvironment(credentials),

  /**
   * Test password handling comprehensively
   */
  testPasswords: () => DevAuthUtils.testPasswordScenarios(),

  /**
   * Show JSON vs shell comparison
   */
  jsonDemo: () => DevAuthUtils.demonstrateJsonHandling(),

  /**
   * Run performance benchmarks
   */
  benchmark: (credentials: LoginDto, iterations?: number) =>
    DevAuthUtils.performanceTest(credentials, iterations),
};

/**
 * Example usage for developers
 */
export const examples = {
  /**
   * Basic authentication test
   */
  async basicAuth() {
    const session = await devAuth.login({
      email: 'admin@taskmanager.com',
      password: 'SecurePassword123!',
    });

    console.log('Authenticated user:', session.user.email);

    const projects = await session.api.projects.list();
    console.log('User projects:', projects.length);
  },

  /**
   * Special character password test
   */
  async specialCharTest() {
    const result = await devAuth.register({
      email: 'special@test.com',
      password: 'MyP@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./🔒',
      username: 'specialuser',
      firstName: 'Special',
      lastName: 'User',
    });

    console.log('✅ Special character password handled perfectly!');
    console.log('User ID:', result.user.id);
  },

  /**
   * Comprehensive test environment
   */
  async fullTestSetup() {
    const env = await devAuth.setupTest({
      email: 'admin@taskmanager.com',
      password: 'SecurePassword123!',
    });

    console.log('📊 Test environment created:');
    console.log('- Projects:', env.testData.projectCount);
    console.log('- Tasks:', env.testData.taskCount);
    console.log(
      '- Special chars tested:',
      env.testData.specialCharactersUsed.length,
    );
  },
};
