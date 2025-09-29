import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from '../../modules/auth/services/auth.service';
import {
  JwtConfigFactory,
  type StandardJwtVerifyOptions,
} from '../config/jwt-config.factory';

/**
 * Token validation result interface
 */
export interface TokenValidationResult {
  /** Whether the token is valid */
  isValid: boolean;
  /** Whether the token is expired */
  isExpired: boolean;
  /** Token payload if valid */
  payload?: JwtPayload;
  /** Error message if invalid */
  error?: string;
  /** Remaining time until expiry in seconds */
  expiresIn?: number;
  /** Token expiry timestamp */
  expiresAt?: Date;
}

/**
 * Token utility functions for validation, testing, and development
 */
export class TokenUtils {
  /**
   * Validate JWT token without throwing exceptions
   * Uses standardised JWT configuration to ensure consistent validation
   * with issuer and audience claims
   *
   * @param token - JWT token to validate
   * @param secret - JWT secret for verification
   * @returns Token validation result
   */
  static validateToken(token: string, secret: string): TokenValidationResult {
    if (!token) {
      return {
        isValid: false,
        isExpired: false,
        error: 'Token is required',
      };
    }

    try {
      // Create JWT service with standardised configuration
      const jwtService = new JwtService({ secret });

      // Use standardised verify options with issuer/audience validation
      const verifyOptions: StandardJwtVerifyOptions =
        JwtConfigFactory.createVerifyOptions({
          ignoreExpiration: true, // We'll check expiry manually for detailed error handling
        });

      const payload = jwtService.verify<JwtPayload>(token, verifyOptions);

      const now = Math.floor(Date.now() / 1000);
      const isExpired = payload.exp ? payload.exp < now : false;
      const expiresIn = payload.exp ? payload.exp - now : undefined;
      const expiresAt = payload.exp ? new Date(payload.exp * 1000) : undefined;

      if (isExpired) {
        return {
          isValid: false,
          isExpired: true,
          error: 'Token has expired',
          payload,
        };
      }

      return {
        isValid: true,
        isExpired: false,
        payload,
        expiresIn: expiresIn && expiresIn > 0 ? expiresIn : undefined,
        expiresAt,
      };
    } catch (error) {
      let errorMessage = 'Invalid token';

      if (error instanceof Error) {
        if (error.message.includes('jwt expired')) {
          return {
            isValid: false,
            isExpired: true,
            error: 'Token has expired',
          };
        }
        if (error.message.includes('invalid signature')) {
          errorMessage = 'Token signature is invalid';
        } else if (error.message.includes('jwt malformed')) {
          errorMessage = 'Token is malformed';
        } else if (error.message.includes('invalid token')) {
          errorMessage = 'Token is malformed';
        } else if (error.message.includes('jwt issuer invalid')) {
          errorMessage =
            'Token issuer is invalid - expected task-management-api';
        } else if (error.message.includes('jwt audience invalid')) {
          errorMessage =
            'Token audience is invalid - expected task-management-app';
        } else if (error.message.includes('issuer')) {
          errorMessage = 'Token issuer validation failed';
        } else if (error.message.includes('audience')) {
          errorMessage = 'Token audience validation failed';
        }
      }

      return {
        isValid: false,
        isExpired: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Extract payload from JWT token without validation
   * Useful for development/debugging purposes
   *
   * @param token - JWT token
   * @returns Decoded payload or null if invalid
   */
  static decodeToken(token: string): JwtPayload | null {
    if (!token) return null;

    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;

      const payload = parts[1];
      if (!payload) return null;

      const decoded = Buffer.from(payload, 'base64url').toString('utf-8');
      return JSON.parse(decoded) as JwtPayload;
    } catch {
      return null;
    }
  }

  /**
   * Check if token will expire within a given time window
   *
   * @param token - JWT token to check
   * @param secret - JWT secret for verification
   * @param windowSeconds - Time window in seconds (default: 300 = 5 minutes)
   * @returns Whether token expires within the time window
   */
  static willExpireSoon(
    token: string,
    secret: string,
    windowSeconds: number = 300,
  ): boolean {
    const validation = this.validateToken(token, secret);
    if (!validation.isValid || validation.isExpired) {
      return true;
    }

    return validation.expiresIn ? validation.expiresIn <= windowSeconds : false;
  }

  /**
   * Get human-readable time until token expiry
   *
   * @param token - JWT token
   * @param secret - JWT secret for verification
   * @returns Human-readable expiry time or null if invalid/expired
   */
  static getTimeUntilExpiry(token: string, secret: string): string | null {
    const validation = this.validateToken(token, secret);
    if (!validation.isValid || validation.isExpired || !validation.expiresIn) {
      return null;
    }

    const seconds = validation.expiresIn;
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) {
      return `${days}d ${hours % 24}h ${minutes % 60}m`;
    } else if (hours > 0) {
      // For tokens under 2 hours, prefer minutes+seconds format
      if (hours === 1 && minutes % 60 === 0) {
        return `${minutes}m ${seconds % 60}s`;
      }
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * Create a test JWT token for development/testing purposes
   * Uses standardised JWT configuration for consistency
   * NOTE: Should only be used in test environment
   *
   * @param payload - Token payload
   * @param secret - JWT secret
   * @param expiresIn - Token expiry (default: '15m')
   * @returns Signed JWT token
   */
  static createTestToken(
    payload: Partial<JwtPayload>,
    secret: string,
    expiresIn: string = '15m',
  ): string {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Test tokens cannot be created in production environment',
      );
    }

    const jwtService = new JwtService({ secret });

    // Use standardised constants for issuer and audience
    const fullPayload: JwtPayload = {
      sub: payload.sub || 'test-user-id',
      email: payload.email || 'test@example.com',
      username: payload.username,
      iss: JwtConfigFactory.createVerifyOptions().issuer,
      aud: JwtConfigFactory.createVerifyOptions().audience,
      ...payload,
    };

    return jwtService.sign(fullPayload, { expiresIn });
  }

  /**
   * Create an expired test token for testing purposes
   * Uses standardised JWT configuration for consistency
   * NOTE: Should only be used in test environment
   *
   * @param payload - Token payload
   * @param secret - JWT secret
   * @param expiredBy - How long ago the token expired (default: '1h')
   * @returns Expired JWT token
   */
  static createExpiredTestToken(
    payload: Partial<JwtPayload>,
    secret: string,
    expiredBy: string = '1h',
  ): string {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Test tokens cannot be created in production environment',
      );
    }

