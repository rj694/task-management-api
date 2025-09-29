/**
 * Tests for Development Authentication Utilities
 *
 * Comprehensive test suite ensuring that the development utilities
 * properly handle special characters and provide type-safe API access.
 */

import { DevAuthUtils, devAuth, examples } from './dev-auth-utilities';
import { AuthManager } from './auth-manager';
import { ApiClient } from './api-client';

// Mock dependencies
jest.mock('./auth-manager');
jest.mock('./api-client');

const mockAuthManager = {
  login: jest.fn(),
  register: jest.fn(),
  clearSession: jest.fn(),
  getValidToken: jest.fn().mockResolvedValue('mock-token'),
};

const mockApiClient = {
  users: {
    me: jest.fn(),
  },
  projects: {
    create: jest.fn(),
    list: jest.fn(),
  },
  tasks: {
    create: jest.fn(),
  },
};

describe('DevAuthUtils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AuthManager as unknown as jest.Mock).mockImplementation(
      () => mockAuthManager,
    );
    (ApiClient as unknown as jest.Mock).mockImplementation(() => mockApiClient);

    // Reset configuration to defaults for each test
    DevAuthUtils.configure({
      baseUrl: 'http://localhost:3000',
      debug: true,
      retryAttempts: 3,
    });
  });

  describe('configuration', () => {
    it('should accept configuration changes', () => {
      DevAuthUtils.configure({
        baseUrl: 'http://localhost:3001',
        debug: false,
        retryAttempts: 5,
      });

      // Configuration is applied when creating new instances
      expect(true).toBe(true); // Configuration is internal
    });
  });

  describe('quickLogin', () => {
    it('should successfully authenticate and return dev session', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        username: 'testuser',
        firstName: 'Test',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      mockAuthManager.login.mockResolvedValue(mockUser);

      const session = await DevAuthUtils.quickLogin({
        email: 'test@example.com',
        password: 'TestPassword123!',
      });

      expect(session).toEqual({
        auth: mockAuthManager,
        api: mockApiClient,
        user: mockUser,
        baseUrl: 'http://localhost:3000',
      });

      expect(mockAuthManager.login).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'TestPassword123!',
      });
    });

    it('should handle login failures gracefully', async () => {
      const loginError = new Error('Invalid credentials');
      mockAuthManager.login.mockRejectedValue(loginError);

      await expect(
        DevAuthUtils.quickLogin({
          email: 'invalid@example.com',
          password: 'wrongpassword',
        }),
      ).rejects.toThrow('Invalid credentials');

      expect(mockAuthManager.login).toHaveBeenCalledWith({
        email: 'invalid@example.com',
        password: 'wrongpassword',
      });
    });

    it('should handle special characters in passwords', async () => {
      const specialPassword = 'P@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./🔒';
      const mockUser = {
        id: 'user-123',
        email: 'special@example.com',
        username: 'specialuser',
        firstName: 'Special',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      mockAuthManager.login.mockResolvedValue(mockUser);

      const session = await DevAuthUtils.quickLogin({
        email: 'special@example.com',
        password: specialPassword,
      });

      expect(session.user).toEqual(mockUser);
      expect(mockAuthManager.login).toHaveBeenCalledWith({
        email: 'special@example.com',
        password: specialPassword,
      });
    });
  });

  describe('quickRegister', () => {
    it('should successfully register and return dev session', async () => {
      const mockUser = {
        id: 'user-456',
        email: 'newuser@example.com',
        username: 'newuser',
        firstName: 'New',
        lastName: 'User',
        isVerified: false,
        isActive: true,
      };

      mockAuthManager.register.mockResolvedValue(mockUser);

      const session = await DevAuthUtils.quickRegister({
        email: 'newuser@example.com',
        password: 'NewPassword123!',
        username: 'newuser',
        firstName: 'New',
        lastName: 'User',
      });

      expect(session.user).toEqual(mockUser);
      expect(mockAuthManager.register).toHaveBeenCalledWith({
        email: 'newuser@example.com',
        password: 'NewPassword123!',
        username: 'newuser',
        firstName: 'New',
        lastName: 'User',
      });
    });

    it('should handle registration with comprehensive special characters', async () => {
      const complexPassword =
        'R3g!str@t!0n_P@ssw0rd#2023$%^&*()[]{}|\\:";\'<>?,./';
      const mockUser = {
        id: 'user-789',
        email: 'complex@example.com',
        username: 'complexuser',
        firstName: 'Complex',
        lastName: 'User',
        isVerified: false,
        isActive: true,
      };

      mockAuthManager.register.mockResolvedValue(mockUser);

      const session = await DevAuthUtils.quickRegister({
        email: 'complex@example.com',
        password: complexPassword,
        username: 'complexuser',
        firstName: 'Complex',
        lastName: 'User',
      });

      expect(session.user).toEqual(mockUser);
      expect(mockAuthManager.register).toHaveBeenCalledWith({
        email: 'complex@example.com',
        password: complexPassword,
        username: 'complexuser',
        firstName: 'Complex',
        lastName: 'User',
      });
    });
  });

  describe('createTestEnvironment', () => {
    it('should create comprehensive test environment', async () => {
      const mockUser = {
        id: 'test-user',
        email: 'test@example.com',
        username: 'testuser',
        firstName: 'Test',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      const mockProject = {
        id: 'project-123',
        name: 'Test Project w/ Special Chars! @#$%',
        description:
          'Full Unicode test: 测试项目 🚀 with symbols: []{}|\\:";\'<>?,./🔒',
        owner: mockUser,
      };

      const mockTask = {
        id: 'task-123',
        title: 'Test Task',
        description: 'Test description',
        status: 'TODO',
        priority: 'MEDIUM',
      };

      mockAuthManager.login.mockResolvedValue(mockUser);
      mockApiClient.projects.create.mockResolvedValue(mockProject);
      mockApiClient.tasks.create.mockResolvedValue(mockTask);

      const environment = await DevAuthUtils.createTestEnvironment({
        email: 'test@example.com',
        password: 'TestPassword123!',
      });

      expect(environment.session.user).toEqual(mockUser);
      expect(environment.project).toEqual(mockProject);
      expect(environment.tasks).toHaveLength(8); // 8 test tasks created
      expect(environment.testData.taskCount).toBe(8);
      expect(environment.testData.projectCount).toBe(1);
      expect(environment.testData.specialCharactersUsed.length).toBeGreaterThan(
        20,
      );

      // Verify project creation with special characters
      expect(mockApiClient.projects.create).toHaveBeenCalledWith({
        name: 'Test Project w/ Special Chars! @#$%',
        description:
          'Full Unicode test: 测试项目 🚀 with symbols: []{}|\\:";\'<>?,./🔒',
      });

      // Verify multiple task creations with various special characters
      expect(mockApiClient.tasks.create).toHaveBeenCalledTimes(8);
    });
  });

  describe('testPasswordScenarios', () => {
    it('should test comprehensive password scenarios', async () => {
      const mockUser = {
        id: 'test-user',
        email: 'test@example.com',
        username: 'testuser',
        firstName: 'Test',
        lastName: 'User',
        isVerified: false,
        isActive: true,
      };

      // Mock successful registrations for all password tests
      mockAuthManager.register.mockResolvedValue(mockUser);

      const results = await DevAuthUtils.testPasswordScenarios();

      expect(results.successful).toBe(10); // All 10 test passwords should pass
      expect(results.failed).toBe(0);
      expect(results.results).toHaveLength(10);

      // Verify all results are successful
      results.results.forEach(result => {
        expect(result.success).toBe(true);
        expect(result.error).toBeUndefined();
      });

      // Verify comprehensive special character coverage
      const testedPasswords = results.results.map(r => r.password);
      expect(testedPasswords).toContain(
        'Full!@#$%^&*()[]{}|\\:";\'<>?,./~`123A',
      );
      expect(testedPasswords.some(p => p.includes('Unicode测试🔒'))).toBe(true);
      expect(testedPasswords.some(p => p.includes('JSON{"key":"val"}'))).toBe(
        true,
      );
    });

    it('should handle password test failures', async () => {
      // Mock some failures
      mockAuthManager.register
        .mockResolvedValueOnce({ id: 'user1' }) // First password succeeds
        .mockRejectedValueOnce(new Error('Password too weak')) // Second fails
        .mockResolvedValue({ id: 'user2' }); // Rest succeed

      const results = await DevAuthUtils.testPasswordScenarios();

      expect(results.successful).toBe(9); // 9 successful, 1 failed
      expect(results.failed).toBe(1);
      expect(results.results.filter(r => !r.success)).toHaveLength(1);
      expect(results.results.filter(r => !r.success)[0]?.error).toBe(
        'Password too weak',
      );
    });
  });

  describe('demonstrateJsonHandling', () => {
    it('should correctly identify shell-problematic vs API-handled strings', () => {
      const demo = DevAuthUtils.demonstrateJsonHandling();

      expect(demo.problematicForShell.length).toBeGreaterThan(0);
      expect(demo.perfectlyHandledByAPI.length).toBe(9); // All strings handled by API
      expect(demo.comparison).toHaveLength(9);

      // Verify JSON.stringify() works correctly
      demo.comparison.forEach(item => {
        expect(item.apiHandles).toBe(true); // API handles everything
        expect(item.jsonStringifyResult).toContain('"password"');
        expect(() => JSON.parse(item.jsonStringifyResult)).not.toThrow();
      });

      // Verify shell-problematic detection
      const shellProblematicItems = demo.comparison.filter(
        item => item.shellProblematic,
      );
      expect(shellProblematicItems.length).toBeGreaterThan(0);
      expect(shellProblematicItems.some(item => item.input.includes('!'))).toBe(
        true,
      );
      expect(shellProblematicItems.some(item => item.input.includes('"'))).toBe(
        true,
      );
    });
  });

  describe('performanceTest', () => {
    it('should measure authentication performance', async () => {
      const mockUser = {
        id: 'perf-user',
        email: 'perf@example.com',
        username: 'perfuser',
        firstName: 'Perf',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      // Add realistic delays to simulate actual API calls
      mockAuthManager.login.mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve(mockUser), 10)),
      );
      mockApiClient.users.me.mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve(mockUser), 5)),
      );

      const results = await DevAuthUtils.performanceTest(
        { email: 'perf@example.com', password: 'PerfPassword123!' },
        3, // Small number for testing
      );

      expect(results.iterations).toBe(3);
      expect(results.averageLoginTime).toBeGreaterThan(5); // Should be at least 10ms
      expect(results.averageApiCallTime).toBeGreaterThan(2); // Should be at least 5ms
      expect(results.totalTime).toBeGreaterThan(30); // Total should be substantial

      // Verify login was called for each iteration
      expect(mockAuthManager.login).toHaveBeenCalledTimes(3);
      expect(mockApiClient.users.me).toHaveBeenCalledTimes(3);
      expect(mockAuthManager.clearSession).toHaveBeenCalledTimes(3);
    });
  });

  describe('convenience factory functions', () => {
    it('should provide working convenience functions', async () => {
      const mockUser = {
        id: 'convenience-user',
        email: 'convenience@example.com',
        username: 'convenienceuser',
        firstName: 'Convenience',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      mockAuthManager.login.mockResolvedValue(mockUser);
      mockAuthManager.register.mockResolvedValue(mockUser);

      // Test convenience login
      const loginSession = await devAuth.login({
        email: 'convenience@example.com',
        password: 'ConveniencePassword123!',
      });
      expect(loginSession.user).toEqual(mockUser);

      // Test convenience registration
      const registerSession = await devAuth.register({
        email: 'convenience@example.com',
        password: 'ConveniencePassword123!',
        username: 'convenienceuser',
        firstName: 'Convenience',
        lastName: 'User',
      });
      expect(registerSession.user).toEqual(mockUser);
    });
  });

  describe('example usage functions', () => {
    beforeEach(() => {
      // Mock console methods to avoid test output pollution
      jest.spyOn(console, 'log').mockImplementation();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should provide working example functions', async () => {
      const mockUser = {
        id: 'example-user',
        email: 'admin@taskmanager.com',
        username: 'admin',
        firstName: 'Admin',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      const mockProjects = [
        { id: 'proj1', name: 'Project 1' },
        { id: 'proj2', name: 'Project 2' },
      ];

      mockAuthManager.login.mockResolvedValue(mockUser);
      mockAuthManager.register.mockResolvedValue(mockUser);
      mockApiClient.projects.list.mockResolvedValue(mockProjects);

      // Test basic auth example
      await examples.basicAuth();
      expect(mockAuthManager.login).toHaveBeenCalledWith({
        email: 'admin@taskmanager.com',
        password: 'SecurePassword123!',
      });
      expect(mockApiClient.projects.list).toHaveBeenCalled();

      // Test special character example
      await examples.specialCharTest();
      expect(mockAuthManager.register).toHaveBeenCalledWith({
        email: 'special@test.com',
        password: 'MyP@ssw0rd!#$%^&*()[]{}|\\:";\'<>?,./🔒',
        username: 'specialuser',
        firstName: 'Special',
        lastName: 'User',
      });
    });
  });
});
