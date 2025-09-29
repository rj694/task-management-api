#!/usr/bin/env node

/**
 * API Helper Utility
 *
 * Cross-platform JSON escaping and API testing utility for the Task Management API.
 * Solves common JSON formatting and shell escaping issues encountered during development.
 *
 * Features:
 * - Automatic shell detection and appropriate JSON escaping
 * - Special character handling (exclamation marks, quotes, etc.)
 * - Cross-platform compatibility (Windows, macOS, Linux)
 * - Curl command generation with proper escaping
 * - Authentication token management integration
 * - Comprehensive error messages with solutions
 *
 * Usage:
 *   node scripts/api-helper.js --escape '{"email":"user@example.com","password":"SecurePass123!"}'
 *   node scripts/api-helper.js --curl-post /auth/login '{"email":"user@example.com","password":"SecurePass123!"}'
 *   node scripts/api-helper.js --test-json '{"password":"special!chars"}'
 */

const os = require('os');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ANSI colour codes for terminal output
const colours = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

/**
 * Shell detection and compatibility information
 */
class ShellDetector {
  constructor() {
    this.platform = os.platform();
    this.shell = this.detectShell();
  }

  /**
   * Detect the current shell environment
   * @returns {Object} Shell information with name, version, and capabilities
   */
  detectShell() {
    try {
      // Windows detection
      if (this.platform === 'win32') {
        const comSpec = process.env.COMSPEC || '';
        if (comSpec.includes('cmd.exe')) {
          return { name: 'cmd', type: 'windows', supportsDoubleQuotes: true, supportsEscaping: false };
        }
        if (process.env.PSModulePath) {
          return { name: 'powershell', type: 'windows', supportsDoubleQuotes: true, supportsEscaping: true };
        }
      }

      // Unix-like systems
      const shell = process.env.SHELL || '/bin/sh';
      const shellName = path.basename(shell);

      return {
        name: shellName,
        type: 'unix',
        path: shell,
        supportsDoubleQuotes: true,
        supportsEscaping: true,
      };
    } catch (error) {
      // Fallback to basic shell info
      return {
        name: 'unknown',
        type: this.platform === 'win32' ? 'windows' : 'unix',
        supportsDoubleQuotes: true,
        supportsEscaping: false,
      };
    }
  }

  /**
   * Get shell-specific information and capabilities
   * @returns {Object} Detailed shell information
   */
  getShellInfo() {
    return {
      platform: this.platform,
      shell: this.shell,
      isWindows: this.platform === 'win32',
      isUnix: this.platform !== 'win32',
      canEscapeJson: this.shell.supportsEscaping,
    };
  }
}

/**
 * JSON validation and formatting utilities
 */
class JsonValidator {
  /**
   * Validate JSON string and provide detailed error information
   * @param {string} jsonString - The JSON string to validate
   * @returns {Object} Validation result with success status and error details
   */
  static validate(jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      return {
        valid: true,
        parsed,
        originalLength: jsonString.length,
        formattedLength: JSON.stringify(parsed).length,
      };
    } catch (error) {
      const position = this.extractErrorPosition(error.message);
      const suggestion = this.getSuggestionForError(error.message, jsonString, position);
      const smartSuggestions = this.generateSmartSuggestions(error.message, jsonString, position);

      return {
        valid: false,
        error: error.message,
        position,
        suggestion,
        smartSuggestions,
        originalString: jsonString,
        problemArea: this.getProblematicArea(jsonString, position),
      };
    }
  }

  /**
   * Extract position information from JSON error messages
   * @param {string} errorMessage - The error message from JSON.parse
   * @returns {number|null} Position of the error, if available
   */
  static extractErrorPosition(errorMessage) {
    const positionMatch = errorMessage.match(/position (\d+)/i);
    return positionMatch ? parseInt(positionMatch[1], 10) : null;
  }

  /**
   * Get contextual area around the JSON parsing error
   * @param {string} jsonString - The original JSON string
   * @param {number|null} position - Position of the error
   * @returns {string} Snippet showing the problematic area
   */
  static getProblematicArea(jsonString, position) {
    if (!position || position < 0 || position >= jsonString.length) {
      return jsonString.substring(0, 50) + (jsonString.length > 50 ? '...' : '');
    }

    const start = Math.max(0, position - 20);
    const end = Math.min(jsonString.length, position + 20);
    const snippet = jsonString.substring(start, end);
    const relativePos = position - start;

    return snippet.substring(0, relativePos) +
           '>>>' +
           snippet.substring(relativePos, relativePos + 1) +
           '<<<' +
           snippet.substring(relativePos + 1);
  }

  /**
   * Provide intelligent suggestions for common JSON errors
   * @param {string} errorMessage - The error message
   * @param {string} jsonString - The original JSON string
   * @param {number|null} position - Error position
   * @returns {string} Helpful suggestion for fixing the error
   */
  static getSuggestionForError(errorMessage, jsonString, position) {
    const message = errorMessage.toLowerCase();

    if (message.includes('unexpected token') && jsonString.includes("'")) {
      return 'JSON requires double quotes (") not single quotes (\') around strings and property names';
    }

    if (message.includes('escaped character') || message.includes('bad escaped character')) {
      return 'Special characters like ! " \\ need proper escaping. Consider using JSON.stringify() to automatically escape';
    }

    if (message.includes('unexpected end')) {
      return 'JSON structure is incomplete. Check for missing closing braces } or brackets ]';
    }

    if (message.includes('trailing comma')) {
      return 'Remove trailing commas. JSON does not allow commas after the last property or array element';
    }

    if (position && position < jsonString.length) {
      const char = jsonString[position];
      return `Unexpected character '${char}' at position ${position}. Check JSON syntax around this area`;
    }

    return 'Validate JSON syntax using JSON.stringify() or an online JSON validator';
  }

  /**
   * Generate actionable solutions for JSON errors with copy-paste ready fixes
   * @param {string} errorMessage - The error message
   * @param {string} jsonString - The original JSON string
   * @param {number|null} position - Error position
   * @returns {Object} Comprehensive error analysis with solutions
   */
  static generateSmartSuggestions(errorMessage, jsonString, position) {
    const message = errorMessage.toLowerCase();
    const solutions = [];
    let fixedJson = null;
    let severity = 'error';

    // Single quotes error
    if (message.includes('unexpected token') && jsonString.includes("'")) {
      const fixed = jsonString.replace(/'/g, '"');
      solutions.push({
        type: 'fix',
        title: 'Replace single quotes with double quotes',
        description: 'JSON standard requires double quotes around strings and property names',
        action: 'Copy the corrected JSON below',
        fixedJson: fixed,
      });
      fixedJson = fixed;
      severity = 'warning';
    }

    // Escaped character issues
    if (message.includes('escaped character') || message.includes('bad escaped character')) {
      solutions.push({
        type: 'workaround',
        title: 'Use Node.js JSON.stringify() for automatic escaping',
        description: 'Let JavaScript handle the escaping automatically',
        action: 'Run this command',
        command: `node -e "console.log(JSON.stringify(${jsonString.replace(/'/g, '"')}))"`,
      });

      solutions.push({
        type: 'tool',
        title: 'Use the API helper escaping function',
        description: 'Our utility can handle special characters automatically',
        action: 'Run this command',
        command: `node scripts/api-helper.js --escape '${jsonString}'`,
      });

      solutions.push({
        type: 'shell',
        title: 'Use shell helper functions for API calls',
        description: 'Pre-built functions handle escaping automatically',
        action: 'Use these commands',
        commands: [
          'source scripts/test-api.sh',
          'api_login "your@email.com" "your!password"',
        ],
      });
    }

    // Trailing comma
    if (message.includes('trailing comma')) {
      const fixed = jsonString.replace(/,(\s*[}\]])/g, '$1');
      solutions.push({
        type: 'fix',
        title: 'Remove trailing commas',
        description: 'JSON does not allow commas after the last element',
        action: 'Use this corrected JSON',
        fixedJson: fixed,
      });
      fixedJson = fixed;
      severity = 'warning';
    }

    // Incomplete JSON
    if (message.includes('unexpected end')) {
      solutions.push({
        type: 'validation',
        title: 'Complete the JSON structure',
        description: 'The JSON appears to be cut off or missing closing brackets',
        action: 'Check for missing closing braces or brackets',
        hint: 'Count opening { and [ characters and ensure they have matching closing } and ]',
      });
    }

    // Unquoted property names
    if (message.includes('unexpected token') && /[a-zA-Z_$][a-zA-Z0-9_$]*\s*:/.test(jsonString)) {
      const fixed = jsonString.replace(/([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g, '"$1":');
      solutions.push({
        type: 'fix',
        title: 'Add quotes around property names',
        description: 'JSON requires property names to be strings in double quotes',
        action: 'Use this corrected JSON',
        fixedJson: fixed,
      });
      fixedJson = fixed;
      severity = 'warning';
    }

    return {
      severity,
      solutions,
      fixedJson,
      canAutoFix: fixedJson !== null,
      recommendedAction: solutions[0] || null,
    };
  }
}

/**
 * Template system for common API patterns
 */
