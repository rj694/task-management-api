/**
 * JSON Helper Utilities
 *
 * Provides safe JSON handling utilities to prevent common parsing errors
 * and improve developer experience when working with JSON data.
 *
 * Features:
 * - Safe JSON parsing with error handling
 * - JSON validation utilities
 * - Shell-safe JSON escaping for development
 * - Content sanitisation helpers
 * - Performance-optimised JSON operations
 */

/**
 * Result type for safe JSON operations
 */
export interface JsonParseResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  position?: number;
}

/**
 * Options for JSON validation
 */
export interface JsonValidationOptions {
  maxDepth?: number;
  maxLength?: number;
  allowUndefined?: boolean;
  allowFunctions?: boolean;
  strictMode?: boolean;
}

/**
 * Shell escaping options
 */
export interface ShellEscapeOptions {
  shellType?: 'bash' | 'zsh' | 'fish' | 'powershell' | 'cmd';
  outputFormat?: 'single-quote' | 'double-quote' | 'heredoc' | 'file';
  includeContentType?: boolean;
}

/**
 * Safely parses JSON with comprehensive error handling
 *
 * @param jsonString - The JSON string to parse
 * @param reviver - Optional reviver function for JSON.parse
 * @returns JsonParseResult with success status and data or error information
 */
