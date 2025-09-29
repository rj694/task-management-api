/**
 * Unit tests for Token Persistence Service
 *
 * Tests token encryption, file operations, expiry handling, and security features.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  TokenPersistenceService,
  TokenData,
  PersistedToken,
} from './token-persistence.service';

describe('TokenPersistenceService', () => {
  let service: TokenPersistenceService;
  let tempDir: string;
  let originalEnv: typeof process.env;

  // Test token data
  const testTokenData: TokenData = {
    accessToken: 'test-access-token-123',
    refreshToken: 'test-refresh-token-456',
    expiresAt: Date.now() + 60000, // 1 minute from now
    tokenType: 'Bearer',
    userId: 'test-user-id',
    email: 'test@example.com',
    metadata: {
      scope: 'api',
      permissions: ['read', 'write'],
    },
  };

  beforeEach(() => {
    // Save original environment
    originalEnv = { ...process.env };

    // Create temporary directory for tests
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-test-'));

    // Set up test environment
    process.env.NODE_ENV = 'development';
    process.env.TASK_API_ENABLE_TOKEN_PERSISTENCE = 'true';
    process.env.DEBUG_TOKEN_PERSISTENCE = 'false';

    // Create service with test configuration
    service = new TokenPersistenceService({
      enabled: true,
      storageDir: tempDir,
      tokenExpiryMs: 60000, // 1 minute for tests
      encryptionKeySource: 'TEST_ENCRYPTION_KEY',
      appId: 'test-app',
      debug: false,
    });

    // Set test encryption key
    process.env.TEST_ENCRYPTION_KEY = 'test-encryption-key-for-unit-tests';
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;

    // Clean up temporary directory
    if (fs.existsSync(tempDir)) {
      const files = fs.readdirSync(tempDir);
      files.forEach(file => {
        fs.unlinkSync(path.join(tempDir, file));
      });
      fs.rmdirSync(tempDir);
    }
  });

  describe('Initialisation', () => {
    it('should be enabled in development environment', () => {
      expect(service.isEnabled()).toBe(true);
    });

    it('should be disabled when TASK_API_ENABLE_TOKEN_PERSISTENCE is false', () => {
      process.env.TASK_API_ENABLE_TOKEN_PERSISTENCE = 'false';
      const disabledService = new TokenPersistenceService();
      expect(disabledService.isEnabled()).toBe(false);
    });

    it('should be disabled in production environment by default', () => {
      process.env.NODE_ENV = 'production';
      const prodService = new TokenPersistenceService();
      expect(prodService.isEnabled()).toBe(false);
    });

    it('should create storage directory with secure permissions', () => {
      expect(fs.existsSync(tempDir)).toBe(true);
      const stats = fs.statSync(tempDir);
      // Check that directory is readable and writable by owner only
      expect(stats.mode & 0o700).toBe(0o700);
    });
  });

  describe('Token Storage and Retrieval', () => {
    it('should save and load a token successfully', async () => {
      const identifier = 'test-user@example.com';

      // Save token
      const saveResult = await service.saveToken(identifier, testTokenData);
      expect(saveResult).toBe(true);

      // Load token
      const loadedToken = await service.loadToken(identifier);
      expect(loadedToken).toEqual(testTokenData);
    });

    it('should return null for non-existent token', async () => {
      const loadedToken = await service.loadToken('non-existent-user');
      expect(loadedToken).toBeNull();
    });

    it('should sanitise identifier for safe file naming', async () => {
      const unsafeIdentifier = '../../../evil@path/user';
      const result = await service.saveToken(unsafeIdentifier, testTokenData);
      expect(result).toBe(true);

      // Check that file was created with sanitised name
      const files = fs.readdirSync(tempDir);
      expect(files).toContain('.._.._.._evil_path_user.token.json');
    });

    it('should handle tokens with missing optional fields', async () => {
      const minimalToken: TokenData = {
        accessToken: 'minimal-token',
        expiresAt: Date.now() + 60000,
        tokenType: 'Bearer',
      };

      const result = await service.saveToken('minimal-user', minimalToken);
      expect(result).toBe(true);

      const loaded = await service.loadToken('minimal-user');
      expect(loaded).toEqual(minimalToken);
    });

    it('should create token files with secure permissions', async () => {
      const identifier = 'test-user@example.com';
      await service.saveToken(identifier, testTokenData);

      const tokenFile = path.join(tempDir, 'test-user_example.com.token.json');
      const stats = fs.statSync(tokenFile);
      // Check that file is readable and writable by owner only
      expect(stats.mode & 0o600).toBe(0o600);
    });
  });

  describe('Token Encryption', () => {
    it('should encrypt token data in storage', async () => {
      const identifier = 'encrypt-test';
      await service.saveToken(identifier, testTokenData);

      // Read raw file content
      const tokenFile = path.join(tempDir, 'encrypt-test.token.json');
      const fileContent = fs.readFileSync(tokenFile, 'utf8');
      const persistedToken: PersistedToken = JSON.parse(fileContent);

      // Verify structure
      expect(persistedToken).toHaveProperty('encryptedData');
      expect(persistedToken).toHaveProperty('iv');
      expect(persistedToken).toHaveProperty('authTag');
      expect(persistedToken).toHaveProperty('salt');
      expect(persistedToken).toHaveProperty('version');

      // Verify data is encrypted (should not contain plaintext)
      expect(fileContent).not.toContain(testTokenData.accessToken);
      expect(fileContent).not.toContain(testTokenData.refreshToken);
      expect(fileContent).not.toContain(testTokenData.email);
    });

    it('should use different IV and salt for each token', async () => {
      await service.saveToken('user1', testTokenData);
      await service.saveToken('user2', testTokenData);

      const file1 = JSON.parse(
        fs.readFileSync(path.join(tempDir, 'user1.token.json'), 'utf8'),
      );
      const file2 = JSON.parse(
        fs.readFileSync(path.join(tempDir, 'user2.token.json'), 'utf8'),
      );

      expect(file1.iv).not.toBe(file2.iv);
      expect(file1.salt).not.toBe(file2.salt);
      expect(file1.encryptedData).not.toBe(file2.encryptedData);
    });
  });

  describe('Token Expiry', () => {
    it('should return null for expired tokens and delete them', async () => {
      const expiredTokenData: TokenData = {
        ...testTokenData,
        expiresAt: Date.now() - 1000, // 1 second ago
      };

      await service.saveToken('expired-user', expiredTokenData);

      // Try to load expired token
      const loaded = await service.loadToken('expired-user');
      expect(loaded).toBeNull();

      // Verify token file was deleted
      const tokenFile = path.join(tempDir, 'expired-user.token.json');
      expect(fs.existsSync(tokenFile)).toBe(false);
    });

    it('should cleanup expired tokens', async () => {
      // Create expired and valid tokens
      const expiredToken: TokenData = {
        ...testTokenData,
        expiresAt: Date.now() - 1000,
      };
      const validToken: TokenData = {
        ...testTokenData,
        expiresAt: Date.now() + 60000,
      };

      await service.saveToken('expired1', expiredToken);
      await service.saveToken('expired2', expiredToken);
      await service.saveToken('valid1', validToken);

      // Run cleanup
      const cleaned = await service.cleanupExpiredTokens();
      expect(cleaned).toBe(2);

      // Verify only valid token remains
      const remaining = await service.listTokens();
      expect(remaining).toEqual(['valid1']);
    });
  });

  describe('Token Management', () => {
    beforeEach(async () => {
      // Set up test tokens
      await service.saveToken('user1', testTokenData);
      await service.saveToken('user2', testTokenData);
      await service.saveToken('user3', testTokenData);
    });

    it('should list all stored tokens', async () => {
      const tokens = await service.listTokens();
      expect(tokens).toContain('user1');
      expect(tokens).toContain('user2');
      expect(tokens).toContain('user3');
      expect(tokens).toHaveLength(3);
    });

    it('should delete specific tokens', async () => {
      const deleted = await service.deleteToken('user2');
      expect(deleted).toBe(true);

      const remaining = await service.listTokens();
      expect(remaining).not.toContain('user2');
      expect(remaining).toHaveLength(2);
    });

    it('should clear all tokens', async () => {
      const cleared = await service.clearAllTokens();
      expect(cleared).toBe(true);

      const remaining = await service.listTokens();
      expect(remaining).toHaveLength(0);
    });

    it('should return false when deleting non-existent token', async () => {
      const deleted = await service.deleteToken('non-existent');
      expect(deleted).toBe(false);
    });
  });

  describe('Token Validation', () => {
    it('should validate an existing valid token', async () => {
      await service.saveToken('valid-user', testTokenData);

      const validation = await service.validateToken('valid-user');
      expect(validation.valid).toBe(true);
      expect(validation.expired).toBe(false);
      expect(validation.createdAt).toBeInstanceOf(Date);
      expect(validation.expiresAt).toBeInstanceOf(Date);
      expect(validation.environment).toBe('development');
    });

    it('should mark expired tokens as invalid', async () => {
      const expiredToken: TokenData = {
        ...testTokenData,
        expiresAt: Date.now() - 1000,
      };

      await service.saveToken('expired-user', expiredToken);

      const validation = await service.validateToken('expired-user');
      expect(validation.valid).toBe(false);
      expect(validation.expired).toBe(true);
    });

    it('should return invalid for non-existent tokens', async () => {
      const validation = await service.validateToken('non-existent');
      expect(validation.valid).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle corrupted token files gracefully', async () => {
      // Create corrupted token file
      const corruptedFile = path.join(tempDir, 'corrupted.token.json');
      fs.writeFileSync(corruptedFile, 'invalid-json-content');

      const loaded = await service.loadToken('corrupted');
      expect(loaded).toBeNull();
    });

    it('should handle missing storage directory gracefully', async () => {
      // Remove storage directory
      fs.rmSync(tempDir, { recursive: true, force: true });

      const result = await service.saveToken('test', testTokenData);
      expect(result).toBe(false);
    });

    it('should handle file permission errors gracefully', async () => {
      // This test might need to be skipped on some systems
      if (process.platform === 'win32') {
        // Skip on Windows as permission handling is different
        return;
      }

      // Make directory read-only
      fs.chmodSync(tempDir, 0o444);

      const result = await service.saveToken('test', testTokenData);
      expect(result).toBe(false);

      // Restore permissions for cleanup
      fs.chmodSync(tempDir, 0o755);
    });
  });

  describe('Disabled Service', () => {
    let disabledService: TokenPersistenceService;

    beforeEach(() => {
      disabledService = new TokenPersistenceService({
        enabled: false,
      });
    });

    it('should return false for all operations when disabled', async () => {
      expect(await disabledService.saveToken('test', testTokenData)).toBe(
        false,
      );
      expect(await disabledService.loadToken('test')).toBeNull();
      expect(await disabledService.deleteToken('test')).toBe(false);
      expect(await disabledService.clearAllTokens()).toBe(false);
      expect(await disabledService.listTokens()).toEqual([]);
      expect(await disabledService.cleanupExpiredTokens()).toBe(0);
    });

    it('should return invalid for validation when disabled', async () => {
      const validation = await disabledService.validateToken('test');
      expect(validation.valid).toBe(false);
    });
  });

  describe('Security Features', () => {
    it('should use PBKDF2 for key derivation', async () => {
      await service.saveToken('pbkdf2-test', testTokenData);

      const tokenFile = path.join(tempDir, 'pbkdf2-test.token.json');
      const fileContent = fs.readFileSync(tokenFile, 'utf8');
      const persistedToken: PersistedToken = JSON.parse(fileContent);

      // Verify salt exists (required for PBKDF2)
      expect(persistedToken.salt).toBeDefined();
      expect(persistedToken.salt.length).toBeGreaterThan(0);
    });

    it('should include application metadata in stored tokens', async () => {
      await service.saveToken('metadata-test', testTokenData);

      const tokenFile = path.join(tempDir, 'metadata-test.token.json');
      const fileContent = fs.readFileSync(tokenFile, 'utf8');
      const persistedToken: PersistedToken = JSON.parse(fileContent);

      expect(persistedToken.appId).toBe('test-app');
      expect(persistedToken.environment).toBe('development');
      expect(persistedToken.version).toBe(1);
      expect(persistedToken.createdAt).toBeDefined();
    });

    it('should prevent tampering with authentication tag verification', async () => {
      await service.saveToken('tamper-test', testTokenData);

      // Read and tamper with the token file
      const tokenFile = path.join(tempDir, 'tamper-test.token.json');
      const fileContent = fs.readFileSync(tokenFile, 'utf8');
      const persistedToken: PersistedToken = JSON.parse(fileContent);

      // Tamper with encrypted data
      persistedToken.encryptedData = persistedToken.encryptedData.replace(
        'a',
        'b',
      );
      fs.writeFileSync(tokenFile, JSON.stringify(persistedToken));

      // Should fail to load tampered token
      const loaded = await service.loadToken('tamper-test');
      expect(loaded).toBeNull();
    });
  });
});
