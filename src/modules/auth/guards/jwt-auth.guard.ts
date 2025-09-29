import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import {
  TokenExpiredException,
  TokenInvalidException,
  type TokenErrorDetails,
} from '@common/exceptions';

/**
 * Interface for JWT authentication error information
 */
interface JwtErrorInfo {
  name?: string;
  message?: string;
}

import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';

/**
 * JWT Authentication Guard
 *
 * This guard:
 * - Extends Passport's AuthGuard for JWT strategy
 * - Automatically protects all routes unless marked with @Public decorator
 * - Provides consistent authentication error handling
 * - Allows public routes to bypass authentication
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Determine if the route can be activated (user is authenticated)
   *
   * @param context - Execution context containing request information
   * @returns Whether the request should be allowed to proceed
   */
  canActivate(context: ExecutionContext) {
    // Check if route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Allow public routes without authentication
    if (isPublic) {
      return true;
    }

    // Use parent AuthGuard for JWT validation
    return super.canActivate(context);
  }

  /**
   * Handle authentication errors with detailed context and specific exceptions
   *
   * @param err - Error from passport authentication
   * @param user - User object (null if authentication failed)
   * @param info - Additional information about the authentication attempt
   * @param context - Execution context for additional request information
   * @throws TokenExpiredException, TokenInvalidException, or UnauthorizedException
   */
  handleRequest<TUser = unknown>(
    err: Error | null,
    user: TUser | null,
    info: JwtErrorInfo | null,
    context?: ExecutionContext,
  ): TUser {
    // If there's an error or no user, throw appropriate exception
    if (err || !user) {
      // Handle specific JWT errors with detailed context
      if (info?.name === 'TokenExpiredError') {
        const details: TokenErrorDetails = {
          canRefresh: true,
          refreshEndpoint: '/api/v1/auth/refresh',
          context: 'JWT access token has expired',
        };

        // Try to extract expiry information from the error message if available
        if (info.message && info.message.includes('jwt expired')) {
          details.context =
            'Access token expired, use refresh token to obtain new token';
        }

        throw new TokenExpiredException('Access token has expired', details);
      }

      if (info?.name === 'JsonWebTokenError') {
        const details: TokenErrorDetails = {
          canRefresh: false,
          context: this.getTokenErrorContext(info.message),
        };

        throw new TokenInvalidException('Invalid access token', details);
      }

      if (info?.name === 'NotBeforeError') {
        const details: TokenErrorDetails = {
          canRefresh: false,
          context: 'Token is not yet valid (nbf claim)',
        };

        throw new TokenInvalidException('Access token not active yet', details);
      }

      // Handle missing or malformed Authorisation header
      if (!context) {
        throw new UnauthorizedException('Authentication required');
      }

      const request = context.switchToHttp().getRequest();
      const authHeader = request.headers.authorization;

      if (!authHeader) {
        throw new UnauthorizedException({
          error: 'MissingAuthHeader',
          message: 'Authorization header is required',
          details: {
            canRefresh: false,
            context: 'Include "Authorization: Bearer <token>" header',
          },
        });
      }

      if (!authHeader.startsWith('Bearer ')) {
        const details: TokenErrorDetails = {
          canRefresh: false,
          context: 'Authorization header must use Bearer token format',
        };

        throw new TokenInvalidException(
          'Authorization header format is invalid',
          details,
        );
      }

      // Generic authentication error with context
      throw new UnauthorizedException('Authentication required');
    }

    return user;
  }

  /**
   * Get specific error context based on JWT error message
   *
   * @param message - JWT error message
   * @returns Contextual error description
   */
  private getTokenErrorContext(message?: string): string {
    if (!message) {
      return 'Token is malformed or has invalid signature';
    }

    if (message.includes('invalid signature')) {
      return 'Token signature verification failed';
    }

    if (message.includes('invalid token')) {
      return 'Token format is invalid or corrupted';
    }

    if (message.includes('malformed')) {
      return 'Token is malformed and cannot be parsed';
    }

    return `Token validation failed: ${message}`;
  }
}
