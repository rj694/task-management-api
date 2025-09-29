import { SetMetadata } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AuthUserDto } from '../../modules/auth/dto';

/**
 * Request object interface for debounce operations
 */
interface DebounceRequest {
  user?: AuthUserDto;
  userId?: string;
  ip?: string;
  connection?: {
    remoteAddress?: string;
  };
  socket?: {
    remoteAddress?: string;
  };
}

/**
 * Configuration options for request debouncing
 */
export interface DebounceOptions {
  /**
   * Debounce window in milliseconds
   * Requests within this window will be rejected with a 429 status
   * @default 1000
   */
  windowMs?: number;

  /**
   * Custom key generator function for Redis debounce key
   * If not provided, uses method + URL + user ID as default
   */
  keyGenerator?: (context: ExecutionContext) => string;

  /**
   * Whether to include request body in key generation (for POST/PUT requests)
   * @default false
   */
  includeBody?: boolean;

  /**
   * Whether to include query parameters in key generation
   * @default true
   */
  includeQuery?: boolean;

  /**
   * Custom error message for debounced requests
   * @default "Request too frequent. Please wait before retrying."
   */
  message?: string;

  /**
   * Whether to bypass debouncing for certain conditions
   */
  skipIf?: (context: ExecutionContext) => boolean;
}

/**
 * Metadata key for debounce decorator
 */
export const DEBOUNCE_METADATA = 'debounce:options';

/**
 * Decorator to enable request debouncing for an endpoint
 *
 * Prevents duplicate requests within a specified time window using Redis.
 * Useful for preventing accidental double-clicks or rapid API calls.
 *
 * @param options - Debounce configuration options
 *
 * @example
 * ```typescript
 * @Debounce({
 *   windowMs: 5000, // 5 second window
 *   includeBody: true, // Include request body in key
 *   message: 'Please wait before creating another project'
 * })
 * @Post()
 * async createProject(@Body() createProjectDto: CreateProjectDto) {
 *   return this.projectsService.create(createProjectDto);
 * }
 * ```
 *
 * Default key format: `debounce:${method}:${path}:${userId}:${queryHash}`
 * With body: `debounce:${method}:${path}:${userId}:${queryHash}:${bodyHash}`
 */
export const Debounce = (options: DebounceOptions = {}) => {
  return SetMetadata(DEBOUNCE_METADATA, {
    windowMs: 1000,
    includeQuery: true,
    includeBody: false,
    message: 'Request too frequent. Please wait before retrying.',
    ...options,
  });
};

/**
 * Utility class for debounce key generation and operations
 */
export class DebounceUtils {
  /**
   * Generate a default debounce key for a request
   */
  static generateDefaultKey(
    method: string,
    path: string,
    userId: string,
    query?: Record<string, unknown>,
    body?: Record<string, unknown>,
    options: DebounceOptions = {},
  ): string {
    const parts = ['debounce', method.toLowerCase(), path, userId];

    // Add query parameters hash if enabled
    if (options.includeQuery && query && Object.keys(query).length > 0) {
      const queryHash = this.hashObject(query);
      parts.push(queryHash);
    }

    // Add body hash if enabled
    if (options.includeBody && body && Object.keys(body).length > 0) {
      const bodyHash = this.hashObject(body);
      parts.push(bodyHash);
    }

    return parts.join(':');
  }

  /**
   * Create a simple hash from an object for key generation
   */
  private static hashObject(obj: Record<string, unknown>): string {
    const str = JSON.stringify(obj, Object.keys(obj).sort());
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Extract user ID from request context
   */
  static extractUserId(request: DebounceRequest): string {
    // Try different ways to get user ID
    if (request.user?.id) return request.user.id;
    if (request.userId) return request.userId;

    // Fallback to IP address for anonymous users
    const ip =
      request.ip ||
      request.connection?.remoteAddress ||
      request.socket?.remoteAddress ||
      'unknown';
    return `anonymous:${ip}`;
  }

  /**
   * Clean path for key generation (remove dynamic segments)
   */
  static cleanPath(path: string): string {
    return path
      .replace(
        /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
        '/:id',
      ) // UUID
      .replace(/\/\d+/g, '/:id') // Numbers
      .replace(/\/[^/]+\.(json|xml|csv)$/i, '/:file'); // File extensions
  }
}