class ApiTemplateEngine {
  /**
   * Get predefined templates for common API operations
   * @returns {Object} Collection of API templates
   */
  static getTemplates() {
    return {
      auth: {
        login: {
          name: 'User Login',
          description: 'Authenticate user with email and password',
          method: 'POST',
          endpoint: '/api/v1/auth/login',
          template: {
            email: 'user@example.com',
            password: 'SecurePassword123!',
          },
          examples: [
            { email: 'admin@taskmanager.com', password: 'SecurePassword123!' },
            { email: 'test@example.com', password: 'TestPass123!' },
          ],
        },
        register: {
          name: 'User Registration',
          description: 'Register a new user account',
          method: 'POST',
          endpoint: '/api/v1/auth/register',
          template: {
            email: 'newuser@example.com',
            username: 'newuser',
            password: 'SecurePassword123!',
            firstName: 'First',
            lastName: 'Last',
          },
          examples: [
            {
              email: 'john.doe@example.com',
              username: 'johndoe',
              password: 'JohnPass123!',
              firstName: 'John',
              lastName: 'Doe',
            },
          ],
        },
        logout: {
          name: 'User Logout',
          description: 'Logout current user and invalidate token',
          method: 'POST',
          endpoint: '/api/v1/auth/logout',
          template: {},
          requiresAuth: true,
        },
      },
      projects: {
        create: {
          name: 'Create Project',
          description: 'Create a new project',
          method: 'POST',
          endpoint: '/api/v1/projects',
          template: {
            name: 'My New Project',
            description: 'Project description with special chars!',
            color: '#3b82f6',
          },
          requiresAuth: true,
          examples: [
            {
              name: 'Frontend Development',
              description: 'React & TypeScript frontend',
              color: '#10b981',
            },
            {
              name: 'API Testing Project',
              description: 'Testing special characters: !@#$%^&*()',
              color: '#f59e0b',
            },
          ],
        },
        list: {
          name: 'List Projects',
          description: 'Get all user projects',
          method: 'GET',
          endpoint: '/api/v1/projects',
          template: {},
          requiresAuth: true,
        },
        update: {
          name: 'Update Project',
          description: 'Update project details',
          method: 'PATCH',
          endpoint: '/api/v1/projects/{projectId}',
          template: {
            name: 'Updated Project Name',
            description: 'Updated description',
          },
          requiresAuth: true,
          pathParams: ['projectId'],
        },
      },
      tasks: {
        create: {
          name: 'Create Task',
          description: 'Create a new task in a project',
          method: 'POST',
          endpoint: '/api/v1/projects/{projectId}/tasks',
          template: {
            title: 'New Task Title',
            description: 'Task description with special chars!',
            priority: 'MEDIUM',
            status: 'TODO',
          },
          requiresAuth: true,
          pathParams: ['projectId'],
          examples: [
            {
              title: 'Fix authentication bug!',
              description: 'Resolve login issues with special passwords',
              priority: 'HIGH',
            },
            {
              title: 'Update documentation',
              description: 'Add examples for "complex" scenarios',
              priority: 'LOW',
            },
          ],
        },
        list: {
          name: 'List Tasks',
          description: 'Get all tasks in a project',
          method: 'GET',
          endpoint: '/api/v1/projects/{projectId}/tasks',
          template: {},
          requiresAuth: true,
          pathParams: ['projectId'],
        },
        update: {
          name: 'Update Task',
          description: 'Update task details',
          method: 'PATCH',
          endpoint: '/api/v1/tasks/{taskId}',
          template: {
            title: 'Updated Task Title',
            status: 'IN_PROGRESS',
            priority: 'HIGH',
          },
          requiresAuth: true,
          pathParams: ['taskId'],
        },
      },
      users: {
        profile: {
          name: 'Get User Profile',
          description: 'Get current user profile information',
          method: 'GET',
          endpoint: '/api/v1/users/me',
          template: {},
          requiresAuth: true,
        },
        updateProfile: {
          name: 'Update Profile',
          description: 'Update user profile information',
          method: 'PATCH',
          endpoint: '/api/v1/users/me',
          template: {
            firstName: 'Updated First',
            lastName: 'Updated Last',
            username: 'updatedusername',
          },
          requiresAuth: true,
        },
      },
    };
  }

  /**
   * Generate JSON data from template with user values
   * @param {string} category - Template category (auth, projects, tasks, users)
   * @param {string} operation - Operation name within category
   * @param {Object} values - User-provided values to merge with template
   * @returns {Object} Generated API call configuration
   */
  static generateFromTemplate(category, operation, values = {}) {
    const templates = this.getTemplates();
    const template = templates[category]?.[operation];

    if (!template) {
      throw new Error(`Template not found: ${category}.${operation}`);
    }

    // Merge user values with template
    const data = { ...template.template, ...values };

    // Replace path parameters in endpoint
    let endpoint = template.endpoint;
    if (template.pathParams) {
      for (const param of template.pathParams) {
        if (values[param]) {
          endpoint = endpoint.replace(`{${param}}`, values[param]);
        }
      }
    }

    return {
      name: template.name,
      description: template.description,
      method: template.method,
      endpoint,
      data: Object.keys(data).length > 0 ? JSON.stringify(data) : null,
      requiresAuth: template.requiresAuth || false,
      pathParams: template.pathParams || [],
      examples: template.examples || [],
    };
  }

  /**
   * List all available templates
   * @returns {Array} Array of template information
   */
  static listTemplates() {
    const templates = this.getTemplates();
    const result = [];

    for (const [category, operations] of Object.entries(templates)) {
      for (const [operation, template] of Object.entries(operations)) {
        result.push({
          category,
          operation,
          name: template.name,
          description: template.description,
          method: template.method,
          endpoint: template.endpoint,
          requiresAuth: template.requiresAuth || false,
          pathParams: template.pathParams || [],
        });
      }
    }

    return result;
  }

  /**
   * Generate curl command from template
   * @param {string} category - Template category
   * @param {string} operation - Operation name
   * @param {Object} values - User values
   * @param {Object} options - Additional options (baseUrl, token, etc.)
   * @returns {Object} Generated curl command
   */
  static generateCurlFromTemplate(category, operation, values = {}, options = {}) {
    const config = this.generateFromTemplate(category, operation, values);
    const jsonEscaper = new JsonEscaper(new ShellDetector());

    return jsonEscaper.generateCurlCommand(
      config.method,
      config.endpoint.replace('/api/v1', ''), // Remove base API path
      config.data,
      {
        baseUrl: options.baseUrl || 'http://localhost:3000/api/v1',
        token: config.requiresAuth ? options.token : null,
        ...options,
      }
    );
  }
}

/**
 * Batch processing utilities for multiple JSON operations
 */
class BatchProcessor {
  constructor(jsonEscaper) {
    this.jsonEscaper = jsonEscaper;
  }

  /**
   * Process multiple JSON strings with validation and escaping
   * @param {Array<string>} jsonStrings - Array of JSON strings to process
   * @returns {Object} Batch processing results
   */
  processBatch(jsonStrings) {
    const results = [];
    let totalValid = 0;
    let totalInvalid = 0;

    jsonStrings.forEach((jsonString, index) => {
      const validation = JsonValidator.validate(jsonString);
      const result = {
        index: index + 1,
        original: jsonString,
        validation,
        escaped: null,
        success: validation.valid,
      };

      if (validation.valid) {
        totalValid++;
        const escapeResult = this.jsonEscaper.escapeForShell(jsonString);
        result.escaped = escapeResult.success ? escapeResult.escaped : null;
      } else {
        totalInvalid++;
      }

      results.push(result);
    });

    return {
      results,
      summary: {
        total: jsonStrings.length,
        valid: totalValid,
        invalid: totalInvalid,
        successRate: ((totalValid / jsonStrings.length) * 100).toFixed(1),
      },
    };
  }

  /**
   * Generate multiple curl commands from templates
   * @param {Array<Object>} templateSpecs - Array of template specifications
   * @returns {Object} Batch curl generation results
   */
  generateBatchCurl(templateSpecs, options = {}) {
    const results = [];
    let successful = 0;
    let failed = 0;

    templateSpecs.forEach((spec, index) => {
      try {
        const { category, operation, values = {} } = spec;
        const result = ApiTemplateEngine.generateCurlFromTemplate(
          category,
          operation,
          values,
          options
        );

        results.push({
          index: index + 1,
          spec,
          success: result.success,
          command: result.success ? result.command : null,
          error: result.success ? null : result.error,
        });

        if (result.success) {
          successful++;
        } else {
          failed++;
        }
      } catch (error) {
        results.push({
          index: index + 1,
          spec,
          success: false,
          command: null,
          error: error.message,
        });
        failed++;
      }
    });

    return {
      results,
      summary: {
        total: templateSpecs.length,
        successful,
        failed,
        successRate: ((successful / templateSpecs.length) * 100).toFixed(1),
      },
    };
  }

