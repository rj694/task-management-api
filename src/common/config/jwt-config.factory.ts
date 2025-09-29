import { ConfigService } from '@nestjs/config';
import type {
  JwtModuleOptions,
  JwtSignOptions,
  JwtVerifyOptions,
} from '@nestjs/jwt';
import type { Configuration } from '@config';

/**
 * Standardised JWT configuration constants
 * These values must be consistent across all JWT service instances
 */
export const JWT_CONSTANTS = {
  ISSUER: 'task-management-api',
  AUDIENCE: 'task-management-app',
} as const;

/**
 * Complete JWT configuration options for signing tokens
 */
export interface StandardJwtSignOptions extends JwtSignOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly expiresIn: string;
}

/**
 * Complete JWT configuration options for verifying tokens
 */
export interface StandardJwtVerifyOptions extends JwtVerifyOptions {
  readonly issuer: string;
  readonly audience: string;
  readonly ignoreExpiration?: boolean;
}

/**
 * JWT Configuration Factory
 *
 * Provides standardised JWT configuration across all services to ensure
 * consistent token generation and validation. This prevents the issue where
 * different services use different validation criteria for the same tokens.
 *
 * Industry best practices implemented:
 * - Centralised configuration management
 * - Consistent issuer/audience validation
 * - Type-safe configuration interfaces
 * - Environment-based secret management
 * - Configuration integrity validation
 * - Enhanced error diagnostics
 */
export class JwtConfigFactory {
  private static readonly logger = console;
  /**
   * Create standardised JWT module options for NestJS JwtModule
   *
   * @param configService - NestJS configuration service
   * @returns Standardised JWT module options
   */
  static createJwtModuleOptions(
    configService: ConfigService<Configuration>,
  ): JwtModuleOptions {
    const jwtConfig = configService.get('jwt', { infer: true })!;

    return {
      secret: jwtConfig.secret,
      signOptions: this.createSignOptions(configService),
    };
  }

  /**
   * Create standardised JWT sign options
   *
   * @param configService - NestJS configuration service
   * @returns Standardised sign options
   */
  static createSignOptions(
    configService: ConfigService<Configuration>,
  ): StandardJwtSignOptions {
    const jwtConfig = configService.get('jwt', { infer: true })!;

    return {
      expiresIn: jwtConfig.accessTokenExpiry,
      issuer: JWT_CONSTANTS.ISSUER,
      audience: JWT_CONSTANTS.AUDIENCE,
    };
  }

  /**
   * Create standardised JWT verify options
   *
   * @param options - Optional override options
   * @returns Standardised verify options
   */
  static createVerifyOptions(
    options: Partial<StandardJwtVerifyOptions> = {},
  ): StandardJwtVerifyOptions {
    return {
      issuer: JWT_CONSTANTS.ISSUER,
      audience: JWT_CONSTANTS.AUDIENCE,
      ignoreExpiration: false,
      ...options,
    };
  }

  /**
   * Create standardised JWT strategy options for Passport
   *
   * @param configService - NestJS configuration service
   * @returns Strategy options with consistent validation
   */
  static createStrategyOptions(configService: ConfigService<Configuration>) {
    const jwtConfig = configService.get('jwt', { infer: true })!;

    return {
      secretOrKey: jwtConfig.secret,
      issuer: JWT_CONSTANTS.ISSUER,
      audience: JWT_CONSTANTS.AUDIENCE,
      ignoreExpiration: false,
    };
  }

  /**
   * Get JWT secret from configuration
   *
   * @param configService - NestJS configuration service
   * @returns JWT secret string
   */
  static getSecret(configService: ConfigService<Configuration>): string {
    const jwtConfig = configService.get('jwt', { infer: true })!;
    return jwtConfig.secret;
  }

  /**
   * Validate that all JWT configuration is properly set
   *
   * @param configService - NestJS configuration service
   * @throws Error if configuration is invalid
   */
  static validateConfiguration(
    configService: ConfigService<Configuration>,
  ): void {
    const jwtConfig = configService.get('jwt', { infer: true });

    if (!jwtConfig) {
      this.logger.error(
        '[JWT Config] JWT configuration is missing from environment',
      );
      throw new Error('JWT configuration is missing');
    }

    if (!jwtConfig.secret) {
      this.logger.error(
        '[JWT Config] JWT_SECRET environment variable is not set',
      );
      throw new Error('JWT secret is required');
    }

    if (jwtConfig.secret.length < 32) {
      this.logger.error(
        `[JWT Config] JWT secret length is ${jwtConfig.secret.length}, minimum required is 32 characters`,
      );
      throw new Error('JWT secret must be at least 32 characters long');
    }

    if (!jwtConfig.accessTokenExpiry) {
      this.logger.error(
        '[JWT Config] JWT access token expiry is not configured',
      );
      throw new Error('JWT access token expiry is required');
    }

    if (!jwtConfig.refreshTokenExpiry) {
      this.logger.error(
        '[JWT Config] JWT refresh token expiry is not configured',
      );
      throw new Error('JWT refresh token expiry is required');
    }

    // Log successful validation in development
    if (process.env.NODE_ENV === 'development') {
      this.logger.log('[JWT Config] Configuration validation successful', {
        secretLength: jwtConfig.secret.length,
        accessTokenExpiry: jwtConfig.accessTokenExpiry,
        refreshTokenExpiry: jwtConfig.refreshTokenExpiry,
        issuer: JWT_CONSTANTS.ISSUER,
        audience: JWT_CONSTANTS.AUDIENCE,
      });
    }
  }

  /**
   * Perform configuration integrity check
   *
   * Validates that JWT configuration can actually be used for token operations
   *
   * @param configService - NestJS configuration service
   * @throws Error if configuration integrity fails
   */
  static validateConfigurationIntegrity(
    configService: ConfigService<Configuration>,
  ): void {
    try {
      // Validate basic configuration first
      this.validateConfiguration(configService);

      // Test that we can create all necessary configuration objects
      const moduleOptions = this.createJwtModuleOptions(configService);
      const signOptions = this.createSignOptions(configService);
      const verifyOptions = this.createVerifyOptions();
      const strategyOptions = this.createStrategyOptions(configService);

      // Validate configuration consistency
      if (moduleOptions.secret !== strategyOptions.secretOrKey) {
        this.logger.error(
          '[JWT Config] Secret mismatch between module and strategy options',
        );
        throw new Error('JWT configuration integrity failure: secret mismatch');
      }

      if (signOptions.issuer !== verifyOptions.issuer) {
        this.logger.error(
          '[JWT Config] Issuer mismatch between sign and verify options',
        );
        throw new Error('JWT configuration integrity failure: issuer mismatch');
      }

      if (signOptions.audience !== verifyOptions.audience) {
        this.logger.error(
          '[JWT Config] Audience mismatch between sign and verify options',
        );
        throw new Error(
          'JWT configuration integrity failure: audience mismatch',
        );
      }

      if (process.env.NODE_ENV === 'development') {
        this.logger.log('[JWT Config] Configuration integrity check passed');
      }
    } catch (error) {
      this.logger.error(
        '[JWT Config] Configuration integrity check failed:',
        error,
      );
      throw error;
    }
  }
}
