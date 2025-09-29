/**
 * Development Token Cache
 *
 * Provides token persistence integration for the AuthManager during development.
 * Automatically saves and restores tokens to reduce repetitive authentication during testing.
 *
 * Features:
 * - Seamless integration with existing AuthManager
 * - Automatic token persistence and restoration
 * - Development-only activation (security first)
 * - Token refresh handling
 * - Session management for multiple users
 *
 * @module TokenCache
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  AuthManager,
  AuthManagerConfig,
  AuthToken,
  UserSession,
} from './auth-manager';
import {
  TokenPersistenceService,
  TokenData,
} from '../services/token-persistence.service';
import { RegisterDto } from '@modules/auth/dto';

/**
 * Enhanced configuration for development token caching
 */
export interface TokenCacheConfig extends AuthManagerConfig {
  /** Enable token caching (automatically disabled in production) */
  enableCache: boolean;
  /** Default session identifier for single-user testing */
  defaultSessionId: string;
  /** Auto-restore last session on startup */
  autoRestore: boolean;
  /** Automatically save tokens after authentication */
  autoSave: boolean;
}

/**
 * Session information for cached tokens
 */
export interface CachedSession {
  sessionId: string;
  user: UserSession;
  lastUsed: Date;
  environment: string;
}

/**
 * Default configuration for token caching
 */
const DEFAULT_CACHE_CONFIG: TokenCacheConfig = {
  baseUrl: 'http://localhost:3001',
  refreshThresholdSeconds: 300,
  maxRetries: 3,
  retryDelayMs: 1000,
  enableCache:
    process.env.NODE_ENV === 'development' &&
    process.env.TASK_API_DISABLE_TOKEN_CACHE !== 'true',
  defaultSessionId: 'default-dev-session',
  autoRestore: true,
  autoSave: true,
};

/**
 * Enhanced AuthManager with development token caching
 *
 * Extends the standard AuthManager to automatically persist and restore
 * authentication tokens during development, reducing the need for repeated
 * login operations during API testing.
 */
@Injectable()
export class AuthManagerWithCache extends AuthManager {
  private readonly logger = new Logger(AuthManagerWithCache.name);
  private readonly cacheConfig: TokenCacheConfig;
  private readonly tokenPersistence: TokenPersistenceService;
  private currentSessionId: string;

  constructor(config: Partial<TokenCacheConfig> = {}) {
    // Initialise base AuthManager
    super(config);

    this.cacheConfig = { ...DEFAULT_CACHE_CONFIG, ...config };
    this.currentSessionId = this.cacheConfig.defaultSessionId;

    // Initialise token persistence service
    this.tokenPersistence = new TokenPersistenceService({
      enabled: this.cacheConfig.enableCache,
      debug: config.enableCache,
    });

    if (this.cacheConfig.enableCache) {
      this.logger.log('🔧 Token caching enabled for development');

      // Auto-restore session if enabled
      if (this.cacheConfig.autoRestore) {
        this.restoreLastSession().catch(error => {
          this.logger.debug('Failed to restore last session:', error.message);
        });
      }
    }
  }

  /**
   * Enhanced login with automatic token caching
   */
  async login(credentials: {
    email: string;
    password: string;
  }): Promise<UserSession> {
    // Perform standard login
    const user = await super.login(credentials);

    // Auto-save token if caching is enabled
    if (this.cacheConfig.enableCache && this.cacheConfig.autoSave) {
      await this.saveCurrentSession(credentials.email);
    }

    return user;
  }

  /**
   * Enhanced register with automatic token caching
   */
  async register(userData: RegisterDto): Promise<UserSession> {
    // Perform standard registration
    const user = await super.register(userData);

    // Auto-save token if caching is enabled
    if (this.cacheConfig.enableCache && this.cacheConfig.autoSave) {
      await this.saveCurrentSession(userData.email);
    }

    return user;
  }

  /**
   * Enhanced logout with cache cleanup
   */
  async logout(): Promise<void> {
    // Clear cached session before logout
    if (this.cacheConfig.enableCache) {
      await this.clearCurrentSession();
    }

    // Perform standard logout
    await super.logout();
  }

