/**
 * Unit tests for Token Cache
 *
 * Tests token caching functionality, session management, and integration with AuthManager.
 */

import {
  AuthManagerWithCache,
  DevSessionManager,
  createAuthManagerWithCache,
} from './token-cache';
import { TokenPersistenceService } from '../services/token-persistence.service';

// Mock the TokenPersistenceService
jest.mock('../services/token-persistence.service');

// Mock the base AuthManager
jest.mock('./auth-manager', () => ({
  AuthManager: class MockAuthManager {
    private readonly mockState: {
      token: any;
      user: any;
    } = {
      token: null,
      user: null,
    };

    login(credentials: any) {
      this.mockState.user = {
        id: 'test-user-id',
        email: credentials.email,
        username: 'testuser',
        first_name: 'Test',
        last_name: 'User',
        is_verified: true,
        is_active: true,
      };

      this.mockState.token = {
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        expiresAt: Math.floor((Date.now() + 60000) / 1000), // 1 minute from now
        tokenType: 'Bearer',
        issuedAt: Math.floor(Date.now() / 1000),
      };

      return this.mockState.user;
    }

    register(userData: any) {
      return this.login({ email: userData.email });
    }

    logout() {
      this.mockState.token = null;
      this.mockState.user = null;
    }

    getValidToken() {
      return this.mockState.token ? this.mockState.token.accessToken : null;
    }

    getCurrentUser() {
      return this.mockState.user;
    }

    isAuthenticated() {
      return this.mockState.token !== null && this.mockState.user !== null;
    }

    clearSession() {
      this.mockState.token = null;
      this.mockState.user = null;
    }

    // Expose state for testing
    get state() {
      return this.mockState;
    }
  },
}));

