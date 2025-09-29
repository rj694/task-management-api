#!/usr/bin/env node

/**
 * Token Manager CLI Utility
 *
 * Provides command-line interface for development token persistence.
 * Used by shell scripts and API helpers for session management.
 *
 * Features:
 * - Save/load/list/clear authentication tokens
 * - Cross-platform compatibility
 * - JSON output for script integration
 * - Secure token storage with encryption
 * - Development-only by design
 *
 * Usage:
 *   node scripts/token-manager.js save <session-id> <token>
 *   node scripts/token-manager.js load <session-id>
 *   node scripts/token-manager.js list
 *   node scripts/token-manager.js clear <session-id>
 *   node scripts/token-manager.js clear-all
 *   node scripts/token-manager.js validate <session-id>
 *   node scripts/token-manager.js status
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

// Configuration
const CONFIG = {
  storageDir: path.join(os.homedir(), '.task-api', 'tokens'),
  appId: 'task-management-api',
  tokenExpiryMs: 24 * 60 * 60 * 1000, // 24 hours
  encryptionKeySource: 'TASK_API_TOKEN_ENCRYPTION_KEY',
  enabled: process.env.NODE_ENV === 'development' &&
           process.env.TASK_API_ENABLE_TOKEN_PERSISTENCE !== 'false',
  debug: process.env.DEBUG_TOKEN_PERSISTENCE === 'true',
};

// ANSI colour codes
const colours = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

/**
 * Token storage format
 */
class TokenStorage {
  constructor() {
    this.ensureStorageDirectory();
    this.encryptionKey = this.deriveEncryptionKey();
  }

  /**
   * Ensure storage directory exists
   */
  ensureStorageDirectory() {
    if (!fs.existsSync(CONFIG.storageDir)) {
      fs.mkdirSync(CONFIG.storageDir, { recursive: true });
      fs.chmodSync(CONFIG.storageDir, 0o700); // User read/write/execute only
    }
  }

  /**
   * Derive encryption key
   */
  deriveEncryptionKey() {
    // Try environment variable first
    const envKey = process.env[CONFIG.encryptionKeySource];
    if (envKey) {
      return crypto.createHash('sha256').update(envKey).digest();
    }

    // Fallback to deterministic key for development
    const machineId = os.hostname() + os.userInfo().username;
    return crypto
      .createHash('sha256')
      .update(`${CONFIG.appId}-${machineId}-dev-token-key`)
      .digest();
  }

  /**
   * Get token file path
   */
  getTokenFilePath(sessionId) {
    const safeId = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(CONFIG.storageDir, `${safeId}.token.json`);
  }

