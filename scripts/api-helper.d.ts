/**
 * TypeScript declarations for api-helper.js
 *
 * Provides JSON escaping and validation utilities for API testing
 */

export interface ApiHelperConfig {
  /**
   * Base URL for API requests
   */
  baseUrl: string;

  /**
   * Request timeout in milliseconds
   */
  timeout?: number;
}

export interface EscapeResult {
  /**
   * Whether the operation was successful
   */
  success: boolean;

  /**
   * Escaped JSON string (if successful)
   */
  escapedJson?: string;

  /**
   * Error message (if unsuccessful)
   */
  error?: string;
}

export interface ValidationResult {
  /**
   * Whether the JSON is valid
   */
  valid: boolean;

  /**
   * Error message (if invalid)
   */
  error?: string;

  /**
   * Parsed JSON object (if valid)
   */
  parsed?: any;
}

/**
 * Escape JSON string for safe shell usage
 */
export function escapeJson(jsonString: string): EscapeResult;

/**
 * Validate JSON string format
 */
export function validateJson(jsonString: string): ValidationResult;

/**
 * Generate curl command with proper escaping
 */
export function generateCurlCommand(
  method: string,
  endpoint: string,
  data?: any,
  headers?: Record<string, string>
): string;

/**
 * Get shell information and compatibility
 */
export function getShellInfo(): {
  shell: string;
  platform: string;
  features: string[];
};

/**
 * Shell detection utility class
 */
export class ShellDetector {
  static detect(): {
    shell: string;
    platform: string;
    features: string[];
  };
  static supportsHeredoc(): boolean;
}

/**
 * JSON validation utility class
 */
export class JsonValidator {
  static validate(input: string): ValidationResult;
  static sanitize(input: string): string;
}

/**
 * JSON escaping utility class
 */
export class JsonEscaper {
  static escape(input: string, shellType?: string): EscapeResult;
  static escapeForBash(input: string): string;
  static escapeForPowershell(input: string): string;
}

/**
 * API helper CLI utility class
 */
export class ApiHelperCli {
  static run(args: string[]): void;
  static generateCurlCommand(endpoint: string, data: string, options?: any): string;
}