  /**
   * Process a batch file containing JSON strings or template specs
   * @param {string} filePath - Path to batch file
   * @param {string} type - Type of batch processing ('json' or 'templates')
   * @returns {Object} Batch processing results
   */
  static processBatchFile(filePath, type = 'json') {
    const fs = require('fs');
    const path = require('path');

    if (!fs.existsSync(filePath)) {
      throw new Error(`Batch file not found: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf8');
    let items;

    if (type === 'json') {
      // Each line is a JSON string
      items = content
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0);

      const processor = new BatchProcessor(new JsonEscaper(new ShellDetector()));
      return processor.processBatch(items);
    } else if (type === 'templates') {
      // File contains JSON array of template specifications
      try {
        items = JSON.parse(content);
        if (!Array.isArray(items)) {
          throw new Error('Template batch file must contain a JSON array');
        }

        const processor = new BatchProcessor(new JsonEscaper(new ShellDetector()));
        return processor.generateBatchCurl(items);
      } catch (error) {
        throw new Error(`Invalid template batch file format: ${error.message}`);
      }
    } else {
      throw new Error('Invalid batch type. Use "json" or "templates"');
    }
  }

  /**
   * Generate batch script for shell execution
   * @param {Array<Object>} curlResults - Results from generateBatchCurl
   * @param {Object} options - Script generation options
   * @returns {string} Shell script content
   */
  static generateBatchScript(curlResults, options = {}) {
    const {
      scriptType = 'bash',
      includeErrorHandling = true,
      includeLogging = true,
      outputFile = null,
    } = options;

    let script = '';

    if (scriptType === 'bash') {
      script += '#!/bin/bash\n\n';
      script += '# Generated batch API testing script\n';
      script += '# Created by Task Management API Helper\n\n';

      if (includeErrorHandling) {
        script += 'set -e  # Exit on error\n\n';
      }

      if (includeLogging) {
        script += 'echo "Starting batch API operations..."\n';
        script += 'echo "Total operations: ' + curlResults.length + '"\n';
        script += 'echo ""\n\n';
      }

      curlResults.forEach((result, index) => {
        if (result.success) {
          script += `# Operation ${index + 1}: ${result.spec.category}.${result.spec.operation}\n`;
          if (includeLogging) {
            script += `echo "Executing operation ${index + 1}..."\n`;
          }
          script += result.command + '\n';
          if (includeLogging) {
            script += 'echo ""\n';
          }
          script += '\n';
        } else {
          script += `# Operation ${index + 1}: FAILED - ${result.error}\n`;
          script += `# echo "Skipping failed operation ${index + 1}"\n\n`;
        }
      });

      if (includeLogging) {
        script += 'echo "Batch operations completed."\n';
      }
    } else if (scriptType === 'powershell') {
      script += '# Generated batch API testing script (PowerShell)\n';
      script += '# Created by Task Management API Helper\n\n';

      if (includeErrorHandling) {
        script += '$ErrorActionPreference = "Stop"\n\n';
      }

      if (includeLogging) {
        script += 'Write-Host "Starting batch API operations..."\n';
        script += `Write-Host "Total operations: ${curlResults.length}"\n`;
        script += 'Write-Host ""\n\n';
      }

      curlResults.forEach((result, index) => {
        if (result.success) {
          script += `# Operation ${index + 1}: ${result.spec.category}.${result.spec.operation}\n`;
          if (includeLogging) {
            script += `Write-Host "Executing operation ${index + 1}..."\n`;
          }
          // Convert curl command to PowerShell Invoke-RestMethod if needed
          script += result.command + '\n';
          if (includeLogging) {
            script += 'Write-Host ""\n';
          }
          script += '\n';
        } else {
          script += `# Operation ${index + 1}: FAILED - ${result.error}\n`;
          script += `# Write-Host "Skipping failed operation ${index + 1}"\n\n`;
        }
      });

      if (includeLogging) {
        script += 'Write-Host "Batch operations completed."\n';
      }
    }

    return script;
  }
}

/**
 * Configuration management for project-specific defaults
 * Allows users to set and persist commonly used API settings
 */
class ConfigManager {
  constructor() {
    this.configDir = this.getConfigDirectory();
    this.configFile = path.join(this.configDir, '.api-helper-config.json');
    this.config = this.loadConfig();
  }

  /**
   * Get appropriate configuration directory based on platform
   * @returns {string} Configuration directory path
   */
  getConfigDirectory() {
    // Check project root first (preferred for project-specific config)
    const projectRoot = process.cwd();
    const projectConfigFile = path.join(projectRoot, '.api-helper-config.json');

    if (fs.existsSync(projectConfigFile)) {
      return projectRoot;
    }

    // Fallback to user home directory for global config
    const homeDir = os.homedir();
    const userConfigDir = path.join(homeDir, '.config', 'api-helper');

    // Ensure user config directory exists
    if (!fs.existsSync(userConfigDir)) {
      try {
        fs.mkdirSync(userConfigDir, { recursive: true });
      } catch (error) {
        // If we can't create config directory, use current directory
        return projectRoot;
      }
    }

    return userConfigDir;
  }

  /**
   * Load configuration from file
   * @returns {Object} Configuration object with defaults
   */
  loadConfig() {
    const defaults = {
      apiBaseUrl: 'http://localhost:3000/api',
      defaultPort: 3000,
      defaultHeaders: {
        'Content-Type': 'application/json',
      },
      authDefaults: {
        email: '',
        tokenEnvVar: 'TOKEN',
      },
      curlDefaults: {
        verbose: false,
        followRedirects: true,
        timeout: 30,
      },
      templateDefaults: {
        projectName: 'Test Project',
        taskTitle: 'Sample Task',
        userEmail: 'test@example.com',
      },
      development: {
        autoSeed: false,
        debugMode: false,
        logRequests: false,
      },
    };

    try {
      if (fs.existsSync(this.configFile)) {
        const fileContent = fs.readFileSync(this.configFile, 'utf8');
        const userConfig = JSON.parse(fileContent);

        // Merge with defaults to ensure all required properties exist
        return this.deepMerge(defaults, userConfig);
      }
    } catch (error) {
      console.warn(`Warning: Could not load config file: ${error.message}`);
    }

    return defaults;
  }

  /**
   * Save configuration to file
   * @param {Object} newConfig - Configuration to save
   */
  saveConfig(newConfig = null) {
    const configToSave = newConfig || this.config;

    try {
      // Ensure directory exists
      const configDir = path.dirname(this.configFile);
      if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
      }

      fs.writeFileSync(this.configFile, JSON.stringify(configToSave, null, 2));
      return true;
    } catch (error) {
      console.error(`Error saving config: ${error.message}`);
      return false;
    }
  }

  /**
   * Get a configuration value by path (dot notation)
   * @param {string} path - Configuration path (e.g., 'apiBaseUrl' or 'authDefaults.email')
   * @returns {*} Configuration value
   */
  get(path) {
    return this.getNestedValue(this.config, path);
  }

  /**
   * Set a configuration value by path (dot notation)
   * @param {string} path - Configuration path
   * @param {*} value - Value to set
   */
  set(path, value) {
    this.setNestedValue(this.config, path, value);
    this.saveConfig();
  }

  /**
   * Get all configuration
   * @returns {Object} Complete configuration object
   */
  getAll() {
    return { ...this.config };
  }

  /**
   * Reset configuration to defaults
   */
  reset() {
    this.config = this.loadConfig.call({ configFile: null });
    this.saveConfig();
  }

  /**
   * Deep merge two objects
   * @param {Object} target - Target object
   * @param {Object} source - Source object
   * @returns {Object} Merged object
   */
  deepMerge(target, source) {
    const result = { ...target };

    for (const key in source) {
      if (source.hasOwnProperty(key)) {
        if (typeof source[key] === 'object' && source[key] !== null && !Array.isArray(source[key])) {
          result[key] = this.deepMerge(target[key] || {}, source[key]);
        } else {
          result[key] = source[key];
        }
      }
    }

    return result;
  }

  /**
   * Get nested value from object using dot notation
   * @param {Object} obj - Object to search
   * @param {string} path - Dot notation path
   * @returns {*} Value at path
   */
  getNestedValue(obj, path) {
    return path.split('.').reduce((current, key) => {
      return current && current[key] !== undefined ? current[key] : undefined;
    }, obj);
  }

  /**
   * Set nested value in object using dot notation
   * @param {Object} obj - Object to modify
   * @param {string} path - Dot notation path
   * @param {*} value - Value to set
   */
  setNestedValue(obj, path, value) {
    const keys = path.split('.');
    const lastKey = keys.pop();
    const target = keys.reduce((current, key) => {
      if (current[key] === undefined) {
        current[key] = {};
      }
      return current[key];
    }, obj);

    target[lastKey] = value;
  }

  /**
   * Get enhanced curl options with config defaults
   * @param {Object} overrides - Options to override defaults
   * @returns {Object} Complete curl options
   */
  getCurlOptions(overrides = {}) {
    return {
      baseUrl: this.get('apiBaseUrl'),
      headers: { ...this.get('defaultHeaders'), ...overrides.headers },
      token: overrides.token || process.env[this.get('authDefaults.tokenEnvVar')] || null,
      verbose: overrides.verbose !== undefined ? overrides.verbose : this.get('curlDefaults.verbose'),
      followRedirects: overrides.followRedirects !== undefined ? overrides.followRedirects : this.get('curlDefaults.followRedirects'),
      timeout: overrides.timeout || this.get('curlDefaults.timeout'),
      ...overrides,
    };
  }

  /**
   * Get template defaults for common values
   * @returns {Object} Template default values
   */
  getTemplateDefaults() {
    return this.get('templateDefaults');
  }

  /**
   * Check if running in development mode based on config
   * @returns {boolean} True if development mode is enabled
   */
  isDevelopmentMode() {
    return this.get('development.debugMode') || process.env.NODE_ENV === 'development';
  }
}

