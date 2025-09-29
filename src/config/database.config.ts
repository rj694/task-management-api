import type { Configuration, DatabaseConfig } from './configuration.interface';

/**
 * Database configuration utilities
 */

/**
 * Get database configuration from the main configuration object
 */
export const getDatabaseConfig = (config: Configuration): DatabaseConfig =>
  config.database;

/**
 * Get Prisma connection configuration
 */
export const getPrismaConfig = (config: Configuration) => {
  const dbConfig = getDatabaseConfig(config);
  const connectionPoolUrl = getDatabaseUrlWithPooling(config);

  return {
    datasources: {
      db: {
        url: connectionPoolUrl,
      },
    },
    // Connection pooling configuration
    log: dbConfig.logQueries
      ? [
          { emit: 'event' as const, level: 'query' as const },
          { emit: 'event' as const, level: 'error' as const },
          { emit: 'event' as const, level: 'info' as const },
          { emit: 'event' as const, level: 'warn' as const },
        ]
      : [{ emit: 'event' as const, level: 'error' as const }],
    errorFormat: 'colorless' as const,
    __internal: {
      engine: {
        // Connection pool settings that affect the internal engine
        maxIdleConnections: dbConfig.connectionPool.minConnections,
        maxOpenConnections: dbConfig.connectionPool.maxConnections,
        connectionTimeout: dbConfig.connectionTimeout,
      },
    },
  };
};

/**
 * Get database URL for the current environment
 * This handles test database URL override
 */
export const getDatabaseUrl = (config: Configuration): string => {
  const dbConfig = getDatabaseConfig(config);

  // Use test database URL if in test environment and TEST_DATABASE_URL is set
  if (config.app.environment === 'test' && process.env.DATABASE_URL_TEST) {
    return process.env.DATABASE_URL_TEST;
  }

  return dbConfig.url;
};

/**
 * Validate database connection URL format
 */
export const validateDatabaseUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:';
  } catch {
    return false;
  }
};

/**
 * Get database URL with connection pooling parameters
 */
export const getDatabaseUrlWithPooling = (config: Configuration): string => {
  const dbConfig = getDatabaseConfig(config);
  const baseUrl = getDatabaseUrl(config);
  const poolConfig = dbConfig.connectionPool;

  try {
    const url = new URL(baseUrl);

    // Add connection pooling query parameters
    const params = new URLSearchParams();
    params.set('connection_limit', poolConfig.maxConnections.toString());
    params.set(
      'pool_timeout',
      Math.floor(poolConfig.acquireTimeout / 1000).toString(),
    ); // Convert to seconds

    // Add schema parameter if not present (required by Prisma)
    if (!url.searchParams.has('schema')) {
      params.set('schema', 'public');
    }

    // Preserve existing query parameters
    url.searchParams.forEach((value, key) => {
      if (!params.has(key)) {
        params.set(key, value);
      }
    });

    url.search = params.toString();
    return url.toString();
  } catch {
    // Fallback to original URL if parsing fails
    return baseUrl;
  }
};

/**
 * Get connection pool configuration for external pool managers
 */
export const getConnectionPoolConfig = (config: Configuration) => {
  const dbConfig = getDatabaseConfig(config);
  const poolConfig = dbConfig.connectionPool;

  return {
    min: poolConfig.minConnections,
    max: poolConfig.maxConnections,
    acquireTimeoutMillis: poolConfig.acquireTimeout,
    idleTimeoutMillis: poolConfig.idleTimeout,
    maxLifetimeMillis: poolConfig.maxLifetime,
    validation: {
      enabled: poolConfig.connectionValidation,
      timeout: poolConfig.validationTimeout,
    },
    leakDetectionThreshold: poolConfig.leakDetectionThreshold,
    allowExitOnIdle: poolConfig.allowExitOnIdle,
    evictionRunIntervalMillis: poolConfig.evictionRunIntervalMillis,
    numTestsPerEvictionRun: poolConfig.numTestsPerRun,
  };
};

/**
 * Validate connection pool configuration
 */
export const validateConnectionPoolConfig = (
  config: Configuration,
): {
  isValid: boolean;
  errors?: string[];
} => {
  const poolConfig = config.database.connectionPool;
  const errors: string[] = [];

  // Validate pool size constraints
  if (poolConfig.minConnections > poolConfig.maxConnections) {
    errors.push('minConnections cannot be greater than maxConnections');
  }

  if (poolConfig.minConnections < 0) {
    errors.push('minConnections must be non-negative');
  }

  if (poolConfig.maxConnections < 1) {
    errors.push('maxConnections must be at least 1');
  }

  // Validate timeout constraints
  if (poolConfig.acquireTimeout < 1000) {
    errors.push('acquireTimeout should be at least 1000ms');
  }

  if (poolConfig.idleTimeout < poolConfig.acquireTimeout) {
    errors.push('idleTimeout should be greater than acquireTimeout');
  }

  if (poolConfig.maxLifetime < poolConfig.idleTimeout) {
    errors.push('maxLifetime should be greater than idleTimeout');
  }

  // Validate validation timeout
  if (poolConfig.connectionValidation && poolConfig.validationTimeout < 1000) {
    errors.push(
      'validationTimeout should be at least 1000ms when validation is enabled',
    );
  }

  return {
    isValid: errors.length === 0,
    errors: errors.length > 0 ? errors : undefined,
  };
};

/**
 * Extract database connection information for debugging (without credentials)
 */
export const getDatabaseConnectionInfo = (config: Configuration) => {
  const dbConfig = getDatabaseConfig(config);
  const poolConfig = dbConfig.connectionPool;

  try {
    const url = new URL(dbConfig.url);
    return {
      host: url.hostname,
      port: url.port || '5432',
      database: url.pathname.slice(1), // Remove leading '/'
      protocol: url.protocol,
      connectionPool: {
        minConnections: poolConfig.minConnections,
        maxConnections: poolConfig.maxConnections,
        acquireTimeout: poolConfig.acquireTimeout,
        idleTimeout: poolConfig.idleTimeout,
        maxLifetime: poolConfig.maxLifetime,
        validationEnabled: poolConfig.connectionValidation,
      },
    };
  } catch {
    return {
      error: 'Invalid database URL format',
    };
  }
};