  /**
   * Parse JWT token to extract basic information
   */
  parseJwtToken(token) {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) {
        return null;
      }

      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64').toString('utf8')
      );

      return {
        userId: payload.sub,
        email: payload.email,
        username: payload.username,
        expiresAt: payload.exp * 1000, // Convert to milliseconds
        issuedAt: payload.iat * 1000,
        audience: payload.aud,
        issuer: payload.iss,
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Save token to encrypted storage
   */
  async saveToken(sessionId, token) {
    try {
      // Parse token to extract metadata
      const tokenInfo = this.parseJwtToken(token);
      if (!tokenInfo) {
        throw new Error('Invalid JWT token format');
      }

      // Generate encryption components
      const salt = crypto.randomBytes(64);
      const iv = crypto.randomBytes(16);

      // Derive key
      const key = crypto.pbkdf2Sync(this.encryptionKey, salt, 100000, 32, 'sha256');

      // Create cipher
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

      // Prepare token data
      const tokenData = {
        accessToken: token,
        tokenType: 'Bearer',
        expiresAt: tokenInfo.expiresAt,
        userId: tokenInfo.userId,
        email: tokenInfo.email,
        username: tokenInfo.username,
        sessionId,
        savedAt: new Date().toISOString(),
      };

      // Encrypt
      const jsonData = JSON.stringify(tokenData);
      let encryptedData = cipher.update(jsonData, 'utf8', 'hex');
      encryptedData += cipher.final('hex');
      const authTag = cipher.getAuthTag();

      // Create persisted token
      const persistedToken = {
        encryptedData,
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        salt: salt.toString('hex'),
        expiresAt: tokenInfo.expiresAt,
        createdAt: Date.now(),
        environment: process.env.NODE_ENV || 'development',
        appId: CONFIG.appId,
        version: 1,
      };

      // Save to file
      const filePath = this.getTokenFilePath(sessionId);
      fs.writeFileSync(filePath, JSON.stringify(persistedToken, null, 2));
      fs.chmodSync(filePath, 0o600); // User read/write only

      return true;
    } catch (error) {
      if (CONFIG.debug) {
        console.error('Save error:', error.message);
      }
      return false;
    }
  }

  /**
   * Load token from encrypted storage
   */
  async loadToken(sessionId) {
    try {
      const filePath = this.getTokenFilePath(sessionId);

      if (!fs.existsSync(filePath)) {
        return null;
      }

      // Read file
      const fileContent = fs.readFileSync(filePath, 'utf8');
      const persistedToken = JSON.parse(fileContent);

      // Check expiry
      if (persistedToken.expiresAt < Date.now()) {
        // Remove expired token
        fs.unlinkSync(filePath);
        return null;
      }

      // Derive decryption key
      const salt = Buffer.from(persistedToken.salt, 'hex');
      const key = crypto.pbkdf2Sync(this.encryptionKey, salt, 100000, 32, 'sha256');

      // Create decipher
      const iv = Buffer.from(persistedToken.iv, 'hex');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(Buffer.from(persistedToken.authTag, 'hex'));

      // Decrypt
      let decryptedData = decipher.update(persistedToken.encryptedData, 'hex', 'utf8');
      decryptedData += decipher.final('utf8');

      const tokenData = JSON.parse(decryptedData);
      return tokenData.accessToken;
    } catch (error) {
      if (CONFIG.debug) {
        console.error('Load error:', error.message);
      }
      return null;
    }
  }

  /**
   * List all stored tokens with metadata
   */
  async listTokens() {
    try {
      if (!fs.existsSync(CONFIG.storageDir)) {
        return [];
      }

      const files = fs.readdirSync(CONFIG.storageDir);
      const tokenFiles = files.filter(f => f.endsWith('.token.json'));
      const tokens = [];

      for (const file of tokenFiles) {
        try {
          const sessionId = file.replace('.token.json', '');
          const filePath = path.join(CONFIG.storageDir, file);
          const content = fs.readFileSync(filePath, 'utf8');
          const persistedToken = JSON.parse(content);

          const isExpired = persistedToken.expiresAt < Date.now();
          const createdAt = new Date(persistedToken.createdAt);
          const expiresAt = new Date(persistedToken.expiresAt);

          // If expired, clean it up
          if (isExpired) {
            fs.unlinkSync(filePath);
            continue;
          }

          tokens.push({
            sessionId,
            createdAt: createdAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
            environment: persistedToken.environment,
            version: persistedToken.version,
            valid: true,
          });
        } catch (error) {
          // Invalid token file, skip it
          if (CONFIG.debug) {
            console.error(`Invalid token file ${file}:`, error.message);
          }
        }
      }

      // Sort by creation date (newest first)
      tokens.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return tokens;
    } catch (error) {
      if (CONFIG.debug) {
        console.error('List error:', error.message);
      }
      return [];
    }
  }

  /**
   * Delete a specific token
   */
  async deleteToken(sessionId) {
    try {
      const filePath = this.getTokenFilePath(sessionId);

      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }

      return false;
    } catch (error) {
      if (CONFIG.debug) {
        console.error('Delete error:', error.message);
      }
      return false;
    }
  }

  /**
   * Clear all tokens
   */
  async clearAllTokens() {
    try {
      const tokens = await this.listTokens();
      let cleared = 0;

      if (fs.existsSync(CONFIG.storageDir)) {
        const files = fs.readdirSync(CONFIG.storageDir);
        const tokenFiles = files.filter(f => f.endsWith('.token.json'));

        for (const file of tokenFiles) {
          fs.unlinkSync(path.join(CONFIG.storageDir, file));
          cleared++;
        }
      }

      return cleared;
    } catch (error) {
      if (CONFIG.debug) {
        console.error('Clear all error:', error.message);
      }
      return 0;
    }
  }

  /**
   * Validate a token without loading it
   */
  async validateToken(sessionId) {
    try {
      const filePath = this.getTokenFilePath(sessionId);

      if (!fs.existsSync(filePath)) {
        return { valid: false, error: 'Token not found' };
      }

      const content = fs.readFileSync(filePath, 'utf8');
      const persistedToken = JSON.parse(content);

      const expired = persistedToken.expiresAt < Date.now();

      return {
        valid: !expired,
        expired,
        createdAt: new Date(persistedToken.createdAt).toISOString(),
        expiresAt: new Date(persistedToken.expiresAt).toISOString(),
        environment: persistedToken.environment,
        version: persistedToken.version,
      };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }
}

