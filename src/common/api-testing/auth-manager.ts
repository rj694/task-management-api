/**
 * Authentication Manager for API Testing
 *
 * Provides secure, type-safe token lifecycle management for development
 * and testing scenarios. Handles automatic token refresh and storage.
 *
 * Industry best practices:
 * - Secure token storage (memory-only, no filesystem persistence)
 * - Automatic token refresh before expiry
 * - Proper error handling with typed exceptions
 * - Clean session management and cleanup
 */

import { AuthResponseDto, LoginDto, RegisterDto } from '@modules/auth/dto';

/**
 * Authentication token with metadata
 */
export interface AuthToken {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: number;
  readonly tokenType: string;
  readonly issuedAt: number;
}

/**
 * User session information
 */
export interface UserSession {
  readonly id: string;
  readonly email: string;
  readonly username?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly isVerified: boolean;
  readonly isActive: boolean;
}

/**
 * Authentication manager state
 */
interface AuthState {
  token: AuthToken | null;
  user: UserSession | null;
  refreshPromise: Promise<AuthToken> | null;
}

/**
 * Configuration for auth manager
 */
export interface AuthManagerConfig {
  readonly baseUrl: string;
  readonly refreshThresholdSeconds: number;
  readonly maxRetries: number;
  readonly retryDelayMs: number;
}

/**
 * Default configuration following security best practices
 */
const DEFAULT_CONFIG: AuthManagerConfig = {
  baseUrl: 'http://localhost:3001',
  refreshThresholdSeconds: 300, // Refresh 5 minutes before expiry
  maxRetries: 3,
  retryDelayMs: 1000,
};

/**
 * Custom error types for better error handling
 */
export class AuthenticationError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly response?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class TokenExpiredError extends AuthenticationError {
  constructor() {
    super('Token has expired and cannot be refreshed');
    this.name = 'TokenExpiredError';
  }
}

/**
 * Secure authentication manager for API testing
 *
 * Handles token lifecycle, automatic refresh, and session management
 * following industry security best practices.
 *
 * @example
 * ```typescript
 * const authManager = new AuthManager();
 *
 * // Login and get token
 * await authManager.login({
 *   email: 'test@example.com',
 *   password: 'password123'
 * });
 *
 * // Get valid token (automatically refreshes if needed)
 * const token = await authManager.getValidToken();
 *
 * // Clear session when done
 * authManager.clearSession();
 * ```
 */
export class AuthManager {
  private readonly config: AuthManagerConfig;
  private state: AuthState = {
    token: null,
    user: null,
    refreshPromise: null,
  };