  /**
   * Save current authentication session to cache
   *
   * @param sessionId - Unique identifier for the session (typically email)
   * @returns Success status
   */
  async saveCurrentSession(sessionId?: string): Promise<boolean> {
    if (!this.cacheConfig.enableCache) {
      return false;
    }

    const id = sessionId || this.currentSessionId;
    const user = this.getCurrentUser();

    if (!user || !this.isAuthenticated()) {
      this.logger.debug('No authenticated session to save');
      return false;
    }

    try {
      // Get current token via the protected method
      const token = this.getCurrentToken();
      if (!token) {
        this.logger.debug('No valid token to save');
        return false;
      }

      // Convert AuthToken to TokenData format
      const tokenData: TokenData = {
        accessToken: token.accessToken,
        refreshToken: token.refreshToken,
        expiresAt: token.expiresAt * 1000, // Convert to milliseconds
        tokenType: token.tokenType,
        userId: user.id,
        email: user.email,
        metadata: {
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          isVerified: user.isVerified,
          isActive: user.isActive,
          sessionId: id,
          savedAt: new Date().toISOString(),
        },
      };

      const saved = await this.tokenPersistence.saveToken(id, tokenData);

      if (saved) {
        this.currentSessionId = id;
        this.logger.log(`💾 Session saved for ${user.email}`);
      }

      return saved;
    } catch (error) {
      this.logger.error(`Failed to save session for ${id}:`, error);
      return false;
    }
  }

  /**
   * Restore an authentication session from cache
   *
   * @param sessionId - Session identifier to restore
   * @returns Success status and user information
   */
  async restoreSession(
    sessionId?: string,
  ): Promise<{ success: boolean; user?: UserSession }> {
    if (!this.cacheConfig.enableCache) {
      return { success: false };
    }

    const id = sessionId || this.currentSessionId;

    try {
      const tokenData = await this.tokenPersistence.loadToken(id);

      if (!tokenData) {
        this.logger.debug(`No cached session found for ${id}`);
        return { success: false };
      }

      // Validate token is not expired
      if (tokenData.expiresAt < Date.now()) {
        this.logger.debug(`Cached session for ${id} has expired`);
        await this.tokenPersistence.deleteToken(id);
        return { success: false };
      }

      // Restore token to AuthManager internal state
      const restored = this.restoreTokenToAuthManager(tokenData);

      if (restored) {
        this.currentSessionId = id;
        const user = this.getCurrentUser();
        this.logger.log(`🔄 Session restored for ${tokenData.email}`);
        return { success: true, user: user! };
      }

      return { success: false };
    } catch (error) {
      this.logger.error(`Failed to restore session for ${id}:`, error);
      return { success: false };
    }
  }

