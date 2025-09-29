/**
 * Token Persistence Service
 *
 * Provides secure token storage for development environments only.
 * Uses AES-256-GCM encryption and implements automatic expiry.
 *
 * Security considerations:
 * - Development-only by default (controlled by environment variable)
 * - Encrypted storage using Node.js crypto module
 * - Automatic cleanup of expired tokens (24 hours by default)
 * - Secure file permissions (0600 - user read/write only)
 *
 * @module TokenPersistenceService
 */

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { promisify } from 'util';
import { Injectable, Logger } from '@nestjs/common';

const fsWriteFile = promisify(fs.writeFile);
const fsReadFile = promisify(fs.readFile);
const fsUnlink = promisify(fs.unlink);
const fsMkdir = promisify(fs.mkdir);
const fsChmod = promisify(fs.chmod);
const fsStat = promisify(fs.stat);

/**
 * Stored token format with metadata
 */
export interface PersistedToken {
  /** Encrypted token data */
  encryptedData: string;
  /** Initialisation vector for decryption */
  iv: string;
  /** Authentication tag for GCM mode */
  authTag: string;
  /** Salt used for key derivation */
  salt: string;
  /** Token expiry timestamp (milliseconds) */
  expiresAt: number;
  /** When the token was persisted */
  createdAt: number;
  /** Environment the token was created in */
  environment: string;
  /** Application identifier */
  appId: string;
  /** Schema version for future compatibility */
  version: number;
}

/**
 * Token data to be encrypted
 */
export interface TokenData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  tokenType: string;
  userId?: string;
  email?: string;
  metadata?: Record<string, any>;
}

/**
 * Configuration options for token persistence
 */
export interface TokenPersistenceConfig {
  /** Enable token persistence (default: false in production) */
  enabled: boolean;
  /** Directory to store tokens */
  storageDir: string;
  /** Token expiry in milliseconds (default: 24 hours) */
  tokenExpiryMs: number;
  /** Encryption key source (env var name or static key for dev) */
  encryptionKeySource: string;
  /** Application identifier for token namespacing */
  appId: string;
  /** Enable debug logging */
  debug: boolean;
}

/**
 * Default configuration for token persistence
 */
const DEFAULT_CONFIG: TokenPersistenceConfig = {
  enabled:
    process.env.NODE_ENV === 'development' &&
    process.env.TASK_API_ENABLE_TOKEN_PERSISTENCE !== 'false',
  storageDir: path.join(os.homedir(), '.task-api', 'tokens'),
  tokenExpiryMs: 24 * 60 * 60 * 1000, // 24 hours
  encryptionKeySource: 'TASK_API_TOKEN_ENCRYPTION_KEY',
  appId: 'task-management-api',
  debug: process.env.DEBUG_TOKEN_PERSISTENCE === 'true',
};

/**
 * Token Persistence Service
 *
 * Provides secure storage of authentication tokens for development environments.
 * Not intended for production use.
 */
@Injectable()
export class TokenPersistenceService {
  private readonly logger = new Logger(TokenPersistenceService.name);
  private readonly config: TokenPersistenceConfig;
  private encryptionKey: Buffer | null = null;

  constructor(config: Partial<TokenPersistenceConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    if (this.config.enabled) {
      this.logger.warn(
        '⚠️  Token persistence is enabled. This should only be used in development environments.',
      );
      this.initialise();
    }
  }

  /**
   * Initialise the service and ensure storage directory exists
   */
  private async initialise(): Promise<void> {
    try {
      // Ensure storage directory exists with secure permissions
      await this.ensureStorageDirectory();

      // Derive encryption key
      this.encryptionKey = this.deriveEncryptionKey();

      // Clean up expired tokens
      await this.cleanupExpiredTokens();

      if (this.config.debug) {
        this.logger.debug(
          `Token persistence initialised at ${this.config.storageDir}`,
        );
      }
    } catch (error) {
      this.logger.error('Failed to initialise token persistence:', error);
      // Disable persistence if initialisation fails
      this.config.enabled = false;
    }
  }

  /**
   * Ensure storage directory exists with secure permissions
   */
  private async ensureStorageDirectory(): Promise<void> {
    if (!fs.existsSync(this.config.storageDir)) {
      await fsMkdir(this.config.storageDir, { recursive: true });
      // Set secure permissions (user read/write only)
      await fsChmod(this.config.storageDir, 0o700);
    }
  }