  constructor(config: Partial<AuthManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Authenticate with email and password
   */
  async login(credentials: LoginDto): Promise<UserSession> {
    try {
      const response = await this.makeRequest<AuthResponseDto>(
        'POST',
        '/api/v1/auth/login',
        {
          body: JSON.stringify(credentials),
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );

      this.updateState(response);
      return this.state.user!;
    } catch (error) {
      throw this.handleAuthError(error, 'Login failed');
    }
  }

  /**
   * Register new user account
   */
  async register(userData: RegisterDto): Promise<UserSession> {
    try {
      const response = await this.makeRequest<AuthResponseDto>(
        'POST',
        '/api/v1/auth/register',
        {
          body: JSON.stringify(userData),
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );

      this.updateState(response);
      return this.state.user!;
    } catch (error) {
      throw this.handleAuthError(error, 'Registration failed');
    }
  }

  /**
   * Get valid access token, refreshing if necessary
   */
  async getValidToken(): Promise<string> {
    if (!this.state.token) {
      throw new AuthenticationError(
        'No authentication token available. Please login first.',
      );
    }

    // If token is close to expiry, refresh it
    if (this.isTokenNearExpiry(this.state.token)) {
      await this.refreshToken();
    }

    return this.state.token.accessToken;
  }

  /**
   * Get current user session
   */
  getCurrentUser(): UserSession | null {
    return this.state.user;
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return this.state.token !== null && this.state.user !== null;
  }

  /**
   * Check if token is still valid (not expired)
   */
  isTokenValid(): boolean {
    if (!this.state.token) return false;
    return Date.now() < this.state.token.expiresAt * 1000;
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshToken(): Promise<AuthToken> {
    // Prevent concurrent refresh attempts
    if (this.state.refreshPromise) {
      return this.state.refreshPromise;
    }

    if (!this.state.token?.refreshToken) {
      throw new AuthenticationError('No refresh token available');
    }

    this.state.refreshPromise = this.performTokenRefresh();

    try {
      const newToken = await this.state.refreshPromise;
      return newToken;
    } finally {
      this.state.refreshPromise = null;
    }
  }

  /**
   * Logout and clear session
   *
   * Uses access token only approach which is more robust against token rotation
   * and follows industry best practices for logout operations.
   */
  async logout(): Promise<void> {
    if (!this.state.token) {
      return; // Already logged out
    }

    try {
      await this.makeRequest('POST', '/api/v1/auth/logout', {
        headers: {
          Authorization: `Bearer ${this.state.token.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}), // Empty body - use access token only approach
      });
    } catch (error) {
      // Log error but don't throw - we still want to clear local state
      console.warn('Logout API call failed:', error);
    } finally {
      this.clearSession();
    }
  }

  /**
   * Clear local session data
   */
  clearSession(): void {
    this.state = {
      token: null,
      user: null,
      refreshPromise: null,
    };
  }

  /**
   * Create authorization header value
   */
  getAuthorizationHeader(): string {
    if (!this.state.token) {
      throw new AuthenticationError('No authentication token available');
    }
    return `${this.state.token.tokenType} ${this.state.token.accessToken}`;
  }

  /**
   * Get curl-compatible authorization header
   * Useful for manual testing and script generation
   *
   * @returns Properly formatted header for curl commands
   * @example
   * ```bash
   * curl -H "Authorization: Bearer <token>" http://localhost:3001/api/v1/users/me
   * ```
   */
  getCurlAuthHeader(): string {
    return `"Authorization: ${this.getAuthorizationHeader()}"`;
  }

  /**
   * Generate a complete curl command with authentication
   * Useful for debugging and manual testing
   *
   * @param method HTTP method (GET, POST, etc.)
   * @param endpoint API endpoint path
   * @param options Additional curl options
   * @returns Complete curl command string
   */
  generateCurlCommand(
    method: string,
    endpoint: string,
    options: {
      data?: string;
      contentType?: string;
      additionalHeaders?: string[];
    } = {},
  ): string {
    const headers = [this.getCurlAuthHeader()];

    if (options.contentType) {
      headers.push(`"Content-Type: ${options.contentType}"`);
    }

    if (options.additionalHeaders) {
      headers.push(...options.additionalHeaders);
    }

    const headerFlags = headers.map(h => `-H ${h}`).join(' ');

    let curlCmd = `curl -X ${method.toUpperCase()} ${headerFlags}`;

    if (options.data) {
      curlCmd += ` -d '${options.data}'`;
    }

    curlCmd += ` ${this.config.baseUrl}${endpoint}`;

    return curlCmd;
  }

  /**
   * Validate token format to prevent common issues
   * Used internally and available for testing
   *
   * @param token Token string to validate
   * @returns Validation result with details
   */
  static validateTokenFormat(token: string): {
    isValid: boolean;
    error?: string;
    token?: string;
  } {
    if (!token || token.trim() === '') {
      return { isValid: false, error: 'Token is empty or null' };
    }

    // Check for whitespace issues first
    if (token !== token.trim()) {
      return {
        isValid: false,
        error: 'Token has leading or trailing whitespace',
      };
    }

    // Check for Bearer prefix (should not be present in token itself)
    if (token.toLowerCase().startsWith('bearer ')) {
      return {
        isValid: false,
        error:
          'Token should not include Bearer prefix - that goes in the header',
      };
    }

    // Check for common shell variable issues
    if (token.includes('$') || token.includes('`')) {
      return {
        isValid: false,
        error: 'Token contains shell variables or command substitution',
      };
    }

    // Basic JWT format validation
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => part === '')) {
      return {
        isValid: false,
        error:
          'Token does not have the correct JWT structure (3 parts separated by dots)',
      };
    }

    return { isValid: true, token: token.trim() };
  }

  /**
   * Internal method to perform token refresh
   */
  private async performTokenRefresh(): Promise<AuthToken> {
    const currentToken = this.state.token!;

    try {
      const response = await this.makeRequest<AuthResponseDto>(
        'POST',
        '/api/v1/auth/refresh',
        {
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            refreshToken: currentToken.refreshToken,
          }),
        },
      );

      this.updateState(response);
      return this.state.token!;
    } catch (error) {
      // If refresh fails, clear session
      this.clearSession();
      throw this.handleAuthError(error, 'Token refresh failed');
    }
  }

  /**
   * Check if token is near expiry
   */
  private isTokenNearExpiry(token: AuthToken): boolean {
    const now = Date.now() / 1000;
    return token.expiresAt - now < this.config.refreshThresholdSeconds;
  }

  /**
   * Update internal state with new auth response
   */
  private updateState(authResponse: AuthResponseDto): void {
    this.state.token = {
      accessToken: authResponse.accessToken,
      refreshToken: authResponse.refreshToken,
      expiresAt: authResponse.expiresAt,
      tokenType: authResponse.tokenType,
      issuedAt: Date.now() / 1000,
    };

    this.state.user = {
      id: authResponse.user.id,
      email: authResponse.user.email,
      username: authResponse.user.username,
      firstName: authResponse.user.firstName,
      lastName: authResponse.user.lastName,
      isVerified: authResponse.user.isVerified,
      isActive: authResponse.user.isActive,
    };
  }

  /**
   * Make HTTP request with proper error handling
   */
  private async makeRequest<T = unknown>(
    method: string,
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    const url = `${this.config.baseUrl}${path}`;

    let lastError: Error;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        const response = await fetch(url, {
          method,
          ...options,
        });

        if (!response.ok) {
          let errorData: Record<string, unknown>;
          try {
            errorData = (await response.json()) as Record<string, unknown>;
          } catch {
            errorData = {};
          }
          const errorMessage =
            typeof errorData === 'object' &&
            errorData !== null &&
            'message' in errorData &&
            typeof errorData.message === 'string'
              ? errorData.message
              : `HTTP ${response.status}: ${response.statusText}`;
          throw new AuthenticationError(
            errorMessage,
            response.status,
            errorData,
          );
        }

        return (await response.json()) as T;
      } catch (error) {
        lastError = error as Error;

        // Don't retry on authentication errors (4xx)
        if (
          error instanceof AuthenticationError &&
          error.statusCode &&
          error.statusCode < 500
        ) {
          throw error;
        }

        // If not the last attempt, wait before retrying
        if (attempt < this.config.maxRetries) {
          await this.delay(this.config.retryDelayMs * attempt);
        }
      }
    }

    throw lastError!;
  }

  /**
   * Handle and transform authentication errors
   */
  private handleAuthError(
    error: unknown,
    context: string,
  ): AuthenticationError {
    if (error instanceof AuthenticationError) {
      return error;
    }

    if (error instanceof Error) {
      return new AuthenticationError(`${context}: ${error.message}`);
    }

    return new AuthenticationError(`${context}: Unknown error occurred`);
  }

  /**
   * Delay utility for retry logic
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Singleton instance for convenient access
 */
let globalAuthManager: AuthManager | null = null;

/**
 * Get the global auth manager instance
 */
export function getAuthManager(
  config?: Partial<AuthManagerConfig>,
): AuthManager {
  if (!globalAuthManager) {
    globalAuthManager = new AuthManager(config);
  }
  return globalAuthManager;
}

/**
 * Reset the global auth manager instance
 */
export function resetAuthManager(): void {
  globalAuthManager?.clearSession();
  globalAuthManager = null;
}
