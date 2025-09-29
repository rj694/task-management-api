import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import type { Configuration } from '@config';
import type { User } from '@prisma/client';
import { AuthService, type JwtPayload } from '../services/auth.service';
import { JwtConfigFactory } from '../../../common/config/jwt-config.factory';

/**
 * JWT Passport strategy for validating JWT tokens
 *
 * This strategy:
 * - Extracts JWT tokens from Authorization header (Bearer token)
 * - Validates token signature using configured secret
 * - Validates token payload and retrieves user information
 * - Makes authenticated user available on request object
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService<Configuration>,
  ) {
    // Use standardised JWT configuration for consistent validation
    const strategyOptions =
      JwtConfigFactory.createStrategyOptions(configService);

    super({
      // Extract JWT from Authorisation header as Bearer token
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),

      // Use standardised configuration (includes ignoreExpiration setting)
      ...strategyOptions,
    });

    this.logger.debug(
      'JWT Strategy initialised with standardised configuration',
      {
        issuer: strategyOptions.issuer,
        audience: strategyOptions.audience,
      },
    );
  }

  /**
   * Validate JWT payload and return user information
   *
   * This method is called automatically by Passport after JWT signature validation.
   * The returned user object will be available as request.user in controllers.
   *
   * @param payload - Decoded JWT payload
   * @returns User information for authenticated requests
   * @throws UnauthorizedException if user is invalid or inactive
   */
  async validate(payload: JwtPayload): Promise<User> {
    try {
      this.logger.debug('Validating JWT payload', {
        userId: payload.sub,
        email: payload.email,
        issuer: payload.iss,
        audience: payload.aud,
        issuedAt: payload.iat,
        expiresAt: payload.exp,
      });

      // Validate user exists and is active
      const user = await this.authService.validateUser(payload);

      this.logger.debug('JWT validation successful', {
        userId: user.id,
        email: user.email,
        isActive: user.is_active,
        isVerified: user.is_verified,
      });

      return user;
    } catch (error) {
      this.logger.warn('JWT validation failed', {
        userId: payload.sub,
        email: payload.email,
        error:
          error instanceof Error ? error.message : 'Unknown validation error',
      });

      // Re-throw the error to maintain existing error handling behaviour
      throw error;
    }
  }
}
