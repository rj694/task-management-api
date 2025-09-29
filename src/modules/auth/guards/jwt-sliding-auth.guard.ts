import { Injectable, ExecutionContext, Inject } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from './jwt-auth.guard';
import { SlidingSessionService } from '../services/sliding-session.service';
import type { Configuration } from '@config/configuration.interface';

/**
 * JWT Authentication Guard with Sliding Session Support
 *
 * This guard extends the standard JWT auth guard to provide:
 * - Automatic token refresh when tokens are close to expiry
 * - Configurable sliding session behaviour
 * - New token delivery via response headers
 * - User activity detection for sliding logic
 */
@Injectable()
export class JwtSlidingAuthGuard extends JwtAuthGuard {
  constructor(
    reflector: Reflector,
    private readonly configService: ConfigService<Configuration>,
    private readonly slidingSessionService: SlidingSessionService,
  ) {
    super(reflector);
  }

  /**
   * Enhanced canActivate that handles sliding sessions
   *
   * @param context - Execution context containing request information
   * @returns Whether the request should be allowed to proceed
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // First, run standard authentication
    const canActivate = await super.canActivate(context);

    if (!canActivate) {
      return false;
    }

    // Check if sliding sessions are enabled
    const jwtConfig = this.configService.get('jwt', { infer: true })!;
    if (!jwtConfig.slidingSession.enabled) {
      return true;
    }

    // Extract request and response objects
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    // Skip sliding for public routes or if no authorisation header
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return true;
    }

    // Extract token from authorisation header
    const token = authHeader.substring(7);

    // Determine if this request represents user activity
    const userActivity = this.slidingSessionService.isUserActivity(
      request.method,
      request.path,
    );

    // Check and apply sliding session logic
    const slidingResult = this.slidingSessionService.checkAndApplySliding(
      token,
      userActivity,
    );

    // If sliding was applied, add new token to response headers
    if (slidingResult.applied && slidingResult.newToken) {
      // Set new token in response header for client to use
      response.setHeader('X-New-Token', slidingResult.newToken);
      response.setHeader(
        'X-Token-Expires-In',
        slidingResult.expiresIn?.toString() || '0',
      );
      response.setHeader('X-Token-Sliding-Applied', 'true');

      // Optionally add reason in development
      const appConfig = this.configService.get('app', { infer: true });
      if (appConfig?.environment === 'development') {
        response.setHeader('X-Sliding-Reason', slidingResult.reason);
      }
    } else if (
      this.configService.get('app', { infer: true })?.environment ===
      'development'
    ) {
      // In development, always include the reason for debugging
      response.setHeader('X-Token-Sliding-Applied', 'false');
      response.setHeader('X-Sliding-Reason', slidingResult.reason);
    }

    return true;
  }

  /**
   * Enhanced handleRequest that preserves user context for sliding
   *
   * @param err - Error from passport authentication
   * @param user - User object (null if authentication failed)
   * @param info - Additional information about the authentication attempt
   * @param context - Execution context for additional request information
   * @returns Authenticated user
   */
  handleRequest<TUser = unknown>(
    err: Error | null,
    user: TUser | null,
    info: any | null,
    context?: ExecutionContext,
  ): TUser {
    // Use parent's error handling logic
    const authenticatedUser = super.handleRequest(err, user, info, context);

    // Store user context in request for potential sliding session use
    if (context && authenticatedUser) {
      const request = context.switchToHttp().getRequest();
      request.slidingUser = authenticatedUser;
    }

    return authenticatedUser;
  }
}