/**
 * CLI command handlers
 */
class TokenManagerCLI {
  constructor() {
    this.storage = new TokenStorage();
  }

  /**
   * Print formatted output
   */
  print(message, colour = 'reset') {
    const colourCode = colours[colour] || colours.reset;
    console.log(`${colourCode}${message}${colours.reset}`);
  }

  /**
   * Print JSON output for script consumption
   */
  printJson(data) {
    console.log(JSON.stringify(data, null, 2));
  }

  /**
   * Handle save command
   */
  async handleSave(sessionId, token) {
    if (!CONFIG.enabled) {
      this.print('❌ Token persistence is disabled', 'red');
      process.exit(1);
    }

    if (!sessionId || !token) {
      this.print('❌ Usage: save <session-id> <token>', 'red');
      process.exit(1);
    }

    const saved = await this.storage.saveToken(sessionId, token);

    if (saved) {
      this.print('✅ Token saved successfully', 'green');
      process.exit(0);
    } else {
      this.print('❌ Failed to save token', 'red');
      process.exit(1);
    }
  }

  /**
   * Handle load command
   */
  async handleLoad(sessionId) {
    if (!CONFIG.enabled) {
      process.exit(1);
    }

    if (!sessionId) {
      this.print('❌ Usage: load <session-id>', 'red');
      process.exit(1);
    }

    const token = await this.storage.loadToken(sessionId);

    if (token) {
      // Output just the token for shell script consumption
      console.log(token);
      process.exit(0);
    } else {
      process.exit(1);
    }
  }

  /**
   * Handle list command
   */
  async handleList(jsonOutput = false) {
    if (!CONFIG.enabled) {
      if (jsonOutput) {
        this.printJson([]);
      } else {
        this.print('❌ Token persistence is disabled', 'red');
      }
      process.exit(0);
    }

    const tokens = await this.storage.listTokens();

    if (jsonOutput) {
      this.printJson(tokens);
    } else {
      if (tokens.length === 0) {
        this.print('📭 No saved sessions found', 'yellow');
      } else {
        this.print(`📋 Found ${tokens.length} saved session(s):`, 'cyan');
        console.log('');

        tokens.forEach((token, index) => {
          const expiresIn = Math.round((new Date(token.expiresAt) - Date.now()) / (1000 * 60 * 60));
          this.print(`${index + 1}. ${token.sessionId}`, 'green');
          console.log(`   Created: ${new Date(token.createdAt).toLocaleString()}`);
          console.log(`   Expires: ${new Date(token.expiresAt).toLocaleString()} (in ${expiresIn}h)`);
          console.log(`   Environment: ${token.environment}`);
          console.log('');
        });
      }
    }

    process.exit(0);
  }

  /**
   * Handle clear command
   */
  async handleClear(sessionId) {
    if (!CONFIG.enabled) {
      this.print('❌ Token persistence is disabled', 'red');
      process.exit(1);
    }

    if (!sessionId) {
      this.print('❌ Usage: clear <session-id>', 'red');
      process.exit(1);
    }

    const deleted = await this.storage.deleteToken(sessionId);

    if (deleted) {
      this.print(`✅ Session '${sessionId}' cleared successfully`, 'green');
      process.exit(0);
    } else {
      this.print(`❌ Session '${sessionId}' not found`, 'yellow');
      process.exit(1);
    }
  }

