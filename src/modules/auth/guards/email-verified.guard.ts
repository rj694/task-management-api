import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import type { AuthUserDto } from '../dto';

export const SKIP_EMAIL_VERIFICATION_KEY = 'skipEmailVerification';

/**
 * Guard to ensure users have verified their email addresses
 *
 * This guard checks if the authenticated user has verified their email.
 * It can be applied at the controller or route level to protect endpoints
 * that require email verification.
 *
 * Use @SkipEmailVerification() decorator to bypass this guard for specific routes.
 */
@Injectable()
export class EmailVerifiedGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    // Check if the route should skip email verification
    const skipEmailVerification = this.reflector.getAllAndOverride<boolean>(
      SKIP_EMAIL_VERIFICATION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (skipEmailVerification) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthUserDto }>();

    // Handle case where request is null or undefined
    if (!request) {
      return true; // Let other guards handle it
    }

    const { user } = request;

    // If there's no user (not authenticated), let other guards handle it
    if (!user) {
      return true; // JWT guard will handle authentication
    }

    // Check if user's email is verified
    if (!user.isVerified) {
      throw new ForbiddenException(
        'Email verification required. Please verify your email address to access this resource.',
      );
    }

    return true;
  }
}