    const jwtService = new JwtService({ secret });

    // Calculate expiry time in the past
    const now = new Date();
    const expiredAt = new Date(now.getTime() - this.parseTimeString(expiredBy));

    // Use standardised constants for issuer and audience
    const fullPayload: JwtPayload = {
      sub: payload.sub || 'test-user-id',
      email: payload.email || 'test@example.com',
      username: payload.username,
      iss: JwtConfigFactory.createVerifyOptions().issuer,
      aud: JwtConfigFactory.createVerifyOptions().audience,
      exp: Math.floor(expiredAt.getTime() / 1000),
      iat: Math.floor(expiredAt.getTime() / 1000) - 900, // 15 minutes before expiry
      ...payload,
    };

    return jwtService.sign(fullPayload, { noTimestamp: true });
  }

  /**
   * Parse time string to milliseconds
   * Supports formats like '1h', '30m', '45s'
   *
   * @param timeString - Time string to parse
   * @returns Time in milliseconds
   * @private
   */
  private static parseTimeString(timeString: string): number {
    const units: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };

    const match = timeString.match(/^(\d+)([smhd])$/);
    if (!match) {
      throw new Error(`Invalid time format: ${timeString}`);
    }

    const value = match[1]!;
    const unit = match[2]!;

    if (!value || !unit) {
      throw new Error(`Invalid time format: ${timeString}`);
    }

    const multiplier = units[unit];
    if (multiplier === undefined) {
      throw new Error(`Invalid time unit: ${unit}`);
    }

    return parseInt(value, 10) * multiplier;
  }
}
