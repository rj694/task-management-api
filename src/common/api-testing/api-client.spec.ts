/**
 * Unit tests for ApiClient
 *
 * Comprehensive test suite covering all API endpoints,
 * authentication integration, and error handling.
 */

import { ApiClient, ApiError } from './api-client';

// Import AuthenticationError from actual module (not mocked)
const { AuthenticationError } = jest.requireActual('./auth-manager');

// Mock only AuthManager, not the entire module
import { AuthManager } from './auth-manager';
jest.mock('./auth-manager', () => ({
  ...jest.requireActual('./auth-manager'),
  AuthManager: jest.fn(),
}));
const MockedAuthManager = AuthManager as jest.MockedClass<typeof AuthManager>;

// Mock fetch globally
const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('ApiClient', () => {
  let apiClient: ApiClient;
  let mockAuthManager: jest.Mocked<AuthManager>;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    // Create mock auth manager instance
    mockAuthManager = {
      login: jest.fn(),
      register: jest.fn(),
      getValidToken: jest.fn(),
      getCurrentUser: jest.fn(),
      isAuthenticated: jest.fn(),
      refreshToken: jest.fn(),
      logout: jest.fn(),
      clearSession: jest.fn(),
      getAuthorizationHeader: jest.fn(),
      isTokenValid: jest.fn(),
    } as any;

    // Mock the AuthManager constructor to return our mock
    MockedAuthManager.mockImplementation(() => mockAuthManager);

    apiClient = new ApiClient({
      baseUrl: 'http://localhost:3001',
      timeout: 5000,
      retries: 2,
      debug: false,
    });

    // Replace the internal authManager with our mock
    (apiClient as any).authManager = mockAuthManager;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('authentication', () => {
    describe('login', () => {
      it('should delegate to auth manager and return auth response', async () => {
        const mockUser = {
          id: 'user-123',
          email: 'test@example.com',
          username: 'testuser',
          firstName: 'Test',
          lastName: 'User',
          isVerified: true,
          isActive: true,
        };

        const mockToken = 'test-access-token';
        const mockRefreshToken = 'test-refresh-token';
        const mockExpiresAt = Math.floor(Date.now() / 1000) + 900;

        mockAuthManager.login.mockResolvedValue(mockUser);
        mockAuthManager.getValidToken.mockResolvedValue(mockToken);

        // Mock the internal state access
        (mockAuthManager as any).state = {
          token: {
            refreshToken: mockRefreshToken,
            expiresAt: mockExpiresAt,
            tokenType: 'Bearer',
          },
        };

        const result = await apiClient.auth.login({
          email: 'test@example.com',
          password: 'password123',
        });

        expect(mockAuthManager.login).toHaveBeenCalledWith({
          email: 'test@example.com',
          password: 'password123',
        });

        expect(result).toEqual({
          accessToken: mockToken,
          refreshToken: mockRefreshToken,
          expiresAt: mockExpiresAt,
          tokenType: 'Bearer',
          user: expect.objectContaining({
            id: 'user-123',
            email: 'test@example.com',
            username: 'testuser',
          }),
        });
      });

      it('should propagate authentication errors', async () => {
        const error = new AuthenticationError('Invalid credentials', 401);
        mockAuthManager.login.mockRejectedValue(error);

        await expect(
          apiClient.auth.login({
            email: 'test@example.com',
            password: 'wrongpassword',
          }),
        ).rejects.toThrow(AuthenticationError);

        await expect(
          apiClient.auth.login({
            email: 'test@example.com',
            password: 'wrongpassword',
          }),
        ).rejects.toThrow('Invalid credentials');
      });
    });

    describe('register', () => {
      it('should delegate to auth manager and return auth response', async () => {
        const mockUser = {
          id: 'user-123',
          email: 'newuser@example.com',
          firstName: 'New',
          lastName: 'User',
          isVerified: true,
          isActive: true,
        };

        mockAuthManager.register.mockResolvedValue(mockUser);
        mockAuthManager.getValidToken.mockResolvedValue('test-token');

        // Mock the internal state access
        (mockAuthManager as any).state = {
          token: {
            refreshToken: 'refresh-token',
            expiresAt: Math.floor(Date.now() / 1000) + 900,
            tokenType: 'Bearer',
          },
        };

        const result = await apiClient.auth.register({
          email: 'newuser@example.com',
          password: 'password123',
          first_name: 'New',
          last_name: 'User',
        });

        expect(mockAuthManager.register).toHaveBeenCalledWith({
          email: 'newuser@example.com',
          password: 'password123',
          first_name: 'New',
          last_name: 'User',
        });

        expect(result.user.email).toBe('newuser@example.com');
      });
    });

    describe('utility methods', () => {
      it('should delegate isAuthenticated to auth manager', () => {
        mockAuthManager.isAuthenticated.mockReturnValue(true);
        expect(apiClient.auth.isAuthenticated()).toBe(true);
        expect(mockAuthManager.isAuthenticated).toHaveBeenCalled();
      });

      it('should delegate getCurrentUser to auth manager', () => {
        const mockUser = { id: 'user-123', email: 'test@example.com' };
        mockAuthManager.getCurrentUser.mockReturnValue(mockUser as any);

        expect(apiClient.auth.getCurrentUser()).toBe(mockUser);
        expect(mockAuthManager.getCurrentUser).toHaveBeenCalled();
      });
    });
  });

  describe('users endpoints', () => {
    beforeEach(() => {
      mockAuthManager.isAuthenticated.mockReturnValue(true);
      mockAuthManager.getAuthorizationHeader.mockReturnValue(
        'Bearer test-token',
      );
    });

    describe('me', () => {
      it('should fetch current user profile', async () => {
        const mockUser = {
          id: 'user-123',
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          isVerified: true,
          isActive: true,
          createdAt: new Date('2023-01-01T00:00:00Z'),
          updatedAt: new Date('2023-01-01T00:00:00Z'),
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockUser),
        });

        const result = await apiClient.users.me();

        expect(result).toEqual(mockUser);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/users/me',
          expect.objectContaining({
            method: 'GET',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
            }),
          }),
        );
      });
    });

    describe('updateMe', () => {
      it('should update current user profile', async () => {
        const updates = { firstName: 'Updated', lastName: 'Name' };
        const mockUpdatedUser = {
          id: 'user-123',
          email: 'test@example.com',
          first_name: 'Updated',
          last_name: 'Name',
          is_verified: true,
          is_active: true,
          createdAt: new Date('2023-01-01T00:00:00Z'),
          updatedAt: new Date('2023-01-02T00:00:00Z'),
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockUpdatedUser),
        });

        const result = await apiClient.users.updateMe(updates);

        expect(result).toEqual(mockUpdatedUser);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/users/me',
          expect.objectContaining({
            method: 'PATCH',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify(updates),
          }),
        );
      });
    });

    describe('search', () => {
      it('should search users with query parameter', async () => {
        const mockResponse = {
          users: [
            {
              id: 'user-123',
              email: 'test@example.com',
              first_name: 'Test',
              last_name: 'User',
              is_verified: true,
              is_active: true,
              createdAt: new Date('2023-01-01T00:00:00Z'),
              updatedAt: new Date('2023-01-01T00:00:00Z'),
            },
          ],
          totalCount: 1,
          hasNextPage: false,
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.users.search({ q: 'test' });

        expect(result).toEqual(mockResponse);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/users/search?q=test',
          expect.objectContaining({
            method: 'GET',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
            }),
          }),
        );
      });
    });
  });

  describe('projects endpoints', () => {
    beforeEach(() => {
      mockAuthManager.isAuthenticated.mockReturnValue(true);
      mockAuthManager.getAuthorizationHeader.mockReturnValue(
        'Bearer test-token',
      );
    });

    describe('create', () => {
      it('should create new project', async () => {
        const projectData = {
          name: 'Test Project',
          description: 'A test project',
          color: '#3b82f6',
        };

        const mockProject = {
          id: 'project-123',
          name: 'Test Project',
          description: 'A test project',
          color: '#3b82f6',
          isArchived: false,
          createdAt: new Date('2023-01-01T00:00:00Z'),
          updatedAt: new Date('2023-01-01T00:00:00Z'),
          owner: {
            id: 'user-123',
            email: 'test@example.com',
            first_name: 'Test',
            last_name: 'User',
          },
          taskCount: 0,
          memberCount: 1,
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockProject),
        });

        const result = await apiClient.projects.create(projectData);

        expect(result).toEqual(mockProject);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects',
          expect.objectContaining({
            method: 'POST',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify(projectData),
          }),
        );
      });
    });

    describe('list', () => {
      it('should list user projects', async () => {
        const mockProjects = [
          {
            id: 'project-123',
            name: 'Test Project',
            color: '#3b82f6',
          },
        ];

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockProjects),
        });

        const result = await apiClient.projects.list();

        expect(result).toEqual(mockProjects);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects',
          expect.objectContaining({
            method: 'GET',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
            }),
          }),
        );
      });
    });

    describe('addMember', () => {
      it('should add member to project', async () => {
        const mockMember = {
          id: 'member-123',
          userId: 'user-456',
          email: 'member@example.com',
          role: 'MEMBER',
          joinedAt: '2023-01-01T00:00:00Z',
          isOwner: false,
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockMember),
        });

        const result = await apiClient.projects.addMember('project-123', {
          userId: 'user-456',
          role: 'MEMBER',
        });

        expect(result).toEqual(mockMember);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects/project-123/members',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              userId: 'user-456',
              role: 'MEMBER',
            }),
          }),
        );
      });
    });
  });

  describe('tasks endpoints', () => {
    beforeEach(() => {
      mockAuthManager.isAuthenticated.mockReturnValue(true);
      mockAuthManager.getAuthorizationHeader.mockReturnValue(
        'Bearer test-token',
      );
    });

    describe('create', () => {
      it('should create task in project', async () => {
        const taskData = {
          title: 'Test Task',
          description: 'A test task',
          priority: 'HIGH' as const,
          status: 'TODO' as const,
        };

        const mockTask = {
          id: 'task-123',
          title: 'Test Task',
          description: 'A test task',
          status: 'TODO' as const,
          priority: 'HIGH' as const,
          position: 1,
          dueDate: null,
          completedAt: null,
          isArchived: false,
          createdAt: new Date('2023-01-01T00:00:00Z'),
          updatedAt: new Date('2023-01-01T00:00:00Z'),
          project: {
            id: 'project-123',
            name: 'Test Project',
            color: '#3b82f6',
          },
          assignee: null,
          creator: {
            id: 'user-123',
            email: 'test@example.com',
            first_name: 'Test',
            last_name: 'User',
          },
          commentCount: 0,
          tagCount: 0,
          parentId: null,
          subtaskCount: 0,
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockTask),
        });

        const result = await apiClient.tasks.create('project-123', taskData);

        expect(result).toEqual(mockTask);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects/project-123/tasks',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify(taskData),
          }),
        );
      });
    });

    describe('filter', () => {
      it('should filter tasks with query parameters', async () => {
        const mockResponse = {
          tasks: [],
          meta: {
            page: 1,
            limit: 20,
            total: 0,
            total_pages: 0,
            has_next: false,
            has_previous: false,
          },
          filters_applied: {
            status: ['TODO', 'IN_PROGRESS'],
          },
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.tasks.filter('project-123', {
          status: ['TODO', 'IN_PROGRESS'],
          priority: ['HIGH'],
          page: 1,
          limit: 20,
        });

        expect(result).toEqual(mockResponse);

        const expectedUrl =
          'http://localhost:3001/api/v1/projects/project-123/tasks/filter?status=TODO&status=IN_PROGRESS&priority=HIGH&page=1&limit=20';
        expect(mockFetch).toHaveBeenCalledWith(
          expectedUrl,
          expect.objectContaining({
            method: 'GET',
          }),
        );
      });
    });

    describe('addDependencies', () => {
      it('should add dependencies to task', async () => {
        const dependencyIds = ['task-456', 'task-789'];
        const mockDependencies = [
          {
            id: 'task-456',
            title: 'Dependency Task 1',
            status: 'COMPLETED' as const,
            priority: 'MEDIUM' as const,
          },
        ];

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockDependencies),
        });

        const result = await apiClient.tasks.addDependencies(
          'project-123',
          'task-123',
          dependencyIds,
        );

        expect(result).toEqual(mockDependencies);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects/project-123/tasks/task-123/dependencies',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              dependency_ids: dependencyIds,
            }),
          }),
        );
      });
    });

    describe('bulkUpdate', () => {
      it('should bulk update multiple tasks with correct structure', async () => {
        const updates = [
          {
            taskId: 'task-123',
            updateData: {
              status: 'IN_PROGRESS' as const,
              priority: 'HIGH' as const,
            },
          },
          {
            taskId: 'task-456',
            updateData: {
              title: 'Updated Task Title',
              status: 'COMPLETED' as const,
            },
          },
        ];

        const mockResponse = {
          totalProcessed: 2,
          successCount: 2,
          failureCount: 0,
          results: [
            { taskId: 'task-123', success: true },
            { taskId: 'task-456', success: true },
          ],
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.tasks.bulkUpdate('project-123', updates);

        expect(result).toEqual(mockResponse);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects/project-123/tasks/bulk',
          expect.objectContaining({
            method: 'PATCH',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify({ updates }),
          }),
        );
      });

      it('should handle partial success in bulk update', async () => {
        const updates = [
          {
            taskId: 'task-123',
            updateData: { status: 'COMPLETED' as const },
          },
          {
            taskId: 'invalid-task',
            updateData: { status: 'IN_PROGRESS' as const },
          },
        ];

        const mockResponse = {
          totalProcessed: 2,
          successCount: 1,
          failureCount: 1,
          results: [
            { taskId: 'task-123', success: true },
            { taskId: 'invalid-task', success: false, error: 'Task not found' },
          ],
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.tasks.bulkUpdate('project-123', updates);

        expect(result).toEqual(mockResponse);
        expect(result.successCount).toBe(1);
        expect(result.failureCount).toBe(1);
      });
    });

    describe('bulkDelete', () => {
      it('should bulk delete multiple tasks with correct structure', async () => {
        const taskIds = ['task-123', 'task-456', 'task-789'];

        const mockResponse = {
          totalProcessed: 3,
          successCount: 3,
          failureCount: 0,
          results: [
            { taskId: 'task-123', success: true },
            { taskId: 'task-456', success: true },
            { taskId: 'task-789', success: true },
          ],
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.tasks.bulkDelete('project-123', taskIds);

        expect(result).toEqual(mockResponse);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/projects/project-123/tasks/bulk',
          expect.objectContaining({
            method: 'DELETE',
            headers: expect.objectContaining({
              Authorization: 'Bearer test-token',
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify({ taskIds }),
          }),
        );
      });

      it('should handle partial success in bulk delete', async () => {
        const taskIds = ['task-123', 'invalid-task'];

        const mockResponse = {
          totalProcessed: 2,
          successCount: 1,
          failureCount: 1,
          results: [
            { taskId: 'task-123', success: true },
            { taskId: 'invalid-task', success: false, error: 'Task not found' },
          ],
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await apiClient.tasks.bulkDelete('project-123', taskIds);

        expect(result).toEqual(mockResponse);
        expect(result.successCount).toBe(1);
        expect(result.failureCount).toBe(1);
      });
    });
  });

  describe('health endpoints', () => {
    describe('basic', () => {
      it('should check basic health without authentication', async () => {
        const mockHealth = {
          status: 'UP',
          timestamp: '2023-01-01T00:00:00Z',
          uptime: 12345,
          environment: 'development',
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockHealth),
        });

        const result = await apiClient.health.basic();

        expect(result).toEqual(mockHealth);
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/health',
          expect.objectContaining({
            method: 'GET',
            headers: expect.not.objectContaining({
              Authorization: expect.any(String),
            }),
          }),
        );
      });
    });
  });

  describe('error handling', () => {
    beforeEach(() => {
      mockAuthManager.isAuthenticated.mockReturnValue(true);
      mockAuthManager.getAuthorizationHeader.mockReturnValue(
        'Bearer test-token',
      );
    });

    it('should throw ApiError for HTTP errors', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: () =>
          Promise.resolve({
            message: 'Resource not found',
          }),
      });

      await expect(apiClient.users.me()).rejects.toThrow(ApiError);
    });

    it('should retry on network errors', async () => {
      jest.useRealTimers(); // Use real timers for this test

      mockFetch
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ id: 'user-123' }),
        });

      const result = await apiClient.users.me();

      expect(result.id).toBe('user-123');
      expect(mockFetch).toHaveBeenCalledTimes(2);

      jest.useFakeTimers(); // Restore fake timers
    });

    it('should not retry on client errors (4xx)', async () => {
      // Ensure authentication is set up
      mockAuthManager.isAuthenticated.mockReturnValue(true);
      mockAuthManager.getAuthorizationHeader.mockReturnValue(
        'Bearer test-token',
      );

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: () =>
          Promise.resolve({
            message: 'Invalid request',
          }),
      });

      await expect(apiClient.users.me()).rejects.toThrow(ApiError);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should throw authentication error when not authenticated', async () => {
      mockAuthManager.isAuthenticated.mockReturnValue(false);

      await expect(apiClient.users.me()).rejects.toThrow(AuthenticationError);
      await expect(apiClient.users.me()).rejects.toThrow(
        'Not authenticated. Please login first.',
      );
    });
  });

  describe('utility methods', () => {
    it('should return the auth manager instance', () => {
      const authManager = apiClient.getAuthManager();
      expect(authManager).toBe(mockAuthManager);
    });

    it('should clear authentication state', () => {
      apiClient.clearAuth();
      expect(mockAuthManager.clearSession).toHaveBeenCalled();
    });
  });
});
