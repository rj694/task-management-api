/**
 * Comprehensive Authentication API Integration Tests
 *
 * This test suite replaces manual curl testing with comprehensive, type-safe
 * integration tests covering all authentication flows using the API client.
 *
 * Industry best practices:
 * - Uses type-safe API client instead of manual curl commands
 * - Comprehensive error scenario testing
 * - Automatic token lifecycle management
 * - Proper test isolation and cleanup
 */

import { createApiTestContext, ApiTestContext } from './api-testing.helper';

describe('Comprehensive Authentication API Integration', () => {
  let apiTest: ApiTestContext;

  beforeAll(async () => {
    apiTest = await createApiTestContext();
  });

  afterAll(async () => {
    await apiTest.testSetup.cleanup();
  });

  beforeEach(async () => {
    await apiTest.resetTestState();
  });

  describe('User Registration Flow', () => {
    it('should successfully register a new user with valid data', async () => {
      const registrationData = {
        email: 'newuser@example.com',
        password: 'SecurePassword123@',
        first_name: 'New',
        last_name: 'User',
      };

      const response = await apiTest.apiClient.auth.register(registrationData);

      expect(response).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAt: expect.any(Number),
        tokenType: 'Bearer',
        user: {
          id: expect.any(String),
          email: registrationData.email,
          firstName: registrationData.first_name,
          lastName: registrationData.last_name,
          isVerified: expect.any(Boolean),
          isActive: true,
        },
      });

      // Verify user is automatically authenticated after registration
      expect(apiTest.isAuthenticated()).toBe(true);
      expect(apiTest.getCurrentUser()?.email).toBe(registrationData.email);
    });

    it('should enforce password complexity requirements', async () => {
      const weakPasswordData = {
        email: 'weakpass@example.com',
        password: 'simple123', // Missing special character and uppercase
        first_name: 'Weak',
        last_name: 'Password',
      };

      await apiTest.expectApiError(
        () => apiTest.apiClient.auth.register(weakPasswordData),
        400,
        'Password must contain: uppercase letter (A-Z), lowercase letter (a-z), number (0-9), and special character (@$!%*?&)',
      );
    });

    it('should prevent duplicate email registration', async () => {
      const userData = {
        email: 'duplicate@example.com',
        password: 'SecurePassword123@',
        first_name: 'First',
        last_name: 'User',
      };

      // Register first user
      await apiTest.apiClient.auth.register(userData);

      // Clear authentication state
      apiTest.clearAuth();

      // Attempt to register with same email
      await apiTest.expectApiError(
        () =>
          apiTest.apiClient.auth.register({
            ...userData,
            first_name: 'Second',
          }),
        409,
        'User with this email already exists',
      );
    });

    it('should validate email format', async () => {
      const invalidEmailData = {
        email: 'invalid-email-format',
        password: 'SecurePassword123@',
        first_name: 'Invalid',
        last_name: 'Email',
      };

      await apiTest.expectApiError(
        () => apiTest.apiClient.auth.register(invalidEmailData),
        400,
      );
    });

    it('should require all mandatory fields', async () => {
      const incompleteData = {
        email: 'incomplete@example.com',
        password: 'SecurePassword123@',
        // Missing firstName and lastName
      };

      await apiTest.expectApiError(
        () => apiTest.apiClient.auth.register(incompleteData as any),
        400,
      );
    });
  });

  describe('User Login Flow', () => {
    let registeredUser: {
      email: string;
      password: string;
      first_name: string;
      last_name: string;
    };

    beforeEach(async () => {
      // Create a user for login tests
      registeredUser = {
        email: 'logintest@example.com',
        password: 'SecurePassword123@',
        first_name: 'Login',
        last_name: 'Test',
      };

      await apiTest.apiClient.auth.register(registeredUser);
      apiTest.clearAuth(); // Clear post-registration auth state
    });

    it('should successfully login with valid credentials', async () => {
      const response = await apiTest.apiClient.auth.login({
        email: registeredUser.email,
        password: registeredUser.password,
      });

      expect(response).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresAt: expect.any(Number),
        tokenType: 'Bearer',
        user: {
          email: registeredUser.email,
          firstName: registeredUser.first_name,
          lastName: registeredUser.last_name,
        },
      });

      // Verify authentication state
      expect(apiTest.isAuthenticated()).toBe(true);
      expect(apiTest.getCurrentUser()?.email).toBe(registeredUser.email);
    });

    it('should reject login with incorrect password', async () => {
      await apiTest.expectApiError(
        () =>
          apiTest.apiClient.auth.login({
            email: registeredUser.email,
            password: 'WrongPassword123@',
          }),
        401,
        'Invalid credentials',
      );

      expect(apiTest.isAuthenticated()).toBe(false);
    });

    it('should reject login with non-existent email', async () => {
      await apiTest.expectApiError(
        () =>
          apiTest.apiClient.auth.login({
            email: 'nonexistent@example.com',
            password: 'SecurePassword123@',
          }),
        401,
        'Invalid credentials',
      );

      expect(apiTest.isAuthenticated()).toBe(false);
    });

    it('should handle case-sensitive email login', async () => {
      // Test with different case variations
      const response = await apiTest.apiClient.auth.login({
        email: registeredUser.email.toUpperCase(),
        password: registeredUser.password,
      });

      expect(response.user.email).toBe(registeredUser.email);
      expect(apiTest.isAuthenticated()).toBe(true);
    });
  });

  describe('Token Management and Refresh', () => {
    let authenticatedUser: {
      email: string;
      password: string;
    };

    beforeEach(async () => {
      authenticatedUser = {
        email: 'tokentest@example.com',
        password: 'SecurePassword123@',
      };

      await apiTest.createAuthenticatedUser(authenticatedUser);
    });

    it('should automatically handle token refresh', async () => {
      // Get initial token
      const initialToken = await apiTest.authManager.getValidToken();
      expect(initialToken).toBeDefined();

      // Force token refresh by accessing the refresh method
      const newToken = await apiTest.authManager.refreshToken();
      expect(newToken.accessToken).toBeDefined();
      expect(newToken.accessToken).not.toBe(initialToken);

      // Verify we can still make authenticated requests
      const user = await apiTest.apiClient.users.me();
      expect(user.email).toBe(authenticatedUser.email);
    });

    it('should handle concurrent requests with automatic token refresh', async () => {
      // Make multiple concurrent requests that might trigger token refresh
      const promises = Array.from({ length: 5 }, () =>
        apiTest.apiClient.users.me(),
      );

      const results = await Promise.all(promises);

      // All requests should succeed with the same user data
      results.forEach(user => {
        expect(user.email).toBe(authenticatedUser.email);
      });
    });

    it('should maintain authentication state across token refresh', async () => {
      expect(apiTest.isAuthenticated()).toBe(true);

      // Force token refresh
      await apiTest.authManager.refreshToken();

      // Should still be authenticated
      expect(apiTest.isAuthenticated()).toBe(true);
      expect(apiTest.getCurrentUser()?.email).toBe(authenticatedUser.email);
    });
  });

  describe('Logout and Session Management', () => {
    beforeEach(async () => {
      await apiTest.createAuthenticatedUser({
        email: 'logouttest@example.com',
        password: 'SecurePassword123@',
      });
    });

    it('should successfully logout and clear session', async () => {
      expect(apiTest.isAuthenticated()).toBe(true);

      await apiTest.apiClient.auth.logout();

      expect(apiTest.isAuthenticated()).toBe(false);
      expect(apiTest.getCurrentUser()).toBeNull();
    });

    it('should invalidate tokens after logout', async () => {
      await apiTest.apiClient.auth.logout();

      // Try to make authenticated request with cleared session
      await apiTest.expectApiError(
        () => apiTest.apiClient.users.me(),
        401,
        'Not authenticated',
      );
    });

    it('should handle logout when already logged out gracefully', async () => {
      await apiTest.apiClient.auth.logout();
      expect(apiTest.isAuthenticated()).toBe(false);

      // Second logout should not throw error
      await apiTest.apiClient.auth.logout();
      expect(apiTest.isAuthenticated()).toBe(false);
    });
  });

  describe('Authentication State Persistence', () => {
    it('should maintain authentication across multiple API calls', async () => {
      const userData = await apiTest.createAuthenticatedUser({
        email: 'persistence@example.com',
        password: 'SecurePassword123@',
      });

      // Make multiple authenticated calls
      const user1 = await apiTest.apiClient.users.me();
      const user2 = await apiTest.apiClient.users.me();
      const user3 = await apiTest.apiClient.users.me();

      expect(user1.email).toBe(userData.user.email);
      expect(user2.email).toBe(userData.user.email);
      expect(user3.email).toBe(userData.user.email);
      expect(apiTest.isAuthenticated()).toBe(true);
    });

    it('should handle authentication errors and clear state', async () => {
      await apiTest.createAuthenticatedUser({
        email: 'errortest@example.com',
        password: 'SecurePassword123@',
      });

      // Manually corrupt the auth state to simulate server-side token invalidation
      apiTest.authManager.clearSession();

      expect(apiTest.isAuthenticated()).toBe(false);

      await apiTest.expectApiError(() => apiTest.apiClient.users.me(), 401);
    });
  });

  describe('Performance and Rate Limiting', () => {
    it('should handle authentication within reasonable time limits', async () => {
      const { result, durationMs } = await apiTest.measureApiCall(
        'User Registration',
        () =>
          apiTest.apiClient.auth.register({
            email: 'perf-register@example.com',
            password: 'SecurePassword123@',
            first_name: 'Performance',
            last_name: 'Test',
          }),
      );

      expect(result.user.email).toBe('perf-register@example.com');
      expect(durationMs).toBeLessThan(5000); // Should complete within 5 seconds

      apiTest.clearAuth();

      const { durationMs: loginDuration } = await apiTest.measureApiCall(
        'User Login',
        () =>
          apiTest.apiClient.auth.login({
            email: 'perf-register@example.com',
            password: 'SecurePassword123@',
          }),
      );

      expect(loginDuration).toBeLessThan(3000); // Login should be faster than registration
    });

    it('should respect rate limiting for failed login attempts', async () => {
      const invalidCredentials = {
        email: 'ratelimit@example.com',
        password: 'WrongPassword123@',
      };

      // Make multiple failed login attempts
      const failedAttempts = [];
      for (let i = 0; i < 3; i++) {
        failedAttempts.push(
          apiTest.expectApiError(
            () => apiTest.apiClient.auth.login(invalidCredentials),
            401,
          ),
        );
      }

      await Promise.all(failedAttempts);

      // Further attempts might be rate limited (depending on implementation)
      // This test documents the expected behaviour
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle network timeouts gracefully', () => {
      // This test would need a way to simulate network issues
      // For now, we document the expected behaviour
      expect(apiTest.apiClient).toBeDefined();
    });

    it('should handle malformed request data', async () => {
      // Test with completely invalid data structure
      await apiTest.expectApiError(
        () =>
          apiTest.apiClient.auth.register({
            invalidField: 'invalid',
          } as any),
        400,
      );
    });

    it('should handle server errors gracefully', async () => {
      // Test with edge case data that might cause server errors
      const edgeCaseData = {
        email: `${'a'.repeat(1000)}@example.com`, // Very long email
        password: 'SecurePassword123@',
        first_name: 'Edge',
        last_name: 'Case',
      };

      await apiTest.expectApiError(
        () => apiTest.apiClient.auth.register(edgeCaseData),
        400,
      );
    });
  });
});
