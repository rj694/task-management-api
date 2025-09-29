import { SetMetadata } from '@nestjs/common';
import { SKIP_EMAIL_VERIFICATION_KEY } from '../guards/email-verified.guard';

/**
 * Decorator to skip email verification for specific routes
 *
 * Use this decorator on controllers or route handlers that should be
 * accessible to users who haven't verified their email addresses yet.
 *
 * Common use cases:
 * - Profile completion endpoints
 * - Email resend verification endpoint
 * - Account settings that don't require full access
 *
 * @example
 * ```typescript
 * @SkipEmailVerification()
 * @Get('profile/basic')
 * getBasicProfile() {
 *   // This route is accessible without email verification
 * }
 * ```
 */
export const SkipEmailVerification = () =>
  SetMetadata(SKIP_EMAIL_VERIFICATION_KEY, true);
