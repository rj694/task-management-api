/**
 * Environment-specific configuration utilities
 * Provides configuration overrides based on NODE_ENV
 */

export interface EnvironmentConfig {
  [key: string]: string | undefined;
}

/**
 * Get environment-specific configuration
 * Returns configuration object based on current NODE_ENV
 */
export function getEnvironmentConfig(): EnvironmentConfig {
  const env = process.env.NODE_ENV || 'development';

  switch (env) {
    case 'development':
      return {
        NODE_ENV: 'development',
        LOG_LEVEL: process.env.LOG_LEVEL || 'debug',
        // Add any development-specific overrides here
      };

    case 'test':
      return {
        NODE_ENV: 'test',
        LOG_LEVEL: process.env.LOG_LEVEL || 'error',
        // Add any test-specific overrides here
      };

    case 'production':
      return {
        NODE_ENV: 'production',
        LOG_LEVEL: process.env.LOG_LEVEL || 'info',
        // Add any production-specific overrides here
      };

    default:
      return {};
  }
}