/**
 * Cross-platform JSON escaping utilities
 */
class JsonEscaper {
  constructor(shellDetector) {
    this.shell = shellDetector;
  }

  /**
   * Escape JSON string for safe shell usage
   * @param {string} jsonString - The JSON string to escape
   * @returns {Object} Escaped JSON with metadata
   */
  escapeForShell(jsonString) {
    const validation = JsonValidator.validate(jsonString);

    if (!validation.valid) {
      return {
        success: false,
        error: 'Invalid JSON provided',
        validation,
        recommendation: 'Fix JSON syntax before escaping',
      };
    }

    const shellInfo = this.shell.getShellInfo();
    let escaped;
    let method;

    if (shellInfo.isWindows) {
      escaped = this.escapeForWindows(jsonString);
      method = 'windows';
    } else {
      escaped = this.escapeForUnix(jsonString);
      method = 'unix';
    }

    return {
      success: true,
      original: jsonString,
      escaped,
      method,
      shell: shellInfo.shell.name,
      platform: shellInfo.platform,
      validation,
    };
  }

  /**
   * Escape JSON for Windows command line
   * @param {string} jsonString - JSON to escape
   * @returns {string} Windows-escaped JSON
   */
  escapeForWindows(jsonString) {
    // For Windows cmd.exe: escape double quotes by doubling them
    // For PowerShell: use single quotes around the entire JSON
    const shellName = this.shell.shell.name;

    if (shellName === 'powershell') {
      // PowerShell can handle single quotes around JSON safely
      return `'${jsonString}'`;
    } else {
      // cmd.exe requires escaping double quotes
      const escaped = jsonString.replace(/"/g, '""');
      return `"${escaped}"`;
    }
  }

  /**
   * Escape JSON for Unix-like shells
   * @param {string} jsonString - JSON to escape
   * @returns {string} Unix-escaped JSON
   */
  escapeForUnix(jsonString) {
    // For Unix shells: use double quotes and escape internal double quotes
    const escaped = jsonString.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `"${escaped}"`;
  }

  /**
   * Generate a complete curl command with proper JSON escaping
   * @param {string} method - HTTP method (GET, POST, etc.)
   * @param {string} endpoint - API endpoint path
   * @param {string|Object} data - Request data (JSON string or object)
   * @param {Object} options - Additional curl options
   * @returns {Object} Complete curl command with metadata
   */
  generateCurlCommand(method, endpoint, data = null, options = {}) {
    const {
      baseUrl = 'http://localhost:3000/api',
      headers = {},
      token = null,
      verbose = false,
    } = options;

    // Ensure data is a JSON string
    let jsonString;
    if (typeof data === 'object') {
      jsonString = JSON.stringify(data);
    } else {
      jsonString = data;
    }

    // Validate JSON if provided
    if (jsonString) {
      const validation = JsonValidator.validate(jsonString);
      if (!validation.valid) {
        return {
          success: false,
          error: 'Invalid JSON data provided',
          validation,
        };
      }
    }

    // Build curl command parts
    const parts = ['curl'];

    if (verbose) {
      parts.push('-v');
    }

    // Add method
    if (method.toUpperCase() !== 'GET') {
      parts.push('-X', method.toUpperCase());
    }

    // Add headers
    const allHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };

    if (token) {
      allHeaders['Authorization'] = `Bearer ${token}`;
    }

    Object.entries(allHeaders).forEach(([key, value]) => {
      parts.push('-H', `"${key}: ${value}"`);
    });

    // Add data if provided
    if (jsonString) {
      const escapeResult = this.escapeForShell(jsonString);
      if (!escapeResult.success) {
        return escapeResult;
      }
      parts.push('-d', escapeResult.escaped);
    }

    // Add URL
    const url = `${baseUrl}${endpoint}`;
    parts.push(url);

    return {
      success: true,
      command: parts.join(' '),
      parts,
      method,
      endpoint,
      url,
      data: jsonString,
      shell: this.shell.getShellInfo(),
      escaping: jsonString ? this.escapeForShell(jsonString) : null,
    };
  }
}

/**
 * Command-line interface for the API helper
 */
class ApiHelperCli {
  constructor() {
    this.shellDetector = new ShellDetector();
    this.jsonEscaper = new JsonEscaper(this.shellDetector);
    this.configManager = new ConfigManager();
    this.templateEngine = new ApiTemplateEngine();
    this.batchProcessor = new BatchProcessor(this.jsonEscaper);
  }

  /**
   * Print coloured output to console
   * @param {string} message - Message to print
   * @param {string} colour - Colour name
   */
  print(message, colour = 'reset') {
    console.log(`${colours[colour] || colours.reset}${message}${colours.reset}`);
  }

  /**
   * Print error message with formatting
   * @param {string} message - Error message
   * @param {Object} details - Additional error details
   */
  printError(message, details = null) {
    this.print(`❌ ${message}`, 'red');
    if (details) {
      console.error(details);
    }
  }

  /**
   * Print success message with formatting
   * @param {string} message - Success message
   */
  printSuccess(message) {
    this.print(`✅ ${message}`, 'green');
  }

  /**
   * Print warning message with formatting
   * @param {string} message - Warning message
   */
  printWarning(message) {
    this.print(`⚠️  ${message}`, 'yellow');
  }

  /**
   * Print informational message with formatting
   * @param {string} message - Info message
   */
  printInfo(message) {
    this.print(`ℹ️  ${message}`, 'cyan');
  }

  /**
   * Display help information
   */
  showHelp() {
    this.print('🔧 API Helper Utility - Task Management API', 'bright');
    console.log('');
    this.print('USAGE:', 'yellow');
    console.log('  node scripts/api-helper.js [OPTIONS] [JSON_DATA]');
    console.log('');
    this.print('JSON COMMANDS:', 'yellow');
    console.log('  --help, -h                Show this help message');
    console.log('  --escape, -e JSON         Escape JSON for current shell');
    console.log('  --test-json, -t JSON      Test JSON validity and show errors');
    console.log('  --curl-get ENDPOINT       Generate GET curl command');
    console.log('  --curl-post ENDPOINT JSON Generate POST curl command');
    console.log('  --curl-patch ENDPOINT JSON Generate PATCH curl command');
    console.log('  --curl-delete ENDPOINT    Generate DELETE curl command');
    console.log('');
    this.print('TEMPLATE COMMANDS:', 'yellow');
    console.log('  --templates               List all available API templates');
    console.log('  --template CATEGORY.OP    Generate command from template');
    console.log('  --template-curl CAT.OP    Generate curl command from template');
    console.log('  --template-example CAT.OP Show example usage for template');
    console.log('');
    this.print('BATCH COMMANDS:', 'yellow');
    console.log('  --batch-json FILE         Process multiple JSON strings from file');
    console.log('  --batch-templates FILE    Generate multiple curl commands from template file');
    console.log('  --batch-script FILE       Generate shell script from template batch file');
    console.log('  --batch-inline JSON1,JSON2 Process multiple JSON strings inline');
    console.log('');
    this.print('TOKEN COMMANDS:', 'yellow');
    console.log('  --token-save ID TOKEN     Save authentication token');
    console.log('  --token-load ID           Load saved authentication token');
    console.log('  --token-list              List all saved tokens');
    console.log('  --token-clear ID          Clear specific saved token');
    console.log('  --token-clear-all         Clear all saved tokens');
    console.log('  --token-status            Show token persistence status');
    console.log('');
    this.print('CONFIGURATION COMMANDS:', 'yellow');
    console.log('  --config-show             Show current configuration');
    console.log('  --config-get KEY          Get specific configuration value');
    console.log('  --config-set KEY VALUE    Set configuration value');
    console.log('  --config-init             Initialize configuration for project');
    console.log('  --config-reset            Reset configuration to defaults');
    console.log('  --config-path             Show configuration file location');
    console.log('');
    this.print('UTILITY COMMANDS:', 'yellow');
    console.log('  --shell-info              Show current shell information');
    console.log('  --examples                Show usage examples');
    console.log('');
    this.print('TEMPLATE EXAMPLES:', 'yellow');
    console.log('  # List all templates');
    console.log('  node scripts/api-helper.js --templates');
    console.log('');
    console.log('  # Generate login template');
    console.log('  node scripts/api-helper.js --template auth.login');
    console.log('');
    console.log('  # Generate curl for project creation');
    console.log('  node scripts/api-helper.js --template-curl projects.create');
    console.log('');
    this.print('JSON EXAMPLES:', 'yellow');
    console.log('  # Test JSON validity');
    console.log('  node scripts/api-helper.js --test-json \'{"email":"user@example.com","password":"SecurePass123!"}\'');
    console.log('');
    console.log('  # Escape JSON for shell usage');
    console.log('  node scripts/api-helper.js --escape \'{"email":"user@example.com","password":"SecurePass123!"}\'');
    console.log('');
    console.log('  # Generate curl command for login');
    console.log('  node scripts/api-helper.js --curl-post /auth/login \'{"email":"admin@taskmanager.com","password":"SecurePassword123!"}\'');
    console.log('');
    this.print('For more examples, use: node scripts/api-helper.js --examples', 'cyan');
  }

