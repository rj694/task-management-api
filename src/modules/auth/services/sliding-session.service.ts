import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TokenUtils } from '@common/utils';
import type { Configuration, JwtConfig } from '@config/configuration.interface';
import type { JwtPayload } from './auth.service';

/**
 * Interface for sliding session result
 */
export interface SlidingSessionResult {
  /** Whether sliding session was applied */
  applied: boolean;
  /** New access token if sliding occurred */
  newToken?: string;
  /** Time remaining until the new token expires */
  expiresIn?: number;
  /** Reason sliding was or wasn't applied */
  reason: string;
}

/**
 * Service for managing sliding JWT sessions
 *
 * Sliding sessions extend token expiry when users are active,
 * providing better UX whilst maintaining security.
 */
@Injectable()
export class SlidingSessionService {
  private readonly jwtConfig: JwtConfig;

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly jwtService: JwtService,
  ) {
    this.jwtConfig = this.configService.get<JwtConfig>('jwt', { infer: true })!;
  }

  /**
   * Check if sliding session should be applied to the token
   *
   * @param token - The JWT access token
   * @param userActivity - Whether this request represents user activity
   * @returns Sliding session result with new token if applicable
   */
  checkAndApplySliding(
    token: string,
    userActivity: boolean = true,
  ): SlidingSessionResult {
    // Check if sliding sessions are enabled
    if (!this.jwtConfig.slidingSession.enabled) {
      return {
        applied: false,
        reason: 'Sliding sessions are disabled',
      };
    }

    // If activity is required but this isn't an activity request
    if (this.jwtConfig.slidingSession.onActivity && !userActivity) {
      return {
        applied: false,
        reason:
          'Sliding requires user activity and this request is not marked as activity',
      };
    }

    // Validate the current token
    const validation = TokenUtils.validateToken(token, this.jwtConfig.secret);

    if (!validation.isValid) {
      return {
        applied: false,
        reason: `Token is invalid: ${validation.error}`,
      };
    }

    if (validation.isExpired) {
      return {
        applied: false,
        reason: 'Token has already expired, use refresh token instead',
      };
    }

    // Check if token is within sliding window
    const willExpireSoon = TokenUtils.willExpireSoon(
      token,
      this.jwtConfig.secret,
      this.jwtConfig.slidingSession.windowSeconds,
    );

    if (!willExpireSoon) {
      return {
        applied: false,
        reason: `Token expires outside sliding window (${this.jwtConfig.slidingSession.windowSeconds}s)`,
      };
    }

    // Generate new token with extended expiry
    try {
      const payload = validation.payload!;

      // Create new token with same payload but fresh expiry
      const newToken = this.jwtService.sign(
        {
          sub: payload.sub,
          email: payload.email,
          username: payload.username,
          iss: payload.iss,
          aud: payload.aud,
        },
        {
          expiresIn: this.jwtConfig.accessTokenExpiry,
        },
      );

      // Calculate expiry time for the new token
      const newValidation = TokenUtils.validateToken(
        newToken,
        this.jwtConfig.secret,
      );

      return {
        applied: true,
        newToken,
        expiresIn: newValidation.expiresIn,
        reason: 'Token was within sliding window and has been refreshed',
      };
    } catch (error) {
      return {
        applied: false,
        reason: `Failed to generate new token: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Get sliding session configuration
   *
   * @returns Current sliding session configuration
   */
  getConfig() {
    return {
      enabled: this.jwtConfig.slidingSession.enabled,
      windowSeconds: this.jwtConfig.slidingSession.windowSeconds,
      onActivity: this.jwtConfig.slidingSession.onActivity,
      accessTokenExpiry: this.jwtConfig.accessTokenExpiry,
    };
  }

  /**
   * Check if a request should be considered user activity
   *
   * @param method - HTTP method
   * @param path - Request path
   * @returns Whether this request represents user activity
   */
  isUserActivity(method: string, path: string): boolean {
    // GET requests to certain endpoints might not be considered activity
    const passiveEndpoints = ['/health', '/docs', '/metrics', '/status'];

    if (
      method === 'GET' &&
      passiveEndpoints.some(endpoint => path.startsWith(endpoint))
    ) {
      return false;
    }

    // Most other requests are considered user activity
    return true;
  }
}
