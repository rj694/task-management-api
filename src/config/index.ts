/**
 * Central configuration module exports
 * Provides type-safe, validated configuration for the entire application
 */

import { ConfigModule } from '@nestjs/config';
import { appConfigFactory } from './app.config';
import { getEnvironmentConfig } from './environments';

// Export all configuration utilities and interfaces
export * from './configuration.interface';
export * from './app.config';
export * from './database.config';
export * from './redis.config';
export { getEnvironmentConfig } from './environments';
export * from './email.config';
export * from './sentry.config';

// Re-export specific types for convenience
export type {
  Configuration,
  FileUploadConfig,
} from './configuration.interface';

/**
 * NestJS ConfigModule configuration for the application
 * This sets up Joi validation and environment-specific configuration
 */
export const configModuleOptions = {
  isGlobal: true, // Make configuration available globally
  load: [appConfigFactory], // Load and validate configuration on startup
  envFilePath: ['.env.local', '.env'], // Load environment files in priority order
  ignoreEnvFile: process.env.NODE_ENV === 'production', // Don't load .env files in production
  expandVariables: true, // Allow variable expansion in .env files
  cache: true, // Cache configuration for better performance
};

/**
 * Pre-configured ConfigModule for easy import in AppModule
 */
export const AppConfigModule = ConfigModule.forRoot(configModuleOptions);

/**
 * Configuration service utilities for common operations
 */
export class ConfigUtils {
  /**
   * Get merged configuration with environment overrides
   */
  static getMergedConfig() {
    const envConfig = getEnvironmentConfig();

    // Merge environment-specific config with process.env, giving priority to process.env
    const mergedEnv = { ...envConfig, ...process.env };

    // Set the merged values in process.env for the config factory
    Object.entries(mergedEnv).forEach(([key, value]) => {
      if (value !== undefined) {
        process.env[key] = String(value);
      }
    });

    return appConfigFactory();
  }

  /**
   * Validate configuration without throwing
   */
  static validateConfig(): { isValid: boolean; errors?: string[] } {
    try {
      appConfigFactory();
      return { isValid: true };
    } catch (error) {
      return {
        isValid: false,
        errors: [
          error instanceof Error ? error.message : 'Unknown validation error',
        ],
      };
    }
  }
}