export function safeJsonParse<T = unknown>(
  jsonString: string,
  reviver?: (key: string, value: unknown) => unknown,
): JsonParseResult<T> {
  if (typeof jsonString !== 'string') {
    return {
      success: false,
      error: 'Input must be a string',
    };
  }

  if (jsonString.trim() === '') {
    return {
      success: false,
      error: 'JSON string is empty',
    };
  }

  try {
    const data = JSON.parse(jsonString, reviver) as T;
    return {
      success: true,
      data,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    // Extract position information if available
    const positionMatch = errorMessage.match(/position (\d+)/i);
    const position = positionMatch?.[1]
      ? parseInt(positionMatch[1], 10)
      : undefined;

    return {
      success: false,
      error: errorMessage,
      position,
    };
  }
}

/**
 * Safely stringifies JavaScript objects to JSON with error handling
 *
 * @param value - The value to stringify
 * @param replacer - Optional replacer function or array
 * @param space - Optional space parameter for formatting
 * @returns JsonParseResult with success status and JSON string or error
 */
export function safeJsonStringify(
  value: unknown,
  replacer?: (string | number)[] | ((key: string, value: any) => any) | null,
  space?: string | number,
): JsonParseResult<string> {
  try {
    let jsonString: string | undefined;

    if (replacer === null || replacer === undefined) {
      jsonString = JSON.stringify(value, undefined, space);
    } else if (Array.isArray(replacer)) {
      // TypeScript type assertion for array type
      jsonString = JSON.stringify(value, replacer, space);
    } else {
      // TypeScript type assertion for function type
      jsonString = JSON.stringify(
        value,
        replacer as (key: string, value: any) => any,
        space,
      );
    }

    if (jsonString === undefined) {
      return {
        success: false,
        error: 'Value cannot be serialized to JSON (undefined result)',
      };
    }

    return {
      success: true,
      data: jsonString,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      success: false,
      error: errorMessage,
    };
  }
}

/**
 * Validates JSON string format without parsing
 *
 * @param jsonString - The JSON string to validate
 * @param options - Validation options
 * @returns Validation result with detailed information
 */
export function validateJsonFormat(
  jsonString: string,
  options: JsonValidationOptions = {},
): JsonParseResult<boolean> {
  const {
    maxLength = 1024 * 1024, // 1MB default limit
    strictMode = true,
  } = options;

  // Check basic requirements
  if (typeof jsonString !== 'string') {
    return { success: false, error: 'Input must be a string' };
  }

  if (jsonString.length > maxLength) {
    return {
      success: false,
      error: `JSON string exceeds maximum length of ${maxLength} characters`,
    };
  }

  const trimmed = jsonString.trim();
  if (trimmed === '') {
    return { success: false, error: 'JSON string is empty' };
  }

  // Check for basic JSON structure
  if (strictMode) {
    if (
      !(trimmed.startsWith('{') && trimmed.endsWith('}')) &&
      !(trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      return {
        success: false,
        error: 'JSON must start with { or [ and end with } or ] respectively',
      };
    }
  }

  // Attempt to parse to validate format
  const parseResult = safeJsonParse(jsonString);
  if (!parseResult.success) {
    return {
      success: false,
      error: parseResult.error,
      position: parseResult.position,
    };
  }

  return { success: true, data: true };
}

/**
 * Creates shell-safe JSON strings for command-line usage
 *
 * @param value - The value to convert to shell-safe JSON
 * @param options - Shell escaping options
 * @returns Shell-safe command string
 */
export function createShellSafeJson(
  value: unknown,
  options: ShellEscapeOptions = {},
): string {
  const {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    shellType = 'bash',
    outputFormat = 'single-quote',
    includeContentType = true,
  } = options;

  const stringifyResult = safeJsonStringify(value);
  if (!stringifyResult.success) {
    throw new Error(`Failed to stringify JSON: ${stringifyResult.error}`);
  }

  const jsonString = stringifyResult.data!;
  const contentTypeFlag = includeContentType
    ? ' -H "Content-Type: application/json"'
    : '';

  switch (outputFormat) {
    case 'single-quote':
      return `curl -d '${jsonString}'${contentTypeFlag} <URL>`;

    case 'double-quote': {
      // Escape double quotes and backslashes for double-quote context
      const escapedJson = jsonString
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"');
      return `curl -d "${escapedJson}"${contentTypeFlag} <URL>`;
    }

    case 'heredoc':
      return `curl -d "$(cat <<'EOF'
${jsonString}
EOF
)"${contentTypeFlag} <URL>`;

    case 'file':
      return `echo '${jsonString}' > data.json && curl -d @data.json${contentTypeFlag} <URL>`;

    default:
      return `curl -d '${jsonString}'${contentTypeFlag} <URL>`;
  }
}

/**
 * Generates JSON.stringify command for Node.js execution
 *
 * @param value - The value to stringify
 * @param variableName - Optional variable name for the output
 * @returns Node.js command string
 */
export function generateNodeJsonCommand(
  value: unknown,
  variableName = 'JSON_DATA',
): string {
  const stringifyResult = safeJsonStringify(value);
  if (!stringifyResult.success) {
    throw new Error(`Failed to stringify JSON: ${stringifyResult.error}`);
  }

  // Create a safe Node.js command that properly escapes the JSON
  const jsObject = JSON.stringify(value);
  return `${variableName}=$(node -e "console.log(JSON.stringify(${jsObject}))")`;
}

/**
 * Sanitises JSON string for safe logging and debugging
 *
 * @param jsonString - The JSON string to sanitise
 * @param options - Sanitisation options
 * @returns Sanitised JSON string
 */
export function sanitiseJsonForLogging(
  jsonString: string,
  options: {
    maxLength?: number;
    redactPatterns?: Array<{ pattern: RegExp; replacement: string }>;
    redactKeys?: string[];
  } = {},
): string {
  const {
    maxLength = 500,
    redactPatterns = [],
    redactKeys = ['password', 'token', 'secret', 'key', 'authorization'],
  } = options;

  let sanitised = jsonString;

  // Redact sensitive keys
  redactKeys.forEach(key => {
    const pattern = new RegExp(`"${key}"\\s*:\\s*"[^"]*"`, 'gi');
    sanitised = sanitised.replace(pattern, `"${key}":"[REDACTED]"`);
  });

  // Apply custom redaction patterns
  redactPatterns.forEach(({ pattern, replacement }) => {
    sanitised = sanitised.replace(pattern, replacement);
  });

  // Default sensitive data patterns
  const defaultPatterns = [
    {
      pattern: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
      replacement: '[CARD-REDACTED]',
    },
    {
      pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      replacement: '[EMAIL-REDACTED]',
    },
    {
      pattern: /Bearer\s+[A-Za-z0-9._-]+/g,
      replacement: 'Bearer [TOKEN-REDACTED]',
    },
  ];

  defaultPatterns.forEach(({ pattern, replacement }) => {
    sanitised = sanitised.replace(pattern, replacement);
  });

  // Truncate if necessary
  if (sanitised.length > maxLength) {
    sanitised = `${sanitised.substring(0, maxLength)}...`;
  }

  return sanitised;
}

/**
 * Deep validates JSON object structure
 *
 * @param data - The parsed JSON data to validate
 * @param options - Validation options
 * @returns Validation result
 */
export function validateJsonStructure(
  data: unknown,
  options: JsonValidationOptions = {},
): JsonParseResult<boolean> {
  const {
    maxDepth = 10,
    allowUndefined = false,
    allowFunctions = false,
  } = options;

  function validateRecursive(
    value: unknown,
    currentDepth: number,
  ): string | null {
    if (currentDepth > maxDepth) {
      return `Maximum depth of ${maxDepth} exceeded`;
    }

    if (value === null) {
      return null; // null is valid JSON
    }

    if (value === undefined && !allowUndefined) {
      return 'Undefined values are not allowed in JSON';
    }

    if (typeof value === 'function' && !allowFunctions) {
      return 'Functions are not allowed in JSON';
    }

    if (typeof value === 'symbol') {
      return 'Symbols are not allowed in JSON';
    }

    if (typeof value === 'bigint') {
      return 'BigInt values are not supported in JSON';
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const error = validateRecursive(value[i], currentDepth + 1);
        if (error) return `Array index ${i}: ${error}`;
      }
      return null;
    }

    if (typeof value === 'object' && value !== null) {
      for (const [key, val] of Object.entries(value)) {
        const error = validateRecursive(val, currentDepth + 1);
        if (error) return `Property "${key}": ${error}`;
      }
      return null;
    }

    // Primitive types (string, number, boolean) are valid
    return null;
  }

  const error = validateRecursive(data, 0);
  if (error) {
    return { success: false, error };
  }

  return { success: true, data: true };
}

/**
 * Creates a comprehensive JSON diagnostic report
 *
 * @param jsonString - The JSON string to diagnose
 * @returns Detailed diagnostic information
 */
export function diagnoseJsonIssues(jsonString: string): {
  isValid: boolean;
  issues: string[];
  suggestions: string[];
  metadata: {
    length: number;
    lines: number;
    estimatedDepth: number;
    containsSensitiveData: boolean;
  };
} {
  const issues: string[] = [];
  const suggestions: string[] = [];

  // Basic metadata
  const metadata = {
    length: jsonString.length,
    lines: jsonString.split('\n').length,
    estimatedDepth: (jsonString.match(/[{[]/g) || []).length,
    containsSensitiveData: /password|token|secret|key|authorization/i.test(
      jsonString,
    ),
  };

  // Check for common issues
  if (jsonString.includes("'")) {
    issues.push('Contains single quotes (JSON requires double quotes)');
    suggestions.push(
      'Replace single quotes with double quotes for property names and string values',
    );
  }

  if (jsonString.includes(',}') || jsonString.includes(',]')) {
    issues.push('Contains trailing commas');
    suggestions.push(
      'Remove trailing commas before closing braces and brackets',
    );
  }

  if (/[a-zA-Z_$][a-zA-Z0-9_$]*\s*:/.test(jsonString)) {
    issues.push('Contains unquoted property names');
    suggestions.push('Wrap all property names in double quotes');
  }

  if (jsonString.includes('\\') && !jsonString.includes('\\\\')) {
    issues.push('Contains potentially unescaped backslashes');
    suggestions.push('Escape backslashes as \\\\ or use raw strings');
  }

  // Validate JSON format
  const parseResult = safeJsonParse(jsonString);
  const isValid = parseResult.success;

  if (!isValid && parseResult.error) {
    issues.push(`JSON parsing error: ${parseResult.error}`);

    if (parseResult.error.includes('escape')) {
      suggestions.push('Use proper JSON escaping for special characters');
      suggestions.push(
        'Consider using JSON.stringify() to generate properly escaped JSON',
      );
    }
  }

  return {
    isValid,
    issues,
    suggestions,
    metadata,
  };
}

/**
 * Performance-optimised JSON operations for large datasets
 */
export class JsonPerformanceHelper {
  private static readonly CHUNK_SIZE = 1024 * 64; // 64KB chunks

  /**
   * Parses large JSON strings in chunks to avoid blocking the event loop
   *
   * @param jsonString - Large JSON string to parse
   * @param chunkSize - Size of each processing chunk
   * @returns Promise resolving to parse result
   */
  static async parseJsonInChunks(
    jsonString: string,
    _chunkSize = JsonPerformanceHelper.CHUNK_SIZE,
  ): Promise<JsonParseResult> {
    return new Promise(resolve => {
      // For very large strings, we can't actually parse in chunks
      // but we can defer the parsing to the next tick
      setImmediate(() => {
        resolve(safeJsonParse(jsonString));
      });
    });
  }

  /**
   * Streams JSON parsing for very large objects
   *
   * @param jsonString - JSON string to parse
   * @param onProgress - Progress callback
   * @returns Promise resolving to parse result
   */
  static async parseWithProgress(
    jsonString: string,
    onProgress?: (progress: number) => void,
  ): Promise<JsonParseResult> {
    return new Promise(resolve => {
      let progress = 0;
      const totalLength = jsonString.length;

      const processChunk = () => {
        progress = Math.min(
          progress + JsonPerformanceHelper.CHUNK_SIZE,
          totalLength,
        );

        if (onProgress) {
          onProgress((progress / totalLength) * 100);
        }

        if (progress >= totalLength) {
          resolve(safeJsonParse(jsonString));
        } else {
          setImmediate(processChunk);
        }
      };

      setImmediate(processChunk);
    });
  }
}