describe('AuthManagerWithCache', () => {
  let authManager: AuthManagerWithCache;
  let mockTokenPersistence: jest.Mocked<TokenPersistenceService>;
  let originalEnv: typeof process.env;

  beforeEach(() => {
    // Save original environment
    originalEnv = { ...process.env };

    // Set up test environment
    process.env.NODE_ENV = 'development';
    process.env.TASK_API_DISABLE_TOKEN_CACHE = 'false';

    // Create mock TokenPersistenceService
    mockTokenPersistence = {
      isEnabled: jest.fn().mockReturnValue(true),
      saveToken: jest.fn().mockResolvedValue(true),
      loadToken: jest.fn().mockResolvedValue(null),
      deleteToken: jest.fn().mockResolvedValue(true),
      listTokens: jest.fn().mockResolvedValue([]),
      validateToken: jest.fn().mockResolvedValue({ valid: true }),
      clearAllTokens: jest.fn().mockResolvedValue(true),
      cleanupExpiredTokens: jest.fn().mockResolvedValue(0),
    } as any;

    // Mock the TokenPersistenceService constructor
    (
      TokenPersistenceService as jest.MockedClass<
        typeof TokenPersistenceService
      >
    ).mockImplementation(() => mockTokenPersistence);

    // Create auth manager with caching enabled
    authManager = new AuthManagerWithCache({
      enableCache: true,
      autoRestore: false, // Disable auto-restore for tests
      autoSave: false, // Disable auto-save for controlled testing
    });
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  describe('Initialisation', () => {
    it('should enable caching in development environment', () => {
      expect(authManager.isCacheEnabled()).toBe(true);
    });

    it('should disable caching when TASK_API_DISABLE_TOKEN_CACHE is true', () => {
      process.env.TASK_API_DISABLE_TOKEN_CACHE = 'true';
      const disabledAuthManager = new AuthManagerWithCache();
      expect(disabledAuthManager.isCacheEnabled()).toBe(false);
    });

    it('should disable caching in production environment', () => {
      process.env.NODE_ENV = 'production';
      const prodAuthManager = new AuthManagerWithCache();
      expect(prodAuthManager.isCacheEnabled()).toBe(false);
    });
  });

  describe('Session Management', () => {
    beforeEach(async () => {
      // Log in to create a session
      await authManager.login({
        email: 'test@example.com',
        password: 'password123',
      });
    });

    it('should save current session', async () => {
      const saved = await authManager.saveCurrentSession('test-session');
      expect(saved).toBe(true);
      expect(mockTokenPersistence.saveToken).toHaveBeenCalledWith(
        'test-session',
        expect.objectContaining({
          accessToken: 'mock-access-token',
          refreshToken: 'mock-refresh-token',
          tokenType: 'Bearer',
          userId: 'test-user-id',
          email: 'test@example.com',
        }),
      );
    });

    it('should use current session ID if none provided', async () => {
      authManager.setCurrentSessionId('current-session');
      await authManager.saveCurrentSession();
      expect(mockTokenPersistence.saveToken).toHaveBeenCalledWith(
        'current-session',
        expect.any(Object),
      );
    });

    it('should not save session when not authenticated', async () => {
      authManager.clearSession();
      const saved = await authManager.saveCurrentSession();
      expect(saved).toBe(false);
      expect(mockTokenPersistence.saveToken).not.toHaveBeenCalled();
    });

    it('should restore session from cache', async () => {
      const mockTokenData = {
        accessToken: 'cached-access-token',
        refreshToken: 'cached-refresh-token',
        expiresAt: Date.now() + 60000,
        tokenType: 'Bearer',
        userId: 'cached-user-id',
        email: 'cached@example.com',
        metadata: {
          username: 'cacheduser',
          first_name: 'Cached',
          last_name: 'User',
          is_verified: true,
          is_active: true,
        },
      };

      mockTokenPersistence.loadToken.mockResolvedValue(mockTokenData);

      const result = await authManager.restoreSession('cached-session');
      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(mockTokenPersistence.loadToken).toHaveBeenCalledWith(
        'cached-session',
      );
    });

    it('should fail to restore expired session', async () => {
      const expiredTokenData = {
        accessToken: 'expired-token',
        expiresAt: Date.now() - 1000, // Expired 1 second ago
        tokenType: 'Bearer',
        userId: 'expired-user',
        email: 'expired@example.com',
        metadata: {},
      };

      mockTokenPersistence.loadToken.mockResolvedValue(expiredTokenData);

      const result = await authManager.restoreSession('expired-session');
      expect(result.success).toBe(false);
      expect(mockTokenPersistence.deleteToken).toHaveBeenCalledWith(
        'expired-session',
      );
    });

    it('should fail to restore non-existent session', async () => {
      mockTokenPersistence.loadToken.mockResolvedValue(null);

      const result = await authManager.restoreSession('non-existent');
      expect(result.success).toBe(false);
    });
  });

  describe('Cached Session Listing', () => {
    beforeEach(() => {
      mockTokenPersistence.listTokens.mockResolvedValue([
        'session1',
        'session2',
      ]);
      mockTokenPersistence.validateToken.mockResolvedValue({
        valid: true,
        createdAt: new Date(),
        environment: 'development',
      });
    });

    it('should list cached sessions', async () => {
      const mockTokenData = {
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        expiresAt: Date.now() + 60000,
        tokenType: 'Bearer',
        userId: 'test-user',
        email: 'test@example.com',
        metadata: {
          username: 'testuser',
          first_name: 'Test',
          last_name: 'User',
          is_verified: true,
          is_active: true,
          savedAt: new Date().toISOString(),
        },
      };

      mockTokenPersistence.loadToken.mockResolvedValue(mockTokenData);

      const sessions = await authManager.listCachedSessions();
      expect(sessions).toHaveLength(2);
      expect(sessions[0]).toMatchObject({
        sessionId: 'session1',
        user: expect.objectContaining({
          email: 'test@example.com',
          username: 'testuser',
        }),
      });
    });

    it('should sort sessions by last used', async () => {
      const oldDate = new Date(Date.now() - 60000).toISOString();
      const newDate = new Date().toISOString();

      mockTokenPersistence.loadToken
        .mockResolvedValueOnce({
          accessToken: 'token1',
          refreshToken: 'refresh1',
          expiresAt: Date.now() + 60000,
          tokenType: 'Bearer',
          userId: 'user1',
          email: 'user1@example.com',
          metadata: { savedAt: oldDate },
        })
        .mockResolvedValueOnce({
          accessToken: 'token2',
          refreshToken: 'refresh2',
          expiresAt: Date.now() + 60000,
          tokenType: 'Bearer',
          userId: 'user2',
          email: 'user2@example.com',
          metadata: { savedAt: newDate },
        });

      const sessions = await authManager.listCachedSessions();
      expect(sessions[0]?.user.email).toBe('user2@example.com'); // More recent first
      expect(sessions[1]?.user.email).toBe('user1@example.com');
    });

    it('should filter out invalid sessions', async () => {
      mockTokenPersistence.validateToken
        .mockResolvedValueOnce({ valid: true })
        .mockResolvedValueOnce({ valid: false });

      // Mock loadToken to return data for the valid session
      mockTokenPersistence.loadToken.mockResolvedValueOnce({
        accessToken: 'valid-token',
        refreshToken: 'valid-refresh',
        expiresAt: Date.now() + 60000,
        tokenType: 'Bearer',
        userId: 'valid-user',
        email: 'valid@example.com',
        metadata: {
          username: 'validuser',
          first_name: 'Valid',
          last_name: 'User',
          is_verified: true,
          is_active: true,
          savedAt: new Date().toISOString(),
        },
      });

      const sessions = await authManager.listCachedSessions();
      expect(sessions).toHaveLength(1);
    });
  });

  describe('Session Cleanup', () => {
    it('should clear specific cached session', async () => {
      const cleared = await authManager.clearCachedSession('test-session');
      expect(cleared).toBe(true);
      expect(mockTokenPersistence.deleteToken).toHaveBeenCalledWith(
        'test-session',
      );
    });

    it('should clear current session when clearing current session ID', async () => {
      authManager.setCurrentSessionId('current-session');
      jest.spyOn(authManager, 'clearSession');

      await authManager.clearCachedSession('current-session');
      expect(authManager.clearSession).toHaveBeenCalled();
    });

    it('should clear all cached sessions', async () => {
      mockTokenPersistence.listTokens.mockResolvedValue([
        'session1',
        'session2',
      ]);
      mockTokenPersistence.validateToken.mockResolvedValue({ valid: true });
      mockTokenPersistence.loadToken.mockResolvedValue({
        accessToken: 'test-token',
        refreshToken: 'test-refresh',
        expiresAt: Date.now() + 60000,
        tokenType: 'Bearer',
        userId: 'test',
        email: 'test@example.com',
        metadata: {},
      });

      const cleared = await authManager.clearAllCachedSessions();
      expect(cleared).toBe(2);
      expect(mockTokenPersistence.clearAllTokens).toHaveBeenCalled();
    });
  });

  describe('Enhanced Authentication', () => {
    it('should auto-save token after login', async () => {
      const autoSaveAuthManager = new AuthManagerWithCache({
        enableCache: true,
        autoSave: true,
      });

      await autoSaveAuthManager.login({
        email: 'autosave@example.com',
        password: 'password123',
      });

      expect(mockTokenPersistence.saveToken).toHaveBeenCalled();
    });

    it('should auto-save token after registration', async () => {
      const autoSaveAuthManager = new AuthManagerWithCache({
        enableCache: true,
        autoSave: true,
      });

      await autoSaveAuthManager.register({
        email: 'register@example.com',
        password: 'password123',
      });

      expect(mockTokenPersistence.saveToken).toHaveBeenCalled();
    });

    it('should clear cache on logout', async () => {
      authManager.setCurrentSessionId('logout-session');
      await authManager.logout();

      expect(mockTokenPersistence.deleteToken).toHaveBeenCalledWith(
        'logout-session',
      );
    });
  });

  describe('Disabled Cache Operations', () => {
    let disabledAuthManager: AuthManagerWithCache;

    beforeEach(() => {
      disabledAuthManager = new AuthManagerWithCache({
        enableCache: false,
      });
    });

    it('should return false for save operations when disabled', async () => {
      const saved = await disabledAuthManager.saveCurrentSession();
      expect(saved).toBe(false);
    });

    it('should return unsuccessful restore when disabled', async () => {
      const result = await disabledAuthManager.restoreSession('test');
      expect(result.success).toBe(false);
    });

    it('should return empty arrays when disabled', async () => {
      const sessions = await disabledAuthManager.listCachedSessions();
      expect(sessions).toEqual([]);
    });

    it('should return false for clear operations when disabled', async () => {
      const cleared = await disabledAuthManager.clearCachedSession('test');
      expect(cleared).toBe(false);

      const clearedAll = await disabledAuthManager.clearAllCachedSessions();
      expect(clearedAll).toBe(0);
    });
  });
});

describe('DevSessionManager', () => {
  let sessionManager: DevSessionManager;
  let mockAuthManager: any;

  beforeEach(() => {
    // Mock AuthManagerWithCache
    mockAuthManager = {
      restoreSession: jest.fn(),
      login: jest.fn(),
      isCacheEnabled: jest.fn().mockReturnValue(true),
      getCurrentSessionId: jest.fn().mockReturnValue('default-session'),
      isAuthenticated: jest.fn().mockReturnValue(true),
      listCachedSessions: jest.fn().mockResolvedValue([]),
    };

    // Mock the createAuthManagerWithCache function
    jest.doMock('./token-cache', () => ({
      ...jest.requireActual('./token-cache'),
      createAuthManagerWithCache: jest.fn().mockReturnValue(mockAuthManager),
    }));

    sessionManager = new DevSessionManager();
    (sessionManager as any).authManager = mockAuthManager;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Quick Login', () => {
    it('should restore existing session if available', async () => {
      const mockUser = {
        id: 'test-user',
        email: 'test@example.com',
        username: 'testuser',
        firstName: 'Test',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      mockAuthManager.restoreSession.mockResolvedValue({
        success: true,
        user: mockUser,
      });

      const user = await sessionManager.quickLogin(
        'test@example.com',
        'password123',
      );

      expect(user).toEqual(mockUser);
      expect(mockAuthManager.restoreSession).toHaveBeenCalledWith(
        'test@example.com',
      );
      expect(mockAuthManager.login).not.toHaveBeenCalled();
    });

    it('should perform fresh login if no cached session', async () => {
      const mockUser = {
        id: 'fresh-user',
        email: 'fresh@example.com',
        username: 'freshuser',
        firstName: 'Fresh',
        lastName: 'User',
        isVerified: true,
        isActive: true,
      };

      mockAuthManager.restoreSession.mockResolvedValue({ success: false });
      mockAuthManager.login.mockResolvedValue(mockUser);

      const user = await sessionManager.quickLogin(
        'fresh@example.com',
        'password123',
      );

      expect(user).toEqual(mockUser);
      expect(mockAuthManager.restoreSession).toHaveBeenCalledWith(
        'fresh@example.com',
      );
      expect(mockAuthManager.login).toHaveBeenCalledWith({
        email: 'fresh@example.com',
        password: 'password123',
      });
    });
  });

  describe('Session Status', () => {
    it('should return comprehensive session status', async () => {
      const mockSessions = [
        {
          sessionId: 'session1',
          user: { email: 'user1@example.com' },
          lastUsed: new Date(),
          environment: 'development',
        },
      ];

      mockAuthManager.listCachedSessions.mockResolvedValue(mockSessions);

      const status = await sessionManager.getSessionStatus();

      expect(status).toEqual({
        cacheEnabled: true,
        currentSession: 'default-session',
        isAuthenticated: true,
        cachedSessions: mockSessions,
      });
    });

    it('should return null for current session when not authenticated', async () => {
      mockAuthManager.isAuthenticated.mockReturnValue(false);

      const status = await sessionManager.getSessionStatus();

      expect(status.currentSession).toBeNull();
    });
  });

  describe('Session Switching', () => {
    it('should switch to different session', async () => {
      const mockResult = {
        success: true,
        user: { email: 'switched@example.com' },
      };
      mockAuthManager.restoreSession.mockResolvedValue(mockResult);

      const result = await sessionManager.switchSession('other-session');

      expect(result).toEqual(mockResult);
      expect(mockAuthManager.restoreSession).toHaveBeenCalledWith(
        'other-session',
      );
    });
  });
});

describe('createAuthManagerWithCache', () => {
  it('should create AuthManagerWithCache instance', () => {
    const authManager = createAuthManagerWithCache({
      enableCache: true,
      defaultSessionId: 'test-session',
    });

    expect(authManager).toBeInstanceOf(AuthManagerWithCache);
  });
});
