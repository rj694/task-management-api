import { Client } from 'pg';

/**
 * Standalone database connection validator for startup health checks
 *
 * This utility provides lightweight database connectivity validation that doesn't
 * depend on the NestJS dependency injection container or Prisma. It's designed
 * to be used during application startup before modules are fully initialised.
 *
 * Industry best practice: Startup validation should be independent of application dependencies.
 */

export interface DatabaseConnectionResult {
  success: boolean;
  responseTimeMs: number;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  connectionString?: string;
}

export interface DatabaseConnectionOptions {
  timeoutMs?: number;
  retryAttempts?: number;
  retryDelayMs?: number;
}

/**
 * Validate database connectivity using a direct PostgreSQL connection
 *
 * @param connectionUrl - Database connection URL
 * @param options - Connection options with timeout and retry configuration
 * @returns Promise with connection result details
 */
export async function validateDatabaseConnection(
  connectionUrl: string,
  options: DatabaseConnectionOptions = {},
): Promise<DatabaseConnectionResult> {
  const { timeoutMs = 10000, retryAttempts = 1, retryDelayMs = 1000 } = options;

  const startTime = Date.now();

  for (let attempt = 1; attempt <= retryAttempts; attempt++) {
    try {
      const client = new Client({
        connectionString: connectionUrl,
        connectionTimeoutMillis: timeoutMs,
        query_timeout: timeoutMs,
        statement_timeout: timeoutMs,
      });

      // Create timeout promise
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Database connection timeout after ${timeoutMs}ms`));
        }, timeoutMs);
      });

      // Connection and query promise
      const connectionPromise = (async () => {
        await client.connect();
        try {
          // Simple health check query
          await client.query('SELECT 1 as health_check');
          return true;
        } finally {
          await client.end();
        }
      })();

      // Race between connection and timeout
      await Promise.race([connectionPromise, timeoutPromise]);

      const responseTime = Date.now() - startTime;

      return {
        success: true,
        responseTimeMs: responseTime,
        connectionString: sanitiseConnectionString(connectionUrl),
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Check if we should retry
      const isRetryable = isDatabaseErrorRetryable(errorMessage);
      const isLastAttempt = attempt === retryAttempts;

      if (isRetryable && !isLastAttempt) {
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }

      // Return error result
      return {
        success: false,
        responseTimeMs: responseTime,
        error: {
          code: classifyDatabaseError(errorMessage),
          message: errorMessage,
          retryable: isRetryable,
        },
        connectionString: sanitiseConnectionString(connectionUrl),
      };
    }
  }

  // This should never be reached, but TypeScript requires it
  const responseTime = Date.now() - startTime;
  return {
    success: false,
    responseTimeMs: responseTime,
    error: {
      code: 'UNKNOWN_ERROR',
      message: 'Unexpected error in retry loop',
      retryable: false,
    },
    connectionString: sanitiseConnectionString(connectionUrl),
  };
}

/**
 * Sanitise connection string for logging (remove credentials)
 */
function sanitiseConnectionString(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    if (url.password) {
      url.password = '***';
    }
    if (url.username) {
      url.username = `${url.username.substring(0, 3)}***`;
    }
    return url.toString();
  } catch {
    return '[invalid_url]';
  }
}

/**
 * Classify database error for better error handling
 */
function classifyDatabaseError(errorMessage: string): string {
  if (errorMessage.includes('timeout')) return 'DB_TIMEOUT';
  if (errorMessage.includes('connection refused'))
    return 'DB_CONNECTION_REFUSED';
  if (errorMessage.includes('authentication failed')) return 'DB_AUTH_FAILED';
  if (
    errorMessage.includes('database') &&
    errorMessage.includes('does not exist')
  )
    return 'DB_NOT_FOUND';
  if (errorMessage.includes('too many connections'))
    return 'DB_CONNECTION_LIMIT';
  if (errorMessage.includes('ENOTFOUND')) return 'DB_HOST_NOT_FOUND';
  if (errorMessage.includes('ECONNREFUSED')) return 'DB_CONNECTION_REFUSED';
  return 'DB_UNKNOWN_ERROR';
}

/**
 * Determine if database error is retryable
 */
function isDatabaseErrorRetryable(errorMessage: string): boolean {
  const retryableErrors = [
    'timeout',
    'connection refused',
    'too many connections',
    'ENOTFOUND',
    'ECONNREFUSED',
    'ETIMEDOUT',
  ];

  return retryableErrors.some(error =>
    errorMessage.toLowerCase().includes(error.toLowerCase()),
  );
}