  /**
   * List all cached sessions
   *
   * @returns Array of cached session information
   */
  async listCachedSessions(): Promise<CachedSession[]> {
    if (!this.cacheConfig.enableCache) {
      return [];
    }

    try {
      const sessionIds = await this.tokenPersistence.listTokens();
      const sessions: CachedSession[] = [];

      for (const sessionId of sessionIds) {
        const validation = await this.tokenPersistence.validateToken(sessionId);

        if (validation.valid) {
          const tokenData = await this.tokenPersistence.loadToken(sessionId);

          if (tokenData && tokenData.metadata) {
            sessions.push({
              sessionId,
              user: {
                id: tokenData.userId || 'unknown',
                email: tokenData.email || 'unknown',
                username: tokenData.metadata.username,
                firstName: tokenData.metadata.firstName,
                lastName: tokenData.metadata.lastName,
                isVerified: tokenData.metadata.isVerified || false,
                isActive: tokenData.metadata.isActive || true,
              },
              lastUsed: new Date(
                tokenData.metadata.savedAt || validation.createdAt!,
              ),
              environment: validation.environment || 'unknown',
            });
          }
        }
      }

      // Sort by last used (most recent first)
      sessions.sort((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime());

      return sessions;
    } catch (error) {
      this.logger.error('Failed to list cached sessions:', error);
      return [];
    }
  }

  /**
   * Clear a specific cached session
   *
   * @param sessionId - Session to clear
   * @returns Success status
   */
  async clearCachedSession(sessionId: string): Promise<boolean> {
    if (!this.cacheConfig.enableCache) {
      return false;
    }

    try {
      const deleted = await this.tokenPersistence.deleteToken(sessionId);

      if (deleted) {
        this.logger.log(`🗑️  Cleared cached session: ${sessionId}`);

        // If this was the current session, clear it
        if (sessionId === this.currentSessionId) {
          this.clearSession();
        }
      }

      return deleted;
    } catch (error) {
      this.logger.error(`Failed to clear session ${sessionId}:`, error);
      return false;
    }
  }

  /**
   * Clear all cached sessions
   *
   * @returns Number of sessions cleared
   */
  async clearAllCachedSessions(): Promise<number> {
    if (!this.cacheConfig.enableCache) {
      return 0;
    }

    try {
      const sessions = await this.listCachedSessions();
      await this.tokenPersistence.clearAllTokens();

      // Clear current session
      this.clearSession();

      this.logger.log(`🗑️  Cleared ${sessions.length} cached session(s)`);
      return sessions.length;
    } catch (error) {
      this.logger.error('Failed to clear all sessions:', error);
      return 0;
    }
  }

  /**
   * Get current session identifier
   */
  getCurrentSessionId(): string {
    return this.currentSessionId;
  }

  /**
   * Set current session identifier
   */
  setCurrentSessionId(sessionId: string): void {
    this.currentSessionId = sessionId;
  }

  /**
   * Check if token caching is enabled
   */
  isCacheEnabled(): boolean {
    return this.cacheConfig.enableCache;
  }

  /**
   * Restore the most recently used session
   */
  private async restoreLastSession(): Promise<boolean> {
    const sessions = await this.listCachedSessions();

    if (sessions.length === 0) {
      return false;
    }

    const lastSession = sessions[0]; // Most recent
    if (!lastSession) {
      return false;
    }
    const result = await this.restoreSession(lastSession.sessionId);

    return result.success;
  }

  /**
   * Clear current session from cache
   */
  private async clearCurrentSession(): Promise<void> {
    if (this.currentSessionId) {
      await this.clearCachedSession(this.currentSessionId);
    }
  }

  /**
   * Get current token from AuthManager
   * This is a workaround since getValidToken is the public method
   */
  private getCurrentToken(): AuthToken | null {
    try {
      // We need to access the internal state to get full token data
      // This is a bit of a hack but necessary for the cache integration
      const state = (this as any).state as { token?: AuthToken | null };

      return state?.token || null;
    } catch {
      return null;
    }
  }

  /**
   * Restore token data back to AuthManager internal state
   * This requires accessing private methods/state
   */
  private restoreTokenToAuthManager(tokenData: TokenData): boolean {
    try {
      // Access internal state to restore token
      const state = (this as any).state as {
        token?: AuthToken | null;
        user?: UserSession | null;
      };

      if (!state) {
        return false;
      }

      // Restore token
      state.token = {
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken || '',
        expiresAt: Math.floor(tokenData.expiresAt / 1000), // Convert back to seconds
        tokenType: tokenData.tokenType,
        issuedAt: Date.now() / 1000,
      };

      // Restore user
      state.user = {
        id: tokenData.userId!,
        email: tokenData.email!,
        username: tokenData.metadata?.username,
        firstName: tokenData.metadata?.firstName,
        lastName: tokenData.metadata?.lastName,
        isVerified: tokenData.metadata?.isVerified || false,
        isActive: tokenData.metadata?.isActive || true,
      };

      return true;
    } catch (error) {
      this.logger.error('Failed to restore token to AuthManager:', error);
      return false;
    }
  }
}

/**
 * Factory function to create AuthManagerWithCache instance
 * Provides a convenient way to create cached auth managers
 */
export function createAuthManagerWithCache(
  config: Partial<TokenCacheConfig> = {},
): AuthManagerWithCache {
  return new AuthManagerWithCache(config);
}

/**
 * Utility class for managing development authentication sessions
 * Provides high-level operations for session management
 */
export class DevSessionManager {
  private readonly authManager: AuthManagerWithCache;
  private readonly logger = new Logger(DevSessionManager.name);

  constructor(config: Partial<TokenCacheConfig> = {}) {
    this.authManager = createAuthManagerWithCache(config);
  }

  /**
   * Quick login with session caching
   * If a cached session exists for the email, restore it instead of logging in
   */
  async quickLogin(email: string, password: string): Promise<UserSession> {
    // Try to restore existing session first
    const restore = await this.authManager.restoreSession(email);

    if (restore.success && restore.user) {
      this.logger.log(`🔄 Restored existing session for ${email}`);
      return restore.user;
    }

    // No cached session, perform login
    this.logger.log(`🔐 Performing fresh login for ${email}`);
    return await this.authManager.login({ email, password });
  }

  /**
   * Switch to a different user session
   */
  async switchSession(
    sessionId: string,
  ): Promise<{ success: boolean; user?: UserSession }> {
    return await this.authManager.restoreSession(sessionId);
  }

  /**
   * Get session management status
   */
  async getSessionStatus(): Promise<{
    cacheEnabled: boolean;
    currentSession: string | null;
    isAuthenticated: boolean;
    cachedSessions: CachedSession[];
  }> {
    const cachedSessions = await this.authManager.listCachedSessions();

    return {
      cacheEnabled: this.authManager.isCacheEnabled(),
      currentSession: this.authManager.isAuthenticated()
        ? this.authManager.getCurrentSessionId()
        : null,
      isAuthenticated: this.authManager.isAuthenticated(),
      cachedSessions,
    };
  }

  /**
   * Get the underlying AuthManager instance
   */
  getAuthManager(): AuthManagerWithCache {
    return this.authManager;
  }
}

// Export singleton for convenient access
export const devSessionManager = new DevSessionManager();