  /**
   * Show detailed usage examples
   */
  showExamples() {
    this.print('📖 API Helper Examples', 'bright');
    console.log('');

    this.print('1. TESTING JSON VALIDITY:', 'yellow');
    console.log('   # Test a JSON string with special characters');
    console.log('   node scripts/api-helper.js --test-json \'{"password":"Secret123!@#"}\'');
    console.log('');
    console.log('   # Test invalid JSON to see error details');
    console.log('   node scripts/api-helper.js --test-json \'{email: "test@example.com"}\'');
    console.log('');

    this.print('2. ESCAPING JSON FOR SHELL:', 'yellow');
    console.log('   # Escape login credentials');
    console.log('   node scripts/api-helper.js --escape \'{"email":"admin@taskmanager.com","password":"SecurePassword123!"}\'');
    console.log('');

    this.print('3. GENERATING CURL COMMANDS:', 'yellow');
    console.log('   # User registration');
    console.log('   node scripts/api-helper.js --curl-post /auth/register \\');
    console.log('     \'{"email":"newuser@example.com","password":"NewPassword123!","username":"newuser","firstName":"New","lastName":"User"}\'');
    console.log('');
    console.log('   # User login');
    console.log('   node scripts/api-helper.js --curl-post /auth/login \\');
    console.log('     \'{"email":"admin@taskmanager.com","password":"SecurePassword123!"}\'');
    console.log('');
    console.log('   # Create project (requires authentication token)');
    console.log('   export TOKEN="your-jwt-token"');
    console.log('   node scripts/api-helper.js --curl-post /projects \\');
    console.log('     \'{"name":"New Project","description":"A test project"}\'');
    console.log('');

    this.print('4. SHELL COMPATIBILITY:', 'yellow');
    console.log('   # Check current shell information');
    console.log('   node scripts/api-helper.js --shell-info');
    console.log('');

    this.print('5. COMMON PITFALLS SOLVED:', 'yellow');
    console.log('   ❌ WRONG: curl -d \'{"password":"pass!"}\'  # Fails with exclamation marks');
    console.log('   ✅ RIGHT: Use this tool to get properly escaped version');
    console.log('');
    console.log('   ❌ WRONG: {"email": test@example.com}     # Missing quotes');
    console.log('   ✅ RIGHT: {"email": "test@example.com"}   # Proper JSON');
    console.log('');
  }

  /**
   * Show shell information
   */
  showShellInfo() {
    const info = this.shellDetector.getShellInfo();

    this.print('🖥️  Shell Environment Information', 'bright');
    console.log('');
    this.print(`Platform: ${info.platform}`, 'cyan');
    this.print(`Shell: ${info.shell.name}`, 'cyan');
    if (info.shell.path) {
      this.print(`Path: ${info.shell.path}`, 'cyan');
    }
    this.print(`Type: ${info.shell.type}`, 'cyan');
    this.print(`Supports escaping: ${info.canEscapeJson ? 'Yes' : 'No'}`, info.canEscapeJson ? 'green' : 'yellow');
    console.log('');

    if (!info.canEscapeJson) {
      this.printWarning('Your shell has limited escaping support. Consider using PowerShell or bash for complex JSON.');
    }
  }

  /**
   * Handle escape command
   * @param {string} jsonString - JSON to escape
   */
  handleEscape(jsonString) {
    this.print('🔧 Escaping JSON for current shell...', 'blue');
    console.log('');

    const result = this.jsonEscaper.escapeForShell(jsonString);

    if (!result.success) {
      this.printError('Failed to escape JSON');
      if (result.validation) {
        this.print(`❌ JSON Error: ${result.validation.error}`, 'red');
        if (result.validation.suggestion) {
          this.printInfo(`Suggestion: ${result.validation.suggestion}`);
        }
        if (result.validation.problemArea) {
          this.print(`Problem area: ${result.validation.problemArea}`, 'yellow');
        }
      }
      return;
    }

    this.printSuccess('JSON successfully escaped!');
    console.log('');
    this.print('Original JSON:', 'yellow');
    console.log(result.original);
    console.log('');
    this.print(`Escaped for ${result.shell} (${result.platform}):`, 'green');
    console.log(result.escaped);
    console.log('');
    this.printInfo('You can now use this in your curl commands safely.');
  }

  /**
   * Handle test JSON command
   * @param {string} jsonString - JSON to test
   */
  handleTestJson(jsonString) {
    this.print('🧪 Testing JSON validity...', 'blue');
    console.log('');

    const validation = JsonValidator.validate(jsonString);

    if (validation.valid) {
      this.printSuccess('JSON is valid!');
      console.log('');
      this.print('Parsed object:', 'green');
      console.log(JSON.stringify(validation.parsed, null, 2));
      console.log('');
      this.printInfo(`Original length: ${validation.originalLength} chars`);
      this.printInfo(`Formatted length: ${validation.formattedLength} chars`);
    } else {
      this.printError('JSON is invalid!');
      console.log('');
      this.print(`Error: ${validation.error}`, 'red');
      if (validation.position !== null) {
        this.print(`Position: ${validation.position}`, 'yellow');
      }
      if (validation.problemArea) {
        this.print(`Problem area: ${validation.problemArea}`, 'yellow');
      }
      console.log('');

      // Use smart suggestions if available
      if (validation.smartSuggestions) {
        this.displaySmartSuggestions(validation.smartSuggestions);
      } else {
        this.print('Suggestion:', 'cyan');
        console.log(validation.suggestion);
      }
    }
  }

  /**
   * Handle curl command generation
   * @param {string} method - HTTP method
   * @param {string} endpoint - API endpoint
   * @param {string} jsonData - JSON data (optional)
   */
  handleCurl(method, endpoint, jsonData = null) {
    this.print(`🌐 Generating ${method.toUpperCase()} curl command...`, 'blue');
    console.log('');

    // Use configuration defaults for curl options
    const curlOptions = this.configManager.getCurlOptions({
      token: process.env.TOKEN, // Allow env var to override config
    });

    const result = this.jsonEscaper.generateCurlCommand(method, endpoint, jsonData, curlOptions);

    if (!result.success) {
      this.printError('Failed to generate curl command');
      if (result.validation) {
        this.print(`❌ JSON Error: ${result.validation.error}`, 'red');
        if (result.validation.smartSuggestions) {
          this.displaySmartSuggestions(result.validation.smartSuggestions);
        } else if (result.validation.suggestion) {
          this.printInfo(`Suggestion: ${result.validation.suggestion}`);
        }
      }
      return;
    }

    this.printSuccess('Curl command generated!');
    console.log('');
    this.print('Command:', 'green');
    console.log(result.command);
    console.log('');

    if (!token && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method.toUpperCase())) {
      this.printWarning('No authentication token found. Set TOKEN environment variable:');
      console.log('export TOKEN="your-jwt-token"');
      console.log('');
    }