  /**
   * Derive encryption key from environment or generate for development
   */
  private deriveEncryptionKey(): Buffer {
    // Try to get key from environment
    const envKey = process.env[this.config.encryptionKeySource];
    if (envKey) {
      return crypto.createHash('sha256').update(envKey).digest();
    }

    // In development, use a deterministic key based on machine ID
    // This provides some protection while allowing persistence across restarts
    const machineId = os.hostname() + os.userInfo().username;
    const deterministicKey = crypto
      .createHash('sha256')
      .update(`${this.config.appId}-${machineId}-dev-token-key`)
      .digest();

    if (this.config.debug) {
      this.logger.debug('Using deterministic encryption key for development');
    }

    return deterministicKey;
  }

  /**
   * Check if token persistence is enabled
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Save a token securely
   *
   * @param identifier - Unique identifier for the token (e.g., user email or session ID)
   * @param tokenData - Token data to persist
   * @returns Success status
   */
  async saveToken(identifier: string, tokenData: TokenData): Promise<boolean> {
    if (!this.config.enabled || !this.encryptionKey) {
      return false;
    }

    try {
      // Generate encryption components
      const salt = crypto.randomBytes(64);
      const iv = crypto.randomBytes(16);

      // Derive key from master key and salt
      const key = crypto.pbkdf2Sync(
        this.encryptionKey,
        salt,
        100000,
        32,
        'sha256',
      );

      // Create cipher
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

      // Encrypt token data
      const jsonData = JSON.stringify(tokenData);
      let encryptedData = cipher.update(jsonData, 'utf8', 'hex');
      encryptedData += cipher.final('hex');

      // Get authentication tag
      const authTag = cipher.getAuthTag();

      // Create persisted token structure
      const persistedToken: PersistedToken = {
        encryptedData,
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        salt: salt.toString('hex'),
        expiresAt:
          tokenData.expiresAt || Date.now() + this.config.tokenExpiryMs,
        createdAt: Date.now(),
        environment: process.env.NODE_ENV || 'development',
        appId: this.config.appId,
        version: 1,
      };

      // Save to file with secure permissions
      const filename = this.getTokenFilename(identifier);
      await fsWriteFile(filename, JSON.stringify(persistedToken, null, 2));
      await fsChmod(filename, 0o600);

      if (this.config.debug) {
        this.logger.debug(`Token saved for ${identifier}`);
      }

      return true;
    } catch (error) {
      this.logger.error(`Failed to save token for ${identifier}:`, error);
      return false;
    }
  }