  /**
   * Handle clear-all command
   */
  async handleClearAll() {
    if (!CONFIG.enabled) {
      this.print('❌ Token persistence is disabled', 'red');
      process.exit(1);
    }

    const cleared = await this.storage.clearAllTokens();

    if (cleared > 0) {
      this.print(`✅ Cleared ${cleared} session(s)`, 'green');
    } else {
      this.print('📭 No sessions to clear', 'yellow');
    }

    process.exit(0);
  }

  /**
   * Handle validate command
   */
  async handleValidate(sessionId) {
    if (!sessionId) {
      this.print('❌ Usage: validate <session-id>', 'red');
      process.exit(1);
    }

    const validation = await this.storage.validateToken(sessionId);

    this.printJson(validation);
    process.exit(validation.valid ? 0 : 1);
  }

  /**
   * Handle status command
   */
  async handleStatus() {
    const tokens = await this.storage.listTokens();

    const status = {
      enabled: CONFIG.enabled,
      storageDir: CONFIG.storageDir,
      totalSessions: tokens.length,
      environment: process.env.NODE_ENV || 'development',
      sessions: tokens,
    };

    this.printJson(status);
    process.exit(0);
  }

  /**
   * Show help information
   */
  showHelp() {
    this.print('🔧 Token Manager CLI', 'cyan');
    console.log('');
    this.print('USAGE:', 'yellow');
    console.log('  node scripts/token-manager.js <command> [arguments]');
    console.log('');
    this.print('COMMANDS:', 'yellow');
    console.log('  save <session-id> <token>    Save authentication token');
    console.log('  load <session-id>            Load authentication token');
    console.log('  list [--json]                List all saved sessions');
    console.log('  clear <session-id>           Clear specific session');
    console.log('  clear-all                    Clear all sessions');
    console.log('  validate <session-id>        Validate session (JSON output)');
    console.log('  status                       Show manager status (JSON output)');
    console.log('  help                         Show this help');
    console.log('');
    this.print('EXAMPLES:', 'yellow');
    console.log('  # Save current token');
    console.log('  node scripts/token-manager.js save admin-session $TOKEN');
    console.log('');
    console.log('  # Load saved token');
    console.log('  TOKEN=$(node scripts/token-manager.js load admin-session)');
    console.log('');
    console.log('  # List all sessions');
    console.log('  node scripts/token-manager.js list');
    console.log('');
    this.print('ENVIRONMENT:', 'yellow');
    console.log(`  Enabled: ${CONFIG.enabled}`);
    console.log(`  Storage: ${CONFIG.storageDir}`);
    console.log(`  Debug: ${CONFIG.debug}`);
  }

  /**
   * Main CLI entry point
   */
  async run(args) {
    const command = args[0];

    switch (command) {
      case 'save':
        await this.handleSave(args[1], args[2]);
        break;

      case 'load':
        await this.handleLoad(args[1]);
        break;

      case 'list':
        const jsonOutput = args.includes('--json');
        await this.handleList(jsonOutput);
        break;

      case 'clear':
        await this.handleClear(args[1]);
        break;

      case 'clear-all':
        await this.handleClearAll();
        break;

      case 'validate':
        await this.handleValidate(args[1]);
        break;

      case 'status':
        await this.handleStatus();
        break;

      case 'help':
      case '--help':
      case '-h':
        this.showHelp();
        break;

      default:
        this.print('❌ Unknown command. Use "help" for usage information.', 'red');
        process.exit(1);
    }
  }
}

// Main execution
if (require.main === module) {
  const cli = new TokenManagerCLI();
  const args = process.argv.slice(2);

  cli.run(args).catch(error => {
    if (CONFIG.debug) {
      console.error('Token Manager error:', error);
    }
    process.exit(1);
  });
}

module.exports = { TokenStorage, TokenManagerCLI, CONFIG };