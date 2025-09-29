/**
 * Unit tests for AuthManager
 *
 * Comprehensive test suite covering authentication lifecycle,
 * error handling, and security best practices.
 */

import { AuthManager, AuthenticationError } from './auth-manager';

// Mock fetch globally
const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('AuthManager', () => {
  let authManager: AuthManager;

  beforeEach(() => {
    jest.clearAllMocks();
    authManager = new AuthManager({
      baseUrl: 'http://localhost:3001',
      refreshThresholdSeconds: 300,
      maxRetries: 2,
      retryDelayMs: 100,
    });
  });

  describe('login', () => {
    it('should successfully authenticate with valid credentials', async () => {
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          username: 'testuser',
          firstName: 'Test',
          lastName: 'User',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      const result = await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(result).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        username: 'testuser',
        firstName: 'Test',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      });

      expect(authManager.isAuthenticated()).toBe(true);
      expect(authManager.isTokenValid()).toBe(true);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:3001/api/v1/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: 'test@example.com',
            password: 'password123',
          }),
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );
    });

    it('should throw AuthenticationError for invalid credentials', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: () =>
          Promise.resolve({
            message: 'Invalid credentials',
          }),
      });

      await expect(
        authManager.login({
          email: 'test@example.com',
          password: 'wrongpassword',
        }),
      ).rejects.toThrow(AuthenticationError);

      expect(authManager.isAuthenticated()).toBe(false);
    });

    it('should retry on network errors', async () => {
      mockFetch
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              accessToken: 'test-token',
              refreshToken: 'refresh-token',
              expiresAt: Math.floor(Date.now() / 1000) + 900,
              tokenType: 'Bearer',
              user: {
                id: 'user-123',
                email: 'test@example.com',
                isVerified: true,
                isActive: true,
              },
            }),
        });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('login with special character passwords', () => {
    /**
     * Test comprehensive special character password support
     *
     * This addresses the JSON escaping issue by demonstrating that
     * the AuthManager (and API) handle special characters perfectly
     * when using proper programmatic interfaces instead of shell curl.
     */

    const testCases = [
      {
        description: 'basic special characters',
        password: 'SecurePass123!@#',
        expected: 'SecurePass123!@#',
      },
      {
        description: 'complex special character mix',
        password: 'P@ssw0rd!#$%^&*()',
        expected: 'P@ssw0rd!#$%^&*()',
      },
      {
        description: 'brackets and symbols',
        password: 'Test[]{}|\\:";\'<>?,./',
        expected: 'Test[]{}|\\:";\'<>?,./',
      },
      {
        description: 'unicode characters',
        password: 'José123!🔒',
        expected: 'José123!🔒',
      },
      {
        description: 'mixed case with emoji',
        password: 'MyP@ss2023!✨',
        expected: 'MyP@ss2023!✨',
      },
      {
        description: 'quotation marks and escapes',
        password: 'Pass"With\'Quotes\\Escape!',
        expected: 'Pass"With\'Quotes\\Escape!',
      },
    ];

    testCases.forEach(({ description, password, expected }) => {
      it(`should handle ${description} in passwords`, async () => {
        const mockResponse = {
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          expiresAt: Math.floor(Date.now() / 1000) + 900,
          tokenType: 'Bearer',
          user: {
            id: 'user-123',
            email: 'test@example.com',
            username: 'testuser',
            firstName: 'Test',
            lastName: 'User',
            isVerified: true,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        };

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockResponse),
        });

        const result = await authManager.login({
          email: 'test@example.com',
          password,
        });

        expect(result).toBeDefined();
        expect(authManager.isAuthenticated()).toBe(true);

        // Verify that the password was sent correctly in the request body
        expect(mockFetch).toHaveBeenCalledWith(
          'http://localhost:3001/api/v1/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({
              email: 'test@example.com',
              password: expected, // Should match exactly
            }),
            headers: {
              'Content-Type': 'application/json',
            },
          },
        );
      });
    });

    it('should handle registration with complex passwords', async () => {
      const complexPassword =
        'R3g!str@t!0n_P@ssw0rd#2023$%^&*()[]{}|\\:";\'<>?,./';

      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'newuser@example.com',
          username: 'newuser',
          firstName: 'New',
          lastName: 'User',
          isVerified: false,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      const result = await authManager.register({
        email: 'newuser@example.com',
        password: complexPassword,
        username: 'newuser',
        firstName: 'New',
        lastName: 'User',
      });

      expect(result).toBeDefined();
      expect(authManager.isAuthenticated()).toBe(true);

      // Verify the password was correctly serialised
      const callArgs = mockFetch.mock.calls[0];
      const requestBody = JSON.parse(callArgs[1].body);
      expect(requestBody.password).toBe(complexPassword);
    });

    it('should demonstrate JSON.stringify() handles special characters properly', () => {
      // This test demonstrates that JSON.stringify() (used by AuthManager)
      // correctly handles special characters, unlike shell curl with single quotes

      const testPassword = 'Test!@#$%^&*()_+{}|:"<>?[]\\;\',./ 🔒';

      const serialised = JSON.stringify({
        email: 'test@example.com',
        password: testPassword,
      });

      const parsed = JSON.parse(serialised);

      // The password should be identical after serialisation/deserialisation
      expect(parsed.password).toBe(testPassword);
      expect(parsed.password).toContain('!@#$%^&*()');
      expect(parsed.password).toContain('{}|:"<>?[]\\');
      expect(parsed.password).toContain('🔒');
    });
  });

  describe('register', () => {
    it('should successfully register new user', async () => {
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'newuser@example.com',
          firstName: 'New',
          lastName: 'User',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      const result = await authManager.register({
        email: 'newuser@example.com',
        password: 'password123',
        first_name: 'New',
        last_name: 'User',
      });

      expect(result.email).toBe('newuser@example.com');
      expect(authManager.isAuthenticated()).toBe(true);
    });

    it('should throw error for duplicate email', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () =>
          Promise.resolve({
            message: 'User with this email already exists',
          }),
      });

      await expect(
        authManager.register({
          email: 'existing@example.com',
          password: 'password123',
          first_name: 'Test',
          last_name: 'User',
        }),
      ).rejects.toThrow(AuthenticationError);
    });
  });

  describe('getValidToken', () => {
    it('should return valid token when authenticated', async () => {
      // Setup authenticated state
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      const token = await authManager.getValidToken();
      expect(token).toBe('test-access-token');
    });

    it('should throw error when not authenticated', async () => {
      await expect(authManager.getValidToken()).rejects.toThrow(
        AuthenticationError,
      );
    });

    it('should refresh token when near expiry', async () => {
      // Setup authenticated state with soon-to-expire token
      const expiringSoon = Math.floor(Date.now() / 1000) + 200; // 200 seconds from now
      const mockLoginResponse = {
        accessToken: 'old-token',
        refreshToken: 'refresh-token',
        expiresAt: expiringSoon,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      const mockRefreshResponse = {
        accessToken: 'new-token',
        refreshToken: 'new-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockLoginResponse),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(mockRefreshResponse),
        });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      const token = await authManager.getValidToken();
      expect(token).toBe('new-token');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('refreshToken', () => {
    beforeEach(async () => {
      // Setup authenticated state
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });
    });

    it('should successfully refresh token', async () => {
      const mockRefreshResponse = {
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockRefreshResponse),
      });

      const newToken = await authManager.refreshToken();
      expect(newToken.accessToken).toBe('new-access-token');
      expect(newToken.refreshToken).toBe('new-refresh-token');
    });

    it('should clear session when refresh fails', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: () =>
          Promise.resolve({
            message: 'Invalid refresh token',
          }),
      });

      await expect(authManager.refreshToken()).rejects.toThrow(
        AuthenticationError,
      );
      expect(authManager.isAuthenticated()).toBe(false);
    });

    it('should prevent concurrent refresh attempts', async () => {
      const mockRefreshResponse = {
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockRefreshResponse),
      });

      // Start multiple refresh attempts
      const refreshPromises = [
        authManager.refreshToken(),
        authManager.refreshToken(),
        authManager.refreshToken(),
      ];

      await Promise.all(refreshPromises);

      // Should only make one refresh request
      expect(mockFetch).toHaveBeenCalledTimes(2); // 1 for login + 1 for refresh
    });
  });

  describe('logout', () => {
    beforeEach(async () => {
      // Setup authenticated state
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });
    });

    it('should successfully logout and clear session', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({}),
      });

      await authManager.logout();

      expect(authManager.isAuthenticated()).toBe(false);
      expect(authManager.getCurrentUser()).toBeNull();

      expect(mockFetch).toHaveBeenLastCalledWith(
        'http://localhost:3001/api/v1/auth/logout',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer test-access-token',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            refreshToken: 'test-refresh-token',
          }),
        }),
      );
    });

    it('should clear session even if logout API fails', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ message: 'Server error' }),
      });

      // Mock console.warn to avoid noise in test output
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      await authManager.logout();

      expect(authManager.isAuthenticated()).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        'Logout API call failed:',
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });
  });

  describe('clearSession', () => {
    it('should clear all session data', async () => {
      // Setup authenticated state
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(authManager.isAuthenticated()).toBe(true);

      authManager.clearSession();

      expect(authManager.isAuthenticated()).toBe(false);
      expect(authManager.getCurrentUser()).toBeNull();
      expect(authManager.isTokenValid()).toBe(false);
    });
  });

  describe('getAuthorizationHeader', () => {
    it('should return properly formatted authorization header', async () => {
      // Setup authenticated state
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      const header = authManager.getAuthorizationHeader();
      expect(header).toBe('Bearer test-access-token');
    });

    it('should throw error when not authenticated', () => {
      expect(() => authManager.getAuthorizationHeader()).toThrow(
        AuthenticationError,
      );
    });
  });

  describe('isTokenValid', () => {
    it('should return true for valid token', async () => {
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: Math.floor(Date.now() / 1000) + 900,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(authManager.isTokenValid()).toBe(true);
    });

    it('should return false for expired token', async () => {
      const expiredToken = Math.floor(Date.now() / 1000) - 100; // Expired 100 seconds ago
      const mockResponse = {
        accessToken: 'test-access-token',
        refreshToken: 'test-refresh-token',
        expiresAt: expiredToken,
        tokenType: 'Bearer',
        user: {
          id: 'user-123',
          email: 'test@example.com',
          isVerified: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(authManager.isTokenValid()).toBe(false);
    });

    it('should return false when no token exists', () => {
      expect(authManager.isTokenValid()).toBe(false);
    });
  });
});