    this.print('Usage:', 'cyan');
    console.log('# Copy the command above and run it in your terminal');
    if (result.data) {
      console.log('# Or save to a script file for reuse');
    }
  }

  /**
   * Display smart suggestions for JSON errors
   * @param {Object} smartSuggestions - Smart suggestions object
   */
  displaySmartSuggestions(smartSuggestions) {
    console.log('');
    this.print('💡 Smart Suggestions:', 'cyan');
    console.log('');

    if (smartSuggestions.canAutoFix && smartSuggestions.fixedJson) {
      this.print('✨ Auto-fix available:', 'green');
      console.log(smartSuggestions.fixedJson);
      console.log('');
    }

    smartSuggestions.solutions.forEach((solution, index) => {
      this.print(`${index + 1}. ${solution.title}`, 'yellow');
      this.print(`   ${solution.description}`, 'reset');

      if (solution.fixedJson) {
        this.print('   Fixed JSON:', 'green');
        console.log(`   ${solution.fixedJson}`);
      }

      if (solution.command) {
        this.print('   Command:', 'cyan');
        console.log(`   ${solution.command}`);
      }

      if (solution.commands) {
        this.print('   Commands:', 'cyan');
        solution.commands.forEach(cmd => console.log(`   ${cmd}`));
      }

      if (solution.hint) {
        this.print(`   💡 ${solution.hint}`, 'cyan');
      }

      console.log('');
    });

    if (smartSuggestions.recommendedAction) {
      this.print('🎯 Recommended action:', 'green');
      this.print(`   ${smartSuggestions.recommendedAction.title}`, 'bright');
    }
  }

  /**
   * List all available templates
   */
  handleListTemplates() {
    this.print('📋 Available API Templates', 'bright');
    console.log('');

    const templates = ApiTemplateEngine.listTemplates();
    const categories = {};

    // Group by category
    templates.forEach(template => {
      if (!categories[template.category]) {
        categories[template.category] = [];
      }
      categories[template.category].push(template);
    });

    // Display by category
    Object.entries(categories).forEach(([category, ops]) => {
      this.print(`${category.toUpperCase()}:`, 'yellow');
      ops.forEach(op => {
        const authIcon = op.requiresAuth ? '🔒' : '🌐';
        const pathParams = op.pathParams.length > 0 ? ` (params: ${op.pathParams.join(', ')})` : '';
        console.log(`  ${authIcon} ${op.category}.${op.operation} - ${op.description}${pathParams}`);
        console.log(`     ${op.method} ${op.endpoint}`);
      });
      console.log('');
    });

    this.print('Usage:', 'cyan');
    console.log('  node scripts/api-helper.js --template <category>.<operation>');
    console.log('  node scripts/api-helper.js --template-curl <category>.<operation>');
    console.log('  node scripts/api-helper.js --template-example <category>.<operation>');
  }

  /**
   * Handle template generation
   * @param {string} templateSpec - Template specification (category.operation)
   */
  handleTemplate(templateSpec) {
    this.print(`📝 Generating template: ${templateSpec}`, 'blue');
    console.log('');

    try {
      const [category, operation] = templateSpec.split('.');
      if (!category || !operation) {
        this.printError('Invalid template specification. Use format: category.operation');
        this.printInfo('Example: auth.login, projects.create, tasks.update');
        return;
      }

      // Use configuration defaults for template generation
      const templateDefaults = this.configManager.getTemplateDefaults();
      const config = ApiTemplateEngine.generateFromTemplate(category, operation, templateDefaults);

      this.printSuccess(`Template: ${config.name}`);
      console.log('');
      this.print('Description:', 'yellow');
      console.log(config.description);
      console.log('');

      this.print('Method and Endpoint:', 'yellow');
      console.log(`${config.method} ${config.endpoint}`);
      console.log('');

      if (config.data) {
        this.print('JSON Template:', 'yellow');
        console.log(config.data);
        console.log('');
      }

      if (config.pathParams.length > 0) {
        this.print('Required Path Parameters:', 'yellow');
        config.pathParams.forEach(param => console.log(`  - ${param}`));
        console.log('');
      }

      if (config.requiresAuth) {
        this.printWarning('⚠️  This endpoint requires authentication');
        console.log('Set TOKEN environment variable: export TOKEN="your-jwt-token"');
        console.log('');
      }

      if (config.examples.length > 0) {
        this.print('Examples:', 'cyan');
        config.examples.forEach((example, index) => {
          console.log(`${index + 1}. ${JSON.stringify(example, null, 2)}`);
        });
        console.log('');
      }

      this.print('To generate curl command:', 'cyan');
      console.log(`node scripts/api-helper.js --template-curl ${templateSpec}`);

    } catch (error) {
      this.printError(`Template error: ${error.message}`);
      this.printInfo('Use --templates to see all available templates');
    }
  }

  /**
   * Handle template curl generation
   * @param {string} templateSpec - Template specification (category.operation)
   */
  handleTemplateCurl(templateSpec) {
    this.print(`🌐 Generating curl command from template: ${templateSpec}`, 'blue');
    console.log('');

    try {
      const [category, operation] = templateSpec.split('.');
      if (!category || !operation) {
        this.printError('Invalid template specification. Use format: category.operation');
        return;
      }

      // Use configuration defaults with template defaults
      const templateDefaults = this.configManager.getTemplateDefaults();
      const curlOptions = this.configManager.getCurlOptions({
        token: process.env.TOKEN, // Allow env var to override config
      });

      const result = ApiTemplateEngine.generateCurlFromTemplate(category, operation, templateDefaults, curlOptions);

      if (!result.success) {
        this.printError('Failed to generate curl command from template');
        return;
      }

      this.printSuccess('Curl command generated from template!');
      console.log('');
      this.print('Command:', 'green');
      console.log(result.command);
      console.log('');

      const config = ApiTemplateEngine.generateFromTemplate(category, operation);
      if (config.requiresAuth && !token) {
        this.printWarning('No authentication token found. Set TOKEN environment variable:');
        console.log('export TOKEN="your-jwt-token"');
        console.log('');
      }

      this.print('Usage:', 'cyan');
      console.log('# Copy the command above and run it in your terminal');
      console.log('# Modify the JSON data as needed for your use case');

    } catch (error) {
      this.printError(`Template error: ${error.message}`);
      this.printInfo('Use --templates to see all available templates');
    }
  }

  /**
   * Handle template example display
   * @param {string} templateSpec - Template specification (category.operation)
   */
  handleTemplateExample(templateSpec) {
    this.print(`📖 Template examples for: ${templateSpec}`, 'blue');
    console.log('');

    try {
      const [category, operation] = templateSpec.split('.');
      if (!category || !operation) {
        this.printError('Invalid template specification. Use format: category.operation');
        return;
      }

      // Use configuration defaults for template generation
      const templateDefaults = this.configManager.getTemplateDefaults();
      const config = ApiTemplateEngine.generateFromTemplate(category, operation, templateDefaults);

      this.printSuccess(`${config.name} Examples`);
      console.log('');

      if (config.examples.length === 0) {
        this.printWarning('No examples available for this template');
        return;
      }

      config.examples.forEach((example, index) => {
        this.print(`Example ${index + 1}:`, 'yellow');
        console.log(JSON.stringify(example, null, 2));
        console.log('');

        this.print('Curl command for this example:', 'cyan');
        const result = ApiTemplateEngine.generateCurlFromTemplate(category, operation, example, {
          token: process.env.TOKEN,
        });

        if (result.success) {
          console.log(result.command);
        }
        console.log('');
      });

    } catch (error) {
      this.printError(`Template error: ${error.message}`);
      this.printInfo('Use --templates to see all available templates');
    }
  }

  /**
   * Handle batch JSON processing from file
   * @param {string} filePath - Path to file containing JSON strings
   */
  handleBatchJson(filePath) {
    this.print(`📦 Processing batch JSON file: ${filePath}`, 'blue');
    console.log('');

    try {
      const result = BatchProcessor.processBatchFile(filePath, 'json');

      this.printSuccess(`Batch processing completed!`);
      console.log('');
      this.print('Summary:', 'yellow');
      console.log(`  Total items: ${result.summary.total}`);
      console.log(`  Valid JSON: ${result.summary.valid}`);
      console.log(`  Invalid JSON: ${result.summary.invalid}`);
      console.log(`  Success rate: ${result.summary.successRate}%`);
      console.log('');

      // Show results
      result.results.forEach(item => {
        if (item.success) {
          this.print(`✅ Item ${item.index}: Valid`, 'green');
          console.log(`   Original: ${item.original.substring(0, 50)}${item.original.length > 50 ? '...' : ''}`);
          if (item.escaped) {
            console.log(`   Escaped: ${item.escaped.substring(0, 50)}${item.escaped.length > 50 ? '...' : ''}`);
          }
        } else {
          this.print(`❌ Item ${item.index}: Invalid`, 'red');
          console.log(`   Original: ${item.original.substring(0, 50)}${item.original.length > 50 ? '...' : ''}`);
          console.log(`   Error: ${item.validation.error}`);
          if (item.validation.smartSuggestions) {
            console.log(`   Suggestion: ${item.validation.smartSuggestions.recommendedAction?.title || 'See smart suggestions'}`);
          }
        }
        console.log('');
      });

    } catch (error) {
      this.printError(`Batch processing failed: ${error.message}`);
    }
  }

  /**
   * Handle batch template processing from file
   * @param {string} filePath - Path to file containing template specifications
   */
  handleBatchTemplates(filePath) {
    this.print(`📋 Processing batch templates file: ${filePath}`, 'blue');
    console.log('');

    try {
      const result = BatchProcessor.processBatchFile(filePath, 'templates');

      this.printSuccess(`Batch template processing completed!`);
      console.log('');
      this.print('Summary:', 'yellow');
      console.log(`  Total templates: ${result.summary.total}`);
      console.log(`  Successful: ${result.summary.successful}`);
      console.log(`  Failed: ${result.summary.failed}`);
      console.log(`  Success rate: ${result.summary.successRate}%`);
      console.log('');

      // Show results
      result.results.forEach(item => {
        if (item.success) {
          this.print(`✅ Template ${item.index}: ${item.spec.category}.${item.spec.operation}`, 'green');
          console.log(`   ${item.command}`);
        } else {
          this.print(`❌ Template ${item.index}: ${item.spec.category}.${item.spec.operation}`, 'red');
          console.log(`   Error: ${item.error}`);
        }
        console.log('');
      });

    } catch (error) {
      this.printError(`Batch template processing failed: ${error.message}`);
    }
  }

  /**
   * Handle batch script generation from template file
   * @param {string} filePath - Path to file containing template specifications
   */
  handleBatchScript(filePath) {
    this.print(`📜 Generating batch script from file: ${filePath}`, 'blue');
    console.log('');

    try {
      const result = BatchProcessor.processBatchFile(filePath, 'templates');
      const scriptType = this.shellDetector.getShellInfo().isWindows ? 'powershell' : 'bash';
      const script = BatchProcessor.generateBatchScript(result.results, {
        scriptType,
        includeErrorHandling: true,
        includeLogging: true,
      });

      this.printSuccess(`Batch script generated!`);
      console.log('');
      this.print('Script Type:', 'yellow');
      console.log(scriptType);
      console.log('');
      this.print('Generated Script:', 'green');
      console.log(script);
      console.log('');

      this.print('Usage:', 'cyan');
      if (scriptType === 'bash') {
        console.log('# Save to file and make executable:');
        console.log('node scripts/api-helper.js --batch-script templates.json > batch-api-test.sh');
        console.log('chmod +x batch-api-test.sh');
        console.log('./batch-api-test.sh');
      } else {
        console.log('# Save to file and execute:');
        console.log('node scripts/api-helper.js --batch-script templates.json > batch-api-test.ps1');
        console.log('.\\batch-api-test.ps1');
      }

    } catch (error) {
      this.printError(`Batch script generation failed: ${error.message}`);
    }
  }

  /**
   * Handle inline batch JSON processing
   * @param {string} jsonList - Comma-separated JSON strings
   */
  handleBatchInline(jsonList) {
    this.print(`📦 Processing inline JSON batch...`, 'blue');
    console.log('');

    try {
      const jsonStrings = jsonList.split(',').map(s => s.trim());
      const processor = new BatchProcessor(this.jsonEscaper);
      const result = processor.processBatch(jsonStrings);

      this.printSuccess(`Inline batch processing completed!`);
      console.log('');
      this.print('Summary:', 'yellow');
      console.log(`  Total items: ${result.summary.total}`);
      console.log(`  Valid JSON: ${result.summary.valid}`);
      console.log(`  Invalid JSON: ${result.summary.invalid}`);
      console.log(`  Success rate: ${result.summary.successRate}%`);
      console.log('');

      // Show results
      result.results.forEach(item => {
        if (item.success) {
          this.print(`✅ Item ${item.index}: Valid`, 'green');
          if (item.escaped) {
            console.log(`   Escaped: ${item.escaped}`);
          }
        } else {
          this.print(`❌ Item ${item.index}: Invalid`, 'red');
          console.log(`   Error: ${item.validation.error}`);
        }
        console.log('');
      });

    } catch (error) {
      this.printError(`Inline batch processing failed: ${error.message}`);
    }
  }

  /**
   * Parse command line arguments and execute appropriate action
   * @param {string[]} args - Command line arguments
   */
  run(args) {
    if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
      this.showHelp();
      return;
    }

    if (args.includes('--examples')) {
      this.showExamples();
      return;
    }

    if (args.includes('--shell-info')) {
      this.showShellInfo();
      return;
    }

    // Handle template commands
    if (args.includes('--templates')) {
      this.handleListTemplates();
      return;
    }

    const templateIndex = args.findIndex(arg => arg === '--template');
    if (templateIndex !== -1 && templateIndex + 1 < args.length) {
      this.handleTemplate(args[templateIndex + 1]);
      return;
    }

    const templateCurlIndex = args.findIndex(arg => arg === '--template-curl');
    if (templateCurlIndex !== -1 && templateCurlIndex + 1 < args.length) {
      this.handleTemplateCurl(args[templateCurlIndex + 1]);
      return;
    }

    const templateExampleIndex = args.findIndex(arg => arg === '--template-example');
    if (templateExampleIndex !== -1 && templateExampleIndex + 1 < args.length) {
      this.handleTemplateExample(args[templateExampleIndex + 1]);
      return;
    }

    // Handle batch commands
    const batchJsonIndex = args.findIndex(arg => arg === '--batch-json');
    if (batchJsonIndex !== -1 && batchJsonIndex + 1 < args.length) {
      this.handleBatchJson(args[batchJsonIndex + 1]);
      return;
    }

    const batchTemplatesIndex = args.findIndex(arg => arg === '--batch-templates');
    if (batchTemplatesIndex !== -1 && batchTemplatesIndex + 1 < args.length) {
      this.handleBatchTemplates(args[batchTemplatesIndex + 1]);
      return;
    }

    const batchScriptIndex = args.findIndex(arg => arg === '--batch-script');
    if (batchScriptIndex !== -1 && batchScriptIndex + 1 < args.length) {
      this.handleBatchScript(args[batchScriptIndex + 1]);
      return;
    }

    const batchInlineIndex = args.findIndex(arg => arg === '--batch-inline');
    if (batchInlineIndex !== -1 && batchInlineIndex + 1 < args.length) {
      this.handleBatchInline(args[batchInlineIndex + 1]);
      return;
    }

    // Handle token commands
    const tokenSaveIndex = args.findIndex(arg => arg === '--token-save');
    if (tokenSaveIndex !== -1 && tokenSaveIndex + 2 < args.length) {
      this.handleTokenSave(args[tokenSaveIndex + 1], args[tokenSaveIndex + 2]);
      return;
    }

    const tokenLoadIndex = args.findIndex(arg => arg === '--token-load');
    if (tokenLoadIndex !== -1 && tokenLoadIndex + 1 < args.length) {
      this.handleTokenLoad(args[tokenLoadIndex + 1]);
      return;
    }

    if (args.includes('--token-list')) {
      this.handleTokenList();
      return;
    }

    const tokenClearIndex = args.findIndex(arg => arg === '--token-clear');
    if (tokenClearIndex !== -1 && tokenClearIndex + 1 < args.length) {
      this.handleTokenClear(args[tokenClearIndex + 1]);
      return;
    }

    if (args.includes('--token-clear-all')) {
      this.handleTokenClearAll();
      return;
    }

    if (args.includes('--token-status')) {
      this.handleTokenStatus();
      return;
    }

    // Handle configuration commands
    if (args.includes('--config-show')) {
      this.handleConfigShow();
      return;
    }
    if (args.includes('--config-reset')) {
      this.handleConfigReset();
      return;
    }
    const configGetIndex = args.findIndex(arg => arg === '--config-get');
    if (configGetIndex !== -1 && configGetIndex + 1 < args.length) {
      this.handleConfigGet(args[configGetIndex + 1]);
      return;
    }
    const configSetIndex = args.findIndex(arg => arg === '--config-set');
    if (configSetIndex !== -1 && configSetIndex + 2 < args.length) {
      this.handleConfigSet(args[configSetIndex + 1], args[configSetIndex + 2]);
      return;
    }
    if (args.includes('--config-init')) {
      this.handleConfigInit();
      return;
    }
    if (args.includes('--config-path')) {
      this.handleConfigPath();
      return;
    }

    // Handle escape command
    const escapeIndex = args.findIndex(arg => arg === '--escape' || arg === '-e');
    if (escapeIndex !== -1 && escapeIndex + 1 < args.length) {
      this.handleEscape(args[escapeIndex + 1]);
      return;
    }

    // Handle test JSON command
    const testIndex = args.findIndex(arg => arg === '--test-json' || arg === '-t');
    if (testIndex !== -1 && testIndex + 1 < args.length) {
      this.handleTestJson(args[testIndex + 1]);
      return;
    }

    // Handle curl commands
    const curlCommands = ['--curl-get', '--curl-post', '--curl-patch', '--curl-put', '--curl-delete'];
    for (const command of curlCommands) {
      const cmdIndex = args.indexOf(command);
      if (cmdIndex !== -1 && cmdIndex + 1 < args.length) {
        const method = command.replace('--curl-', '').toUpperCase();
        const endpoint = args[cmdIndex + 1];
        const jsonData = (cmdIndex + 2 < args.length && !args[cmdIndex + 2].startsWith('--')) ? args[cmdIndex + 2] : null;

        this.handleCurl(method, endpoint, jsonData);
        return;
      }
    }

    // If no valid command found
    this.printError('Unknown command or missing arguments');
    console.log('');
    this.printInfo('Use --help to see available commands');
  }

  /**
   * Handle showing current configuration
   */
  handleConfigShow() {
    this.print('⚙️  Current Configuration', 'blue');
    console.log('');

    const config = this.configManager.getAll();
    const configLocation = this.configManager.configFile;

    this.print(`📁 Configuration File: ${configLocation}`, 'yellow');
    console.log('');

    this.print('📋 Configuration Values:', 'cyan');
    console.log(JSON.stringify(config, null, 2));
  }

  /**
   * Handle getting a specific configuration value
   * @param {string} key - Configuration key (dot notation supported)
   */
  handleConfigGet(key) {
    this.print(`⚙️  Configuration Value: ${key}`, 'blue');
    console.log('');

    const value = this.configManager.get(key);
    if (value !== undefined) {
      this.printSuccess(`${key}: ${JSON.stringify(value)}`);
    } else {
      this.printError(`Configuration key '${key}' not found`);
      this.printInfo('Use --config-show to see all available keys');
    }
  }

  /**
   * Handle setting a configuration value
   * @param {string} key - Configuration key (dot notation supported)
   * @param {string} value - Configuration value (will be parsed as JSON if possible)
   */
  handleConfigSet(key, value) {
    this.print(`⚙️  Setting Configuration: ${key}`, 'blue');
    console.log('');

    // Try to parse value as JSON, fallback to string
    let parsedValue;
    try {
      parsedValue = JSON.parse(value);
    } catch (error) {
      parsedValue = value;
    }

    this.configManager.set(key, parsedValue);
    this.printSuccess(`Configuration updated: ${key} = ${JSON.stringify(parsedValue)}`);

    // Show relevant tip if it's a commonly used setting
    if (key === 'apiBaseUrl') {
      this.printInfo('💡 This will affect all generated curl commands');
    } else if (key.includes('templateDefaults')) {
      this.printInfo('💡 This will be used as default in template generation');
    } else if (key.includes('authDefaults')) {
      this.printInfo('💡 This will be used for authentication-related operations');
    }
  }

  /**
   * Handle resetting configuration to defaults
   */
  handleConfigReset() {
    this.print('⚙️  Resetting Configuration to Defaults', 'blue');
    console.log('');

    this.printWarning('⚠️  This will reset ALL configuration to default values');
    console.log('Press Ctrl+C to cancel...');

    // In a real implementation, we might want to add a confirmation prompt
    // For now, we'll reset immediately
    this.configManager.reset();
    this.printSuccess('✅ Configuration reset to defaults');

    this.printInfo('💡 Run --config-show to see the default configuration');
  }

  /**
   * Handle configuration initialisation with guided setup
   */
  handleConfigInit() {
    this.print('⚙️  Configuration Initialization', 'blue');
    console.log('');

    this.print('🚀 Setting up API Helper configuration for your project...', 'green');
    console.log('');

    // Create basic project-specific configuration
    const projectDefaults = {
      apiBaseUrl: 'http://localhost:3000/api',
      templateDefaults: {
        projectName: 'My Project',
        userEmail: 'developer@example.com',
      },
      development: {
        debugMode: true,
        logRequests: false,
      },
    };

    // Check if we're in a git repository to customise settings
    try {
      const gitConfig = require('child_process').execSync('git config --get remote.origin.url', { encoding: 'utf8' }).trim();
      if (gitConfig.includes('task-management')) {
        projectDefaults.templateDefaults.projectName = 'Task Management Project';
        projectDefaults.apiBaseUrl = 'http://localhost:3000/api';
      }
    } catch (error) {
      // Not in a git repo, use defaults
    }

    // Merge with current config
    const currentConfig = this.configManager.getAll();
    const newConfig = this.configManager.deepMerge(currentConfig, projectDefaults);
    this.configManager.saveConfig(newConfig);

    this.printSuccess('✅ Configuration initialized successfully!');
    console.log('');
    this.print('📁 Configuration saved to:', 'yellow');
    console.log(this.configManager.configFile);
    console.log('');
    this.printInfo('💡 Run --config-show to review your settings');
    this.printInfo('💡 Use --config-set key value to customize settings');
  }

  /**
   * Handle showing configuration file path
   */
  handleConfigPath() {
    this.print('⚙️  Configuration File Location', 'blue');
    console.log('');

    const configPath = this.configManager.configFile;
    const exists = require('fs').existsSync(configPath);

    this.print('📁 Configuration File:', 'yellow');
    console.log(configPath);
    console.log('');

    if (exists) {
      this.printSuccess('✅ Configuration file exists');
      const stats = require('fs').statSync(configPath);
      console.log(`   Last modified: ${stats.mtime.toLocaleString()}`);
      console.log(`   Size: ${stats.size} bytes`);
    } else {
      this.printWarning('⚠️  Configuration file does not exist');
      this.printInfo('💡 Run --config-init to create one');
    }
  }

  /**
   * Handle token save command
   * @param {string} sessionId - Session identifier
   * @param {string} token - JWT token to save
   */
  handleTokenSave(sessionId, token) {
    this.print(`💾 Saving token for session: ${sessionId}`, 'blue');
    console.log('');

    try {
      const { TokenManagerCLI } = require('./token-manager.js');
      const tokenManager = new TokenManagerCLI();

      // Use the storage directly for more control
      const { execSync } = require('child_process');
      const result = execSync(`node "${__dirname}/token-manager.js" save "${sessionId}" "${token}"`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      this.printSuccess('Token saved successfully!');
      this.printInfo('💡 Use --token-load to restore this session');
    } catch (error) {
      this.printError('Failed to save token');
      if (error.message.includes('disabled')) {
        this.printInfo('💡 Token persistence is disabled. Set TASK_API_ENABLE_TOKEN_PERSISTENCE=true');
      }
    }
  }

  /**
   * Handle token load command
   * @param {string} sessionId - Session identifier
   */
  handleTokenLoad(sessionId) {
    this.print(`🔄 Loading token for session: ${sessionId}`, 'blue');
    console.log('');

    try {
      const { execSync } = require('child_process');
      const token = execSync(`node "${__dirname}/token-manager.js" load "${sessionId}"`, {
        encoding: 'utf8',
        stdio: 'pipe',
      }).trim();

      if (token) {
        this.printSuccess('Token loaded successfully!');
        console.log('');
        this.print('🔑 Token:', 'green');
        console.log(token);
        console.log('');
        this.print('💡 Usage:', 'cyan');
        console.log('export TOKEN="' + token + '"');
        console.log('# Now you can use the token in your API requests');
      } else {
        this.printWarning('No token found for this session');
      }
    } catch (error) {
      this.printError('Failed to load token');
      this.printInfo('💡 Check that the session exists with --token-list');
    }
  }

  /**
   * Handle token list command
   */
  handleTokenList() {
    this.print('📋 Listing saved tokens...', 'blue');
    console.log('');

    try {
      const { execSync } = require('child_process');
      const output = execSync(`node "${__dirname}/token-manager.js" list`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      if (output.trim()) {
        console.log(output);
      } else {
        this.printWarning('No saved tokens found');
        this.printInfo('💡 Use --token-save to save a token');
      }
    } catch (error) {
      this.printError('Failed to list tokens');
      if (error.message.includes('disabled')) {
        this.printInfo('💡 Token persistence is disabled');
      }
    }
  }

  /**
   * Handle token clear command
   * @param {string} sessionId - Session identifier to clear
   */
  handleTokenClear(sessionId) {
    this.print(`🗑️  Clearing token for session: ${sessionId}`, 'blue');
    console.log('');

    try {
      const { execSync } = require('child_process');
      execSync(`node "${__dirname}/token-manager.js" clear "${sessionId}"`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      this.printSuccess('Token cleared successfully!');
    } catch (error) {
      this.printError('Failed to clear token');
      this.printInfo('💡 Check that the session exists with --token-list');
    }
  }

  /**
   * Handle token clear all command
   */
  handleTokenClearAll() {
    this.print('🗑️  Clearing all saved tokens...', 'yellow');
    this.printWarning('⚠️  This will remove all cached authentication tokens');
    console.log('');

    // In a real interactive environment, we might want confirmation
    // For now, proceed with the operation
    try {
      const { execSync } = require('child_process');
      const output = execSync(`node "${__dirname}/token-manager.js" clear-all`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      this.printSuccess('All tokens cleared successfully!');
      if (output.includes('Cleared')) {
        console.log(output.trim());
      }
    } catch (error) {
      this.printError('Failed to clear tokens');
    }
  }

  /**
   * Handle token status command
   */
  handleTokenStatus() {
    this.print('📊 Token Persistence Status', 'blue');
    console.log('');

    try {
      const { execSync } = require('child_process');
      const statusOutput = execSync(`node "${__dirname}/token-manager.js" status`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      const status = JSON.parse(statusOutput);

      this.print('Configuration:', 'yellow');
      console.log(`  Enabled: ${status.enabled ? '✅ Yes' : '❌ No'}`);
      console.log(`  Storage Directory: ${status.storageDir}`);
      console.log(`  Environment: ${status.environment}`);
      console.log(`  Total Sessions: ${status.totalSessions}`);
      console.log('');

      if (status.totalSessions > 0) {
        this.print('Recent Sessions:', 'yellow');
        status.sessions.slice(0, 3).forEach((session, index) => {
          const timeAgo = Math.round((Date.now() - new Date(session.createdAt)) / (1000 * 60));
          console.log(`  ${index + 1}. ${session.sessionId} (${timeAgo}m ago)`);
        });

        if (status.totalSessions > 3) {
          console.log(`  ... and ${status.totalSessions - 3} more`);
        }
      } else {
        this.printInfo('💡 No saved sessions. Use --token-save to save tokens');
      }

      console.log('');
      this.print('Usage Tips:', 'cyan');
      console.log('  # Save current session');
      console.log('  node scripts/api-helper.js --token-save my-session $TOKEN');
      console.log('');
      console.log('  # Load session for use');
      console.log('  export TOKEN=$(node scripts/api-helper.js --token-load my-session)');
      console.log('');
      console.log('  # Integration with shell helpers');
      console.log('  source scripts/test-api.sh');
      console.log('  api_session_load my-session');

    } catch (error) {
      this.printError('Failed to get token status');
      if (error.message.includes('disabled')) {
        this.printWarning('Token persistence is disabled');
        this.printInfo('💡 Set TASK_API_ENABLE_TOKEN_PERSISTENCE=true to enable');
      }
    }
  }
}

// Main execution
if (require.main === module) {
  const cli = new ApiHelperCli();
  const args = process.argv.slice(2);

  try {
    cli.run(args);
  } catch (error) {
    console.error(`${colours.red}❌ Unexpected error:${colours.reset}`);
    console.error(error.message);
    if (process.env.NODE_ENV === 'development') {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Export for testing
module.exports = {
  ShellDetector,
  JsonValidator,
  JsonEscaper,
  ConfigManager,
  ApiTemplateEngine,
  BatchProcessor,
  ApiHelperCli,
};