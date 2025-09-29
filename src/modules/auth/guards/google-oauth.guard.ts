import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';

/**
 * Google OAuth authentication guard
 *
 * Triggers the Google OAuth authentication flow using Passport.
 * This guard should be applied to the Google OAuth login endpoint.
 */
@Injectable()
export class GoogleOAuthGuard extends AuthGuard('google') {
  /**
   * Determine if the request can activate the Google OAuth flow
   *
   * @param context - Execution context
   * @returns Boolean or Observable/Promise resolving to boolean
   */
  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    // You can add custom logic here if needed
    // For example, checking if OAuth is enabled in config
    return super.canActivate(context);
  }

  /**
   * Handle the request after authentication
   *
   * This method is called after Passport has authenticated the user.
   * It attaches the user to the request object.
   *
   * @param err - Error from authentication
   * @param user - Authenticated user profile
   * @param _info - Authentication info (unused)
   * @returns User profile
   */
  handleRequest<TUser = unknown>(
    err: unknown,
    user: unknown,
    _info: unknown,
  ): TUser {
    if (err || !user) {
      // Let the controller handle the error response
      if (err instanceof Error) {
        throw err;
      }
      throw new Error('Google authentication failed');
    }
    return user as TUser;
  }
}