  /**
   * Load a previously saved token
   *
   * @param identifier - Unique identifier for the token
   * @returns Token data or null if not found/expired
   */
  async loadToken(identifier: string): Promise<TokenData | null> {
    if (!this.config.enabled || !this.encryptionKey) {
      return null;
    }

    try {
      const filename = this.getTokenFilename(identifier);

      // Check if file exists
      if (!fs.existsSync(filename)) {
        return null;
      }

      // Read and parse persisted token
      const fileContent = await fsReadFile(filename, 'utf8');
      const persistedToken: PersistedToken = JSON.parse(fileContent);

      // Check expiry
      if (persistedToken.expiresAt < Date.now()) {
        if (this.config.debug) {
          this.logger.debug(`Token for ${identifier} has expired`);
        }
        await this.deleteToken(identifier);
        return null;
      }

      // Check version compatibility
      if (persistedToken.version !== 1) {
        this.logger.warn(
          `Unsupported token version: ${persistedToken.version}`,
        );
        return null;
      }

      // Derive decryption key
      const salt = Buffer.from(persistedToken.salt, 'hex');
      const key = crypto.pbkdf2Sync(
        this.encryptionKey,
        salt,
        100000,
        32,
        'sha256',
      );

      // Create decipher
      const iv = Buffer.from(persistedToken.iv, 'hex');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);

      // Set authentication tag
      const authTag = Buffer.from(persistedToken.authTag, 'hex');
      decipher.setAuthTag(authTag);

      // Decrypt token data
      let decryptedData = decipher.update(
        persistedToken.encryptedData,
        'hex',
        'utf8',
      );
      decryptedData += decipher.final('utf8');

      const tokenData: TokenData = JSON.parse(decryptedData);

      if (this.config.debug) {
        this.logger.debug(`Token loaded for ${identifier}`);
      }

      return tokenData;
    } catch (error) {
      this.logger.error(`Failed to load token for ${identifier}:`, error);
      return null;
    }
  }

  /**
   * Delete a saved token
   *
   * @param identifier - Unique identifier for the token
   * @returns Success status
   */
  async deleteToken(identifier: string): Promise<boolean> {
    if (!this.config.enabled) {
      return false;
    }

    try {
      const filename = this.getTokenFilename(identifier);

      if (fs.existsSync(filename)) {
        await fsUnlink(filename);
        if (this.config.debug) {
          this.logger.debug(`Token deleted for ${identifier}`);
        }
        return true;
      }

      return false;
    } catch (error) {
      this.logger.error(`Failed to delete token for ${identifier}:`, error);
      return false;
    }
  }

  /**
   * List all stored tokens (identifiers only, not the actual tokens)
   *
   * @returns List of token identifiers
   */
  async listTokens(): Promise<string[]> {
    if (!this.config.enabled) {
      return [];
    }

    try {
      const files = fs.readdirSync(this.config.storageDir);
      const tokenFiles = files.filter(f => f.endsWith('.token.json'));

      return tokenFiles.map(f => f.replace('.token.json', ''));
    } catch (error) {
      this.logger.error('Failed to list tokens:', error);
      return [];
    }
  }

  /**
   * Clean up expired tokens
   */
  async cleanupExpiredTokens(): Promise<number> {
    if (!this.config.enabled) {
      return 0;
    }

    try {
      const identifiers = await this.listTokens();
      let cleaned = 0;

      for (const identifier of identifiers) {
        const filename = this.getTokenFilename(identifier);
        try {
          const content = await fsReadFile(filename, 'utf8');
          const token: PersistedToken = JSON.parse(content);

          if (token.expiresAt < Date.now()) {
            await fsUnlink(filename);
            cleaned++;
            if (this.config.debug) {
              this.logger.debug(`Cleaned up expired token: ${identifier}`);
            }
          }
        } catch (error) {
          // Invalid token file, remove it
          await fsUnlink(filename);
          cleaned++;
        }
      }

      if (cleaned > 0) {
        this.logger.log(`Cleaned up ${cleaned} expired token(s)`);
      }

      return cleaned;
    } catch (error) {
      this.logger.error('Failed to cleanup expired tokens:', error);
      return 0;
    }
  }

  /**
   * Clear all stored tokens
   */
  async clearAllTokens(): Promise<boolean> {
    if (!this.config.enabled) {
      return false;
    }

    try {
      const identifiers = await this.listTokens();

      for (const identifier of identifiers) {
        await this.deleteToken(identifier);
      }

      this.logger.log(`Cleared ${identifiers.length} token(s)`);
      return true;
    } catch (error) {
      this.logger.error('Failed to clear all tokens:', error);
      return false;
    }
  }

  /**
   * Get the filename for a token
   *
   * @param identifier - Token identifier
   * @returns Full path to token file
   */
  private getTokenFilename(identifier: string): string {
    // Sanitise identifier to prevent path traversal
    const safeIdentifier = identifier.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.config.storageDir, `${safeIdentifier}.token.json`);
  }

  /**
   * Validate a token without decrypting it
   *
   * @param identifier - Token identifier
   * @returns Validation result
   */
  async validateToken(identifier: string): Promise<{
    valid: boolean;
    expired?: boolean;
    createdAt?: Date;
    expiresAt?: Date;
    environment?: string;
  }> {
    if (!this.config.enabled) {
      return { valid: false };
    }

    try {
      const filename = this.getTokenFilename(identifier);

      if (!fs.existsSync(filename)) {
        return { valid: false };
      }

      const content = await fsReadFile(filename, 'utf8');
      const token: PersistedToken = JSON.parse(content);

      const expired = token.expiresAt < Date.now();

      return {
        valid: !expired,
        expired,
        createdAt: new Date(token.createdAt),
        expiresAt: new Date(token.expiresAt),
        environment: token.environment,
      };
    } catch (error) {
      this.logger.error(`Failed to validate token for ${identifier}:`, error);
      return { valid: false };
    }
  }
}
